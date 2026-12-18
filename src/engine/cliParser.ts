/**
 * @file cliParser.ts
 * @description Intérprete interactivo de comandos CLI por dispositivo con soporte para
 * alias y sintaxis de fabricantes cargados desde Complementos (MikroTik RouterOS, Cisco IOS, Windows, Linux).
 */

import {
  CliLine,
  NetworkDevice,
  NetworkTopology,
  PacketTrace,
  PluginAttributeValue,
  PluginScriptAsset,
  VendorProfile,
} from '../types/network';
import { createId, isValidIpv4, parseIpCidr } from './ipUtils';
import { cloneTopology } from './deviceFactory';
import {
  runDhcpClient,
  runHttpSimulation,
  runHttpSimulationWithPlugins,
  runPingSimulation,
  runPingSimulationWithPlugins,
} from './networkEngine';
import {
  PluginCliHookResult,
  runPluginHookInWorker,
  serializeDeviceForPlugin,
} from './pluginSandbox';

export interface CliExecutionResult {
  updatedTopology: NetworkTopology;
  trace?: PacketTrace;
  clearTerminal?: boolean;
}

/** Convierte texto ingresado por CLI a boolean, number o string para atributos personalizados */
export function parseAttributeLiteral(raw: string): PluginAttributeValue {
  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed !== '' && !Number.isNaN(Number(trimmed))) {
    return Number(trimmed);
  }
  return trimmed;
}

function appendLine(device: NetworkDevice, kind: CliLine['kind'], text: string): void {
  device.cliHistory.push({ id: createId('cli'), kind, text });
  if (device.cliHistory.length > 250) {
    device.cliHistory = device.cliHistory.slice(-250);
  }
}

/** Formatea el prompt del equipo respetando su perfil de fabricante/SO */
export function formatCliPrompt(device: NetworkDevice, activeProfiles: VendorProfile[]): string {
  const profile = device.vendorProfileId
    ? activeProfiles.find((p) => p.id === device.vendorProfileId)
    : undefined;
  if (profile) {
    return profile.promptTemplate.replace(/\{name\}/g, device.name);
  }
  return `${device.name}>`;
}

/** Traduce comandos nativos del fabricante (MikroTik, Windows, Cisco, Linux) a comandos base */
function normalizeVendorCommand(raw: string, profile?: VendorProfile): string {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();

  // Alias exactos definidos en el perfil del complemento
  if (profile?.commandAliases) {
    for (const [alias, target] of Object.entries(profile.commandAliases)) {
      if (lower === alias.toLowerCase()) {
        return target;
      }
    }
  }

  // Soporte de sintaxis parametrizada estilo MikroTik RouterOS
  if (lower.startsWith('/tool ping ')) {
    return `ping ${trimmed.slice('/tool ping '.length).trim()}`;
  }
  if (lower.startsWith('/ip address add ')) {
    const addrMatch = trimmed.match(/address=([^\s]+)/i);
    const ifMatch = trimmed.match(/interface=([^\s]+)/i);
    if (addrMatch && ifMatch) {
      return `set ip ${ifMatch[1]} ${addrMatch[1]}`;
    }
  }
  if (lower.startsWith('/ip route add ')) {
    const dstMatch = trimmed.match(/dst-address=([^\s]+)/i);
    const gwMatch = trimmed.match(/gateway=([^\s]+)/i);
    if (dstMatch && gwMatch) {
      return `route add ${dstMatch[1]} ${gwMatch[1]}`;
    }
  }

  // Soporte rápido universal de comandos conocidos entre marcas
  if (lower === 'ipconfig' || lower === 'ip a') return 'ip addr';
  if (lower === 'route print' || lower === 'ip route') return 'route -n';
  if (lower.startsWith('tracert ')) return `traceroute ${trimmed.slice(8).trim()}`;

  return trimmed;
}

const CORE_CLI_PATHS: string[][] = [
  ['help'],
  ['clear'],
  ['cls'],
  ['ip', 'addr'],
  ['ip', 'a'],
  ['ipconfig'],
  ['ifconfig'],
  ['set', 'ip'],
  ['set', 'gw'],
  ['set', 'dns'],
  ['ifup'],
  ['ifdown'],
  ['subif'],
  ['vlan', 'access'],
  ['vlan', 'trunk'],
  ['route', 'add'],
  ['route', '-n'],
  ['route', 'show'],
  ['route', 'print'],
  ['nat', 'snat'],
  ['nat', 'dnat'],
  ['dns', 'add'],
  ['dhclient'],
  ['arp', '-a'],
  ['show', 'mac-address-table'],
  ['show', 'mac'],
  ['show', 'vlan'],
  ['show', 'nat'],
  ['show', 'routes'],
  ['show', 'ip'],
  ['show', 'attrs'],
  ['set', 'attr'],
  ['del', 'attr'],
  ['fw', 'status'],
  ['fw', 'block'],
  ['fw', 'allow'],
  ['portal', 'auth'],
  ['portal', 'logout'],
  ['vpn', 'up'],
  ['vpn', 'down'],
  ['ping'],
  ['traceroute'],
  ['tracert'],
  ['curl'],
  ['http', 'on'],
  ['http', 'off'],
  ['https', 'on'],
  ['https', 'off'],
  ['show', 'services'],
];

const CORE_SYNTAX_KEYWORDS: string[] = Array.from(
  new Set([
    ...CORE_CLI_PATHS.flat(),
    'mac-address-table',
    'traceroute',
    'dhclient',
    'ifconfig',
    'ipconfig',
    'access',
    'trunk',
    'route',
    'subif',
    'ifup',
    'ifdown',
    'snat',
    'dnat',
    'show',
    'attrs',
    'attr',
    'portal',
    'auth',
    'logout',
    'vpn',
    'ping',
    'curl',
    'vlan',
    'help',
    'clear',
  ])
);

const IFACE_ARG_PREFIXES: string[][] = [
  ['set', 'ip'],
  ['ifup'],
  ['ifdown'],
  ['subif'],
  ['vlan', 'access'],
  ['vlan', 'trunk'],
  ['dhclient'],
];

/**
 * Devuelve únicamente el sufijo faltante de la palabra actual que está escribiendo el usuario
 * según la sintaxis CLI válida, las interfaces del dispositivo y los alias del fabricante activo.
 * No predice palabras nuevas tras un espacio; solo completa el prefijo de la palabra en curso.
 */
export function getCliWordCompletion(
  rawInput: string,
  device: NetworkDevice,
  activeProfiles: VendorProfile[] = []
): string {
  // No predecir palabras nuevas cuando no hay prefijo en curso o termina en espacio
  if (!rawInput || /\s$/.test(rawInput)) {
    return '';
  }

  const leadingTrimmed = rawInput.replace(/^\s+/, '');
  if (!leadingTrimmed) return '';

  const parts = leadingTrimmed.split(/\s+/);
  const currentWord = parts[parts.length - 1];
  const prefixTokens = parts.slice(0, -1).map((t) => t.toLowerCase());
  const currentLower = currentWord.toLowerCase();

  if (!currentWord) return '';

  const profile = device.vendorProfileId
    ? activeProfiles.find((p) => p.id === device.vendorProfileId)
    : undefined;

  const vendorPaths: string[][] = profile?.commandAliases
    ? Object.keys(profile.commandAliases).map((k) => k.trim().split(/\s+/))
    : [];

  // Rutas parametrizadas estilo MikroTik cuando el perfil corresponde
  if (profile?.brand.toLowerCase() === 'mikrotik') {
    vendorPaths.push(
      ['/tool', 'ping'],
      ['/ip', 'address', 'add'],
      ['/ip', 'route', 'add']
    );
  }

  const allPaths = [...vendorPaths, ...CORE_CLI_PATHS];
  const candidates: string[] = [];

  // 1. Coincidencia contextual exacta de palabras clave según los tokens previos
  for (const path of allPaths) {
    if (path.length <= prefixTokens.length) continue;
    let prefixMatches = true;
    for (let i = 0; i < prefixTokens.length; i += 1) {
      if (path[i].toLowerCase() !== prefixTokens[i]) {
        prefixMatches = false;
        break;
      }
    }
    if (prefixMatches) {
      candidates.push(path[prefixTokens.length]);
    }
  }

  // 2. Coincidencia de nombres de interfaces en comandos que esperan <iface>
  const expectsIface =
    IFACE_ARG_PREFIXES.some(
      (p) =>
        p.length === prefixTokens.length &&
        p.every((tok, idx) => tok === prefixTokens[idx])
    ) ||
    (prefixTokens.length === 3 &&
      prefixTokens[0] === 'nat' &&
      prefixTokens[1] === 'snat');

  if (expectsIface) {
    for (const iface of device.interfaces) {
      candidates.push(iface.name);
    }
  }

  // 3. Respaldo de completado léxico por prefijo de palabra clave (>= 2 caracteres)
  if (candidates.length === 0 && currentLower.length >= 2) {
    const aliasWords = vendorPaths.flat();
    for (const kw of [...aliasWords, ...CORE_SYNTAX_KEYWORDS]) {
      candidates.push(kw);
    }
  }

  for (const candidate of candidates) {
    const candLower = candidate.toLowerCase();
    if (candLower.startsWith(currentLower) && candLower.length > currentLower.length) {
      return candidate.slice(currentWord.length);
    }
  }

  return '';
}

export function executeCliCommand(
  topology: NetworkTopology,
  deviceId: string,
  rawCommand: string,
  activeProfiles: VendorProfile[] = []
): CliExecutionResult {
  const trimmed = rawCommand.trim();
  if (!trimmed) {
    return { updatedTopology: topology };
  }

  let nextTopo = cloneTopology(topology);
  const dev = nextTopo.devices.find((d) => d.id === deviceId);
  if (!dev) {
    return { updatedTopology: topology };
  }

  const profile = dev.vendorProfileId
    ? activeProfiles.find((p) => p.id === dev.vendorProfileId)
    : undefined;

  dev.commandLog.push(trimmed);
  appendLine(dev, 'command', `${formatCliPrompt(dev, activeProfiles)} ${trimmed}`);

  const normalized = normalizeVendorCommand(trimmed, profile);
  const tokens = normalized.split(/\s+/);
  const cmd = tokens[0].toLowerCase();

  if (cmd === 'clear' || cmd === 'cls') {
    dev.cliHistory = [];
    return { updatedTopology: nextTopo, clearTerminal: true };
  }

  if (cmd === 'help' || cmd === '?') {
    const vendorAliases = profile?.commandAliases
      ? `\nAtajos de ${profile.name}: ${Object.keys(profile.commandAliases).join(' · ')}`
      : '';
    const helpText = [
      'Comandos disponibles:',
      '  ip addr                               Mostrar interfaces e IPs',
      '  set ip <iface> <ip/cidr>              Asignar IPv4 (ej. set ip eth0 192.168.1.10/24)',
      '  set gw <ip>                           Configurar gateway predeterminado',
      '  set dns <ip>                          Configurar servidor DNS',
      '  ifup <iface> | ifdown <iface>         Habilitar o deshabilitar interfaz',
      '  subif <iface.vlan> <ip/cidr>          Crear subinterfaz 802.1Q (Router)',
      '  vlan access <puerto> <vlanId>         Configurar puerto switch en modo access',
      '  vlan trunk <puerto> <v1,v2,...>       Configurar puerto switch en modo trunk',
      '  route add <red/cidr> <nextHop>        Agregar ruta estática (Router)',
      '  nat snat <sourceCidr> <outIface>      Activar SNAT/Masquerade (Router)',
      '  nat dnat <pubIp> <intIp> <outIface>   Activar Port Forwarding DNAT (Router)',
      '  dhclient [iface]                      Solicitar IP automática por DHCP',
      '  dns add <host> <ip>                   Agregar registro DNS tipo A (Servidor)',
      '  ping <ip|dominio>                     Enviar prueba ICMP y animar paquetes',
      '  traceroute <ip|dominio>               Mostrar ruta salto a salto',
      '  curl [http://|https://]<host>        Realizar petición web HTTP (80) o HTTPS (443)',
      '  http on | http off                    Habilitar o deshabilitar HTTP (Puerto 80) en Servidor',
      '  https on | https off                  Habilitar o deshabilitar HTTPS/TLS (Puerto 443)',
      '  arp -a | route -n                     Ver tabla ARP o tabla de rutas',
      '  show mac-address-table | show vlan    Ver tablas L2 del switch',
      '  show nat | show services              Ver NAT o estado de servicios DHCP/DNS/HTTP/HTTPS',
      '  show attrs                            Ver atributos personalizados y estado de plugins',
      '  set attr <clave> <valor>              Asignar atributo personalizado (true/false/texto/número)',
      '  del attr <clave>                      Eliminar atributo personalizado',
      '  clear                                 Limpiar consola',
      vendorAliases,
    ]
      .filter(Boolean)
      .join('\n');
    appendLine(dev, 'info', helpText);
    return { updatedTopology: nextTopo };
  }

  if ((cmd === 'ip' && (tokens[1] === 'addr' || tokens[1] === 'a')) || cmd === 'ifconfig') {
    const lines = dev.interfaces.flatMap((i) => {
      const base = `${i.name.padEnd(8)} ${i.adminUp ? 'UP  ' : 'DOWN'} MAC ${i.mac}  IP ${
        i.ip ? `${i.ip}/${i.cidr}` : 'sin asignar'
      }${dev.type === 'switch' ? `  [${i.switchMode.toUpperCase()} VLAN ${i.switchMode === 'trunk' ? i.allowedVlans.join(',') : i.accessVlan}]` : ''}`;
      const subs = i.subinterfaces.map(
        (s) =>
          `  ${i.name}.${s.vlanId}  ${s.adminUp ? 'UP  ' : 'DOWN'} VLAN ${s.vlanId}  IP ${
            s.ip ? `${s.ip}/${s.cidr}` : 'sin asignar'
          }`
      );
      return [base, ...subs];
    });
    if (dev.defaultGateway) lines.push(`Gateway predeterminado: ${dev.defaultGateway}`);
    if (dev.dnsServer) lines.push(`Servidor DNS: ${dev.dnsServer}`);
    lines.push(`TTL inicial del sistema: ${dev.defaultTtl ?? 64}`);
    appendLine(dev, 'output', lines.join('\n'));
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'set' && tokens[1]?.toLowerCase() === 'ip') {
    const ifaceName = tokens[2];
    const ipStr = tokens[3];
    if (!ifaceName || !ipStr) {
      appendLine(dev, 'error', 'Uso: set ip <iface> <ip/cidr>  (ej. set ip eth0 192.168.1.10/24)');
      return { updatedTopology: nextTopo };
    }
    const parsed = parseIpCidr(ipStr);
    if (!parsed) {
      appendLine(dev, 'error', `Formato IP/CIDR inválido: "${ipStr}".`);
      return { updatedTopology: nextTopo };
    }

    if (ifaceName.includes('.')) {
      const [parentName, vlanStr] = ifaceName.split('.');
      const vlanId = Number(vlanStr);
      const parent = dev.interfaces.find((i) => i.name.toLowerCase() === parentName.toLowerCase());
      if (!parent || !Number.isInteger(vlanId) || vlanId < 1 || vlanId > 4094) {
        appendLine(dev, 'error', `Subinterfaz inválida: "${ifaceName}".`);
        return { updatedTopology: nextTopo };
      }
      let sub = parent.subinterfaces.find((s) => s.vlanId === vlanId);
      if (!sub) {
        sub = { id: createId('sub'), vlanId, adminUp: true };
        parent.subinterfaces.push(sub);
      }
      sub.ip = parsed.ip;
      sub.cidr = parsed.cidr;
      sub.adminUp = true;
      appendLine(dev, 'success', `Subinterfaz ${parent.name}.${vlanId} configurada con ${parsed.ip}/${parsed.cidr}.`);
      return { updatedTopology: nextTopo };
    }

    const iface = dev.interfaces.find((i) => i.name.toLowerCase() === ifaceName.toLowerCase());
    if (!iface) {
      appendLine(dev, 'error', `Interfaz "${ifaceName}" no encontrada en ${dev.name}.`);
      return { updatedTopology: nextTopo };
    }
    iface.ip = parsed.ip;
    iface.cidr = parsed.cidr;
    appendLine(dev, 'success', `Interfaz ${iface.name} configurada con ${parsed.ip}/${parsed.cidr}.`);
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'subif') {
    const target = tokens[1];
    const ipStr = tokens[2];
    if (!target || !target.includes('.') || !ipStr) {
      appendLine(dev, 'error', 'Uso: subif <iface.vlan> <ip/cidr>  (ej. subif eth0.10 192.168.10.1/24)');
      return { updatedTopology: nextTopo };
    }
    const [parentName, vlanStr] = target.split('.');
    const vlanId = Number(vlanStr);
    const parsed = parseIpCidr(ipStr);
    const parent = dev.interfaces.find((i) => i.name.toLowerCase() === parentName.toLowerCase());
    if (!parent || !parsed || !Number.isInteger(vlanId) || vlanId < 1 || vlanId > 4094) {
      appendLine(dev, 'error', 'Parámetros inválidos. Ejemplo: subif eth0.10 192.168.10.1/24');
      return { updatedTopology: nextTopo };
    }
    let sub = parent.subinterfaces.find((s) => s.vlanId === vlanId);
    if (!sub) {
      sub = { id: createId('sub'), vlanId, adminUp: true };
      parent.subinterfaces.push(sub);
    }
    sub.ip = parsed.ip;
    sub.cidr = parsed.cidr;
    sub.adminUp = true;
    appendLine(dev, 'success', `Subinterfaz ${parent.name}.${vlanId} (VLAN ${vlanId}) -> ${parsed.ip}/${parsed.cidr}.`);
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'set' && tokens[1]?.toLowerCase() === 'gw') {
    const gw = tokens[2];
    if (!gw || !isValidIpv4(gw)) {
      appendLine(dev, 'error', 'Uso: set gw <ipv4>');
      return { updatedTopology: nextTopo };
    }
    dev.defaultGateway = gw;
    appendLine(dev, 'success', `Gateway predeterminado establecido en ${gw}.`);
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'set' && tokens[1]?.toLowerCase() === 'dns') {
    const dns = tokens[2];
    if (!dns || !isValidIpv4(dns)) {
      appendLine(dev, 'error', 'Uso: set dns <ipv4>');
      return { updatedTopology: nextTopo };
    }
    dev.dnsServer = dns;
    appendLine(dev, 'success', `Servidor DNS establecido en ${dns}.`);
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'set' && tokens[1]?.toLowerCase() === 'attr') {
    const attrKey = tokens[2];
    const attrRawVal = tokens.slice(3).join(' ');
    if (!attrKey || !attrRawVal) {
      appendLine(dev, 'error', 'Uso: set attr <clave> <valor>  (ej. set attr hasInternet false)');
      return { updatedTopology: nextTopo };
    }
    const parsedVal = parseAttributeLiteral(attrRawVal);
    dev.customAttributes = { ...(dev.customAttributes || {}), [attrKey]: parsedVal };
    appendLine(dev, 'success', `Atributo "${attrKey}" = ${JSON.stringify(parsedVal)} guardado en ${dev.name}.`);
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'del' && tokens[1]?.toLowerCase() === 'attr') {
    const attrKey = tokens[2];
    if (!attrKey) {
      appendLine(dev, 'error', 'Uso: del attr <clave>');
      return { updatedTopology: nextTopo };
    }
    const nextAttrs = { ...(dev.customAttributes || {}) };
    if (!(attrKey in nextAttrs)) {
      appendLine(dev, 'info', `El atributo "${attrKey}" no está definido en ${dev.name}.`);
      return { updatedTopology: nextTopo };
    }
    delete nextAttrs[attrKey];
    dev.customAttributes = nextAttrs;
    appendLine(dev, 'success', `Atributo "${attrKey}" eliminado de ${dev.name}.`);
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'ifup' || cmd === 'ifdown') {
    const ifaceName = tokens[1];
    const iface = dev.interfaces.find((i) => i.name.toLowerCase() === ifaceName?.toLowerCase());
    if (!iface) {
      appendLine(dev, 'error', `Interfaz "${ifaceName || ''}" no encontrada.`);
      return { updatedTopology: nextTopo };
    }
    iface.adminUp = cmd === 'ifup';
    appendLine(dev, 'success', `Interfaz ${iface.name} marcada como ${iface.adminUp ? 'UP' : 'DOWN'}.`);
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'vlan') {
    const subCmd = tokens[1]?.toLowerCase();
    const portName = tokens[2];
    const iface = dev.interfaces.find((i) => i.name.toLowerCase() === portName?.toLowerCase());
    if (!iface) {
      appendLine(dev, 'error', 'Uso: vlan access <puerto> <vlanId> | vlan trunk <puerto> <v1,v2>');
      return { updatedTopology: nextTopo };
    }
    if (subCmd === 'access') {
      const vlanId = Number(tokens[3]);
      if (!Number.isInteger(vlanId) || vlanId < 1 || vlanId > 4094) {
        appendLine(dev, 'error', 'VLAN ID debe ser un entero entre 1 y 4094.');
        return { updatedTopology: nextTopo };
      }
      iface.switchMode = 'access';
      iface.accessVlan = vlanId;
      iface.allowedVlans = [vlanId];
      appendLine(dev, 'success', `Puerto ${iface.name} configurado como ACCESS en VLAN ${vlanId}.`);
      return { updatedTopology: nextTopo };
    }
    if (subCmd === 'trunk') {
      const listStr = tokens[3];
      const vlans = (listStr || '')
        .split(',')
        .map((v) => Number(v.trim()))
        .filter((v) => Number.isInteger(v) && v >= 1 && v <= 4094);
      if (vlans.length === 0) {
        appendLine(dev, 'error', 'Especifica una lista de VLANs válidas separadas por coma. Ej: vlan trunk gi0/1 10,20');
        return { updatedTopology: nextTopo };
      }
      iface.switchMode = 'trunk';
      iface.allowedVlans = Array.from(new Set(vlans)).sort((a, b) => a - b);
      appendLine(
        dev,
        'success',
        `Puerto ${iface.name} configurado como TRUNK (VLANs permitidas: ${iface.allowedVlans.join(', ')}).`
      );
      return { updatedTopology: nextTopo };
    }
    appendLine(dev, 'error', 'Subcomando VLAN inválido. Usa "vlan access" o "vlan trunk".');
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'route') {
    const subCmd = tokens[1]?.toLowerCase();
    if (subCmd === '-n' || !subCmd || subCmd === 'show') {
      if (dev.routes.length === 0) {
        appendLine(dev, 'info', 'No hay rutas estáticas configuradas (solo subredes conectadas).');
      } else {
        const out = dev.routes
          .map((r) => `${r.destination}/${r.cidr} via ${r.nextHop}`)
          .join('\n');
        appendLine(dev, 'output', out);
      }
      return { updatedTopology: nextTopo };
    }
    if (subCmd === 'add') {
      const destParsed = parseIpCidr(tokens[2] || '');
      const nextHop = tokens[3];
      if (!destParsed || !nextHop || (!isValidIpv4(nextHop) && nextHop !== 'direct')) {
        appendLine(dev, 'error', 'Uso: route add <red/cidr> <nextHopIP> (ej. route add 10.0.2.0/24 172.16.0.2)');
        return { updatedTopology: nextTopo };
      }
      dev.routes.push({
        id: createId('rt'),
        destination: destParsed.ip,
        cidr: destParsed.cidr,
        nextHop,
      });
      appendLine(dev, 'success', `Ruta agregada: ${destParsed.ip}/${destParsed.cidr} -> ${nextHop}.`);
      return { updatedTopology: nextTopo };
    }
  }

  if (cmd === 'nat') {
    const subCmd = tokens[1]?.toLowerCase();
    if (subCmd === 'snat') {
      const sourceCidr = tokens[2];
      const outIface = tokens[3];
      if (!sourceCidr || !outIface || !parseIpCidr(sourceCidr)) {
        appendLine(dev, 'error', 'Uso: nat snat <redOrigen/cidr> <interfazSalida> (ej. nat snat 192.168.10.0/24 eth1)');
        return { updatedTopology: nextTopo };
      }
      dev.natRules.push({
        id: createId('natr'),
        type: 'snat',
        sourceCidr,
        outInterface: outIface,
      });
      appendLine(dev, 'success', `Regla SNAT/Masquerade creada para ${sourceCidr} saliendo por ${outIface}.`);
      return { updatedTopology: nextTopo };
    }
    if (subCmd === 'dnat') {
      const publicIp = tokens[2];
      const internalIp = tokens[3];
      const outIface = tokens[4] || 'eth1';
      if (!isValidIpv4(publicIp || '') || !isValidIpv4(internalIp || '')) {
        appendLine(dev, 'error', 'Uso: nat dnat <ipPublica> <ipInterna> [interfaz]');
        return { updatedTopology: nextTopo };
      }
      dev.natRules.push({
        id: createId('natr'),
        type: 'dnat',
        publicIp,
        internalIp,
        outInterface: outIface,
      });
      appendLine(dev, 'success', `Regla DNAT creada: ${publicIp} -> ${internalIp}.`);
      return { updatedTopology: nextTopo };
    }
    appendLine(dev, 'error', 'Uso: nat snat <red/cidr> <iface> | nat dnat <pubIp> <intIp> [iface]');
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'dns' && tokens[1]?.toLowerCase() === 'add') {
    const host = tokens[2];
    const ip = tokens[3];
    if (!host || !isValidIpv4(ip || '')) {
      appendLine(dev, 'error', 'Uso: dns add <hostname> <ipv4>');
      return { updatedTopology: nextTopo };
    }
    dev.services.dnsEnabled = true;
    dev.services.dnsRecords = dev.services.dnsRecords || [];
    dev.services.dnsRecords.push({ hostname: host, ip });
    appendLine(dev, 'success', `Registro DNS A agregado: ${host} -> ${ip}.`);
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'arp') {
    if (dev.arpTable.length === 0) {
      appendLine(dev, 'info', 'Caché ARP vacía.');
    } else {
      const out = dev.arpTable
        .map((a) => `${a.ip.padEnd(16)} ${a.mac}  (${a.interfaceName})`)
        .join('\n');
      appendLine(dev, 'output', out);
    }
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'show') {
    const target = tokens[1]?.toLowerCase();
    if (target === 'mac-address-table' || target === 'mac') {
      if (dev.macTable.length === 0) {
        appendLine(dev, 'info', 'Tabla MAC vacía. Genera tráfico L2 para observar aprendizaje dinámico.');
      } else {
        const out = [
          'VLAN   MAC Address        Tipo      Puerto',
          ...dev.macTable.map(
            (m) => `${String(m.vlanId).padEnd(6)} ${m.mac}  ${m.type.padEnd(9)} ${m.interfaceName}`
          ),
        ].join('\n');
        appendLine(dev, 'output', out);
      }
      return { updatedTopology: nextTopo };
    }
    if (target === 'vlan') {
      const out = dev.interfaces
        .map(
          (i) =>
            `${i.name.padEnd(8)} Modo: ${i.switchMode.padEnd(7)} VLANs: ${
              i.switchMode === 'trunk' ? i.allowedVlans.join(',') : i.accessVlan
            }`
        )
        .join('\n');
      appendLine(dev, 'output', out);
      return { updatedTopology: nextTopo };
    }
    if (target === 'nat') {
      const rules =
        dev.natRules.length === 0
          ? 'Sin reglas NAT.'
          : dev.natRules
              .map((r) =>
                r.type === 'snat'
                  ? `SNAT ${r.sourceCidr} -> out:${r.outInterface}`
                  : `DNAT ${r.publicIp} -> ${r.internalIp}`
              )
              .join('\n');
      const trans =
        dev.natTranslations.length === 0
          ? 'Sin traducciones activas.'
          : dev.natTranslations
              .slice(0, 8)
              .map((t) => `[${t.protocol}] ${t.insideLocalIp} => ${t.insideGlobalIp} (dst ${t.outsideIp})`)
              .join('\n');
      appendLine(dev, 'output', `Reglas:\n${rules}\n\nTraducciones recientes:\n${trans}`);
      return { updatedTopology: nextTopo };
    }
    if (target === 'routes' || target === 'ip') {
      const out =
        dev.routes.length === 0
          ? 'Sin rutas estáticas configuradas.'
          : dev.routes.map((r) => `${r.destination}/${r.cidr} via ${r.nextHop}`).join('\n');
      appendLine(dev, 'output', out);
      return { updatedTopology: nextTopo };
    }
    if (target === 'services') {
      const lines = [
        `Servicios en ${dev.name}:`,
        `  HTTP  (Puerto 80) : ${dev.services.httpEnabled ? 'ACTIVO' : 'INACTIVO'}${dev.services.httpTitle ? ` ("${dev.services.httpTitle}")` : ''}`,
        `  HTTPS (Puerto 443): ${dev.services.httpsEnabled ? 'ACTIVO (TLS 1.3)' : 'INACTIVO'}${dev.services.httpsTitle ? ` ("${dev.services.httpsTitle}")` : ''}`,
        `  DNS   (Puerto 53) : ${dev.services.dnsEnabled ? `ACTIVO (${dev.services.dnsRecords?.length || 0} reg.)` : 'INACTIVO'}`,
        `  DHCP  (Puerto 67) : ${dev.services.dhcp?.enabled ? 'ACTIVO' : 'INACTIVO'}`,
      ];
      appendLine(dev, 'output', lines.join('\n'));
      return { updatedTopology: nextTopo };
    }
    if (target === 'attrs') {
      const attrs = Object.entries(dev.customAttributes || {});
      const pluginEntries = Object.entries(dev.pluginData || {});
      if (attrs.length === 0 && pluginEntries.length === 0) {
        appendLine(dev, 'info', 'No hay atributos personalizados ni datos de plugins definidos en este equipo.');
      } else {
        const lines: string[] = [];
        if (attrs.length > 0) {
          lines.push('Atributos personalizados:');
          attrs.forEach(([k, v]) => lines.push(`  ${k} = ${JSON.stringify(v)}`));
        }
        if (pluginEntries.length > 0) {
          lines.push('Estado de plugins (pluginData):');
          pluginEntries.forEach(([k, v]) => lines.push(`  ${k}: ${JSON.stringify(v)}`));
        }
        appendLine(dev, 'output', lines.join('\n'));
      }
      return { updatedTopology: nextTopo };
    }
  }

  if (cmd === 'http' || cmd === 'https') {
    const action = tokens[1]?.toLowerCase();
    if (action !== 'on' && action !== 'off') {
      appendLine(dev, 'error', `Uso: ${cmd} on | ${cmd} off`);
      return { updatedTopology: nextTopo };
    }
    const enable = action === 'on';
    if (cmd === 'http') {
      dev.services.httpEnabled = enable;
      appendLine(
        dev,
        'success',
        `Servicio HTTP (Puerto 80) ${enable ? 'ACTIVADO' : 'DESACTIVADO'} en ${dev.name}.`
      );
    } else {
      dev.services.httpsEnabled = enable;
      appendLine(
        dev,
        'success',
        `Servicio HTTPS/TLS (Puerto 443) ${enable ? 'ACTIVADO' : 'DESACTIVADO'} en ${dev.name}.`
      );
    }
    return { updatedTopology: nextTopo };
  }

  if (cmd === 'dhclient') {
    const res = runDhcpClient(nextTopo, dev.id, tokens[1] || 'eth0');
    nextTopo = res.updatedTopology;
    const updatedDev = nextTopo.devices.find((d) => d.id === dev.id)!;
    appendLine(updatedDev, res.trace.success ? 'success' : 'error', res.trace.summary);
    return { updatedTopology: nextTopo, trace: res.trace };
  }

  if (cmd === 'ping') {
    const target = tokens[1];
    if (!target) {
      appendLine(dev, 'error', 'Uso: ping <ipv4 | dominio>');
      return { updatedTopology: nextTopo };
    }
    const res = runPingSimulation(nextTopo, dev.id, target);
    nextTopo = res.updatedTopology;
    const updatedDev = nextTopo.devices.find((d) => d.id === dev.id)!;
    appendLine(updatedDev, res.trace.success ? 'success' : 'error', res.trace.summary);
    return { updatedTopology: nextTopo, trace: res.trace };
  }

  if (cmd === 'traceroute' || cmd === 'tracert') {
    const target = tokens[1];
    if (!target) {
      appendLine(dev, 'error', 'Uso: traceroute <ipv4 | dominio>');
      return { updatedTopology: nextTopo };
    }
    const res = runPingSimulation(nextTopo, dev.id, target);
    nextTopo = res.updatedTopology;
    const updatedDev = nextTopo.devices.find((d) => d.id === dev.id)!;
    const hops = res.trace.steps
      .filter((s) => s.protocol === 'ICMP' && s.headers.payloadSummary.includes('Request'))
      .map((s, idx) => ` ${idx + 1}  ${s.toDeviceName} (${s.toInterface}) [${s.status}]`);
    appendLine(
      updatedDev,
      res.trace.success ? 'output' : 'error',
      hops.length > 0 ? `Traza hacia ${target}:\n${hops.join('\n')}` : res.trace.summary
    );
    return { updatedTopology: nextTopo, trace: res.trace };
  }

  if (cmd === 'curl') {
    const target = tokens[1];
    if (!target) {
      appendLine(dev, 'error', 'Uso: curl [http://|https://]<ipv4 | dominio>');
      return { updatedTopology: nextTopo };
    }
    const res = runHttpSimulation(nextTopo, dev.id, target);
    nextTopo = res.updatedTopology;
    const updatedDev = nextTopo.devices.find((d) => d.id === dev.id)!;
    appendLine(updatedDev, res.trace.success ? 'success' : 'error', res.trace.summary);
    return { updatedTopology: nextTopo, trace: res.trace };
  }

  appendLine(dev, 'error', `Comando no reconocido: "${cmd}". Escribe "help" para ver la lista.`);
  return { updatedTopology: nextTopo };
}

/**
 * Ejecuta comandos CLI soportando hooks TypeScript `onCliCommand` en Web Worker
 * y trazas con hooks de paquetes (`ping`, `traceroute`, `curl`) de plugins activos.
 */
export async function executeCliCommandWithPlugins(
  topology: NetworkTopology,
  deviceId: string,
  rawCommand: string,
  activeProfiles: VendorProfile[] = [],
  activeScripts: PluginScriptAsset[] = []
): Promise<CliExecutionResult> {
  const trimmed = rawCommand.trim();
  if (!trimmed) {
    return { updatedTopology: topology };
  }

  const dev = topology.devices.find((d) => d.id === deviceId);
  if (!dev) {
    return { updatedTopology: topology };
  }

  const profile = dev.vendorProfileId
    ? activeProfiles.find((p) => p.id === dev.vendorProfileId)
    : undefined;
  const normalized = normalizeVendorCommand(trimmed, profile);
  const tokens = normalized.split(/\s+/);
  const cmd = tokens[0].toLowerCase();

  // 1. Si hay scripts activos, permitir que onCliCommand intercepte comandos propios o extendidos
  if (
    activeScripts.length > 0 &&
    cmd !== 'clear' &&
    cmd !== 'cls' &&
    cmd !== 'help' &&
    cmd !== '?'
  ) {
    for (const script of activeScripts) {
      const workerRes = await runPluginHookInWorker<PluginCliHookResult>(
        script,
        'onCliCommand',
        {
          device: serializeDeviceForPlugin(dev),
          command: trimmed,
          normalizedCommand: normalized,
          tokens,
        }
      );

      if (!workerRes.ok && workerRes.error) {
        const nextTopo = cloneTopology(topology);
        const targetDev = nextTopo.devices.find((d) => d.id === deviceId)!;
        targetDev.commandLog.push(trimmed);
        appendLine(targetDev, 'command', `${formatCliPrompt(targetDev, activeProfiles)} ${trimmed}`);
        appendLine(targetDev, 'error', `[Plugin ${script.path}] ${workerRes.error}`);
        return { updatedTopology: nextTopo };
      }

      if (workerRes.ok && workerRes.result?.handled) {
        const nextTopo = cloneTopology(topology);
        const targetDev = nextTopo.devices.find((d) => d.id === deviceId)!;
        targetDev.commandLog.push(trimmed);
        appendLine(targetDev, 'command', `${formatCliPrompt(targetDev, activeProfiles)} ${trimmed}`);

        if (workerRes.result.clearTerminal) {
          targetDev.cliHistory = [];
          return { updatedTopology: nextTopo, clearTerminal: true };
        }
        if (workerRes.result.updatedAttributes) {
          targetDev.customAttributes = {
            ...(targetDev.customAttributes || {}),
            ...workerRes.result.updatedAttributes,
          };
        }
        if (workerRes.result.updatedPluginData) {
          targetDev.pluginData = {
            ...(targetDev.pluginData || {}),
            ...workerRes.result.updatedPluginData,
          };
        }
        for (const line of workerRes.result.lines || []) {
          appendLine(targetDev, line.kind || 'output', line.text || '');
        }
        return { updatedTopology: nextTopo };
      }
    }
  }

  // 2. Comandos que generan tráfico de red L2/L3 pasan por hooks de paquetes de los plugins
  if (activeScripts.length > 0 && (cmd === 'ping' || cmd === 'traceroute' || cmd === 'tracert' || cmd === 'curl')) {
    const target = tokens[1];
    if (target) {
      let nextTopo = cloneTopology(topology);
      const targetDev = nextTopo.devices.find((d) => d.id === deviceId)!;
      targetDev.commandLog.push(trimmed);
      appendLine(targetDev, 'command', `${formatCliPrompt(targetDev, activeProfiles)} ${trimmed}`);

      if (cmd === 'curl') {
        const res = await runHttpSimulationWithPlugins(nextTopo, deviceId, target, activeScripts);
        nextTopo = res.updatedTopology;
        const updatedDev = nextTopo.devices.find((d) => d.id === deviceId)!;
        appendLine(updatedDev, res.trace.success ? 'success' : 'error', res.trace.summary);
        return { updatedTopology: nextTopo, trace: res.trace };
      }

      const res = await runPingSimulationWithPlugins(nextTopo, deviceId, target, activeScripts);
      nextTopo = res.updatedTopology;
      const updatedDev = nextTopo.devices.find((d) => d.id === deviceId)!;
      if (cmd === 'traceroute' || cmd === 'tracert') {
        const hops = res.trace.steps
          .filter((s) => s.protocol === 'ICMP' && s.headers.payloadSummary.includes('Request'))
          .map((s, idx) => ` ${idx + 1}  ${s.toDeviceName} (${s.toInterface}) [${s.status}]`);
        appendLine(
          updatedDev,
          res.trace.success ? 'output' : 'error',
          hops.length > 0 ? `Traza hacia ${target}:\n${hops.join('\n')}` : res.trace.summary
        );
      } else {
        appendLine(updatedDev, res.trace.success ? 'success' : 'error', res.trace.summary);
      }
      return { updatedTopology: nextTopo, trace: res.trace };
    }
  }

  // 3. Ejecución síncrona estándar del núcleo
  return executeCliCommand(topology, deviceId, rawCommand, activeProfiles);
}

/**
 * @file builtinPacks.ts
 * @description Complementos base incluidos en NetLab Studio: paletas visuales, perfiles de
 * fabricantes/SO y el plugin modular integrado de Seguridad Perimetral (Firewall, Portal Cautivo & VPN)
 * con script TypeScript sandboxed, nodos extendidos, atributos personalizados y artículos NetPedia.
 */

import { MissionDefinition, ResourcePack, ThemeDefinition } from '../types/network';
import { transpilePluginTs } from '../engine/pluginSandbox';
import { createDevice } from '../engine/deviceFactory';

function buildSecOpsPluginTutorial(): MissionDefinition {
  const pc = createDevice('pc', 170, 230, [], 'PC-Visitante');
  pc.interfaces[0].ip = '192.168.10.10';
  pc.interfaces[0].cidr = 24;
  pc.defaultGateway = '192.168.10.1';
  pc.customAttributes = {
    hasInternet: true,
    captivePortalAuthenticated: false,
  };
  pc.locked = true;

  const fw = createDevice('router', 390, 230, [pc], 'FW-Portal');
  fw.customDeviceTypeId = 'secops-captive-gw';
  fw.vendorLabel = 'Portal Cautivo Gateway';
  fw.vendorColor = '#F59E0B';
  fw.interfaces[0].ip = '192.168.10.1';
  fw.interfaces[0].cidr = 24;
  fw.interfaces[1].ip = '203.0.113.1';
  fw.interfaces[1].cidr = 24;
  fw.customAttributes = {
    firewallMode: 'monitor',
    captivePortalRequired: true,
    vpnActive: false,
  };
  fw.locked = true;

  const srv = createDevice('server', 610, 230, [pc, fw], 'SRV-Web');
  srv.interfaces[0].ip = '203.0.113.20';
  srv.interfaces[0].cidr = 24;
  srv.defaultGateway = '203.0.113.1';
  srv.services = {
    httpEnabled: true,
    httpTitle: 'Portal Corporativo SecOps',
  };
  srv.locked = true;

  return {
    id: 'secops-tutorial-captive',
    order: 1,
    level: 'Principiante',
    isTutorial: true,
    isCustom: true,
    packId: 'pack-secops-firewall',
    title: 'Tutorial Plugin SecOps: Portal Cautivo',
    concept: 'Atributos de Plugin, Bloqueo en Web Worker y Comando portal auth',
    summary:
      'Aprende cómo actúa el plugin de Seguridad Perimetral: observa cómo FW-Portal bloquea el tráfico sin autenticar y libera la conexión usando el comando "portal auth".',
    tutorialSteps: [
      {
        id: 'sec_tut_1',
        title: '1. Selecciona PC-Visitante',
        instruction:
          'Toca PC-Visitante en el lienzo para abrir su consola CLI y atributos personalizados.',
        targetId: 'canvas',
        targetDeviceName: 'PC-Visitante',
        calloutLabel: 'Toca PC-Visitante',
        autoAdvanceOn: { type: 'device_selected', deviceName: 'PC-Visitante' },
      },
      {
        id: 'sec_tut_2',
        title: '2. Comprueba el bloqueo del Portal Cautivo',
        instruction:
          'Ejecuta "ping 203.0.113.20" en la CLI de PC-Visitante y observa cómo el script del plugin bloquea el paquete.',
        targetId: 'inspector-cli-input',
        calloutLabel: 'Ejecuta: ping 203.0.113.20',
        autoAdvanceOn: { type: 'cli_executed', commandContains: 'ping' },
      },
      {
        id: 'sec_tut_3',
        title: '3. Autentica la sesión con portal auth',
        instruction:
          'Ahora ejecuta "portal auth" en la CLI de PC-Visitante para activar captivePortalAuthenticated=true.',
        targetId: 'inspector-cli-input',
        calloutLabel: 'Escribe: portal auth',
        autoAdvanceOn: {
          type: 'attribute_equals',
          deviceName: 'PC-Visitante',
          attributeKey: 'captivePortalAuthenticated',
          expectedValue: true,
        },
      },
      {
        id: 'sec_tut_4',
        title: '4. Verifica conectividad hacia SRV-Web',
        instruction:
          'Vuelve a ejecutar "ping 203.0.113.20" (o usa Ping Rápido) para comprobar que el firewall ya permite el tráfico.',
        targetId: 'inspector-cli-input',
        calloutLabel: 'Repite: ping 203.0.113.20',
        autoAdvanceOn: { type: 'trace_recorded', requireSuccess: true },
      },
      {
        id: 'sec_tut_5',
        title: '5. Completa el Tutorial del Plugin',
        instruction:
          'Pulsa "Verificar Objetivos de Misión" para validar el acceso y el atributo del plugin.',
        targetId: 'verify-button',
        calloutLabel: 'Pulsa aquí para validar',
      },
    ],
    stepsGuide: [
      'Selecciona PC-Visitante y ejecuta "ping 203.0.113.20" para observar el bloqueo CAPTIVE_PORTAL_REQUIRED.',
      'Ejecuta "portal auth" en PC-Visitante (o activa "Sesión Portal Cautivo" en Configuración).',
      'Repite "ping 203.0.113.20" y pulsa Verificar Objetivos de Misión.',
    ],
    hints: [
      'El comando del plugin "portal auth" cambia el atributo captivePortalAuthenticated a true automáticamente.',
      'También puedes revisar el motivo del bloqueo en el Inspector de Paquetes.',
    ],
    recommendedCommands: ['ping 203.0.113.20', 'portal auth', 'curl 203.0.113.20'],
    initialTopology: {
      devices: [pc, fw, srv],
      links: [
        {
          id: 'sectut_l1',
          fromDeviceId: pc.id,
          fromInterface: 'eth0',
          toDeviceId: fw.id,
          toInterface: 'eth0',
          media: 'cat6',
        },
        {
          id: 'sectut_l2',
          fromDeviceId: fw.id,
          fromInterface: 'eth1',
          toDeviceId: srv.id,
          toInterface: 'eth0',
          media: 'cat6',
        },
      ],
    },
    assertions: [
      {
        id: 'sec_a1',
        description: 'PC-Visitante completó autenticación (captivePortalAuthenticated=true)',
        type: 'attribute_check',
        deviceName: 'PC-Visitante',
        attributeKey: 'captivePortalAuthenticated',
        expectedValue: true,
      },
      {
        id: 'sec_a2',
        description: 'PC-Visitante alcanza a SRV-Web tras autenticarse',
        type: 'reachability',
        fromDeviceName: 'PC-Visitante',
        toTarget: 'SRV-Web',
        expected: true,
      },
    ],
  };
}

const SECOPS_PLUGIN_SOURCE_TS = `/**
 * Plugin modular Seguridad Perimetral (Firewall NGFW, Portal Cautivo & VPN)
 * Ejecutado dentro del Web Worker sandboxed de NetLab Studio.
 */

interface PluginDeviceSnapshot {
  id: string;
  name: string;
  type: string;
  customDeviceTypeId?: string;
  customAttributes: Record<string, string | number | boolean>;
  pluginData: Record<string, unknown>;
}

export function onCliCommand(ctx: {
  device: PluginDeviceSnapshot;
  command: string;
  tokens: string[];
}) {
  const { device, tokens } = ctx;
  const cmd = (tokens[0] || '').toLowerCase();
  const sub = (tokens[1] || '').toLowerCase();
  const attrs = device.customAttributes || {};
  const data = device.pluginData || {};
  const blockedIps = Array.isArray(data.blockedIps) ? [...(data.blockedIps as string[])] : [];

  if (cmd === 'fw') {
    if (sub === 'status' || !sub) {
      return {
        handled: true,
        lines: [
          {
            kind: 'info',
            text: [
              'Estado SecOps de ' + device.name + ':',
              '  firewallMode: ' + String(attrs.firewallMode ?? 'enforce'),
              '  hasInternet: ' + String(attrs.hasInternet ?? true),
              '  captivePortalRequired: ' + String(attrs.captivePortalRequired ?? false),
              '  captivePortalAuthenticated: ' + String(attrs.captivePortalAuthenticated ?? false),
              '  vpnActive: ' + String(attrs.vpnActive ?? false) + (attrs.vpnPeerIp ? ' (peer ' + attrs.vpnPeerIp + ')' : ''),
              '  IPs bloqueadas: ' + (blockedIps.length > 0 ? blockedIps.join(', ') : 'ninguna'),
            ].join('\\n'),
          },
        ],
      };
    }

    if (sub === 'block' && tokens[2]) {
      const targetIp = tokens[2].trim();
      if (!blockedIps.includes(targetIp)) blockedIps.push(targetIp);
      return {
        handled: true,
        updatedPluginData: { ...data, blockedIps },
        lines: [
          { kind: 'success', text: 'Regla Firewall añadida: tráfico con IP ' + targetIp + ' será bloqueado.' },
        ],
      };
    }

    if (sub === 'allow' && tokens[2]) {
      const targetIp = tokens[2].trim();
      const nextBlocked = blockedIps.filter((ip) => ip !== targetIp);
      return {
        handled: true,
        updatedPluginData: { ...data, blockedIps: nextBlocked },
        lines: [
          { kind: 'success', text: 'Bloqueo Firewall eliminado para ' + targetIp + '.' },
        ],
      };
    }
  }

  if (cmd === 'portal') {
    if (sub === 'auth' || sub === 'login') {
      return {
        handled: true,
        updatedAttributes: { captivePortalAuthenticated: true },
        lines: [
          { kind: 'success', text: 'Portal Cautivo: sesión autenticada para ' + device.name + ' (captivePortalAuthenticated=true).' },
        ],
      };
    }
    if (sub === 'logout') {
      return {
        handled: true,
        updatedAttributes: { captivePortalAuthenticated: false },
        lines: [
          { kind: 'info', text: 'Portal Cautivo: sesión cerrada en ' + device.name + '.' },
        ],
      };
    }
  }

  if (cmd === 'vpn') {
    if (sub === 'up') {
      const peer = tokens[2] || String(attrs.vpnPeerIp || '203.0.113.10');
      return {
        handled: true,
        updatedAttributes: { vpnActive: true, vpnPeerIp: peer },
        lines: [
          { kind: 'success', text: 'Túnel VPN levantado hacia peer ' + peer + ' (vpnActive=true).' },
        ],
      };
    }
    if (sub === 'down') {
      return {
        handled: true,
        updatedAttributes: { vpnActive: false },
        lines: [
          { kind: 'info', text: 'Túnel VPN desconectado en ' + device.name + '.' },
        ],
      };
    }
  }

  return { handled: false };
}

export function onBeforeTransmit(ctx: {
  sourceDevice: PluginDeviceSnapshot;
  packet: { dstIp: string; protocol: string };
}) {
  const attrs = ctx.sourceDevice.customAttributes || {};
  const dstIp = ctx.packet.dstIp || '';
  const isExternalWan = dstIp.startsWith('203.0.113.') || dstIp.startsWith('8.8.') || dstIp.startsWith('1.1.');

  if (attrs.hasInternet === false && isExternalWan) {
    return {
      action: 'DROP',
      reason: 'INTERNET_DISABLED',
      annotation: 'Salida a Internet denegada en ' + ctx.sourceDevice.name + ' (hasInternet=false).',
    };
  }

  if (attrs.vpnActive === true) {
    return {
      action: 'MUTATE',
      mutatedFlags: {
        vpnEncrypted: true,
        vpnPeer: String(attrs.vpnPeerIp || 'gateway-auto'),
      },
      annotation: 'Tráfico encapsulado en túnel VPN (' + String(attrs.vpnPeerIp || 'auto') + ').',
    };
  }

  return { action: 'ALLOW' };
}

export function onPacketHop(ctx: {
  device: PluginDeviceSnapshot;
  sourceDevice: PluginDeviceSnapshot;
  packet: { srcIp: string; dstIp: string; protocol: string };
}) {
  const { device, sourceDevice, packet } = ctx;
  const attrs = device.customAttributes || {};
  const mode = String(attrs.firewallMode ?? 'enforce');
  const blockedIps = Array.isArray(device.pluginData?.blockedIps)
    ? (device.pluginData.blockedIps as string[])
    : [];

  if (
    mode !== 'disabled' &&
    (blockedIps.includes(packet.srcIp) || blockedIps.includes(packet.dstIp))
  ) {
    if (mode === 'monitor') {
      return {
        action: 'ALERT',
        annotation: 'IDS Monitor en ' + device.name + ': coincidencia de IP bloqueada (' + packet.srcIp + ' -> ' + packet.dstIp + ').',
      };
    }
    return {
      action: 'DROP',
      reason: 'FW_POLICY_DROP',
      annotation: 'Firewall ' + device.name + ' bloqueó el paquete (' + packet.srcIp + ' -> ' + packet.dstIp + ').',
    };
  }

  if (
    attrs.captivePortalRequired === true &&
    sourceDevice.customAttributes?.captivePortalAuthenticated !== true &&
    (packet.protocol === 'HTTP' || packet.protocol === 'ICMP')
  ) {
    return {
      action: 'DROP',
      reason: 'CAPTIVE_PORTAL_REQUIRED',
      annotation: 'Portal Cautivo en ' + device.name + ': ' + sourceDevice.name + ' debe autenticarse ("portal auth").',
    };
  }

  return { action: 'ALLOW' };
}

export function onValidateAssertion(ctx: {
  assertion: { ruleId: string; params?: Record<string, unknown> };
  topology: { devices: PluginDeviceSnapshot[] };
}) {
  const { assertion, topology } = ctx;
  if (assertion.ruleId === 'vpn_tunnel_active') {
    const devName = String(assertion.params?.deviceName || '');
    const target = topology.devices.find((d) => d.name.toLowerCase() === devName.toLowerCase());
    const ok = Boolean(target && target.customAttributes?.vpnActive === true);
    return {
      handled: true,
      passed: ok,
      detail: ok
        ? 'Túnel VPN activo en ' + (target?.name || devName)
        : 'Activa vpnActive=true o ejecuta "vpn up <peerIp>" en ' + devName,
    };
  }
  return { handled: false, passed: false };
}
`;

const SECOPS_TRANSPILED = transpilePluginTs(SECOPS_PLUGIN_SOURCE_TS, 'scripts/secops_firewall.ts');

export const BUILTIN_SECOPS_PLUGIN_PACK: ResourcePack = {
  id: 'pack-secops-firewall',
  name: 'Seguridad Perimetral: Firewall, Portal Cautivo & VPN',
  version: '1.1.0',
  author: 'NetLab SecOps',
  description:
    'Plugin modular con script TypeScript en sandbox: agrega Firewall NGFW, Gateway de Portal Cautivo, atributos (hasInternet, vpnActive, captivePortalAuthenticated) y comandos fw / portal / vpn.',
  enabled: true,
  isBuiltin: true,
  sourceFormat: 'zip',
  manifestFiles: ['manifest.json', 'scripts/secops_firewall.ts', 'docs/seguridad-perimetral.md'],
  profiles: [],
  customDeviceTypes: [
    {
      id: 'secops-firewall',
      packId: 'pack-secops-firewall',
      name: 'Firewall NGFW L3',
      categoryLabel: 'Firewall',
      baseType: 'router',
      accentColor: '#F43F5E',
      defaultTtl: 64,
      interfacePrefix: 'eth',
      interfaceCount: 3,
      notes: 'Inspección L3, bloqueo de IPs (fw block) y control de Portal Cautivo.',
      defaultAttributes: {
        firewallMode: 'enforce',
        captivePortalRequired: false,
        vpnActive: false,
        vpnPeerIp: '',
      },
    },
    {
      id: 'secops-captive-gw',
      packId: 'pack-secops-firewall',
      name: 'Portal Cautivo Gateway',
      categoryLabel: 'Portal',
      baseType: 'router',
      accentColor: '#F59E0B',
      defaultTtl: 64,
      interfacePrefix: 'eth',
      interfaceCount: 2,
      notes: 'Exige autenticación captivePortalAuthenticated=true en los clientes.',
      defaultAttributes: {
        firewallMode: 'monitor',
        captivePortalRequired: true,
        vpnActive: false,
      },
    },
  ],
  attributeSchemas: [
    {
      key: 'hasInternet',
      label: 'Acceso a Internet (WAN)',
      target: 'device',
      valueType: 'boolean',
      defaultValue: true,
      description: 'Si es false, bloquea tráfico saliente hacia redes públicas WAN (203.0.113.x).',
      appliesToTypes: ['pc', 'server', 'router'],
    },
    {
      key: 'captivePortalRequired',
      label: 'Exigir Portal Cautivo',
      target: 'device',
      valueType: 'boolean',
      defaultValue: false,
      description: 'Bloquea clientes sin captivePortalAuthenticated=true al cruzar este nodo.',
      appliesToTypes: ['router'],
    },
    {
      key: 'captivePortalAuthenticated',
      label: 'Sesión Portal Cautivo',
      target: 'device',
      valueType: 'boolean',
      defaultValue: false,
      description: 'Indica si la estación completó el login del Portal Cautivo.',
      appliesToTypes: ['pc', 'server'],
    },
    {
      key: 'vpnActive',
      label: 'Túnel VPN Activo',
      target: 'device',
      valueType: 'boolean',
      defaultValue: false,
      description: 'Marca paquetes salientes con cabecera vpnEncrypted=true.',
      appliesToTypes: ['pc', 'router', 'server'],
    },
    {
      key: 'vpnPeerIp',
      label: 'IP del Peer VPN',
      target: 'device',
      valueType: 'string',
      defaultValue: '',
      description: 'Dirección IPv4 del extremo remoto del túnel VPN.',
      appliesToTypes: ['pc', 'router', 'server'],
    },
    {
      key: 'firewallMode',
      label: 'Modo Firewall',
      target: 'device',
      valueType: 'select',
      options: ['enforce', 'monitor', 'disabled'],
      defaultValue: 'enforce',
      description: 'enforce bloquea, monitor solo alerta y disabled omite inspección.',
      appliesToTypes: ['router'],
    },
  ],
  scripts: [
    {
      id: 'scr-secops-fw',
      packId: 'pack-secops-firewall',
      path: 'scripts/secops_firewall.ts',
      language: 'ts',
      sourceTs: SECOPS_PLUGIN_SOURCE_TS,
      compiledJs: SECOPS_TRANSPILED.code || '',
      enabled: true,
    },
  ],
  netpediaTopics: [
    {
      id: 'np-secops-firewall',
      packId: 'pack-secops-firewall',
      title: 'Firewall NGFW, Portal Cautivo y Túneles VPN',
      category: 'Seguridad Perimetral',
      level: 'Intermedio',
      summary:
        'Aplica políticas de filtrado por IP, control de acceso mediante Portal Cautivo, restricción de salida a Internet por atributo y encapsulación VPN.',
      howItWorks: [
        'Cada dispositivo posee atributos personalizados editables desde el inspector o la terminal CLI (set attr / portal auth / vpn up).',
        'Cuando un paquete atraviesa un nodo Firewall NGFW o Portal Cautivo Gateway, el sandbox Web Worker evalúa en tiempo real si el tráfico debe permitirse, alertarse, marcarse como cifrado o descartarse.',
      ],
      keyTakeaways: [
        'Usa hasInternet=false en una PC para simular corte de salida WAN sin apagar su interfaz LAN.',
        'Activa captivePortalRequired=true en el gateway y prueba ping o curl antes y después de ejecutar "portal auth" en el cliente.',
        'En un Firewall NGFW puedes bloquear IPs con "fw block <ip>" o cambiar firewallMode a "monitor" para auditoría pasiva.',
      ],
      cliTips: [
        { command: 'fw status', note: 'Muestra atributos de seguridad y lista de IPs bloqueadas.' },
        { command: 'fw block 192.168.10.20', note: 'Descarta tráfico proveniente o dirigido a esa IP en el Firewall.' },
        { command: 'portal auth', note: 'Autentica la estación en el Portal Cautivo (captivePortalAuthenticated=true).' },
        { command: 'vpn up 203.0.113.10', note: 'Activa túnel VPN y marca paquetes con cabecera vpnEncrypted.' },
      ],
    },
  ],
  missions: [buildSecOpsPluginTutorial()],
  aiPromptContext: [
    'Plugin activo: Seguridad Perimetral (Firewall, Portal Cautivo & VPN).',
    'Comandos CLI adicionales: "fw status", "fw block <ip>", "fw allow <ip>", "portal auth", "portal logout", "vpn up <peerIp>", "vpn down".',
    'Atributos disponibles en dispositivos: hasInternet (boolean), captivePortalRequired (boolean), captivePortalAuthenticated (boolean), vpnActive (boolean), vpnPeerIp (string), firewallMode ("enforce"|"monitor"|"disabled").',
  ].join('\n'),
};

export const DEFAULT_THEME: ThemeDefinition = {
  id: 'theme-noc-classic',
  packId: 'pack-themes-noc',
  name: 'NOC Cobalto (Original)',
  description: 'Tema técnico oscuro de precisión estilo centro de operaciones de red.',
  colors: {
    canvas: '#0B1120',
    surface: '#111827',
    elevated: '#1E293B',
    titlebar: '#0F172A',
    border: '#263349',
    accent: '#38BDF8',
    accentHover: '#7DD3FC',
    accentText: '#020617',
    gridLine: '#38BDF8',
    sceneBg: '#070B14',
    sceneFloor: '#090F1D',
    chassis: '#1E293B',
  },
};

export const BUILTIN_RESOURCE_PACKS: ResourcePack[] = [
  {
    id: 'pack-themes-noc',
    name: 'Pack de Temas: NOC & Terminal Clásica',
    version: '1.0.0',
    author: 'NetLab Core',
    description:
      'Incluye temas de consola técnica y centros de monitoreo: NOC Cobalto, Terminal Fósforo Verde, Consola Ámbar Industrial y SecOps Carmesí.',
    enabled: true,
    isBuiltin: true,
    profiles: [],
    themes: [
      DEFAULT_THEME,
      {
        id: 'theme-crt-emerald',
        packId: 'pack-themes-noc',
        name: 'Terminal Fósforo Verde',
        description: 'Estética clásica de terminal UNIX verde sobre negro profundo.',
        colors: {
          canvas: '#05100A',
          surface: '#0A1911',
          elevated: '#11291D',
          titlebar: '#07140D',
          border: '#1B3E2B',
          accent: '#10B981',
          accentHover: '#34D399',
          accentText: '#02120B',
          gridLine: '#10B981',
          sceneBg: '#030A06',
          sceneFloor: '#06120B',
          chassis: '#11261B',
        },
      },
      {
        id: 'theme-amber-lab',
        packId: 'pack-themes-noc',
        name: 'Consola Ámbar Industrial',
        description: 'Instrumentación industrial cálida de alto contraste ámbar sobre grafito.',
        colors: {
          canvas: '#120D06',
          surface: '#1C140A',
          elevated: '#2B1F10',
          titlebar: '#171008',
          border: '#423018',
          accent: '#F59E0B',
          accentHover: '#FBBF24',
          accentText: '#1A0F02',
          gridLine: '#F59E0B',
          sceneBg: '#0B0804',
          sceneFloor: '#120D06',
          chassis: '#2A2013',
        },
      },
      {
        id: 'theme-secops-crimson',
        packId: 'pack-themes-noc',
        name: 'SecOps Carmesí (Red Team)',
        description: 'Entorno oscuro de ciberseguridad con acentos carmesí y malla roja.',
        colors: {
          canvas: '#13090E',
          surface: '#1D0F16',
          elevated: '#2E1823',
          titlebar: '#170B11',
          border: '#452334',
          accent: '#FB7185',
          accentHover: '#FDA4AF',
          accentText: '#1A050B',
          gridLine: '#F43F5E',
          sceneBg: '#0B0508',
          sceneFloor: '#14090F',
          chassis: '#2A1822',
        },
      },
    ],
  },
  {
    id: 'pack-themes-studio',
    name: 'Pack de Temas: Data Center & Monocromo',
    version: '1.0.0',
    author: 'NetLab Core',
    description:
      'Paletas arquitectónicas para sesiones prolongadas: Data Center Índigo, Ártico Glacial y Grafito Monocromo.',
    enabled: true,
    isBuiltin: true,
    profiles: [],
    themes: [
      {
        id: 'theme-indigo-dc',
        packId: 'pack-themes-studio',
        name: 'Data Center Índigo',
        description: 'Azul violeta profundo inspirado en salas de servidores de alta densidad.',
        colors: {
          canvas: '#0A0D1C',
          surface: '#12172E',
          elevated: '#1D2445',
          titlebar: '#0E1226',
          border: '#2B3561',
          accent: '#818CF8',
          accentHover: '#A5B4FC',
          accentText: '#090B1A',
          gridLine: '#818CF8',
          sceneBg: '#060812',
          sceneFloor: '#0B0E20',
          chassis: '#1D2440',
        },
      },
      {
        id: 'theme-arctic-cyan',
        packId: 'pack-themes-studio',
        name: 'Ártico Nocturno (Cian)',
        description: 'Superficie gris azulada fría con trazos cian de alta claridad.',
        colors: {
          canvas: '#071318',
          surface: '#0D1E26',
          elevated: '#152E3A',
          titlebar: '#0A181F',
          border: '#1F4354',
          accent: '#22D3EE',
          accentHover: '#67E8F9',
          accentText: '#041418',
          gridLine: '#06B6D4',
          sceneBg: '#040B0E',
          sceneFloor: '#08151B',
          chassis: '#162D38',
        },
      },
      {
        id: 'theme-graphite-mono',
        packId: 'pack-themes-studio',
        name: 'Grafito Monocromo',
        description: 'Estética minimalista neutra en escala de grises técnicos y acento platino.',
        colors: {
          canvas: '#0D0F12',
          surface: '#15181E',
          elevated: '#212630',
          titlebar: '#111419',
          border: '#303644',
          accent: '#E2E8F0',
          accentHover: '#F8FAFC',
          accentText: '#090B0E',
          gridLine: '#94A3B8',
          sceneBg: '#08090B',
          sceneFloor: '#0F1216',
          chassis: '#22262E',
        },
      },
    ],
  },
  {
    id: 'pack-vendors-core',
    name: 'Pack Fabricantes y SO (MikroTik, Cisco, Windows, Linux)',
    version: '1.0.0',
    author: 'NetLab Core',
    description:
      'Añade variantes de equipos con sintaxis de terminal, TTL por defecto y acabados visuales propios de MikroTik RouterOS, Cisco IOS, Windows 11 y Linux.',
    enabled: true,
    isBuiltin: true,
    profiles: [
      {
        id: 'prof-mikrotik-rb',
        packId: 'pack-vendors-core',
        name: 'MikroTik RouterOS (hEX)',
        brand: 'MikroTik',
        deviceType: 'router',
        accentColor: '#E11D48',
        promptTemplate: '[admin@{name}] >',
        defaultTtl: 64,
        interfacePrefix: 'ether',
        welcomeBanner:
          'MikroTik RouterOS v7 (Simulación). Soporta /ip address print, /ip route print, /tool ping y comandos estándar.',
        notes: 'TTL=64 · Interfaces ether1..ether3 · Prefijo "/" estilo RouterOS.',
        commandAliases: {
          '/ip address print': 'ip addr',
          '/ip route print': 'route -n',
          '/ip arp print': 'arp -a',
          '/interface print': 'ip addr',
          '/ip firewall nat print': 'show nat',
        },
      },
      {
        id: 'prof-cisco-ios',
        packId: 'pack-vendors-core',
        name: 'Cisco IOS Router (ISR)',
        brand: 'Cisco',
        deviceType: 'router',
        accentColor: '#0284C7',
        promptTemplate: '{name}#',
        defaultTtl: 255,
        interfacePrefix: 'gi0/',
        welcomeBanner:
          'Cisco IOS Software (Simulación). Soporta show ip interface brief, show ip route, show arp.',
        notes: 'TTL=255 · Puertos GigabitEthernet gi0/x · Sintaxis IOS.',
        commandAliases: {
          'show ip interface brief': 'ip addr',
          'show ip route': 'route -n',
          'show arp': 'arp -a',
          'show running-config': 'ip addr',
        },
      },
      {
        id: 'prof-cisco-catalyst',
        packId: 'pack-vendors-core',
        name: 'Cisco Catalyst Switch L2',
        brand: 'Cisco',
        deviceType: 'switch',
        accentColor: '#0EA5E9',
        promptTemplate: '{name}#',
        defaultTtl: 255,
        interfacePrefix: 'gi0/',
        welcomeBanner:
          'Cisco Catalyst L2 Switch. Usa show vlan, show mac address-table, vlan access/trunk.',
        notes: 'Switch Catalyst 802.1Q · Comandos show vlan y show mac address-table.',
        commandAliases: {
          'show mac address-table': 'show mac-address-table',
          'show vlan brief': 'show vlan',
          'show interfaces status': 'ip addr',
        },
      },
      {
        id: 'prof-mikrotik-crs',
        packId: 'pack-vendors-core',
        name: 'MikroTik CRS Switch',
        brand: 'MikroTik',
        deviceType: 'switch',
        accentColor: '#F43F5E',
        promptTemplate: '[admin@{name}] >',
        defaultTtl: 64,
        interfacePrefix: 'ether',
        welcomeBanner:
          'MikroTik Cloud Router Switch (SwOS/ROS). Soporta /interface bridge host print y vlan access/trunk.',
        notes: 'Puertos ether1..ether6 · Tabla bridge host.',
        commandAliases: {
          '/interface bridge host print': 'show mac-address-table',
          '/interface bridge vlan print': 'show vlan',
        },
      },
      {
        id: 'prof-windows-11',
        packId: 'pack-vendors-core',
        name: 'Windows 11 Workstation',
        brand: 'Microsoft',
        deviceType: 'pc',
        accentColor: '#38BDF8',
        promptTemplate: 'PS C:\\Users\\Admin\\{name}>',
        defaultTtl: 128,
        welcomeBanner:
          'Microsoft Windows [Simulación PowerShell]. TTL por defecto=128. Soporta ipconfig, tracert, route print y arp -a.',
        notes: 'TTL inicial 128 · Comandos ipconfig, tracert, route print.',
        commandAliases: {
          ipconfig: 'ip addr',
          'ipconfig /all': 'ip addr',
          'ipconfig /renew': 'dhclient',
          'route print': 'route -n',
        },
      },
      {
        id: 'prof-linux-debian',
        packId: 'pack-vendors-core',
        name: 'Linux Debian / Ubuntu',
        brand: 'Linux',
        deviceType: 'pc',
        accentColor: '#F59E0B',
        promptTemplate: 'netadmin@{name}:~$',
        defaultTtl: 64,
        welcomeBanner:
          'Debian GNU/Linux (iproute2). TTL por defecto=64. Soporta ip a, ip route, dhclient, ping y curl.',
        notes: 'TTL inicial 64 · Herramientas iproute2 (ip a, ip route, curl).',
        commandAliases: {
          'ip a': 'ip addr',
          'ip route': 'route -n',
          'ip neigh': 'arp -a',
        },
      },
      {
        id: 'prof-linux-server',
        packId: 'pack-vendors-core',
        name: 'Ubuntu Server LTS',
        brand: 'Linux',
        deviceType: 'server',
        accentColor: '#818CF8',
        promptTemplate: 'root@{name}:/srv#',
        defaultTtl: 64,
        welcomeBanner:
          'Ubuntu Server LTS (Servicios HTTP / DHCP / DNS). TTL=64.',
        notes: 'Servidor Linux TTL=64 · Ideal para servicios web, DHCP y DNS.',
        commandAliases: {
          'ip a': 'ip addr',
          'ip route': 'route -n',
          'ip neigh': 'arp -a',
        },
      },
      {
        id: 'prof-windows-server',
        packId: 'pack-vendors-core',
        name: 'Windows Server 2022',
        brand: 'Microsoft',
        deviceType: 'server',
        accentColor: '#06B6D4',
        promptTemplate: 'PS C:\\Windows\\System32\\{name}>',
        defaultTtl: 128,
        welcomeBanner:
          'Windows Server 2022 (IIS / DHCP / DNS). TTL=128. Usa ipconfig o comandos estándar.',
        notes: 'TTL inicial 128 · Roles Web, DHCP y DNS.',
        commandAliases: {
          ipconfig: 'ip addr',
          'route print': 'route -n',
        },
      },
    ],
  },
  BUILTIN_SECOPS_PLUGIN_PACK,
];

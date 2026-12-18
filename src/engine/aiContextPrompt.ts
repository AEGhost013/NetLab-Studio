/**
 * @file aiContextPrompt.ts
 * @description Prompts maestros auto-contenidos para proporcionar a cualquier asistente de IA
 * el contexto completo de NetLab Studio: arquitectura del motor L1/L2/L3, sintaxis CLI exacta,
 * alias por fabricante, costos BOM y esquemas JSON oficiales (Misiones, Packs de Niveles,
 * Desafíos y Complementos/Temas).
 */

import { LabMode, NetworkTopology, ResourcePack } from '../types/network';
import { BOM_DEVICE_COSTS, BOM_LINK_COSTS } from './ipUtils';
import { analyzeVlanTopology } from './vlanAnalyzer';
import { CHALLENGE_GENERATOR_PROMPT } from './challengeSchema';
import { getActivePluginAiContextBlocks } from './pluginRegistry';
import {
  LEVEL_PACK_GENERATOR_PROMPT,
  MISSION_GENERATOR_PROMPT,
  PLUGIN_ZIP_GENERATOR_PROMPT,
  RESOURCE_PACK_GENERATOR_PROMPT,
  THEME_PACK_GENERATOR_PROMPT,
} from './packSchema';

const SECTION_MOTOR_Y_SINTAXIS = `======================================================================
1. QUÉ ES NETLAB STUDIO Y REGLAS DEL MOTOR DE SIMULACIÓN (L1 / L2 / L3)
======================================================================
NetLab Studio es un simulador interactivo de redes determinista con vista 3D/2D, consola CLI por dispositivo, Vista de Conexión VLAN (802.1Q) e Inspector de Paquetes paso a paso.
Además cuenta con un Core Modular extensible mediante Plugins .ZIP (scripts TypeScript ejecutados en Web Worker aislado) y Atributos Personalizados por dispositivo.

Tipos de dispositivos base ("type"):
- "pc"     : Estación cliente L3 (1 interfaz eth0, defaultGateway, dnsServer, TTL 64 o 128 en Windows).
- "switch" : Switch L2 con puertos configurables en modo "access" (accessVlan / PVID) o "trunk" (allowedVlans), aprendizaje dinámico de tabla MAC por (mac, vlanId) e inundación (flooding) dentro de la misma VLAN.
- "router" : Enrutador L3 multi-interfaz (eth0, eth1, eth2...) con soporte para subinterfaces 802.1Q (Router-on-a-Stick: eth0.10), enrutamiento estático Longest Prefix Match (LPM), SNAT/Masquerade y DNAT.
- "server" : Servidor de servicios L3 (HTTP / DNS / DHCP).
- "wan"    : Nube / proveedor externo L3 para simular Internet y pruebas de NAT.
- Nodos extendidos de Plugins ("customDeviceTypeId"): Los complementos pueden registrar nodos especializados (ej. Firewall NGFW L3, Portal Cautivo Gateway, IDS) basados en un tipo core pero con atributos y lógica TypeScript propia.

Reglas clave del motor de paquetes:
1. Capa 1 (L1): Ambos extremos de un enlace ("cat6" o "fiber") deben tener "adminUp: true". Si una interfaz está DOWN ("ifdown"), el paquete se descarta inmediatamente.
2. Capa 2 (L2 / IEEE 802.1Q):
   - Puertos Access solo aceptan/envían tráfico de su "accessVlan" (ej. VLAN 10).
   - Puertos Trunk transportan múltiples VLANs declaradas en "allowedVlans" (ej. 10,20).
   - Para tráfico Inter-VLAN (Router-on-a-Stick): conecta el Switch (puerto Trunk permitiendo ej. 10,20) al Router y crea subinterfaces en el Router ("subif eth0.10 192.168.10.1/24", "subif eth0.20 192.168.20.1/24").
   - El Switch aprende direcciones MAC asociadas a la pareja (MAC, vlanId) y nunca reenvía broadcasts entre VLANs distintas.
3. Capa 3 (L3 / Routing / NAT / Servicios):
   - Longest Prefix Match (LPM): primero revisa subredes directamente conectadas (incluyendo subinterfaces UP), luego rutas estáticas ("route add <red/cidr> <nextHop>") y por último "defaultGateway".
   - ARP: antes de enviar ICMP/HTTP, si la MAC del siguiente salto no está en "arpTable", el motor genera y registra primero una traza ARP Request/Reply dentro de la misma subred/VLAN.
   - NAT: "nat snat <sourceCidr> <outIface>" traduce IPs privadas salientes a la IP de la interfaz pública; "nat dnat <publicIp> <internalIp> [outIface]" redirige tráfico entrante hacia un servidor interno.
   - DHCP / DNS / HTTP: los clientes ejecutan "dhclient [iface]" para recibir IP/máscara/gateway/DNS desde un servidor DHCP activo; "curl <ip|dominio>" resuelve DNS (si se usó hostname) y verifica "httpEnabled".
4. Capa de Plugins / Seguridad / Atributos ("customAttributes"):
   - Cada nodo posee un diccionario "customAttributes" (boolean | number | string) editable en el inspector visual o vía CLI ("set attr <clave> <valor>").
   - Durante la simulación, el motor ejecuta hooks TypeScript en un Web Worker sandboxed: "onBeforeTransmit", "onPacketHop" y "onAfterDeliver", pudiendo bloquear paquetes (DROP), generar alertas IDS (ALERT) o mutar flags (ej. "vpnTunnel=encrypted").

Costos Oficiales BOM (para Modo Desafío):
- PC: $${BOM_DEVICE_COSTS.pc} | Switch L2: $${BOM_DEVICE_COSTS.switch} | Router L3: $${BOM_DEVICE_COSTS.router} | Servidor: $${BOM_DEVICE_COSTS.server} | Red WAN: $${BOM_DEVICE_COSTS.wan}
- Cable Cat6: $${BOM_LINK_COSTS.cat6} | Enlace Fibra: $${BOM_LINK_COSTS.fiber}

======================================================================
2. SINTAXIS COMPLETA DE COMANDOS CLI EN NETLAB STUDIO
======================================================================
Todos los dispositivos comparten esta sintaxis estándar (sensible al orden de parámetros, sin abreviaturas arbitrarias fuera de las listadas):

[Inspección y Diagnóstico]
- ip addr  (alias: ip a, ipconfig, ifconfig) -> Lista interfaces, MACs, IPs, modo Switch y subinterfaces.
- ping <ip | dominio>                       -> Ejecuta ARP/DNS si hace falta y traza paquetes ICMP.
- traceroute <ip | dominio> (alias: tracert)-> Muestra los saltos L3 atravesados.
- curl <ip | dominio>                       -> Petición HTTP GET hacia servidor web.
- arp -a                                    -> Muestra la tabla caché ARP del equipo.
- route -n  (alias: route show, route print)-> Muestra rutas estáticas configuradas.
- show mac-address-table (alias: show mac)  -> Muestra tabla MAC aprendida por VLAN y puerto (Switch).
- show vlan                                 -> Muestra modo (access/trunk) y VLANs por puerto (Switch).
- show nat                                  -> Muestra reglas SNAT/DNAT y traducciones activas (Router).
- show routes | show ip                     -> Lista rutas estáticas del router.
- show attrs                                -> Muestra atributos personalizados ("customAttributes") y estado de plugins del nodo.
- help | clear | cls                        -> Muestra ayuda rápida o limpia la terminal.

[Configuración L1 / L2 / L3, Servicios y Atributos]
- set ip <iface> <ip/cidr>                  -> Asigna IPv4 y máscara (ej: set ip eth0 192.168.10.10/24). También admite subinterfaces (ej: set ip eth0.10 192.168.10.1/24).
- set gw <ipv4>                             -> Establece el gateway predeterminado (ej: set gw 192.168.10.1).
- set dns <ipv4>                            -> Establece la IP del servidor DNS del equipo.
- set attr <clave> <valor>                  -> Crea o modifica un atributo personalizado tipado (ej: set attr hasInternet true, set attr vpnPeerIp 203.0.113.1).
- del attr <clave>                          -> Elimina un atributo personalizado del equipo.
- ifup <iface>                              -> Habilita administrativamente una interfaz.
- ifdown <iface>                            -> Deshabilita administrativamente una interfaz.
- subif <iface.vlan> <ip/cidr>              -> Crea o actualiza subinterfaz 802.1Q en Router (ej: subif eth0.10 192.168.10.1/24).
- vlan access <puerto> <vlanId>             -> Configura puerto Switch en modo Access (ej: vlan access eth0 10).
- vlan trunk <puerto> <v1,v2,...>           -> Configura puerto Switch en modo Trunk 802.1Q (ej: vlan trunk eth2 10,20).
- route add <red/cidr> <nextHopIP>          -> Añade ruta estática en Router (ej: route add 10.0.2.0/24 172.16.0.2).
- nat snat <sourceCidr> <outIface>          -> Activa SNAT/Masquerade (ej: nat snat 192.168.10.0/24 eth1).
- nat dnat <pubIp> <intIp> [outIface]       -> Activa DNAT / Port Forwarding (ej: nat dnat 203.0.113.10 192.168.1.50 eth1).
- dhclient [iface]                          -> Solicita IP automática por DHCP (por defecto eth0).
- dns add <hostname> <ipv4>                 -> Crea registro DNS tipo A y habilita DNS en el equipo (ej: dns add web.local 192.168.1.50).

[Alias de Fabricantes y Comandos de Plugins]
- MikroTik RouterOS: "/tool ping <ip>", "/ip address add address=<ip/cidr> interface=<iface>", "/ip route add dst-address=<red/cidr> gateway=<gw>".
- Windows / Linux / Cisco: "ipconfig", "ip a", "route print", "ip route", "tracert <ip>", además de los alias definidos en "commandAliases" del perfil activo.
- Plugins activos pueden interceptar cualquier comando CLI personalizado vía "onCliCommand" (ej. "fw status", "fw block <ip>", "portal auth", "vpn up <ip>").`;

const SECTION_ESQUEMAS_JSON = `======================================================================
3. ESQUEMAS JSON Y PLUGINS .ZIP OFICIALES DE NETLAB STUDIO
======================================================================
Tipos válidos de "ValidationAssertion" para Misiones, Packs de Niveles y Desafíos:
- { "description": "...", "type": "min_devices", "deviceType": "pc|switch|router|server|wan", "count": 2 }
- { "description": "...", "type": "link_exists", "minLinks": 2 }
- { "description": "...", "type": "reachability", "fromDeviceName": "PC-1", "toTarget": "PC-2", "protocol": "ICMP" | "HTTP", "expected": true }
- { "description": "...", "type": "vlan_configured", "vlanId": 10, "minPorts": 2 }
- { "description": "...", "type": "dhcp_leased", "deviceName": "PC-1" }
- { "description": "...", "type": "nat_active", "routerName": "R1" }
- { "description": "...", "type": "attribute_check", "deviceName": "PC-1", "attributeKey": "hasInternet", "expectedValue": true }
- { "description": "...", "type": "plugin_assertion", "ruleId": "secops-vpn-active", "params": { "deviceName": "FW-1" } }
- { "description": "...", "type": "budget_limit", "maxBudget": 1200 }  (solo Desafíos)

Nota crítica de integridad:
Los campos "fromDevice" / "toDevice" en "links" y "fromDeviceName" / "toTarget" / "deviceName" / "routerName" en "assertions" deben coincidir exactamente con el "name" de cada dispositivo en "devices" (o con una IP/hostname válido en "toTarget").

--- A) MISIÓN INDIVIDUAL (MissionDefinition JSON) ---
${MISSION_GENERATOR_PROMPT}

--- B) PACK DE NIVELES / CAMPAÑA (LevelPack JSON) ---
${LEVEL_PACK_GENERATOR_PROMPT}

--- C) DESAFÍO CON PRESUPUESTO BOM (ChallengeDefinition JSON) ---
${CHALLENGE_GENERATOR_PROMPT}

--- D) COMPLEMENTO / RESOURCE PACK (ResourcePack JSON) ---
${RESOURCE_PACK_GENERATOR_PROMPT}

--- E) PACK DE TEMAS VISUALES (ThemePack JSON) ---
${THEME_PACK_GENERATOR_PROMPT}

--- F) PLUGIN MODULAR .ZIP CON SCRIPTS TYPESCRIPT ---
${PLUGIN_ZIP_GENERATOR_PROMPT}`;

/** Formatea la sección dinámica de plugins activos instalada actualmente por el usuario */
function buildActivePluginsPromptSection(activePacks: ResourcePack[] = []): string {
  const blocks = getActivePluginAiContextBlocks(activePacks);
  if (blocks.length === 0) return '';

  const formatted = blocks
    .map(
      (b) => `### Plugin Activo: ${b.packName} (v${b.version})
${b.contextText}`
    )
    .join('\n\n');

  return `======================================================================
EXTENSIÓN ACTIVA DE PLUGINS INSTALADOS EN ESTE LABORATORIO
======================================================================
Los siguientes plugins y extensiones están habilitados en este momento y añaden nuevos nodos, atributos, comandos CLI y reglas de paquete:

${formatted}`;
}

/** Construye el prompt maestro completo incluyendo los plugins activos */
export function buildAiFullContextPrompt(activePacks: ResourcePack[] = []): string {
  const pluginsSection = buildActivePluginsPromptSection(activePacks);
  return `Eres un asistente experto en ingeniería de redes y en el simulador NetLab Studio.
Usa exclusivamente la especificación oficial siguiente para responder preguntas, diagnosticar topologías, sugerir comandos CLI exactos o generar archivos JSON / Plugins .ZIP listos para importar en NetLab Studio.

${SECTION_MOTOR_Y_SINTAXIS}${pluginsSection ? `\n\n${pluginsSection}` : ''}

${SECTION_ESQUEMAS_JSON}

======================================================================
4. INSTRUCCIONES DE RESPUESTA PARA LA IA
======================================================================
1. Si te pido ayuda para configurar o depurar una topología dentro del simulador, responde usando únicamente los comandos CLI exactos de la Sección 2 (y los comandos de los plugins activos si aplica) y respeta las reglas L1/L2/L3 de la Sección 1.
2. Si te pido crear una Misión, un Pack de Niveles, un Desafío, un Complemento de marca/SO o un Pack de Temas, devuelve ÚNICAMENTE el JSON válido conforme al esquema correspondiente de la Sección 3.
3. Si te pido crear un Plugin .ZIP modular en TypeScript, genera todos los archivos necesarios (manifest.json, scripts/main.ts, docs/guia.md y prompts/ai-context.txt) respetando la Sección 3F.
4. Confirma que entendiste todo el contexto de NetLab Studio y queda listo para recibir mi caso de red o petición.`;
}

/** Construye el prompt enfocado en sintaxis CLI, motor L1/L2/L3 y plugins activos */
export function buildAiCliSyntaxPrompt(activePacks: ResourcePack[] = []): string {
  const pluginsSection = buildActivePluginsPromptSection(activePacks);
  return `Eres un asistente experto en el simulador NetLab Studio. Usa exclusivamente las reglas del motor L1/L2/L3, atributos personalizados y la sintaxis CLI exacta descrita abajo para ayudarme a configurar redes, VLANs, routing, NAT, DHCP, DNS, firewalls o depurar fallos dentro del simulador.

${SECTION_MOTOR_Y_SINTAXIS}${pluginsSection ? `\n\n${pluginsSection}` : ''}`;
}

/** Construye el prompt enfocado en esquemas JSON y Plugins .ZIP TypeScript */
export function buildAiJsonSchemasPrompt(activePacks: ResourcePack[] = []): string {
  const pluginsSection = buildActivePluginsPromptSection(activePacks);
  return `Eres un generador estricto de contenido JSON y Plugins .ZIP (TypeScript) para NetLab Studio. Devuelve código válido sin errores de sintaxis respetando los tipos de dispositivos ("pc", "switch", "router", "server", "wan"), enlaces ("cat6", "fiber"), atributos y aserciones oficiales.

${SECTION_ESQUEMAS_JSON}${pluginsSection ? `\n\n${pluginsSection}` : ''}`;
}

/** Prompt maestro estático por defecto (sin plugins adicionales) */
export const AI_FULL_CONTEXT_PROMPT = buildAiFullContextPrompt();

/** Prompt estático de sintaxis CLI por defecto */
export const AI_CLI_SYNTAX_PROMPT = buildAiCliSyntaxPrompt();

/** Prompt estático de esquemas JSON y plugins .ZIP por defecto */
export const AI_JSON_SCHEMAS_PROMPT = buildAiJsonSchemasPrompt();

export type PluginMissionPromptKind = 'levelpack' | 'mission' | 'challenge';

/**
 * Construye un prompt especializado para pedir a una IA mapas de misiones (Pack de Niveles),
 * misiones individuales o retos BOM aprovechando todas las capacidades del plugin seleccionado
 * (nodos extendidos, atributos personalizados, perfiles de fabricante, comandos CLI y validadores).
 */
export function buildPluginMissionMapPrompt(
  pack: ResourcePack,
  kind: PluginMissionPromptKind = 'levelpack'
): string {
  const nodesText =
    (pack.customDeviceTypes || []).length > 0
      ? (pack.customDeviceTypes || [])
          .map(
            (dt) =>
              `- id: "${dt.id}" | Nombre: "${dt.name}" | baseType: "${dt.baseType}" | defaultAttributes: ${JSON.stringify(
                dt.defaultAttributes || {}
              )}${dt.notes ? ` | Notas: ${dt.notes}` : ''}`
          )
          .join('\n')
      : '- (Este plugin no define nodos extendidos; usa los tipos base "pc", "switch", "router", "server", "wan".)';

  const attrsText =
    (pack.attributeSchemas || []).length > 0
      ? (pack.attributeSchemas || [])
          .map(
            (a) =>
              `- clave: "${a.key}" (${a.valueType}${
                a.options ? ` [${a.options.join(' | ')}]` : ''
              }) | target: ${a.target} | default: ${JSON.stringify(a.defaultValue)}${
                a.appliesToTypes?.length ? ` | aplica a: ${a.appliesToTypes.join(', ')}` : ''
              }${a.description ? ` | ${a.description}` : ''}`
          )
          .join('\n')
      : '- (Sin atributos declarados; puedes añadir atributos personalizados arbitrarios si el escenario lo requiere.)';

  const profilesText =
    pack.profiles.length > 0
      ? pack.profiles
          .map(
            (p) =>
              `- id: "${p.id}" | "${p.name}" (${p.brand}, ${p.deviceType}) | alias: ${JSON.stringify(
                p.commandAliases || {}
              )}`
          )
          .join('\n')
      : '- (Sin perfiles de fabricante específicos.)';

  const cliTipsFromDocs = (pack.netpediaTopics || [])
    .flatMap((t) => t.cliTips || [])
    .map((c) => `- \`${c.command}\`: ${c.note}`);

  const scriptSummaries = (pack.scripts || []).map((s) => {
    const hooksFound = [
      'onCliCommand',
      'onBeforeTransmit',
      'onPacketHop',
      'onAfterDeliver',
      'onValidateAssertion',
    ].filter((h) => s.sourceTs.includes(h));
    return `- ${s.path} (hooks: ${hooksFound.join(', ') || 'ninguno'})`;
  });

  const targetTitle =
    kind === 'levelpack'
      ? 'un MAPA / PACK DE NIVELES (campaña progresiva de 3 a 5 misiones)'
      : kind === 'mission'
      ? 'UNA MISIÓN INDIVIDUAL interactiva'
      : 'UN DESAFÍO TÉCNICO CON PRESUPUESTO BOM';

  const schemaSection =
    kind === 'levelpack'
      ? LEVEL_PACK_GENERATOR_PROMPT
      : kind === 'mission'
      ? MISSION_GENERATOR_PROMPT
      : CHALLENGE_GENERATOR_PROMPT;

  return `Eres un diseñador senior de laboratorios de redes y ciberseguridad para NetLab Studio.
Necesito que generes ${targetTitle} diseñado específicamente para aprovechar el siguiente Plugin / Complemento instalado:

======================================================================
FICHA COMPLETA DEL PLUGIN OBJETIVO
======================================================================
- Nombre: ${pack.name} (id: "${pack.id}", v${pack.version})
- Descripción: ${pack.description}

[Nodos Extendidos Disponibles]
${nodesText}

[Atributos Personalizados (customAttributes)]
${attrsText}

[Perfiles de Marca / Sistema Operativo]
${profilesText}

[Scripts en Web Worker Sandbox]
${scriptSummaries.length > 0 ? scriptSummaries.join('\n') : '- (Sin scripts TypeScript adjuntos)'}
${
  cliTipsFromDocs.length > 0
    ? `\n[Comandos CLI del Plugin]\n${cliTipsFromDocs.join('\n')}`
    : ''
}
${pack.aiPromptContext ? `\n[Contexto Técnico del Autor]\n${pack.aiPromptContext}` : ''}

======================================================================
CÓMO USAR ESTE PLUGIN DENTRO DEL JSON DE MISIÓN / MAPA
======================================================================
1. En cada objeto de "devices", además de "name", "type" ("pc"|"switch"|"router"|"server"|"wan"), "x", "y" e "ip", puedes incluir:
   - "customDeviceTypeId": "<id del nodo extendido>" (con su "type" igual al "baseType" del nodo).
   - "customAttributes": { "clave": valor } (para crear retos rotos inicialmente, ej. "hasInternet": false o "firewallMode": "enforce").
   - "vendorProfileId": "<id del perfil>", "vendorBrand": "...", "vendorLabel": "..." si el plugin define perfiles de SO.
2. En "assertions" puedes combinar validaciones estándar ("reachability", "link_exists", "min_devices", "vlan_configured", "dhcp_leased", "nat_active") con validaciones propias de plugins:
   - { "description": "...", "type": "attribute_check", "deviceName": "PC-1", "attributeKey": "hasInternet", "expectedValue": true }
   - { "description": "...", "type": "plugin_assertion", "ruleId": "vpn_tunnel_active", "params": { "deviceName": "FW-1" } }
3. Diseña topologías que al inicio tengan un problema real ligado al plugin (ej. tráfico bloqueado por firewall/portal cautivo, atributo mal configurado, ruta pendiente) para que el estudiante lo diagnostique con "ping", "curl" o comandos del plugin en "recommendedCommands" / "stepsGuide".
4. Si quieres convertir alguna misión en un TUTORIAL INTERACTIVO guiado dentro de la UI, incluye "isTutorial": true y "tutorialSteps": [{ "title": "...", "instruction": "...", "targetId": "add-custom-node" | "tool-wire-cat6" | "canvas" | "inspector-cli-input" | "verify-button", "calloutLabel": "Toca aquí...", "autoAdvanceOn": { "type": "device_selected" | "attribute_equals" | "trace_recorded" | "link_exists", ... } }].

======================================================================
REGLAS Y SINTAXIS DEL MOTOR L1 / L2 / L3
======================================================================
${SECTION_MOTOR_Y_SINTAXIS}

======================================================================
ESQUEMA JSON OFICIAL DE DESTINO
======================================================================
${schemaSection}

Devuelve ÚNICAMENTE el JSON válido resultante listo para importar en NetLab Studio.`;
}

export interface TopologyAiExportOptions {
  mode?: LabMode;
  scenarioTitle?: string;
  scenarioObjective?: string;
  includeCliAndEngineSpec?: boolean;
  includeCompactJson?: boolean;
  activePacks?: ResourcePack[];
}

/**
 * Construye una representación JSON limpia y enfocada de la topología actual,
 * incluyendo atributos personalizados y estado de plugins por nodo.
 */
export function buildCompactTopologySchema(topology: NetworkTopology) {
  const deviceNameById = new Map(topology.devices.map((d) => [d.id, d.name]));

  return {
    devices: topology.devices.map((dev) => ({
      name: dev.name,
      type: dev.type,
      ...(dev.customDeviceTypeId ? { customDeviceTypeId: dev.customDeviceTypeId } : {}),
      ...(dev.vendorBrand ? { vendorBrand: dev.vendorBrand } : {}),
      ...(dev.vendorLabel ? { vendorLabel: dev.vendorLabel } : {}),
      ...(dev.defaultGateway ? { defaultGateway: dev.defaultGateway } : {}),
      ...(dev.dnsServer ? { dnsServer: dev.dnsServer } : {}),
      ...(dev.customAttributes && Object.keys(dev.customAttributes).length > 0
        ? { customAttributes: dev.customAttributes }
        : {}),
      ...(dev.pluginData && Object.keys(dev.pluginData).length > 0
        ? { pluginData: dev.pluginData }
        : {}),
      interfaces: dev.interfaces.map((iface) => ({
        name: iface.name,
        mac: iface.mac,
        adminUp: iface.adminUp,
        ...(iface.ip ? { ip: `${iface.ip}/${iface.cidr ?? 24}` } : {}),
        ...(dev.type === 'switch'
          ? {
              switchMode: iface.switchMode,
              ...(iface.switchMode === 'access'
                ? { accessVlan: iface.accessVlan }
                : { allowedVlans: iface.allowedVlans }),
            }
          : {}),
        ...(iface.subinterfaces.length > 0
          ? {
              subinterfaces: iface.subinterfaces.map((sub) => ({
                name: `${iface.name}.${sub.vlanId}`,
                vlanId: sub.vlanId,
                adminUp: sub.adminUp,
                ...(sub.ip ? { ip: `${sub.ip}/${sub.cidr ?? 24}` } : {}),
              })),
            }
          : {}),
      })),
      ...(dev.routes.length > 0
        ? {
            routes: dev.routes.map((r) => ({
              destination: `${r.destination}/${r.cidr}`,
              nextHop: r.nextHop,
              ...(r.interfaceName ? { interfaceName: r.interfaceName } : {}),
            })),
          }
        : {}),
      ...(dev.natRules.length > 0
        ? {
            natRules: dev.natRules.map((n) => ({
              type: n.type,
              outInterface: n.outInterface,
              ...(n.sourceCidr ? { sourceCidr: n.sourceCidr } : {}),
              ...(n.publicIp ? { publicIp: n.publicIp } : {}),
              ...(n.internalIp ? { internalIp: n.internalIp } : {}),
            })),
          }
        : {}),
      ...(dev.services.dhcp?.enabled ||
      dev.services.dnsEnabled ||
      dev.services.httpEnabled
        ? {
            services: {
              ...(dev.services.dhcp?.enabled
                ? {
                    dhcp: {
                      poolStart: dev.services.dhcp.poolStart,
                      poolEnd: dev.services.dhcp.poolEnd,
                      cidr: dev.services.dhcp.cidr,
                      gateway: dev.services.dhcp.gateway,
                      dnsServer: dev.services.dhcp.dnsServer,
                    },
                  }
                : {}),
              ...(dev.services.dnsEnabled
                ? { dnsRecords: dev.services.dnsRecords || [] }
                : {}),
              ...(dev.services.httpEnabled
                ? { httpTitle: dev.services.httpTitle || 'Servidor Web' }
                : {}),
            },
          }
        : {}),
    })),
    links: topology.links.map((l) => ({
      fromDevice: deviceNameById.get(l.fromDeviceId) || l.fromDeviceId,
      fromInterface: l.fromInterface,
      toDevice: deviceNameById.get(l.toDeviceId) || l.toDeviceId,
      toInterface: l.toInterface,
      media: l.media,
    })),
  };
}

/**
 * Genera un prompt completo y estructurado que describe la red actual del usuario
 * (equipos, IPs, enlaces, VLANs, rutas, NAT, servicios, atributos personalizados y contexto
 * de plugins activos), listo para copiar o exportar hacia cualquier asistente de IA.
 */
export function buildTopologyAiPrompt(
  topology: NetworkTopology,
  options: TopologyAiExportOptions = {}
): string {
  const {
    mode = 'free',
    scenarioTitle = 'Topología Personalizada',
    scenarioObjective,
    includeCliAndEngineSpec = true,
    includeCompactJson = true,
    activePacks = [],
  } = options;

  const modeLabel =
    mode === 'mission'
      ? 'Misión Guiada'
      : mode === 'challenge'
      ? 'Desafío Técnico (BOM)'
      : 'Modo Libre';

  const vlanAnalysis = analyzeVlanTopology(topology);

  const deviceLines =
    topology.devices.length === 0
      ? ['- (No hay equipos en el lienzo actualmente)']
      : topology.devices.map((dev) => {
          const ifaceSummary = dev.interfaces
            .map((iface) => {
              const state = iface.adminUp ? 'UP' : 'DOWN';
              const ipStr = iface.ip ? `${iface.ip}/${iface.cidr ?? 24}` : 'sin IP';
              const vlanPart =
                dev.type === 'switch'
                  ? ` [${iface.switchMode.toUpperCase()} ${
                      iface.switchMode === 'trunk'
                        ? `VLANs:${iface.allowedVlans.join(',')}`
                        : `VLAN:${iface.accessVlan}`
                    }]`
                  : '';
              const subPart =
                iface.subinterfaces.length > 0
                  ? ` {subifs: ${iface.subinterfaces
                      .map(
                        (s) =>
                          `${iface.name}.${s.vlanId}=${s.ip ? `${s.ip}/${s.cidr ?? 24}` : 'sin-IP'}(${
                            s.adminUp ? 'UP' : 'DOWN'
                          })`
                      )
                      .join(', ')}}`
                  : '';
              return `${iface.name}(${state}, ${ipStr}${vlanPart}${subPart})`;
            })
            .join(' | ');

          const extras: string[] = [];
          if (dev.customDeviceTypeId) {
            extras.push(`TipoExt: ${dev.customDeviceTypeId}`);
          }
          if (dev.vendorLabel || dev.vendorBrand) {
            extras.push(`Perfil: ${dev.vendorLabel || dev.vendorBrand}`);
          }
          if (dev.defaultGateway) extras.push(`GW: ${dev.defaultGateway}`);
          if (dev.dnsServer) extras.push(`DNS: ${dev.dnsServer}`);
          if (dev.customAttributes && Object.keys(dev.customAttributes).length > 0) {
            const attrPairs = Object.entries(dev.customAttributes)
              .map(([k, v]) => `${k}=${String(v)}`)
              .join(', ');
            extras.push(`Attrs: {${attrPairs}}`);
          }
          if (dev.routes.length > 0) {
            extras.push(
              `Rutas: ${dev.routes.map((r) => `${r.destination}/${r.cidr}->${r.nextHop}`).join(', ')}`
            );
          }
          if (dev.natRules.length > 0) {
            extras.push(
              `NAT: ${dev.natRules
                .map((n) =>
                  n.type === 'snat'
                    ? `SNAT(${n.sourceCidr}->${n.outInterface})`
                    : `DNAT(${n.publicIp}->${n.internalIp})`
                )
                .join(', ')}`
            );
          }
          if (dev.services.dhcp?.enabled) {
            extras.push(
              `DHCP(${dev.services.dhcp.poolStart}-${dev.services.dhcp.poolEnd}/${dev.services.dhcp.cidr}, GW:${dev.services.dhcp.gateway})`
            );
          }
          if (dev.services.dnsEnabled) {
            extras.push(
              `DNS-Server(${(dev.services.dnsRecords || [])
                .map((r) => `${r.hostname}=${r.ip}`)
                .join(', ')})`
            );
          }
          if (dev.services.httpEnabled) {
            extras.push(`HTTP("${dev.services.httpTitle || 'Web'}")`);
          }

          return `- ${dev.name} [${dev.type.toUpperCase()}] -> ${ifaceSummary}${
            extras.length > 0 ? ` || ${extras.join(' · ')}` : ''
          }`;
        });

  const linkLines =
    vlanAnalysis.linkDiagnostics.length === 0
      ? ['- (No hay enlaces físicos conectados)']
      : vlanAnalysis.linkDiagnostics.map((ld) => {
          const warnTxt = ld.warnings.length > 0 ? ` ⚠ ${ld.warnings.join(' | ')}` : '';
          return `- ${ld.fromDevice.name}:${ld.fromInterface.name} <--[${ld.link.media.toUpperCase()}, ${
            ld.isUp ? 'UP' : 'DOWN'
          }, ${ld.roleLabel}]--> ${ld.toDevice.name}:${ld.toInterface.name}${warnTxt}`;
        });

  const vlanSummaryLines =
    vlanAnalysis.vlans.length === 0
      ? ['- Sin configuración VLAN explícita.']
      : vlanAnalysis.vlans.map(
          (v) =>
            `- VLAN ${v.vlanId}: ${v.switchPorts.length} puertos switch, ${v.routerSubinterfaces.length} subinterfaces router, ${v.connectedHosts.length} hosts${
              v.warnings.length > 0 ? ` | Alertas: ${v.warnings.join(' ; ')}` : ''
            }`
        );

  const sections: string[] = [
    `Eres un asistente experto en redes y en el simulador NetLab Studio.
Te comparto el esquema completo de mi red actual dentro de NetLab Studio para que la entiendas con precisión y me ayudes a analizarla, diagnosticarla o configurarla usando los comandos exactos del simulador.

======================================================================
CONTEXTO DEL ESCENARIO ACTUAL
======================================================================
- Modo: ${modeLabel}
- Escenario: ${scenarioTitle}${scenarioObjective ? `\n- Objetivo: ${scenarioObjective}` : ''}
- Totales: ${topology.devices.length} equipos · ${topology.links.length} enlaces

======================================================================
RESUMEN LEGIBLE DE LA TOPOLOGÍA ACTUAL
======================================================================
[Dispositivos y Configuración]
${deviceLines.join('\n')}

[Enlaces Físicos y Etiquetado]
${linkLines.join('\n')}

[Estado VLAN 802.1Q]
${vlanSummaryLines.join('\n')}${
      vlanAnalysis.globalWarnings.length > 0
        ? `\n[Advertencias Detectadas]\n${vlanAnalysis.globalWarnings.map((w) => `- ${w}`).join('\n')}`
        : ''
    }`,
  ];

  const pluginsSection = buildActivePluginsPromptSection(activePacks);
  if (pluginsSection) {
    sections.push(pluginsSection);
  }

  if (includeCompactJson) {
    const compactSchema = buildCompactTopologySchema(topology);
    sections.push(
      `======================================================================
ESQUEMA JSON DE MI TOPOLOGÍA ACTUAL
======================================================================
${JSON.stringify(compactSchema, null, 2)}`
    );
  }

  if (includeCliAndEngineSpec) {
    sections.push(SECTION_MOTOR_Y_SINTAXIS);
  }

  sections.push(`======================================================================
QUÉ NECESITO DE TI (INSTRUCCIONES PARA LA IA)
======================================================================
1. Confirma que entendiste la topología actual (equipos, subredes, enlaces, VLANs, rutas, servicios y atributos personalizados).
2. Indica cualquier error o cuello de botella L1/L2/L3 o regla de seguridad/plugin que detectes (por ejemplo: IPs faltantes, gateways sin configurar, desajustes Access/Trunk, rutas faltantes, reglas NAT o atributos como hasInternet / captivePortalAuthenticated / firewallMode).
3. Cuando propongas soluciones, escribe los comandos CLI exactos de NetLab Studio agrupados por el nombre del dispositivo (ej. en R1, en SW1, en PC-1).`);

  return sections.join('\n\n');
}


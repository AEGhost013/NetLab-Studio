/**
 * @file network.ts
 * @description Definiciones de tipos centrales para el simulador de redes NetLab Studio.
 * Modela topologías L1/L2/L3, tablas de estado (MAC, ARP, Rutas, NAT), servicios (DHCP/DNS/HTTP),
 * perfiles de fabricantes/SO (complementos JSON), trazas de paquetes, misiones, retos y partidas guardadas.
 */

export type DeviceType = 'pc' | 'switch' | 'router' | 'server' | 'wan';

export type LinkMediaType = 'cat6' | 'fiber';

export type SwitchPortMode = 'access' | 'trunk';

export type LabMode = 'mission' | 'free' | 'challenge' | 'architect';

export type ViewportMode = '3d' | '2d';

export type ViewportPreference = 'auto' | '3d' | '2d';

export type UiLayoutMode = 'studio' | 'legacy';

export type AppView =
  | 'hub'
  | 'missions'
  | 'lab'
  | 'saves'
  | 'packs'
  | 'plugin-tool'
  | 'cli-ref'
  | 'schema-ref'
  | 'settings';

export type PacksTab = 'plugins' | 'themes' | 'schemas';

export type PacketProtocol = 'ARP' | 'ICMP' | 'DHCP' | 'DNS' | 'HTTP' | 'HTTPS';

/** Referencia a un complemento requerido por una partida guardada */
export interface PackDependency {
  packId: string;
  packName: string;
  version?: string;
}

/** Perfil de fabricante o sistema operativo cargado desde un Pack de Recursos (Complemento) */
export interface VendorProfile {
  id: string;
  packId: string;
  name: string;
  brand: string;
  deviceType: DeviceType;
  accentColor: string;
  promptTemplate: string;
  defaultTtl: number;
  interfacePrefix?: string;
  welcomeBanner: string;
  notes?: string;
  /** Mapeo de comandos nativos del fabricante hacia comandos del núcleo del simulador */
  commandAliases?: Record<string, string>;
}

/** Paleta de colores para un Tema visual (UI + Lienzo 2D + Escena 3D) */
export interface ThemeColors {
  canvas: string;
  surface: string;
  elevated: string;
  titlebar: string;
  border: string;
  accent: string;
  accentHover: string;
  accentText: string;
  gridLine: string;
  sceneBg: string;
  sceneFloor: string;
  chassis: string;
}

/** Definición de tema visual incluido en un Pack de Temas / Complemento */
export interface ThemeDefinition {
  id: string;
  packId: string;
  name: string;
  description: string;
  colors: ThemeColors;
}

/** Valor primitivo permitido en atributos personalizados de dispositivos/interfaces */
export type PluginAttributeValue = string | number | boolean;

/** Definición tipada de un atributo personalizado aportado por un complemento */
export interface PluginAttributeSchema {
  key: string;
  label: string;
  target: 'device' | 'interface';
  valueType: 'boolean' | 'string' | 'number' | 'select';
  options?: string[];
  defaultValue: PluginAttributeValue;
  description?: string;
  appliesToTypes?: DeviceType[];
  customTypeIds?: string[];
  packId?: string;
}

/** Tipo de dispositivo extendido registrado por un complemento (ej. Firewall, Portal Cautivo, VPN Gateway) */
export interface CustomDeviceTypeDef {
  id: string;
  packId: string;
  name: string;
  categoryLabel?: string;
  baseType: DeviceType;
  accentColor: string;
  defaultTtl?: number;
  interfacePrefix?: string;
  interfaceCount?: number;
  promptTemplate?: string;
  notes?: string;
  defaultAttributes?: Record<string, PluginAttributeValue>;
}

/** Script TypeScript/JS compilado en navegador incluido en un complemento ZIP o integrado */
export interface PluginScriptAsset {
  id: string;
  packId: string;
  path: string;
  language: 'ts' | 'js';
  sourceTs: string;
  compiledJs: string;
  enabled: boolean;
}

/** Artículo de documentación aportado por un complemento para NetPedia */
export interface PluginNetPediaTopic {
  id: string;
  packId: string;
  title: string;
  category?: string;
  level: 'Fundamentos' | 'Intermedio' | 'Avanzado';
  summary: string;
  howItWorks: string[];
  keyTakeaways: string[];
  cliTips: Array<{ command: string; note: string }>;
}

/** Paquete de complementos (.json o .zip modular con scripts TS, nodos, atributos, NetPedia y contexto IA) */
export interface ResourcePack {
  id: string;
  name: string;
  version: string;
  author?: string;
  description: string;
  enabled: boolean;
  isBuiltin?: boolean;
  sourceFormat?: 'json' | 'zip';
  manifestFiles?: string[];
  profiles: VendorProfile[];
  themes?: ThemeDefinition[];
  missions?: MissionDefinition[];
  challenges?: ChallengeDefinition[];
  customDeviceTypes?: CustomDeviceTypeDef[];
  attributeSchemas?: PluginAttributeSchema[];
  scripts?: PluginScriptAsset[];
  netpediaTopics?: PluginNetPediaTopic[];
  aiPromptContext?: string;
}

/** Subinterfaz lógica 802.1Q (por ejemplo, eth0.10 para Router-on-a-Stick) */
export interface SubInterface {
  id: string;
  vlanId: number;
  ip?: string;
  cidr?: number;
  adminUp: boolean;
}

/** Interfaz física de red de un dispositivo */
export interface NetworkInterface {
  id: string;
  name: string;
  mac: string;
  ip?: string;
  cidr?: number;
  adminUp: boolean;
  /** Modo de puerto aplicable principalmente en switches */
  switchMode: SwitchPortMode;
  /** VLAN nativa o de acceso (PVID) */
  accessVlan: number;
  /** Lista de VLANs permitidas cuando el puerto es trunk */
  allowedVlans: number[];
  /** Subinterfaces 802.1Q en routers */
  subinterfaces: SubInterface[];
  /** Atributos personalizados por interfaz (ej. zone: 'WAN'|'LAN') */
  customAttributes?: Record<string, PluginAttributeValue>;
}

/** Entrada en la tabla MAC de un switch L2 */
export interface MacTableEntry {
  mac: string;
  vlanId: number;
  interfaceName: string;
  type: 'dynamic' | 'static';
  updatedAt: number;
}

/** Entrada en la caché ARP de un dispositivo L3 */
export interface ArpEntry {
  ip: string;
  mac: string;
  interfaceName: string;
  updatedAt: number;
}

/** Ruta IPv4 estática */
export interface StaticRoute {
  id: string;
  destination: string;
  cidr: number;
  nextHop: string;
  interfaceName?: string;
}

export type NatRuleType = 'snat' | 'dnat';

/** Regla de traducción de direcciones NAT / PAT */
export interface NatRule {
  id: string;
  type: NatRuleType;
  sourceCidr?: string;
  outInterface: string;
  publicIp?: string;
  publicPort?: number;
  internalIp?: string;
  internalPort?: number;
}

/** Registro activo de traducción NAT observado en tiempo de ejecución */
export interface NatTranslationEntry {
  id: string;
  protocol: PacketProtocol;
  insideLocalIp: string;
  insideGlobalIp: string;
  outsideIp: string;
  timestamp: number;
}

/** Configuración de servidor DHCP por subred/interfaz */
export interface DhcpConfig {
  enabled: boolean;
  poolStart: string;
  poolEnd: string;
  cidr: number;
  gateway: string;
  dnsServer?: string;
  leases: Record<string, { mac: string; ip: string; leasedAt: number }>;
}

/** Registro DNS tipo A */
export interface DnsRecord {
  hostname: string;
  ip: string;
}

/** Configuración de servicios en servidores o routers */
export interface DeviceServices {
  dhcp?: DhcpConfig;
  dnsEnabled?: boolean;
  dnsRecords?: DnsRecord[];
  httpEnabled?: boolean;
  httpTitle?: string;
  httpsEnabled?: boolean;
  httpsTitle?: string;
  tlsCertDomain?: string;
}

/** Línea en la consola CLI de un dispositivo */
export interface CliLine {
  id: string;
  kind: 'command' | 'output' | 'error' | 'success' | 'info';
  text: string;
}

/** Dispositivo completo en el lienzo de topología */
export interface NetworkDevice {
  id: string;
  name: string;
  type: DeviceType;
  x: number;
  y: number;
  locked?: boolean;
  /** Si true, el equipo queda anclado en su coordenada física del plano (no se puede arrastrar) */
  positionLocked?: boolean;
  /** Rol físico especial en Arquitectura Real (ej. Punto de Acceso Wi-Fi/PoE de techo) */
  physicalRole?: 'ap';
  /** Identificador de perfil de fabricante/SO o nodo extendido de un complemento */
  customDeviceTypeId?: string;
  customAttributes?: Record<string, PluginAttributeValue>;
  pluginData?: Record<string, unknown>;
  vendorProfileId?: string;
  vendorBrand?: string;
  vendorLabel?: string;
  vendorColor?: string;
  defaultTtl?: number;
  interfaces: NetworkInterface[];
  defaultGateway?: string;
  dnsServer?: string;
  macTable: MacTableEntry[];
  arpTable: ArpEntry[];
  routes: StaticRoute[];
  natRules: NatRule[];
  natTranslations: NatTranslationEntry[];
  services: DeviceServices;
  cliHistory: CliLine[];
  commandLog: string[];
}

/** Enlace físico punto a punto entre dos interfaces */
export interface NetworkLink {
  id: string;
  fromDeviceId: string;
  fromInterface: string;
  toDeviceId: string;
  toInterface: string;
  media: LinkMediaType;
  locked?: boolean;
  /** Puntos intermedios de ruta (2D) para rodear muros o canalizar por ductos */
  waypoints?: Array<{ x: number; y: number }>;
}

/** Zona o sala arquitectónica dentro de un plano físico */
export interface FloorplanRoom {
  id: string;
  name: string;
  roomType: 'office' | 'mdf' | 'idf' | 'server_room' | 'warehouse' | 'yard' | 'hallway';
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
}

/** Rack físico MDF o IDF delimitado en el plano */
export interface FloorplanRack {
  id: string;
  name: string;
  rackType: 'MDF' | 'IDF';
  x: number;
  y: number;
  width: number;
  height: number;
  /** Costo fijo de obra civil, gabinete y energía al habilitar o usar el rack */
  installCost: number;
  /** Si true, el rack ya forma parte del edificio base y no cobra instalación extra */
  included?: boolean;
}

/** Apertura o ducto autorizado a lo largo de un muro (fracción normalizada 0..1) */
export interface WallConduitOpening {
  id: string;
  startRatio: number;
  endRatio: number;
  label?: string;
}

/** Muro estructural o cortafuegos en el plano arquitectónico */
export interface FloorplanWall {
  id: string;
  name: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Si true, bloquea la señal L1 completamente si el cable lo cruza fuera de un ducto */
  strictBlock: boolean;
  /** Costo adicional de perforación/obra civil si cruza fuera de ducto */
  drillingPenaltyCost: number;
  conduitOpenings?: WallConduitOpening[];
}

/** Reglas y tarifas métricas de infraestructura física */
export interface PhysicalPricingConfig {
  cat6PerMeter: number;
  cat6TerminationCost: number;
  fiberPerMeter: number;
  fiberTerminationCost: number;
  maxCat6Meters: number;
  rackDropMeters: number;
  apHardwareCost: number;
  apInstallCost: number;
}

/** Especificación completa del plano arquitectónico y escala métrica */
export interface FloorplanSpec {
  width: number;
  height: number;
  metersPerPixel: number;
  rooms: FloorplanRoom[];
  racks: FloorplanRack[];
  walls: FloorplanWall[];
  pricing: PhysicalPricingConfig;
}

/** Flujo periódico de tráfico web HTTP/HTTPS en tiempo real */
export interface LiveTrafficFlow {
  id: string;
  label: string;
  fromDeviceName: string;
  toTarget: string;
  protocol: 'HTTP' | 'HTTPS';
  method?: 'GET' | 'POST';
  path?: string;
  intervalMs?: number;
}

/** Pulso visual temporal de un paquete viajando sobre un enlace en tiempo real */
export interface LivePacketPulse {
  id: string;
  linkId: string;
  fromDeviceId: string;
  toDeviceId: string;
  protocol: 'HTTP' | 'HTTPS';
  status: PacketHopStep['status'];
  label: string;
  startTime: number;
  durationMs: number;
}

/** Estado completo de una topología en ejecución */
export interface NetworkTopology {
  devices: NetworkDevice[];
  links: NetworkLink[];
  floorplan?: FloorplanSpec;
  liveTrafficFlows?: LiveTrafficFlow[];
}

/** Cabeceras encapsuladas de un paquete en un salto específico */
export interface PacketHeaders {
  srcMac: string;
  dstMac: string;
  vlanTag?: number;
  srcIp: string;
  dstIp: string;
  ttl: number;
  srcPort?: number;
  dstPort?: number;
  encrypted?: boolean;
  tlsVersion?: string;
  httpMethod?: string;
  httpHost?: string;
  httpPath?: string;
  natTranslatedSrc?: string;
  natTranslatedDst?: string;
  payloadSummary: string;
  customFlags?: Record<string, string | number | boolean>;
}

/** Anotación generada por un script de complemento durante la inspección del paquete */
export interface PluginPacketAnnotation {
  pluginName: string;
  action: 'ALLOW' | 'DROP' | 'ALERT' | 'MUTATE';
  message: string;
}

/** Un salto individual dentro de la traza de un paquete */
export interface PacketHopStep {
  stepIndex: number;
  packetId: string;
  protocol: PacketProtocol;
  fromDeviceId: string;
  fromDeviceName: string;
  fromInterface: string;
  toDeviceId: string;
  toDeviceName: string;
  toInterface: string;
  linkId: string;
  status: 'FORWARD' | 'DELIVERED' | 'DROP' | 'BROADCAST';
  dropReason?: string;
  note: string;
  headers: PacketHeaders;
  pluginAnnotations?: PluginPacketAnnotation[];
}

/** Traza completa de una transacción de red (ej. ARP + Ping o HTTP/HTTPS) */
export interface PacketTrace {
  id: string;
  title: string;
  protocol: PacketProtocol;
  sourceDeviceId: string;
  targetLabel: string;
  success: boolean;
  summary: string;
  steps: PacketHopStep[];
  createdAt: number;
  isLiveTraffic?: boolean;
  flowLabel?: string;
}

/** Criterio de validación automática para Misiones y Retos */
export type ValidationAssertion =
  | {
      id: string;
      description: string;
      type: 'min_devices';
      deviceType?: DeviceType;
      count: number;
    }
  | {
      id: string;
      description: string;
      type: 'link_exists';
      minLinks: number;
    }
  | {
      id: string;
      description: string;
      type: 'reachability';
      fromDeviceName: string;
      toTarget: string;
      protocol?: 'ICMP' | 'HTTP' | 'HTTPS';
      expected: boolean;
    }
  | {
      id: string;
      description: string;
      type: 'vlan_configured';
      vlanId: number;
      minPorts?: number;
    }
  | {
      id: string;
      description: string;
      type: 'dhcp_leased';
      deviceName: string;
    }
  | {
      id: string;
      description: string;
      type: 'nat_active';
      routerName?: string;
    }
  | {
      id: string;
      description: string;
      type: 'budget_limit';
      maxBudget: number;
    }
  | {
      id: string;
      description: string;
      type: 'attribute_check';
      deviceName: string;
      attributeKey: string;
      expectedValue: PluginAttributeValue;
    }
  | {
      id: string;
      description: string;
      type: 'plugin_assertion';
      ruleId: string;
      params?: Record<string, unknown>;
    }
  | {
      id: string;
      description: string;
      type: 'physical_integrity';
      allowPenalizedWalls?: boolean;
    }
  | {
      id: string;
      description: string;
      type: 'rack_placement';
      rackId?: string;
      rackType?: 'MDF' | 'IDF';
      deviceType?: DeviceType;
      minDevices: number;
    };

/** Resultado de evaluación de una aserción individual */
export interface AssertionResult {
  assertionId: string;
  description: string;
  passed: boolean;
  detail: string;
}

/** Identificador semántico de elemento UI que el tutorial interactivo resalta al usuario */
export type TutorialTargetId =
  | 'toolbox-panel'
  | 'tool-select'
  | 'tool-wire-cat6'
  | 'tool-wire-fiber'
  | 'tool-quick-ping'
  | 'add-pc'
  | 'add-switch'
  | 'add-router'
  | 'add-server'
  | 'add-wan'
  | 'add-custom-node'
  | 'canvas'
  | 'inspector-panel'
  | 'inspector-tab-cli'
  | 'inspector-tab-config'
  | 'inspector-cli-input'
  | 'inspector-ip-input'
  | 'task-panel'
  | 'verify-button'
  | 'packet-inspector'
  | 'vlan-button';

/** Condición automática que avanza al siguiente paso del tutorial al completarse */
export type TutorialStepAutoTrigger =
  | { type: 'min_devices'; deviceType?: DeviceType; count: number; customDeviceTypeId?: string }
  | { type: 'tool_active'; tool: 'select' | 'wire-cat6' | 'wire-fiber' | 'quick-ping' }
  | { type: 'link_exists'; minLinks: number }
  | { type: 'device_selected'; deviceName?: string; deviceType?: DeviceType }
  | { type: 'ip_configured'; deviceName?: string }
  | {
      type: 'attribute_equals';
      deviceName?: string;
      attributeKey: string;
      expectedValue: PluginAttributeValue;
    }
  | { type: 'trace_recorded'; requireSuccess?: boolean }
  | { type: 'cli_executed'; commandContains?: string }
  | { type: 'https_enabled'; deviceName?: string }
  | { type: 'panel_open'; panel: 'left' | 'task' | 'right' | 'bottom' | 'vlan' | 'netpedia' };

/** Paso individual de un tutorial interactivo con foco en UI y avance guiado */
export interface InteractiveTutorialStep {
  id: string;
  title: string;
  instruction: string;
  /** Nota teórica complementaria que explica el fundamento detrás del paso */
  theory?: string;
  /** Si es true, este paso es una pausa teórica dedicada que explica qué está ocurriendo */
  isTheoryStep?: boolean;
  targetId?: TutorialTargetId;
  targetDeviceName?: string;
  targetCustomTypeId?: string;
  calloutLabel?: string;
  autoAdvanceOn?: TutorialStepAutoTrigger;
}

/** Definición de una Misión Guiada */
export interface MissionDefinition {
  id: string;
  order: number;
  level: 'Principiante' | 'Básico' | 'Intermedio' | 'Avanzado';
  title: string;
  concept: string;
  summary: string;
  stepsGuide: string[];
  hints: string[];
  recommendedCommands: string[];
  isCustom?: boolean;
  isTutorial?: boolean;
  tutorialSteps?: InteractiveTutorialStep[];
  packId?: string;
  initialTopology: NetworkTopology;
  liveTrafficFlows?: LiveTrafficFlow[];
  assertions: ValidationAssertion[];
}

/** Pack de Niveles (campaña de misiones en JSON guardada localmente) */
export interface LevelPack {
  id: string;
  name: string;
  description: string;
  author?: string;
  version: string;
  createdAt: number;
  missions: MissionDefinition[];
}

/** Definición de un Desafío Técnico con Presupuesto */
export interface ChallengeDefinition {
  id: string;
  title: string;
  difficulty: 'Estándar' | 'Ingeniería' | 'Experto';
  category: string;
  description: string;
  maxBudget: number;
  constraints: string[];
  allowedDeviceTypes?: DeviceType[];
  isCustom?: boolean;
  initialTopology: NetworkTopology;
  liveTrafficFlows?: LiveTrafficFlow[];
  assertions: ValidationAssertion[];
}

/** Proyecto de Arquitectura Real con plano físico, escala métrica y reglas L1 */
export interface ArchitectChallengeDefinition extends ChallengeDefinition {
  floorplan: FloorplanSpec;
  enableAccessPoints?: boolean;
  hints?: string[];
}

/** Partida guardada unificada para Misiones, Modo Libre y Desafíos */
export interface SavedGameSession {
  id: string;
  name: string;
  mode: LabMode;
  scenarioId?: string;
  scenarioTitle?: string;
  updatedAt: number;
  completed?: boolean;
  topology: NetworkTopology;
  notes?: string;
  requiredPacks?: PackDependency[];
}

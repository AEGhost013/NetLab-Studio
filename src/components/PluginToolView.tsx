/**
 * @file PluginToolView.tsx
 * @description NetLab Studio Plugin Tool: herramienta gráfica interactiva para diseñar,
 * validar, probar en Web Worker sandbox, instalar en vivo y exportar paquetes .zip de plugins
 * con scripts TypeScript, nodos extendidos, atributos personalizados, perfiles de SO, NetPedia y contexto IA.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Code2,
  Cpu,
  Download,
  FileCode2,
  FileJson,
  GraduationCap,
  Layers,
  Play,
  Plus,
  Server,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CustomDeviceTypeDef,
  DeviceType,
  InteractiveTutorialStep,
  MissionDefinition,
  NetworkDevice,
  NetworkLink,
  PacketProtocol,
  PluginAttributeSchema,
  PluginAttributeValue,
  PluginNetPediaTopic,
  PluginScriptAsset,
  ResourcePack,
  TutorialStepAutoTrigger,
  TutorialTargetId,
  ValidationAssertion,
  VendorProfile,
} from '../types/network';
import { createDevice } from '../engine/deviceFactory';
import { createId } from '../engine/ipUtils';
import { transpilePluginTs, runPluginHookInWorker, PluginHookName } from '../engine/pluginSandbox';
import {
  buildPluginZipVirtualFiles,
  parseAndValidatePluginZip,
  triggerPluginZipDownload,
} from '../engine/pluginZip';
import { parseAndValidateResourcePackJson } from '../engine/packSchema';
import { SchemaReferenceContent } from './ReferenceViews';

interface PluginToolViewProps {
  initialPack?: ResourcePack | null;
  onInstallPack: (pack: ResourcePack) => void;
  onBackToPacks: () => void;
  onOpenImportChallenge?: () => void;
}

type ToolSection =
  | 'identity'
  | 'nodes'
  | 'attributes'
  | 'profiles'
  | 'scripts'
  | 'tutorials'
  | 'docs'
  | 'schemas'
  | 'preview';

type TemplateKey = 'blank' | 'firewall' | 'captive' | 'vendor';

const BASE_TYPES: DeviceType[] = ['pc', 'switch', 'router', 'server', 'wan'];

const TUTORIAL_TARGET_OPTIONS: Array<{ value: TutorialTargetId; label: string }> = [
  { value: 'canvas', label: 'Lienzo / Dispositivo específico' },
  { value: 'toolbox-panel', label: 'Panel Caja de Herramientas' },
  { value: 'tool-select', label: 'Herramienta Seleccionar / Mover' },
  { value: 'tool-wire-cat6', label: 'Herramienta Cable Cat6' },
  { value: 'tool-wire-fiber', label: 'Herramienta Fibra Óptica' },
  { value: 'tool-quick-ping', label: 'Herramienta Ping Rápido' },
  { value: 'add-pc', label: 'Botón Agregar PC' },
  { value: 'add-switch', label: 'Botón Agregar Switch' },
  { value: 'add-router', label: 'Botón Agregar Router' },
  { value: 'add-server', label: 'Botón Agregar Servidor' },
  { value: 'add-wan', label: 'Botón Agregar WAN' },
  { value: 'add-custom-node', label: 'Botón Nodo Personalizado del Plugin' },
  { value: 'inspector-panel', label: 'Panel Inspector de Equipo' },
  { value: 'inspector-tab-cli', label: 'Pestaña Consola CLI' },
  { value: 'inspector-tab-config', label: 'Pestaña Configuración' },
  { value: 'inspector-cli-input', label: 'Campo de entrada CLI' },
  { value: 'inspector-ip-input', label: 'Campo Dirección IPv4' },
  { value: 'task-panel', label: 'Panel de Misión / Objetivos' },
  { value: 'verify-button', label: 'Botón Verificar Objetivos' },
  { value: 'packet-inspector', label: 'Panel Inspector de Paquetes' },
  { value: 'vlan-button', label: 'Botón Tabla VLANs' },
];

function createDefaultTutorialMission(packId: string, count: number, isTutorial: boolean): MissionDefinition {
  const pc = createDevice('pc', 180, 220, [], 'PC-1');
  pc.interfaces[0].ip = '192.168.1.10';
  pc.interfaces[0].cidr = 24;
  pc.defaultGateway = '192.168.1.1';
  pc.locked = true;

  const srv = createDevice('server', 520, 220, [pc], 'SRV-1');
  srv.interfaces[0].ip = '192.168.1.50';
  srv.interfaces[0].cidr = 24;
  srv.defaultGateway = '192.168.1.1';
  srv.locked = true;

  return {
    id: createId(isTutorial ? 'plugtut' : 'plugmis'),
    order: count + 1,
    level: 'Principiante',
    isTutorial,
    isCustom: true,
    packId,
    title: isTutorial ? `Tutorial Interactivo ${count + 1}` : `Misión Plugin ${count + 1}`,
    concept: 'Uso guiado de nodos y comandos del plugin',
    summary: isTutorial
      ? 'Guía paso a paso para aprender las funciones de este plugin directamente sobre el lienzo.'
      : 'Escenario práctico validado con reglas de este plugin.',
    tutorialSteps: isTutorial
      ? [
          {
            id: createId('tstep'),
            title: '1. Selecciona PC-1 en el lienzo',
            instruction: 'Toca PC-1 para abrir su consola CLI y atributos personalizados.',
            targetId: 'canvas',
            targetDeviceName: 'PC-1',
            calloutLabel: 'Toca PC-1',
            autoAdvanceOn: { type: 'device_selected', deviceName: 'PC-1' },
          },
          {
            id: createId('tstep'),
            title: '2. Verifica el escenario',
            instruction: 'Pulsa Verificar Objetivos para completar el tutorial.',
            targetId: 'verify-button',
            calloutLabel: 'Pulsa aquí',
          },
        ]
      : [],
    stepsGuide: ['Selecciona PC-1 y verifica la conectividad solicitada.'],
    hints: ['Usa el Inspector de Equipo para ejecutar comandos del plugin o ajustar atributos.'],
    recommendedCommands: ['ping 192.168.1.50', 'status'],
    initialTopology: {
      devices: [pc, srv],
      links: [
        {
          id: createId('lnk'),
          fromDeviceId: pc.id,
          fromInterface: 'eth0',
          toDeviceId: srv.id,
          toInterface: 'eth0',
          media: 'cat6',
        },
      ],
    },
    assertions: [
      {
        id: createId('asrt'),
        description: 'PC-1 alcanza a SRV-1',
        type: 'reachability',
        fromDeviceName: 'PC-1',
        toTarget: 'SRV-1',
        expected: true,
      },
    ],
  };
}

const HOOK_SNIPPETS: Record<PluginHookName, string> = {
  onCliCommand: `export function onCliCommand(ctx: any) {
  if (ctx.normalizedCommand === 'status' || ctx.normalizedCommand === 'plugin status') {
    return {
      handled: true,
      lines: [
        { kind: 'info', text: 'Nodo: ' + ctx.device.name + ' (' + ctx.device.type + ')' },
        { kind: 'success', text: 'Atributos: ' + JSON.stringify(ctx.device.customAttributes || {}) },
      ],
    };
  }
  return { handled: false };
}`,
  onBeforeTransmit: `export function onBeforeTransmit(ctx: any) {
  const attrs = ctx.sourceDevice.customAttributes || {};
  if (attrs.hasInternet === false && ctx.packet.dstIp.startsWith('203.')) {
    return {
      action: 'DROP',
      reason: 'NO_INTERNET_ACCESS',
      annotation: 'Acceso a Internet bloqueado en ' + ctx.sourceDevice.name,
    };
  }
  return { action: 'ALLOW' };
}`,
  onPacketHop: `export function onPacketHop(ctx: any) {
  const attrs = ctx.device.customAttributes || {};
  if (attrs.firewallMode === 'enforce' && ctx.packet.protocol === 'HTTP') {
    return {
      action: 'ALERT',
      annotation: 'Inspección L7 ejecutada en ' + ctx.device.name,
    };
  }
  return { action: 'ALLOW' };
}`,
  onAfterDeliver: `export function onAfterDeliver(ctx: any) {
  const count = Number(ctx.targetDevice.pluginData?.deliveredCount || 0) + 1;
  return {
    action: 'MUTATE',
    updatedPluginData: { deliveredCount: count },
    annotation: 'Entregas registradas: ' + count,
  };
}`,
  onValidateAssertion: `export function onValidateAssertion(ctx: any) {
  if (ctx.assertion.ruleId === 'custom_rule') {
    const dev = ctx.topology.devices.find((d: any) => d.name === ctx.assertion.params?.deviceName);
    const passed = Boolean(dev);
    return {
      handled: true,
      passed,
      detail: passed ? 'Validación de plugin superada' : 'Dispositivo no encontrado',
    };
  }
  return { handled: false, passed: false };
}`,
};

function createStarterPack(template: TemplateKey): ResourcePack {
  const uid = createId('plugin');
  if (template === 'firewall') {
    return {
      id: `${uid}-acl-fw`,
      name: 'Firewall ACL & IDS Modular',
      version: '1.0.0',
      author: 'NetLab Builder',
      description:
        'Agrega un nodo Firewall ACL con inspección de tráfico por protocolo, comandos CLI dedicados y alertas IDS.',
      enabled: true,
      sourceFormat: 'zip',
      profiles: [],
      customDeviceTypes: [
        {
          id: 'custom-acl-fw',
          packId: `${uid}-acl-fw`,
          name: 'Firewall ACL L3',
          categoryLabel: 'SecOps',
          baseType: 'router',
          accentColor: '#F43F5E',
          defaultTtl: 64,
          interfacePrefix: 'eth',
          interfaceCount: 3,
          notes: 'Filtra paquetes según atributo aclPolicy (allow-all | block-http | strict).',
          defaultAttributes: {
            aclPolicy: 'allow-all',
            idsAlerts: true,
          },
        },
      ],
      attributeSchemas: [
        {
          key: 'aclPolicy',
          label: 'Política ACL del Firewall',
          target: 'device',
          valueType: 'select',
          options: ['allow-all', 'block-http', 'strict'],
          defaultValue: 'allow-all',
          description: 'Define qué protocolos se permiten atravesar el nodo.',
          appliesToTypes: ['router'],
          customTypeIds: ['custom-acl-fw'],
        },
        {
          key: 'idsAlerts',
          label: 'Generar Alertas IDS',
          target: 'device',
          valueType: 'boolean',
          defaultValue: true,
          description: 'Registra advertencias en el Inspector de Paquetes.',
          appliesToTypes: ['router'],
        },
      ],
      scripts: [
        {
          id: createId('scr'),
          packId: `${uid}-acl-fw`,
          path: 'scripts/main.ts',
          language: 'ts',
          enabled: true,
          compiledJs: '',
          sourceTs: `export function onCliCommand(ctx: any) {
  const tokens = ctx.tokens || [];
  if (tokens[0] === 'acl' && tokens[1] === 'policy' && tokens[2]) {
    return {
      handled: true,
      updatedAttributes: { aclPolicy: tokens[2] },
      lines: [{ kind: 'success', text: 'Política ACL actualizada a: ' + tokens[2] }],
    };
  }
  if (ctx.normalizedCommand === 'acl show') {
    const policy = String(ctx.device.customAttributes?.aclPolicy || 'allow-all');
    return {
      handled: true,
      lines: [{ kind: 'info', text: 'Política ACL activa en ' + ctx.device.name + ': ' + policy }],
    };
  }
  return { handled: false };
}

export function onPacketHop(ctx: any) {
  const attrs = ctx.device.customAttributes || {};
  const policy = String(attrs.aclPolicy || 'allow-all');
  if (policy === 'block-http' && ctx.packet.protocol === 'HTTP') {
    return {
      action: 'DROP',
      reason: 'ACL_HTTP_BLOCKED',
      annotation: 'ACL en ' + ctx.device.name + ' bloqueó HTTP hacia ' + ctx.packet.dstIp,
    };
  }
  if (policy === 'strict' && ctx.packet.protocol !== 'ARP') {
    return {
      action: 'DROP',
      reason: 'ACL_STRICT_DENY',
      annotation: 'Modo strict en ' + ctx.device.name + ' descartó ' + ctx.packet.protocol,
    };
  }
  if (attrs.idsAlerts === true) {
    return {
      action: 'ALERT',
      annotation: 'IDS ' + ctx.device.name + ': tráfico ' + ctx.packet.protocol + ' inspeccionado',
    };
  }
  return { action: 'ALLOW' };
}
`,
        },
      ],
      netpediaTopics: [
        {
          id: createId('npt'),
          packId: `${uid}-acl-fw`,
          title: 'Listas de Control de Acceso (ACL) en Firewalls L3',
          category: 'Plugin · Firewall ACL',
          level: 'Intermedio',
          summary:
            'Filtra tráfico por protocolo y política en tiempo real usando el atributo aclPolicy.',
          howItWorks: [
            'Cada salto L3 ejecuta onPacketHop dentro del Web Worker aislado.',
            'Si aclPolicy vale block-http, el firewall descarta peticiones HTTP devolviendo ACL_HTTP_BLOCKED.',
          ],
          keyTakeaways: [
            'Cambia el atributo aclPolicy desde el Inspector o ejecutando acl policy block-http.',
            'Activa idsAlerts=true para auditar cada salto en el Inspector de Paquetes.',
          ],
          cliTips: [
            { command: 'acl show', note: 'Muestra la política ACL actual del equipo.' },
            {
              command: 'acl policy block-http',
              note: 'Bloquea tráfico web HTTP manteniendo ICMP activo.',
            },
          ],
        },
      ],
      aiPromptContext:
        'Plugin Firewall ACL L3 activo: atributo "aclPolicy" (allow-all | block-http | strict) y comandos "acl show", "acl policy <modo>".',
      missions: (() => {
        const pc = createDevice('pc', 170, 220, [], 'PC-Cliente');
        pc.interfaces[0].ip = '192.168.10.10';
        pc.interfaces[0].cidr = 24;
        pc.defaultGateway = '192.168.10.1';
        pc.locked = true;

        const fw = createDevice('router', 390, 220, [pc], 'FW-ACL');
        fw.customDeviceTypeId = 'custom-acl-fw';
        fw.vendorLabel = 'Firewall ACL L3';
        fw.vendorColor = '#F43F5E';
        fw.interfaces[0].ip = '192.168.10.1';
        fw.interfaces[0].cidr = 24;
        fw.interfaces[1].ip = '10.20.0.1';
        fw.interfaces[1].cidr = 24;
        fw.customAttributes = { aclPolicy: 'allow-all', idsAlerts: true };
        fw.locked = true;

        const srv = createDevice('server', 610, 220, [pc, fw], 'SRV-Web');
        srv.interfaces[0].ip = '10.20.0.50';
        srv.interfaces[0].cidr = 24;
        srv.defaultGateway = '10.20.0.1';
        srv.services = { httpEnabled: true, httpTitle: 'Web Interna' };
        srv.locked = true;

        return [
          {
            id: `${uid}-tut-acl`,
            order: 1,
            level: 'Principiante',
            isTutorial: true,
            isCustom: true,
            packId: `${uid}-acl-fw`,
            title: 'Tutorial: Bloqueo HTTP con Firewall ACL',
            concept: 'Comandos de plugin (acl policy) e inspección L7 en salto',
            summary:
              'Aprende a cambiar la política ACL del Firewall en tiempo real desde la consola CLI para bloquear tráfico HTTP manteniendo ICMP.',
            tutorialSteps: [
              {
                id: 'fw_tut_1',
                title: '1. Selecciona el Firewall FW-ACL',
                instruction: 'Toca el nodo FW-ACL en el lienzo para abrir su CLI y atributos.',
                targetId: 'canvas',
                targetDeviceName: 'FW-ACL',
                calloutLabel: 'Toca FW-ACL',
                autoAdvanceOn: { type: 'device_selected', deviceName: 'FW-ACL' },
              },
              {
                id: 'fw_tut_2',
                title: '2. Activa la política block-http',
                instruction:
                  'Ejecuta "acl policy block-http" en la consola de FW-ACL para bloquear el tráfico web.',
                targetId: 'inspector-cli-input',
                calloutLabel: 'Escribe: acl policy block-http',
                autoAdvanceOn: {
                  type: 'attribute_equals',
                  deviceName: 'FW-ACL',
                  attributeKey: 'aclPolicy',
                  expectedValue: 'block-http',
                },
              },
              {
                id: 'fw_tut_3',
                title: '3. Valida las reglas del Firewall',
                instruction:
                  'Pulsa "Verificar Objetivos de Misión" para comprobar que ICMP funciona y HTTP queda bloqueado.',
                targetId: 'verify-button',
                calloutLabel: 'Pulsa aquí para validar',
              },
            ],
            stepsGuide: [
              'Selecciona FW-ACL y ejecuta "acl policy block-http".',
              'Pulsa Verificar Objetivos de Misión.',
            ],
            hints: ['También puedes cambiar aclPolicy desde la pestaña Configuración de FW-ACL.'],
            recommendedCommands: ['acl show', 'acl policy block-http', 'curl 10.20.0.50'],
            initialTopology: {
              devices: [pc, fw, srv],
              links: [
                {
                  id: 'fwtut_l1',
                  fromDeviceId: pc.id,
                  fromInterface: 'eth0',
                  toDeviceId: fw.id,
                  toInterface: 'eth0',
                  media: 'cat6',
                },
                {
                  id: 'fwtut_l2',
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
                id: 'fwtut_a1',
                description: 'FW-ACL tiene aclPolicy=block-http',
                type: 'attribute_check',
                deviceName: 'FW-ACL',
                attributeKey: 'aclPolicy',
                expectedValue: 'block-http',
              },
              {
                id: 'fwtut_a2',
                description: 'PC-Cliente alcanza a SRV-Web por ICMP',
                type: 'reachability',
                fromDeviceName: 'PC-Cliente',
                toTarget: 'SRV-Web',
                protocol: 'ICMP',
                expected: true,
              },
              {
                id: 'fwtut_a3',
                description: 'Tráfico HTTP hacia SRV-Web bloqueado por ACL',
                type: 'reachability',
                fromDeviceName: 'PC-Cliente',
                toTarget: 'SRV-Web',
                protocol: 'HTTP',
                expected: false,
              },
            ],
          },
        ];
      })(),
    };
  }

  if (template === 'captive') {
    return {
      id: `${uid}-captive`,
      name: 'Control de Acceso y Portal Cautivo',
      version: '1.0.0',
      author: 'NetLab Builder',
      description:
        'Controla qué hosts tienen salida a Internet (hasInternet) y autenticación en Portal Cautivo.',
      enabled: true,
      sourceFormat: 'zip',
      profiles: [],
      customDeviceTypes: [
        {
          id: 'custom-hotspot-gw',
          packId: `${uid}-captive`,
          name: 'Gateway Hotspot Portal',
          categoryLabel: 'Acceso',
          baseType: 'router',
          accentColor: '#F59E0B',
          defaultTtl: 64,
          interfacePrefix: 'eth',
          interfaceCount: 2,
          notes: 'Exige autenticación captiveAuth=true en los clientes antes de navegar.',
          defaultAttributes: { requirePortal: true },
        },
      ],
      attributeSchemas: [
        {
          key: 'hasInternet',
          label: 'Tiene acceso a Internet',
          target: 'device',
          valueType: 'boolean',
          defaultValue: true,
          appliesToTypes: ['pc', 'server'],
        },
        {
          key: 'captiveAuth',
          label: 'Sesión Portal Cautivo Activa',
          target: 'device',
          valueType: 'boolean',
          defaultValue: false,
          appliesToTypes: ['pc'],
        },
      ],
      scripts: [
        {
          id: createId('scr'),
          packId: `${uid}-captive`,
          path: 'scripts/portal.ts',
          language: 'ts',
          enabled: true,
          compiledJs: '',
          sourceTs: `export function onCliCommand(ctx: any) {
  if (ctx.normalizedCommand === 'hotspot login') {
    return {
      handled: true,
      updatedAttributes: { captiveAuth: true, hasInternet: true },
      lines: [{ kind: 'success', text: 'Usuario autenticado en el Portal Cautivo.' }],
    };
  }
  return { handled: false };
}

export function onBeforeTransmit(ctx: any) {
  if (ctx.sourceDevice.customAttributes?.hasInternet === false) {
    return {
      action: 'DROP',
      reason: 'SIN_INTERNET',
      annotation: ctx.sourceDevice.name + ' tiene hasInternet=false.',
    };
  }
  return { action: 'ALLOW' };
}

export function onPacketHop(ctx: any) {
  if (
    ctx.device.customAttributes?.requirePortal === true &&
    ctx.sourceDevice.customAttributes?.captiveAuth !== true &&
    ctx.packet.protocol === 'HTTP'
  ) {
    return {
      action: 'DROP',
      reason: 'PORTAL_CAUTIVO',
      annotation: 'Ejecuta "hotspot login" en ' + ctx.sourceDevice.name + ' para navegar.',
    };
  }
  return { action: 'ALLOW' };
}
`,
        },
      ],
      netpediaTopics: [
        {
          id: createId('npt'),
          packId: `${uid}-captive`,
          title: 'Autenticación de Portal Cautivo Hotspot',
          category: 'Plugin · Hotspot',
          level: 'Fundamentos',
          summary: 'Bloquea tráfico HTTP hasta que el cliente inicia sesión en el portal.',
          howItWorks: [
            'El Gateway verifica el atributo captiveAuth del dispositivo origen.',
            'El comando hotspot login habilita captiveAuth y hasInternet.',
          ],
          keyTakeaways: ['Usa hotspot login en la consola CLI del cliente.'],
          cliTips: [{ command: 'hotspot login', note: 'Autentica el cliente en el gateway.' }],
        },
      ],
      aiPromptContext:
        'Plugin Hotspot activo: atributos hasInternet y captiveAuth; comando "hotspot login".',
    };
  }

  if (template === 'vendor') {
    return {
      id: `${uid}-os`,
      name: 'Sistema Operativo & Comandos Nativos',
      version: '1.0.0',
      author: 'NetLab Builder',
      description: 'Añade perfiles de fabricante/SO con alias CLI nativos y banner personalizado.',
      enabled: true,
      sourceFormat: 'zip',
      profiles: [
        {
          id: createId('prof'),
          packId: `${uid}-os`,
          name: 'Juniper JunOS Router',
          brand: 'Juniper',
          deviceType: 'router',
          accentColor: '#10B981',
          promptTemplate: 'root@{name}> ',
          defaultTtl: 64,
          interfacePrefix: 'ge-0/0/',
          welcomeBanner: 'JUNOS Packet Forwarding Engine listo.',
          notes: 'Soporta show interfaces terse y show route.',
          commandAliases: {
            'show interfaces terse': 'ip addr',
            'show route': 'route -n',
          },
        },
      ],
      customDeviceTypes: [],
      attributeSchemas: [],
      scripts: [
        {
          id: createId('scr'),
          packId: `${uid}-os`,
          path: 'scripts/os_banner.ts',
          language: 'ts',
          enabled: true,
          compiledJs: '',
          sourceTs: `export function onCliCommand(ctx: any) {
  if (ctx.normalizedCommand === 'show version') {
    return {
      handled: true,
      lines: [
        { kind: 'info', text: 'Sistema Operativo de Red · Equipo: ' + ctx.device.name },
        { kind: 'output', text: 'Interfaces detectadas: ' + (ctx.device.interfaces?.length || 0) },
      ],
    };
  }
  return { handled: false };
}
`,
        },
      ],
      netpediaTopics: [],
      aiPromptContext: 'Perfil Juniper JunOS con alias "show interfaces terse" y comando "show version".',
    };
  }

  return {
    id: `${uid}-custom`,
    name: 'Mi Plugin Personalizado',
    version: '1.0.0',
    author: 'Tu Nombre',
    description: 'Plugin modular creado con NetLab Studio Plugin Tool.',
    enabled: true,
    sourceFormat: 'zip',
    profiles: [],
    customDeviceTypes: [],
    attributeSchemas: [],
    scripts: [
      {
        id: createId('scr'),
        packId: `${uid}-custom`,
        path: 'scripts/main.ts',
        language: 'ts',
        enabled: true,
        compiledJs: '',
        sourceTs: HOOK_SNIPPETS.onCliCommand,
      },
    ],
    netpediaTopics: [],
    aiPromptContext: '',
  };
}

function parseValueByType(
  raw: string,
  valueType: PluginAttributeSchema['valueType']
): PluginAttributeValue {
  if (valueType === 'boolean') return raw === 'true';
  if (valueType === 'number') {
    const n = Number(raw);
    return Number.isNaN(n) ? 0 : n;
  }
  return raw;
}

export const PluginToolView: React.FC<PluginToolViewProps> = ({
  initialPack,
  onInstallPack,
  onBackToPacks,
  onOpenImportChallenge,
}) => {
  const [draft, setDraft] = useState<ResourcePack>(() =>
    initialPack ? structuredClone(initialPack) : createStarterPack('firewall')
  );
  const [activeSection, setActiveSection] = useState<ToolSection>('identity');
  const [selectedScriptIdx, setSelectedScriptIdx] = useState(0);
  const [selectedMissionIdx, setSelectedMissionIdx] = useState(0);
  const [selectedDocIdx, setSelectedDocIdx] = useState(0);
  const [selectedPreviewFile, setSelectedPreviewFile] = useState('manifest.json');
  const [statusBanner, setStatusBanner] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Estado del probador en vivo (Web Worker Sandbox)
  const [testHook, setTestHook] = useState<PluginHookName>('onCliCommand');
  const [testDeviceName, setTestDeviceName] = useState('FW-TEST');
  const [testDeviceType, setTestDeviceType] = useState<DeviceType>('router');
  const [testAttrsJson, setTestAttrsJson] = useState(
    '{"aclPolicy": "block-http", "hasInternet": true, "firewallMode": "enforce"}'
  );
  const [testCliCommand, setTestCliCommand] = useState('acl show');
  const [testSrcIp, setTestSrcIp] = useState('192.168.1.10');
  const [testDstIp, setTestDstIp] = useState('203.0.113.50');
  const [testProtocol, setTestProtocol] = useState<PacketProtocol>('HTTP');
  const [testOutput, setTestOutput] = useState<string>('');
  const [testElapsedMs, setTestElapsedMs] = useState<number | null>(null);
  const [isTestingWorker, setIsTestingWorker] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialPack) {
      setDraft(structuredClone(initialPack));
      setSelectedScriptIdx(0);
      setSelectedMissionIdx(0);
      setSelectedDocIdx(0);
    }
  }, [initialPack]);

  const scripts = draft.scripts || [];
  const activeScript = scripts[selectedScriptIdx] || scripts[0];

  // Compilar cada script en vivo para detectar errores TypeScript al instante
  const compiledScriptsState = useMemo(() => {
    return scripts.map((scr) => {
      if (scr.language === 'js') {
        return { id: scr.id, ok: true, code: scr.sourceTs, error: undefined };
      }
      const res = transpilePluginTs(scr.sourceTs, scr.path);
      return { id: scr.id, ok: res.ok, code: res.code || '', error: res.error };
    });
  }, [scripts]);

  const activeScriptCompile = activeScript
    ? compiledScriptsState.find((c) => c.id === activeScript.id)
    : undefined;

  /** Devuelve una copia del ResourcePack con todos los scripts TS ya compilados a JS */
  const buildCompiledPack = (): { ok: boolean; pack?: ResourcePack; errors: string[] } => {
    const errors: string[] = [];
    if (!draft.name.trim()) errors.push('El nombre del plugin es obligatorio.');
    if (!draft.id.trim()) errors.push('El identificador (id) del plugin es obligatorio.');

    const nextScripts: PluginScriptAsset[] = [];
    for (const scr of scripts) {
      const compiled = compiledScriptsState.find((c) => c.id === scr.id);
      if (!compiled || !compiled.ok) {
        errors.push(compiled?.error || `Error compilando ${scr.path}`);
        continue;
      }
      nextScripts.push({
        ...scr,
        packId: draft.id.trim() || createId('pack'),
        compiledJs: compiled.code,
      });
    }

    if (errors.length > 0) {
      return { ok: false, errors };
    }

    const packId = draft.id.trim();
    const compiledPack: ResourcePack = {
      ...draft,
      id: packId,
      name: draft.name.trim(),
      version: draft.version.trim() || '1.0.0',
      enabled: true,
      isBuiltin: false,
      sourceFormat: 'zip',
      customDeviceTypes: (draft.customDeviceTypes || []).map((dt) => ({
        ...dt,
        packId,
      })),
      attributeSchemas: (draft.attributeSchemas || []).map((as) => ({
        ...as,
        packId,
      })),
      profiles: (draft.profiles || []).map((p) => ({
        ...p,
        packId,
      })),
      netpediaTopics: (draft.netpediaTopics || []).map((t) => ({
        ...t,
        packId,
        category: t.category?.trim() || `Plugin · ${draft.name.trim()}`,
      })),
      missions: (draft.missions || []).map((m, idx) => ({
        ...m,
        packId,
        isCustom: true,
        order: idx + 1,
      })),
      scripts: nextScripts,
    };

    compiledPack.manifestFiles = buildPluginZipVirtualFiles(compiledPack).map((f) => f.path);
    return { ok: true, pack: compiledPack, errors: [] };
  };

  const virtualFiles = useMemo(() => buildPluginZipVirtualFiles(draft), [draft]);
  const selectedPreviewContent =
    virtualFiles.find((f) => f.path === selectedPreviewFile)?.content ||
    virtualFiles[0]?.content ||
    '';

  const handleLoadTemplate = (tpl: TemplateKey) => {
    setDraft(createStarterPack(tpl));
    setSelectedScriptIdx(0);
    setSelectedDocIdx(0);
    setStatusBanner({
      kind: 'success',
      text: 'Plantilla base cargada en el constructor visual.',
    });
  };

  const handleImportFileIntoTool = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusBanner(null);
    try {
      if (file.name.toLowerCase().endsWith('.zip')) {
        const res = await parseAndValidatePluginZip(await file.arrayBuffer());
        if (!res.ok || !res.pack) {
          setStatusBanner({ kind: 'error', text: res.errors.join(' | ') });
        } else {
          setDraft({ ...res.pack, isBuiltin: false });
          setSelectedScriptIdx(0);
          setSelectedDocIdx(0);
          setStatusBanner({
            kind: 'success',
            text: `Plugin .ZIP "${res.pack.name}" cargado para edición visual.`,
          });
        }
      } else {
        const rawText = await file.text();
        const res = parseAndValidateResourcePackJson(rawText, {
          allowEmptyCoreCollections: true,
        });
        if (!res.ok || !res.pack) {
          setStatusBanner({ kind: 'error', text: res.errors.join(' | ') });
        } else {
          setDraft({ ...res.pack, isBuiltin: false });
          setSelectedScriptIdx(0);
          setSelectedDocIdx(0);
          setStatusBanner({
            kind: 'success',
            text: `Pack JSON "${res.pack.name}" cargado en el editor.`,
          });
        }
      }
    } catch (err) {
      setStatusBanner({ kind: 'error', text: (err as Error).message });
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadZip = async () => {
    const built = buildCompiledPack();
    if (!built.ok || !built.pack) {
      setStatusBanner({ kind: 'error', text: built.errors.join(' · ') });
      return;
    }
    await triggerPluginZipDownload(built.pack);
    setStatusBanner({
      kind: 'success',
      text: `Paquete .zip de "${built.pack.name}" generado y descargado.`,
    });
  };

  const handleInstallIntoSimulator = () => {
    const built = buildCompiledPack();
    if (!built.ok || !built.pack) {
      setStatusBanner({ kind: 'error', text: built.errors.join(' · ') });
      return;
    }
    onInstallPack(built.pack);
    setStatusBanner({
      kind: 'success',
      text: `"${built.pack.name}" compilado, instalado y activado en el simulador.`,
    });
  };

  const handleRunSandboxTest = async () => {
    if (!activeScript) {
      setTestOutput('Agrega al menos un script en la sección Scripts TypeScript.');
      return;
    }
    if (!activeScriptCompile?.ok) {
      setTestOutput(activeScriptCompile?.error || 'Corrige los errores TypeScript primero.');
      return;
    }

    let parsedAttrs: Record<string, PluginAttributeValue> = {};
    try {
      parsedAttrs = JSON.parse(testAttrsJson || '{}');
    } catch {
      setTestOutput('El JSON de atributos de prueba es inválido.');
      return;
    }

    const mockDevice = {
      id: 'dev-test',
      name: testDeviceName.trim() || 'FW-TEST',
      type: testDeviceType,
      customAttributes: parsedAttrs,
      pluginData: {},
      interfaces: [{ name: 'eth0', mac: '02:00:00:00:00:01', ip: '192.168.1.1', cidr: 24, adminUp: true }],
    };

    const payloadByHook: Record<PluginHookName, unknown> = {
      onCliCommand: {
        device: mockDevice,
        command: testCliCommand,
        normalizedCommand: testCliCommand.trim().toLowerCase(),
        tokens: testCliCommand.trim().toLowerCase().split(/\s+/).filter(Boolean),
      },
      onBeforeTransmit: {
        sourceDevice: mockDevice,
        packet: {
          protocol: testProtocol,
          srcIp: testSrcIp,
          dstIp: testDstIp,
          payloadSummary: `${testProtocol} test`,
        },
      },
      onPacketHop: {
        device: mockDevice,
        sourceDevice: mockDevice,
        ingressInterface: 'eth0',
        egressInterface: 'eth1',
        packet: {
          protocol: testProtocol,
          srcIp: testSrcIp,
          dstIp: testDstIp,
          payloadSummary: `${testProtocol} test`,
        },
      },
      onAfterDeliver: {
        sourceDevice: mockDevice,
        targetDevice: mockDevice,
        packet: {
          protocol: testProtocol,
          srcIp: testSrcIp,
          dstIp: testDstIp,
          payloadSummary: `${testProtocol} test`,
        },
      },
      onValidateAssertion: {
        assertion: { ruleId: 'custom_rule', params: { deviceName: mockDevice.name } },
        topology: { devices: [mockDevice], links: [] },
      },
    };

    setIsTestingWorker(true);
    const t0 = performance.now();
    try {
      const res = await runPluginHookInWorker(
        {
          ...activeScript,
          enabled: true,
          compiledJs: activeScriptCompile.code,
        },
        testHook,
        payloadByHook[testHook]
      );
      setTestElapsedMs(Math.round((performance.now() - t0) * 10) / 10);
      setTestOutput(JSON.stringify(res, null, 2));
    } finally {
      setIsTestingWorker(false);
    }
  };

  // Helpers CRUD de listas del constructor
  const customNodes = draft.customDeviceTypes || [];
  const attrSchemas = draft.attributeSchemas || [];
  const profiles = draft.profiles || [];
  const pluginMissions = draft.missions || [];
  const activePluginMission = pluginMissions[selectedMissionIdx] || pluginMissions[0];
  const docs = draft.netpediaTopics || [];

  const updateMissionAt = (idx: number, nextMission: MissionDefinition) => {
    const copy = [...pluginMissions];
    copy[idx] = nextMission;
    setDraft({ ...draft, missions: copy });
  };

  const navItems: Array<{
    id: ToolSection;
    label: string;
    count?: number;
    icon: React.ReactNode;
  }> = [
    { id: 'identity', label: 'Identidad', icon: <Layers className="w-3.5 h-3.5 shrink-0" /> },
    {
      id: 'nodes',
      label: 'Nodos Extendidos',
      count: customNodes.length,
      icon: <Server className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'attributes',
      label: 'Atributos',
      count: attrSchemas.length,
      icon: <Sliders className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'profiles',
      label: 'Perfiles / SO',
      count: profiles.length,
      icon: <Cpu className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'scripts',
      label: 'Scripts TypeScript',
      count: scripts.length,
      icon: <Code2 className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'tutorials',
      label: 'Tutoriales y Misiones',
      count: pluginMissions.length,
      icon: <GraduationCap className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'docs',
      label: 'NetPedia e IA',
      count: docs.length,
      icon: <BookOpen className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'schemas',
      label: 'Esquemas y Retos',
      icon: <FileJson className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'preview',
      label: 'Sandbox y .ZIP',
      count: virtualFiles.length,
      icon: <FileCode2 className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-noc-canvas text-slate-100">
      {/* Barra de trabajo superior de NetLab Studio Plugin Tool */}
      <div className="px-4 sm:px-6 py-3 sm:py-3.5 border-b border-noc-border bg-noc-surface flex flex-col xl:flex-row xl:items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToPacks}
            className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-noc-elevated hover:bg-noc-border border border-noc-border rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Complementos
          </button>

          <div className="min-w-0">
            <h1 className="font-display text-lg font-semibold text-slate-100 leading-tight truncate">
              NetLab Studio Plugin Tool
            </h1>
            <p className="text-xs text-slate-400 truncate">
              Constructor gráfico de plugins modulares .ZIP con TypeScript sandbox, atributos y NetPedia
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Cargar plantilla de plugin"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                handleLoadTemplate(e.target.value as TemplateKey);
                e.target.value = '';
              }
            }}
            className="px-3 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-200 focus:outline-none focus:border-noc-accent cursor-pointer"
          >
            <option value="" disabled>
              Plantillas rápidas...
            </option>
            <option value="firewall">Firewall ACL & IDS (TS)</option>
            <option value="captive">Portal Cautivo & Internet</option>
            <option value="vendor">Perfil Fabricante / SO CLI</option>
            <option value="blank">Proyecto en Blanco</option>
          </select>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5 text-noc-accent" />
            Abrir .ZIP / JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,.json,application/zip,application/json"
            onChange={handleImportFileIntoTool}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleInstallIntoSimulator}
            className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            Instalar en Simulador
          </button>

          <button
            type="button"
            onClick={handleDownloadZip}
            className="px-4 py-1.5 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar .ZIP
          </button>
        </div>
      </div>

      {statusBanner && (
        <div
          className={`px-6 py-2 text-xs font-medium border-b shrink-0 flex items-center justify-between gap-4 ${
            statusBanner.kind === 'error'
              ? 'bg-red-950/50 border-red-500/40 text-red-200'
              : 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-[11px] underline cursor-pointer shrink-0"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* Cuerpo principal: Sidebar de secciones + Área de edición */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {/* Sidebar de navegación del constructor */}
        <aside className="md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-noc-border bg-noc-surface p-3 flex md:flex-col gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`px-3 py-2 rounded text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-noc-elevated text-noc-accent font-semibold border border-noc-border'
                    : 'text-slate-300 hover:text-white hover:bg-noc-elevated/50 border border-transparent'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  {item.icon}
                  {item.label}
                </span>
                {typeof item.count === 'number' && (
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}

          <div className="hidden md:block mt-auto pt-4 border-t border-noc-border space-y-1.5 text-[11px] text-slate-400 px-1">
            <div className="font-semibold text-slate-300 truncate">{draft.name || 'Sin nombre'}</div>
            <div className="font-mono tabular-nums">
              v{draft.version || '1.0.0'} · {virtualFiles.length} archivos ZIP
            </div>
            <div className="text-[10px] text-slate-500 leading-relaxed">
              Los scripts TypeScript se compilan localmente en navegador y corren aislados en Web Worker.
            </div>
          </div>
        </aside>

        {/* Panel de edición de la sección activa */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-[1060px] mx-auto space-y-6">
            {/* 1. IDENTIDAD */}
            {activeSection === 'identity' && (
              <section className="space-y-5">
                <div className="border-b border-noc-border pb-3">
                  <h2 className="font-display text-lg font-semibold text-slate-100">
                    01. Identidad y Metadatos del Plugin
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Define el identificador único, versión y descripción incluidos en manifest.json.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-300">
                      Nombre del Plugin
                    </label>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-noc-surface border border-noc-border rounded text-slate-100 focus:outline-none focus:border-noc-accent"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-300">
                      Identificador único (id)
                    </label>
                    <input
                      type="text"
                      value={draft.id}
                      onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100 focus:outline-none focus:border-noc-accent"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-300">Versión</label>
                    <input
                      type="text"
                      value={draft.version}
                      onChange={(e) => setDraft({ ...draft, version: e.target.value })}
                      placeholder="1.0.0"
                      className="w-full px-3 py-2 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100 focus:outline-none focus:border-noc-accent"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-300">Autor</label>
                    <input
                      type="text"
                      value={draft.author || ''}
                      onChange={(e) => setDraft({ ...draft, author: e.target.value })}
                      placeholder="Tu Nombre o Equipo"
                      className="w-full px-3 py-2 text-xs bg-noc-surface border border-noc-border rounded text-slate-100 focus:outline-none focus:border-noc-accent"
                    />
                  </div>

                  <div className="md:col-span-2 space-y-1.5">
                    <label className="block text-xs font-medium text-slate-300">
                      Descripción
                    </label>
                    <textarea
                      rows={3}
                      value={draft.description}
                      onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-noc-surface border border-noc-border rounded text-slate-100 focus:outline-none focus:border-noc-accent resize-none"
                    />
                  </div>
                </div>

                {/* Resumen de componentes del paquete */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
                  {[
                    { label: 'Nodos Extendidos', val: customNodes.length },
                    { label: 'Atributos', val: attrSchemas.length },
                    { label: 'Perfiles Marca/SO', val: profiles.length },
                    { label: 'Scripts TS/JS', val: scripts.length },
                    { label: 'Tutoriales/Misiones', val: pluginMissions.length },
                    { label: 'Artículos NetPedia', val: docs.length },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="p-3 rounded border border-noc-border bg-noc-surface"
                    >
                      <div className="text-[11px] text-slate-400">{m.label}</div>
                      <div className="font-mono text-lg font-semibold text-slate-100 tabular-nums mt-0.5">
                        {m.val}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 2. NODOS EXTENDIDOS */}
            {activeSection === 'nodes' && (
              <section className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-noc-border pb-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-100">
                      02. Nodos Extendidos (Equipos en Paleta)
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Crea nuevos dispositivos (ej. Firewall, Portal Cautivo, IDS, Concentrador VPN) heredando un motor base L1/L2/L3.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextNode: CustomDeviceTypeDef = {
                        id: createId('node'),
                        packId: draft.id,
                        name: `Nodo Seguridad ${customNodes.length + 1}`,
                        categoryLabel: 'SecOps',
                        baseType: 'router',
                        accentColor: '#F43F5E',
                        defaultTtl: 64,
                        interfacePrefix: 'eth',
                        interfaceCount: 3,
                        notes: 'Nodo extendido personalizado.',
                        defaultAttributes: {},
                      };
                      setDraft({ ...draft, customDeviceTypes: [...customNodes, nextNode] });
                    }}
                    className="px-3.5 py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar Nodo Extendido
                  </button>
                </div>

                {customNodes.length === 0 ? (
                  <div className="p-8 rounded border border-noc-border bg-noc-surface text-center space-y-3">
                    <p className="text-xs text-slate-400">
                      Aún no has definido nodos extendidos para la paleta izquierda del laboratorio.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {customNodes.map((node, idx) => (
                      <div
                        key={node.id}
                        className="p-4 rounded border border-noc-border bg-noc-surface space-y-4"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-xs shrink-0"
                              style={{ backgroundColor: node.accentColor }}
                            />
                            <span className="font-display text-sm font-semibold text-slate-100">
                              {node.name}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {node.id} · base:{node.baseType}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                customDeviceTypes: customNodes.filter((_, i) => i !== idx),
                              })
                            }
                            className="p-1.5 text-slate-400 hover:text-red-400 cursor-pointer"
                            title="Eliminar nodo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Nombre visible</label>
                            <input
                              type="text"
                              value={node.name}
                              onChange={(e) => {
                                const copy = [...customNodes];
                                copy[idx] = { ...node, name: e.target.value };
                                setDraft({ ...draft, customDeviceTypes: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">ID interno</label>
                            <input
                              type="text"
                              value={node.id}
                              onChange={(e) => {
                                const copy = [...customNodes];
                                copy[idx] = { ...node, id: e.target.value };
                                setDraft({ ...draft, customDeviceTypes: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Tipo base del núcleo</label>
                            <select
                              value={node.baseType}
                              onChange={(e) => {
                                const copy = [...customNodes];
                                copy[idx] = { ...node, baseType: e.target.value as DeviceType };
                                setDraft({ ...draft, customDeviceTypes: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                            >
                              {BASE_TYPES.map((bt) => (
                                <option key={bt} value={bt}>
                                  {bt.toUpperCase()}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Categoría</label>
                            <input
                              type="text"
                              value={node.categoryLabel || ''}
                              onChange={(e) => {
                                const copy = [...customNodes];
                                copy[idx] = { ...node, categoryLabel: e.target.value };
                                setDraft({ ...draft, customDeviceTypes: copy });
                              }}
                              placeholder="SecOps / Firewall"
                              className="w-full px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Color acento</label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                value={node.accentColor || '#F43F5E'}
                                onChange={(e) => {
                                  const copy = [...customNodes];
                                  copy[idx] = { ...node, accentColor: e.target.value };
                                  setDraft({ ...draft, customDeviceTypes: copy });
                                }}
                                className="h-7 w-9 bg-noc-canvas border border-noc-border rounded cursor-pointer"
                              />
                              <input
                                type="text"
                                value={node.accentColor}
                                onChange={(e) => {
                                  const copy = [...customNodes];
                                  copy[idx] = { ...node, accentColor: e.target.value };
                                  setDraft({ ...draft, customDeviceTypes: copy });
                                }}
                                className="flex-1 px-2 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                              />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Puertos iniciales</label>
                            <input
                              type="number"
                              min={1}
                              max={12}
                              value={node.interfaceCount ?? 2}
                              onChange={(e) => {
                                const copy = [...customNodes];
                                copy[idx] = {
                                  ...node,
                                  interfaceCount: Math.max(1, Number(e.target.value) || 1),
                                };
                                setDraft({ ...draft, customDeviceTypes: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Prefijo interfaz</label>
                            <input
                              type="text"
                              value={node.interfacePrefix || 'eth'}
                              onChange={(e) => {
                                const copy = [...customNodes];
                                copy[idx] = { ...node, interfacePrefix: e.target.value };
                                setDraft({ ...draft, customDeviceTypes: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">TTL predeterminado</label>
                            <input
                              type="number"
                              min={1}
                              max={255}
                              value={node.defaultTtl ?? 64}
                              onChange={(e) => {
                                const copy = [...customNodes];
                                copy[idx] = {
                                  ...node,
                                  defaultTtl: Math.max(1, Number(e.target.value) || 64),
                                };
                                setDraft({ ...draft, customDeviceTypes: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Notas técnicas</label>
                            <input
                              type="text"
                              value={node.notes || ''}
                              onChange={(e) => {
                                const copy = [...customNodes];
                                copy[idx] = { ...node, notes: e.target.value };
                                setDraft({ ...draft, customDeviceTypes: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">
                              Atributos iniciales (JSON)
                            </label>
                            <input
                              type="text"
                              defaultValue={JSON.stringify(node.defaultAttributes || {})}
                              onBlur={(e) => {
                                try {
                                  const parsed = JSON.parse(e.target.value || '{}');
                                  const copy = [...customNodes];
                                  copy[idx] = { ...node, defaultAttributes: parsed };
                                  setDraft({ ...draft, customDeviceTypes: copy });
                                } catch {
                                  // Ignorar JSON inválido en edición temporal
                                }
                              }}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* 3. ATRIBUTOS PERSONALIZADOS */}
            {activeSection === 'attributes' && (
              <section className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-noc-border pb-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-100">
                      03. Esquemas de Atributos Personalizados
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Los atributos definidos aquí aparecen automáticamente como controles en el Inspector del equipo y en el CLI (set attr).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextAttr: PluginAttributeSchema = {
                        key: `customFlag${attrSchemas.length + 1}`,
                        label: `Atributo ${attrSchemas.length + 1}`,
                        target: 'device',
                        valueType: 'boolean',
                        defaultValue: false,
                        appliesToTypes: ['pc', 'router'],
                        packId: draft.id,
                      };
                      setDraft({ ...draft, attributeSchemas: [...attrSchemas, nextAttr] });
                    }}
                    className="px-3.5 py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar Atributo
                  </button>
                </div>

                {attrSchemas.length === 0 ? (
                  <div className="p-8 rounded border border-noc-border bg-noc-surface text-center">
                    <p className="text-xs text-slate-400">
                      No hay atributos declarados todavía (ej. hasInternet, captivePortalAuthenticated, vpnActive).
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {attrSchemas.map((attr, idx) => (
                      <div
                        key={`${attr.key}-${idx}`}
                        className="p-4 rounded border border-noc-border bg-noc-surface space-y-3"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="font-mono text-xs text-noc-accent">
                            {attr.key} · {attr.valueType} · default={String(attr.defaultValue)}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                attributeSchemas: attrSchemas.filter((_, i) => i !== idx),
                              })
                            }
                            className="p-1 text-slate-400 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Clave (key)</label>
                            <input
                              type="text"
                              value={attr.key}
                              onChange={(e) => {
                                const copy = [...attrSchemas];
                                copy[idx] = { ...attr, key: e.target.value };
                                setDraft({ ...draft, attributeSchemas: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Etiqueta en UI</label>
                            <input
                              type="text"
                              value={attr.label}
                              onChange={(e) => {
                                const copy = [...attrSchemas];
                                copy[idx] = { ...attr, label: e.target.value };
                                setDraft({ ...draft, attributeSchemas: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Tipo de dato</label>
                            <select
                              value={attr.valueType}
                              onChange={(e) => {
                                const vt = e.target.value as PluginAttributeSchema['valueType'];
                                const copy = [...attrSchemas];
                                copy[idx] = {
                                  ...attr,
                                  valueType: vt,
                                  defaultValue:
                                    vt === 'boolean' ? false : vt === 'number' ? 0 : '',
                                  options: vt === 'select' ? attr.options || ['opt1', 'opt2'] : undefined,
                                };
                                setDraft({ ...draft, attributeSchemas: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                            >
                              <option value="boolean">Booleano (true/false)</option>
                              <option value="string">Texto (string)</option>
                              <option value="number">Numérico (number)</option>
                              <option value="select">Lista de opciones (select)</option>
                            </select>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Valor inicial</label>
                            <input
                              type="text"
                              value={String(attr.defaultValue)}
                              onChange={(e) => {
                                const copy = [...attrSchemas];
                                copy[idx] = {
                                  ...attr,
                                  defaultValue: parseValueByType(e.target.value, attr.valueType),
                                };
                                setDraft({ ...draft, attributeSchemas: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>
                        </div>

                        {attr.valueType === 'select' && (
                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">
                              Opciones separadas por coma
                            </label>
                            <input
                              type="text"
                              value={(attr.options || []).join(', ')}
                              onChange={(e) => {
                                const copy = [...attrSchemas];
                                copy[idx] = {
                                  ...attr,
                                  options: e.target.value
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                };
                                setDraft({ ...draft, attributeSchemas: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] text-slate-400">Aplica a:</span>
                            {BASE_TYPES.map((bt) => {
                              const checked = (attr.appliesToTypes || []).includes(bt);
                              return (
                                <button
                                  key={bt}
                                  type="button"
                                  onClick={() => {
                                    const current = attr.appliesToTypes || [];
                                    const nextTypes = checked
                                      ? current.filter((t) => t !== bt)
                                      : [...current, bt];
                                    const copy = [...attrSchemas];
                                    copy[idx] = { ...attr, appliesToTypes: nextTypes };
                                    setDraft({ ...draft, attributeSchemas: copy });
                                  }}
                                  className={`px-2 py-0.5 text-[10px] font-mono rounded border cursor-pointer ${
                                    checked
                                      ? 'bg-noc-accent text-noc-accent-text border-noc-accent font-semibold'
                                      : 'bg-noc-canvas border-noc-border text-slate-400'
                                  }`}
                                >
                                  {bt.toUpperCase()}
                                </button>
                              );
                            })}
                          </div>
                          <input
                            type="text"
                            value={attr.description || ''}
                            onChange={(e) => {
                              const copy = [...attrSchemas];
                              copy[idx] = { ...attr, description: e.target.value };
                              setDraft({ ...draft, attributeSchemas: copy });
                            }}
                            placeholder="Descripción breve para el usuario..."
                            className="flex-1 min-w-[200px] px-2.5 py-1 text-xs bg-noc-canvas border border-noc-border rounded text-slate-200"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* 4. PERFILES MARCA / SO */}
            {activeSection === 'profiles' && (
              <section className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-noc-border pb-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-100">
                      04. Perfiles de Fabricante y Sistema Operativo
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Personaliza prompt CLI, banner de bienvenida, TTL y alias de comandos por marca.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextProf: VendorProfile = {
                        id: createId('prof'),
                        packId: draft.id,
                        name: `Perfil OS ${profiles.length + 1}`,
                        brand: 'CustomOS',
                        deviceType: 'router',
                        accentColor: '#38BDF8',
                        promptTemplate: '{name}# ',
                        defaultTtl: 64,
                        welcomeBanner: 'Sistema listo.',
                        commandAliases: {},
                      };
                      setDraft({ ...draft, profiles: [...profiles, nextProf] });
                    }}
                    className="px-3.5 py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar Perfil OS
                  </button>
                </div>

                {profiles.length === 0 ? (
                  <div className="p-8 rounded border border-noc-border bg-noc-surface text-center">
                    <p className="text-xs text-slate-400">
                      Sin perfiles de fabricante añadidos (opcional si el plugin usa nodos extendidos o scripts).
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {profiles.map((prof, idx) => (
                      <div
                        key={prof.id}
                        className="p-4 rounded border border-noc-border bg-noc-surface space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-100">
                            {prof.name} · {prof.brand}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                profiles: profiles.filter((_, i) => i !== idx),
                              })
                            }
                            className="p-1 text-slate-400 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <input
                            type="text"
                            value={prof.name}
                            onChange={(e) => {
                              const copy = [...profiles];
                              copy[idx] = { ...prof, name: e.target.value };
                              setDraft({ ...draft, profiles: copy });
                            }}
                            placeholder="Nombre del perfil"
                            className="px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                          />
                          <input
                            type="text"
                            value={prof.brand}
                            onChange={(e) => {
                              const copy = [...profiles];
                              copy[idx] = { ...prof, brand: e.target.value };
                              setDraft({ ...draft, profiles: copy });
                            }}
                            placeholder="Marca (ej. Cisco, MikroTik)"
                            className="px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                          />
                          <select
                            value={prof.deviceType}
                            onChange={(e) => {
                              const copy = [...profiles];
                              copy[idx] = {
                                ...prof,
                                deviceType: e.target.value as DeviceType,
                              };
                              setDraft({ ...draft, profiles: copy });
                            }}
                            className="px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                          >
                            {BASE_TYPES.map((bt) => (
                              <option key={bt} value={bt}>
                                {bt.toUpperCase()}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={prof.promptTemplate}
                            onChange={(e) => {
                              const copy = [...profiles];
                              copy[idx] = { ...prof, promptTemplate: e.target.value };
                              setDraft({ ...draft, profiles: copy });
                            }}
                            placeholder="Prompt ({name}> )"
                            className="px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                          />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={prof.welcomeBanner}
                            onChange={(e) => {
                              const copy = [...profiles];
                              copy[idx] = { ...prof, welcomeBanner: e.target.value };
                              setDraft({ ...draft, profiles: copy });
                            }}
                            placeholder="Banner de bienvenida"
                            className="px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                          />
                          <input
                            type="text"
                            defaultValue={JSON.stringify(prof.commandAliases || {})}
                            onBlur={(e) => {
                              try {
                                const parsed = JSON.parse(e.target.value || '{}');
                                const copy = [...profiles];
                                copy[idx] = { ...prof, commandAliases: parsed };
                                setDraft({ ...draft, profiles: copy });
                              } catch {
                                // Ignorar JSON inválido
                              }
                            }}
                            placeholder='Alias JSON ej. {"sh ip int br": "ip addr"}'
                            className="px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* 5. SCRIPTS TYPESCRIPT */}
            {activeSection === 'scripts' && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-noc-border pb-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-100">
                      05. Scripts TypeScript en Web Worker Sandbox
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Escribe lógica de Firewalls, IDS, Portales Cautivos, comandos CLI o validadores de misión con transpilación TS instantánea.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextPath = `scripts/modulo_${scripts.length + 1}.ts`;
                      const nextScr: PluginScriptAsset = {
                        id: createId('scr'),
                        packId: draft.id,
                        path: nextPath,
                        language: 'ts',
                        sourceTs: HOOK_SNIPPETS.onPacketHop,
                        compiledJs: '',
                        enabled: true,
                      };
                      setDraft({ ...draft, scripts: [...scripts, nextScr] });
                      setSelectedScriptIdx(scripts.length);
                    }}
                    className="px-3.5 py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Nuevo Archivo .ts
                  </button>
                </div>

                {/* Selector de pestañas de archivos .ts */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {scripts.map((scr, idx) => {
                    const comp = compiledScriptsState.find((c) => c.id === scr.id);
                    const isSel = idx === selectedScriptIdx;
                    return (
                      <div
                        key={scr.id}
                        className={`inline-flex items-center rounded border text-xs ${
                          isSel
                            ? 'border-noc-accent bg-noc-elevated text-slate-100'
                            : 'border-noc-border bg-noc-surface text-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedScriptIdx(idx)}
                          className="px-3 py-1.5 font-mono cursor-pointer whitespace-nowrap"
                        >
                          {scr.path}
                          <span
                            className={`ml-2 text-[10px] ${
                              comp?.ok ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {comp?.ok ? 'OK' : 'ERROR'}
                          </span>
                        </button>
                        {scripts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = scripts.filter((_, i) => i !== idx);
                              setDraft({ ...draft, scripts: next });
                              setSelectedScriptIdx(0);
                            }}
                            className="pr-2 text-slate-400 hover:text-red-400 cursor-pointer"
                            title="Eliminar archivo"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {activeScript && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400">Ruta:</span>
                        <input
                          type="text"
                          value={activeScript.path}
                          onChange={(e) => {
                            const copy = [...scripts];
                            copy[selectedScriptIdx] = {
                              ...activeScript,
                              path: e.target.value,
                            };
                            setDraft({ ...draft, scripts: copy });
                          }}
                          className="px-2.5 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[11px] text-slate-400 mr-1">Insertar hook:</span>
                        {(Object.keys(HOOK_SNIPPETS) as PluginHookName[]).map((hk) => (
                          <button
                            key={hk}
                            type="button"
                            onClick={() => {
                              const copy = [...scripts];
                              copy[selectedScriptIdx] = {
                                ...activeScript,
                                sourceTs: `${activeScript.sourceTs.trimEnd()}\n\n${HOOK_SNIPPETS[hk]}\n`,
                              };
                              setDraft({ ...draft, scripts: copy });
                            }}
                            className="px-2 py-1 text-[10px] font-mono bg-noc-elevated hover:bg-noc-border text-noc-accent border border-noc-border rounded cursor-pointer whitespace-nowrap"
                          >
                            +{hk}
                          </button>
                        ))}
                      </div>
                    </div>

                    <textarea
                      rows={16}
                      spellCheck={false}
                      value={activeScript.sourceTs}
                      onChange={(e) => {
                        const copy = [...scripts];
                        copy[selectedScriptIdx] = {
                          ...activeScript,
                          sourceTs: e.target.value,
                        };
                        setDraft({ ...draft, scripts: copy });
                      }}
                      className="w-full p-4 font-mono text-xs bg-noc-surface border border-noc-border rounded text-slate-100 focus:outline-none focus:border-noc-accent leading-relaxed"
                    />

                    <div
                      className={`p-3 rounded border text-xs font-mono ${
                        activeScriptCompile?.ok
                          ? 'border-emerald-500/40 bg-emerald-950/20 text-emerald-300'
                          : 'border-red-500/40 bg-red-950/30 text-red-300'
                      }`}
                    >
                      {activeScriptCompile?.ok
                        ? `Transpilación TypeScript correcta (${activeScriptCompile.code.length} bytes JS compilados en memoria).`
                        : activeScriptCompile?.error}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* 5B. TUTORIALES INTERACTIVOS Y MISIONES DEL PLUGIN */}
            {activeSection === 'tutorials' && (
              <section className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-noc-border pb-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-100">
                      06. Tutoriales Interactivos y Misiones del Plugin
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Incluye guías interactivas que señalan dónde tocar y avanzan automáticamente al ejecutar comandos o conectar nodos.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const created = createDefaultTutorialMission(
                          draft.id,
                          pluginMissions.length,
                          true
                        );
                        setDraft({ ...draft, missions: [...pluginMissions, created] });
                        setSelectedMissionIdx(pluginMissions.length);
                      }}
                      className="px-3.5 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Nuevo Tutorial Interactivo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const created = createDefaultTutorialMission(
                          draft.id,
                          pluginMissions.length,
                          false
                        );
                        setDraft({ ...draft, missions: [...pluginMissions, created] });
                        setSelectedMissionIdx(pluginMissions.length);
                      }}
                      className="px-3.5 py-2 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-noc-accent" />
                      Nueva Misión
                    </button>
                  </div>
                </div>

                {pluginMissions.length === 0 ? (
                  <div className="p-8 rounded border border-noc-border bg-noc-surface text-center space-y-2">
                    <p className="text-xs text-slate-300">
                      Este plugin aún no incluye tutoriales interactivos ni misiones propias.
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Crea un Tutorial Interactivo para enseñar a tus usuarios cómo usar los nodos y comandos del plugin paso a paso.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {/* Selector de tutoriales/misiones */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {pluginMissions.map((m, idx) => (
                        <div
                          key={m.id}
                          className={`inline-flex items-center rounded border text-xs ${
                            idx === selectedMissionIdx
                              ? 'border-noc-accent bg-noc-elevated text-slate-100'
                              : 'border-noc-border bg-noc-surface text-slate-300'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedMissionIdx(idx)}
                            className="px-3 py-1.5 cursor-pointer inline-flex items-center gap-1.5"
                          >
                            {m.isTutorial && (
                              <span className="font-mono text-[10px] text-amber-300 font-semibold">
                                TUTORIAL
                              </span>
                            )}
                            <span>{m.title}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDraft({
                                ...draft,
                                missions: pluginMissions.filter((_, i) => i !== idx),
                              });
                              setSelectedMissionIdx(0);
                            }}
                            className="pr-2 text-slate-400 hover:text-red-400 cursor-pointer"
                            title="Eliminar tutorial o misión"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {activePluginMission && (() => {
                      const mIdx = pluginMissions.indexOf(activePluginMission);
                      const steps = activePluginMission.tutorialSteps || [];
                      const devices = activePluginMission.initialTopology.devices;
                      const links = activePluginMission.initialTopology.links;
                      const assertions = activePluginMission.assertions;

                      const updateTrigger = (
                        stepIdx: number,
                        nextTrigger: TutorialStepAutoTrigger | undefined
                      ) => {
                        const copy = [...steps];
                        copy[stepIdx] = { ...copy[stepIdx], autoAdvanceOn: nextTrigger };
                        updateMissionAt(mIdx, { ...activePluginMission, tutorialSteps: copy });
                      };

                      return (
                        <div className="space-y-5">
                          {/* Metadatos del tutorial / misión */}
                          <div className="p-4 rounded border border-noc-border bg-noc-surface space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <h3 className="font-display text-sm font-semibold text-slate-100">
                                Datos Generales
                              </h3>
                              <label className="inline-flex items-center gap-2 text-xs text-amber-300 font-medium cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(activePluginMission.isTutorial)}
                                  onChange={(e) =>
                                    updateMissionAt(mIdx, {
                                      ...activePluginMission,
                                      isTutorial: e.target.checked,
                                    })
                                  }
                                />
                                Marcar como Tutorial Interactivo Guiado
                              </label>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                              <div className="md:col-span-2 space-y-1">
                                <label className="text-[11px] text-slate-400">Título</label>
                                <input
                                  type="text"
                                  value={activePluginMission.title}
                                  onChange={(e) =>
                                    updateMissionAt(mIdx, {
                                      ...activePluginMission,
                                      title: e.target.value,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[11px] text-slate-400">Nivel</label>
                                <select
                                  value={activePluginMission.level}
                                  onChange={(e) =>
                                    updateMissionAt(mIdx, {
                                      ...activePluginMission,
                                      level: e.target.value as MissionDefinition['level'],
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                                >
                                  <option value="Principiante">Principiante</option>
                                  <option value="Básico">Básico</option>
                                  <option value="Intermedio">Intermedio</option>
                                  <option value="Avanzado">Avanzado</option>
                                </select>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <div className="space-y-1">
                                <label className="text-[11px] text-slate-400">Concepto clave</label>
                                <input
                                  type="text"
                                  value={activePluginMission.concept}
                                  onChange={(e) =>
                                    updateMissionAt(mIdx, {
                                      ...activePluginMission,
                                      concept: e.target.value,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[11px] text-slate-400">
                                  Comandos recomendados (separados por coma)
                                </label>
                                <input
                                  type="text"
                                  value={(activePluginMission.recommendedCommands || []).join(', ')}
                                  onChange={(e) =>
                                    updateMissionAt(mIdx, {
                                      ...activePluginMission,
                                      recommendedCommands: e.target.value
                                        .split(',')
                                        .map((s) => s.trim())
                                        .filter(Boolean),
                                    })
                                  }
                                  placeholder="portal auth, ping 10.0.0.1"
                                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                                />
                              </div>
                            </div>

                            <div className="space-y-1">
                              <label className="text-[11px] text-slate-400">Descripción / Resumen</label>
                              <textarea
                                rows={2}
                                value={activePluginMission.summary}
                                onChange={(e) =>
                                  updateMissionAt(mIdx, {
                                    ...activePluginMission,
                                    summary: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100 resize-none"
                              />
                            </div>
                          </div>

                          {/* Pasos Interactivos del Tutorial */}
                          <div className="p-4 rounded border border-amber-500/40 bg-noc-surface space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <h3 className="font-display text-sm font-semibold text-amber-300">
                                  Pasos Interactivos en Pantalla ({steps.length})
                                </h3>
                                <p className="text-[11px] text-slate-400">
                                  Cada paso ilumina el elemento indicado en 2D/3D y PC/Móvil y avanza al cumplirse su condición.
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextStep: InteractiveTutorialStep = {
                                    id: createId('tstep'),
                                    title: `Paso ${steps.length + 1}`,
                                    instruction: 'Indica al usuario qué elemento debe tocar o configurar.',
                                    targetId: 'canvas',
                                    targetDeviceName: devices[0]?.name || '',
                                    calloutLabel: 'Toca aquí',
                                  };
                                  updateMissionAt(mIdx, {
                                    ...activePluginMission,
                                    isTutorial: true,
                                    tutorialSteps: [...steps, nextStep],
                                  });
                                }}
                                className="px-3 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Agregar Paso Interactivo
                              </button>
                            </div>

                            {steps.length === 0 ? (
                              <p className="text-xs text-slate-500 py-2">
                                Sin pasos interactivos todavía. Agrega pasos para activar el foco visual guiado.
                              </p>
                            ) : (
                              <div className="space-y-3">
                                {steps.map((step, sIdx) => {
                                  const trig = step.autoAdvanceOn;
                                  return (
                                    <div
                                      key={step.id}
                                      className="p-3 rounded border border-noc-border bg-noc-canvas space-y-2.5"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono text-[11px] font-semibold text-amber-300">
                                          Paso #{sIdx + 1}
                                        </span>
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            disabled={sIdx === 0}
                                            onClick={() => {
                                              const copy = [...steps];
                                              [copy[sIdx - 1], copy[sIdx]] = [copy[sIdx], copy[sIdx - 1]];
                                              updateMissionAt(mIdx, {
                                                ...activePluginMission,
                                                tutorialSteps: copy,
                                              });
                                            }}
                                            className="p-1 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                                            title="Subir paso"
                                          >
                                            <ArrowUp className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={sIdx === steps.length - 1}
                                            onClick={() => {
                                              const copy = [...steps];
                                              [copy[sIdx + 1], copy[sIdx]] = [copy[sIdx], copy[sIdx + 1]];
                                              updateMissionAt(mIdx, {
                                                ...activePluginMission,
                                                tutorialSteps: copy,
                                              });
                                            }}
                                            className="p-1 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                                            title="Bajar paso"
                                          >
                                            <ArrowDown className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateMissionAt(mIdx, {
                                                ...activePluginMission,
                                                tutorialSteps: steps.filter((_, i) => i !== sIdx),
                                              })
                                            }
                                            className="p-1 text-slate-400 hover:text-red-400 cursor-pointer"
                                            title="Eliminar paso"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                        <div className="space-y-1">
                                          <label className="text-[11px] text-slate-400">Título corto</label>
                                          <input
                                            type="text"
                                            value={step.title}
                                            onChange={(e) => {
                                              const copy = [...steps];
                                              copy[sIdx] = { ...step, title: e.target.value };
                                              updateMissionAt(mIdx, {
                                                ...activePluginMission,
                                                tutorialSteps: copy,
                                              });
                                            }}
                                            className="w-full px-2 py-1.5 text-xs bg-noc-surface border border-noc-border rounded text-slate-100"
                                          />
                                        </div>
                                        <div className="space-y-1">
                                          <label className="text-[11px] text-slate-400">
                                            Elemento a señalar (UI / Lienzo)
                                          </label>
                                          <select
                                            value={step.targetId || 'canvas'}
                                            onChange={(e) => {
                                              const copy = [...steps];
                                              copy[sIdx] = {
                                                ...step,
                                                targetId: e.target.value as TutorialTargetId,
                                              };
                                              updateMissionAt(mIdx, {
                                                ...activePluginMission,
                                                tutorialSteps: copy,
                                              });
                                            }}
                                            className="w-full px-2 py-1.5 text-xs bg-noc-surface border border-noc-border rounded text-slate-100"
                                          >
                                            {TUTORIAL_TARGET_OPTIONS.map((opt) => (
                                              <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                              </option>
                                            ))}
                                          </select>
                                        </div>
                                        <div className="space-y-1">
                                          <label className="text-[11px] text-slate-400">
                                            Etiqueta flotante (Callout)
                                          </label>
                                          <input
                                            type="text"
                                            value={step.calloutLabel || ''}
                                            onChange={(e) => {
                                              const copy = [...steps];
                                              copy[sIdx] = { ...step, calloutLabel: e.target.value };
                                              updateMissionAt(mIdx, {
                                                ...activePluginMission,
                                                tutorialSteps: copy,
                                              });
                                            }}
                                            placeholder="Ej. Toca aquí / Ejecuta portal auth"
                                            className="w-full px-2 py-1.5 text-xs bg-noc-surface border border-noc-border rounded text-slate-100"
                                          />
                                        </div>
                                      </div>

                                      {(step.targetId === 'canvas' || !step.targetId) && (
                                        <div className="space-y-1">
                                          <label className="text-[11px] text-slate-400">
                                            Nombre del equipo a señalar en el lienzo (opcional)
                                          </label>
                                          <input
                                            type="text"
                                            value={step.targetDeviceName || ''}
                                            onChange={(e) => {
                                              const copy = [...steps];
                                              copy[sIdx] = {
                                                ...step,
                                                targetDeviceName: e.target.value || undefined,
                                              };
                                              updateMissionAt(mIdx, {
                                                ...activePluginMission,
                                                tutorialSteps: copy,
                                              });
                                            }}
                                            placeholder="Ej. PC-1 o FW-Portal (vacío = todo el lienzo)"
                                            className="w-full px-2 py-1.5 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                                          />
                                        </div>
                                      )}

                                      {step.targetId === 'add-custom-node' && (
                                        <div className="space-y-1">
                                          <label className="text-[11px] text-slate-400">
                                            ID del nodo personalizado en la caja de herramientas
                                          </label>
                                          <select
                                            value={step.targetCustomTypeId || customNodes[0]?.id || ''}
                                            onChange={(e) => {
                                              const copy = [...steps];
                                              copy[sIdx] = {
                                                ...step,
                                                targetCustomTypeId: e.target.value || undefined,
                                              };
                                              updateMissionAt(mIdx, {
                                                ...activePluginMission,
                                                tutorialSteps: copy,
                                              });
                                            }}
                                            className="w-full px-2 py-1.5 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                                          >
                                            <option value="">-- Seleccionar nodo del plugin --</option>
                                            {customNodes.map((cn) => (
                                              <option key={cn.id} value={cn.id}>
                                                {cn.name} ({cn.id})
                                              </option>
                                            ))}
                                          </select>
                                        </div>
                                      )}

                                      <div className="space-y-1">
                                        <label className="text-[11px] text-slate-400">
                                          Instrucción mostrada al usuario
                                        </label>
                                        <input
                                          type="text"
                                          value={step.instruction}
                                          onChange={(e) => {
                                            const copy = [...steps];
                                            copy[sIdx] = { ...step, instruction: e.target.value };
                                            updateMissionAt(mIdx, {
                                              ...activePluginMission,
                                              tutorialSteps: copy,
                                            });
                                          }}
                                          className="w-full px-2 py-1.5 text-xs bg-noc-surface border border-noc-border rounded text-slate-100"
                                        />
                                      </div>

                                      {/* Trigger de avance automático */}
                                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1 border-t border-noc-border/60">
                                        <div className="space-y-1">
                                          <label className="text-[11px] text-slate-400">
                                            Avance automático al detectar
                                          </label>
                                          <select
                                            value={trig?.type || 'none'}
                                            onChange={(e) => {
                                              const t = e.target.value;
                                              if (t === 'none') updateTrigger(sIdx, undefined);
                                              else if (t === 'device_selected')
                                                updateTrigger(sIdx, {
                                                  type: 'device_selected',
                                                  deviceName: devices[0]?.name || '',
                                                });
                                              else if (t === 'tool_active')
                                                updateTrigger(sIdx, {
                                                  type: 'tool_active',
                                                  tool: 'wire-cat6',
                                                });
                                              else if (t === 'min_devices')
                                                updateTrigger(sIdx, {
                                                  type: 'min_devices',
                                                  deviceType: 'pc',
                                                  count: devices.length + 1,
                                                });
                                              else if (t === 'link_exists')
                                                updateTrigger(sIdx, {
                                                  type: 'link_exists',
                                                  minLinks: links.length + 1,
                                                });
                                              else if (t === 'cli_executed')
                                                updateTrigger(sIdx, {
                                                  type: 'cli_executed',
                                                  commandContains: '',
                                                });
                                              else if (t === 'attribute_equals')
                                                updateTrigger(sIdx, {
                                                  type: 'attribute_equals',
                                                  deviceName: devices[0]?.name || '',
                                                  attributeKey: attrSchemas[0]?.key || 'aclPolicy',
                                                  expectedValue: true,
                                                });
                                              else if (t === 'trace_recorded')
                                                updateTrigger(sIdx, {
                                                  type: 'trace_recorded',
                                                  requireSuccess: true,
                                                });
                                              else if (t === 'ip_configured')
                                                updateTrigger(sIdx, {
                                                  type: 'ip_configured',
                                                  deviceName: devices[0]?.name || '',
                                                });
                                            }}
                                            className="w-full px-2 py-1.5 text-xs bg-noc-surface border border-noc-border rounded text-slate-100"
                                          >
                                            <option value="none">Manual (botón Siguiente)</option>
                                            <option value="device_selected">Seleccionar equipo</option>
                                            <option value="min_devices">Agregar equipo en lienzo</option>
                                            <option value="tool_active">Activar herramienta</option>
                                            <option value="link_exists">Conectar cable</option>
                                            <option value="cli_executed">Ejecutar comando CLI</option>
                                            <option value="attribute_equals">Cambio de atributo de plugin</option>
                                            <option value="ip_configured">Configurar IPv4 en equipo</option>
                                            <option value="trace_recorded">Completar ping/traza</option>
                                          </select>
                                        </div>

                                        {trig?.type === 'device_selected' && (
                                          <div className="md:col-span-2 space-y-1">
                                            <label className="text-[11px] text-slate-400">
                                              Equipo esperado (nombre)
                                            </label>
                                            <input
                                              type="text"
                                              value={trig.deviceName || ''}
                                              onChange={(e) =>
                                                updateTrigger(sIdx, {
                                                  ...trig,
                                                  deviceName: e.target.value,
                                                })
                                              }
                                              className="w-full px-2 py-1.5 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                                            />
                                          </div>
                                        )}

                                        {trig?.type === 'cli_executed' && (
                                          <div className="md:col-span-2 space-y-1">
                                            <label className="text-[11px] text-slate-400">
                                              El comando CLI debe contener
                                            </label>
                                            <input
                                              type="text"
                                              value={trig.commandContains || ''}
                                              onChange={(e) =>
                                                updateTrigger(sIdx, {
                                                  ...trig,
                                                  commandContains: e.target.value,
                                                })
                                              }
                                              placeholder="ej. ping o portal auth"
                                              className="w-full px-2 py-1.5 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                                            />
                                          </div>
                                        )}

                                        {trig?.type === 'tool_active' && (
                                          <div className="md:col-span-2 space-y-1">
                                            <label className="text-[11px] text-slate-400">
                                              Herramienta esperada
                                            </label>
                                            <select
                                              value={trig.tool}
                                              onChange={(e) =>
                                                updateTrigger(sIdx, {
                                                  ...trig,
                                                  tool: e.target.value as 'select' | 'wire-cat6' | 'wire-fiber' | 'quick-ping',
                                                })
                                              }
                                              className="w-full px-2 py-1.5 text-xs bg-noc-surface border border-noc-border rounded text-slate-100"
                                            >
                                              <option value="select">Seleccionar</option>
                                              <option value="wire-cat6">Cable Cat6</option>
                                              <option value="wire-fiber">Fibra Óptica</option>
                                              <option value="quick-ping">Ping Rápido</option>
                                            </select>
                                          </div>
                                        )}

                                        {trig?.type === 'min_devices' && (
                                          <div className="md:col-span-2 grid grid-cols-2 gap-2">
                                            <div className="space-y-1">
                                              <label className="text-[11px] text-slate-400">Tipo</label>
                                              <select
                                                value={trig.deviceType || ''}
                                                onChange={(e) =>
                                                  updateTrigger(sIdx, {
                                                    ...trig,
                                                    deviceType: (e.target.value || undefined) as DeviceType | undefined,
                                                  })
                                                }
                                                className="w-full px-2 py-1.5 text-xs bg-noc-surface border border-noc-border rounded text-slate-100"
                                              >
                                                <option value="">Cualquiera</option>
                                                {BASE_TYPES.map((bt) => (
                                                  <option key={bt} value={bt}>
                                                    {bt.toUpperCase()}
                                                  </option>
                                                ))}
                                              </select>
                                            </div>
                                            <div className="space-y-1">
                                              <label className="text-[11px] text-slate-400">Cantidad mínima</label>
                                              <input
                                                type="number"
                                                min={1}
                                                value={trig.count}
                                                onChange={(e) =>
                                                  updateTrigger(sIdx, {
                                                    ...trig,
                                                    count: Math.max(1, Number(e.target.value) || 1),
                                                  })
                                                }
                                                className="w-full px-2 py-1.5 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                                              />
                                            </div>
                                          </div>
                                        )}

                                        {trig?.type === 'link_exists' && (
                                          <div className="md:col-span-2 space-y-1">
                                            <label className="text-[11px] text-slate-400">
                                              Mínimo de enlaces totales
                                            </label>
                                            <input
                                              type="number"
                                              min={1}
                                              value={trig.minLinks}
                                              onChange={(e) =>
                                                updateTrigger(sIdx, {
                                                  ...trig,
                                                  minLinks: Math.max(1, Number(e.target.value) || 1),
                                                })
                                              }
                                              className="w-full px-2 py-1.5 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                                            />
                                          </div>
                                        )}

                                        {trig?.type === 'attribute_equals' && (
                                          <div className="md:col-span-2 grid grid-cols-3 gap-2">
                                            <div className="space-y-1">
                                              <label className="text-[11px] text-slate-400">Equipo</label>
                                              <input
                                                type="text"
                                                value={trig.deviceName || ''}
                                                onChange={(e) =>
                                                  updateTrigger(sIdx, {
                                                    ...trig,
                                                    deviceName: e.target.value,
                                                  })
                                                }
                                                className="w-full px-2 py-1.5 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                                              />
                                            </div>
                                            <div className="space-y-1">
                                              <label className="text-[11px] text-slate-400">Atributo</label>
                                              <input
                                                type="text"
                                                value={trig.attributeKey}
                                                onChange={(e) =>
                                                  updateTrigger(sIdx, {
                                                    ...trig,
                                                    attributeKey: e.target.value,
                                                  })
                                                }
                                                className="w-full px-2 py-1.5 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                                              />
                                            </div>
                                            <div className="space-y-1">
                                              <label className="text-[11px] text-slate-400">Valor esperado</label>
                                              <input
                                                type="text"
                                                value={String(trig.expectedValue)}
                                                onChange={(e) => {
                                                  const raw = e.target.value;
                                                  const parsed: PluginAttributeValue =
                                                    raw === 'true'
                                                      ? true
                                                      : raw === 'false'
                                                      ? false
                                                      : raw !== '' && !Number.isNaN(Number(raw))
                                                      ? Number(raw)
                                                      : raw;
                                                  updateTrigger(sIdx, {
                                                    ...trig,
                                                    expectedValue: parsed,
                                                  });
                                                }}
                                                className="w-full px-2 py-1.5 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                                              />
                                            </div>
                                          </div>
                                        )}

                                        {trig?.type === 'ip_configured' && (
                                          <div className="md:col-span-2 space-y-1">
                                            <label className="text-[11px] text-slate-400">Equipo</label>
                                            <input
                                              type="text"
                                              value={trig.deviceName || ''}
                                              onChange={(e) =>
                                                updateTrigger(sIdx, {
                                                  ...trig,
                                                  deviceName: e.target.value,
                                                })
                                              }
                                              className="w-full px-2 py-1.5 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                                            />
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* Topología Inicial del Escenario */}
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <div className="p-4 rounded border border-noc-border bg-noc-surface space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="font-display text-sm font-semibold text-slate-100">
                                  Equipos Iniciales ({devices.length})
                                </h3>
                                <div className="flex flex-wrap gap-1.5">
                                  {(['pc', 'switch', 'router', 'server'] as DeviceType[]).map((bt) => (
                                    <button
                                      key={bt}
                                      type="button"
                                      onClick={() => {
                                        const dev = createDevice(
                                          bt,
                                          180 + devices.length * 140,
                                          220,
                                          devices
                                        );
                                        updateMissionAt(mIdx, {
                                          ...activePluginMission,
                                          initialTopology: {
                                            ...activePluginMission.initialTopology,
                                            devices: [...devices, dev],
                                          },
                                        });
                                      }}
                                      className="px-2 py-1 text-[10px] font-mono bg-noc-elevated hover:bg-noc-border text-slate-200 border border-noc-border rounded cursor-pointer"
                                    >
                                      +{bt.toUpperCase()}
                                    </button>
                                  ))}
                                  {customNodes.map((cn) => (
                                    <button
                                      key={cn.id}
                                      type="button"
                                      onClick={() => {
                                        const dev = createDevice(
                                          cn.baseType,
                                          180 + devices.length * 140,
                                          220,
                                          devices,
                                          undefined,
                                          undefined,
                                          cn
                                        );
                                        updateMissionAt(mIdx, {
                                          ...activePluginMission,
                                          initialTopology: {
                                            ...activePluginMission.initialTopology,
                                            devices: [...devices, dev],
                                          },
                                        });
                                      }}
                                      className="px-2 py-1 text-[10px] font-mono bg-noc-elevated hover:bg-noc-border text-amber-300 border border-amber-500/40 rounded cursor-pointer"
                                    >
                                      +{cn.name}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="space-y-2 max-h-72 overflow-y-auto">
                                {devices.map((dev: NetworkDevice, dIdx: number) => (
                                  <div
                                    key={dev.id}
                                    className="p-2.5 rounded border border-noc-border bg-noc-canvas space-y-2"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <input
                                        type="text"
                                        value={dev.name}
                                        onChange={(e) => {
                                          const nextDevs = [...devices];
                                          nextDevs[dIdx] = { ...dev, name: e.target.value };
                                          updateMissionAt(mIdx, {
                                            ...activePluginMission,
                                            initialTopology: {
                                              ...activePluginMission.initialTopology,
                                              devices: nextDevs,
                                            },
                                          });
                                        }}
                                        className="px-2 py-1 text-xs font-mono font-semibold bg-noc-surface border border-noc-border rounded text-slate-100 w-36"
                                      />
                                      <span className="text-[10px] font-mono text-slate-400">
                                        {dev.customDeviceTypeId || dev.type.toUpperCase()}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const nextDevs = devices.filter((_, i) => i !== dIdx);
                                          const nextLinks = links.filter(
                                            (l) => l.fromDeviceId !== dev.id && l.toDeviceId !== dev.id
                                          );
                                          updateMissionAt(mIdx, {
                                            ...activePluginMission,
                                            initialTopology: {
                                              devices: nextDevs,
                                              links: nextLinks,
                                            },
                                          });
                                        }}
                                        className="text-slate-400 hover:text-red-400 cursor-pointer"
                                        title="Quitar dispositivo"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                    <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                                      <input
                                        type="text"
                                        value={dev.interfaces[0]?.ip || ''}
                                        onChange={(e) => {
                                          const nextDevs = [...devices];
                                          const nextIfs = [...dev.interfaces];
                                          nextIfs[0] = {
                                            ...nextIfs[0],
                                            ip: e.target.value || undefined,
                                            cidr: nextIfs[0]?.cidr || 24,
                                          };
                                          nextDevs[dIdx] = { ...dev, interfaces: nextIfs };
                                          updateMissionAt(mIdx, {
                                            ...activePluginMission,
                                            initialTopology: {
                                              ...activePluginMission.initialTopology,
                                              devices: nextDevs,
                                            },
                                          });
                                        }}
                                        placeholder="IPv4 eth0"
                                        className="px-2 py-1 font-mono bg-noc-surface border border-noc-border rounded text-slate-200"
                                      />
                                      <input
                                        type="text"
                                        value={dev.defaultGateway || ''}
                                        onChange={(e) => {
                                          const nextDevs = [...devices];
                                          nextDevs[dIdx] = {
                                            ...dev,
                                            defaultGateway: e.target.value || undefined,
                                          };
                                          updateMissionAt(mIdx, {
                                            ...activePluginMission,
                                            initialTopology: {
                                              ...activePluginMission.initialTopology,
                                              devices: nextDevs,
                                            },
                                          });
                                        }}
                                        placeholder="Gateway"
                                        className="px-2 py-1 font-mono bg-noc-surface border border-noc-border rounded text-slate-200"
                                      />
                                      <label className="inline-flex items-center justify-center gap-1 text-slate-400 cursor-pointer">
                                        <input
                                          type="checkbox"
                                          checked={Boolean(dev.locked)}
                                          onChange={(e) => {
                                            const nextDevs = [...devices];
                                            nextDevs[dIdx] = { ...dev, locked: e.target.checked };
                                            updateMissionAt(mIdx, {
                                              ...activePluginMission,
                                              initialTopology: {
                                                ...activePluginMission.initialTopology,
                                                devices: nextDevs,
                                              },
                                            });
                                          }}
                                        />
                                        Fijo
                                      </label>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Enlaces iniciales & Aserciones */}
                            <div className="space-y-4">
                              <div className="p-4 rounded border border-noc-border bg-noc-surface space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                  <h3 className="font-display text-sm font-semibold text-slate-100">
                                    Enlaces Iniciales ({links.length})
                                  </h3>
                                  <button
                                    type="button"
                                    disabled={devices.length < 2}
                                    onClick={() => {
                                      const d1 = devices[0];
                                      const d2 = devices[1];
                                      const nextLink: NetworkLink = {
                                        id: createId('lnk'),
                                        fromDeviceId: d1.id,
                                        fromInterface: d1.interfaces[0]?.name || 'eth0',
                                        toDeviceId: d2.id,
                                        toInterface: d2.interfaces[0]?.name || 'eth0',
                                        media: 'cat6',
                                      };
                                      updateMissionAt(mIdx, {
                                        ...activePluginMission,
                                        initialTopology: {
                                          ...activePluginMission.initialTopology,
                                          links: [...links, nextLink],
                                        },
                                      });
                                    }}
                                    className="px-2.5 py-1 text-[11px] font-semibold bg-noc-elevated hover:bg-noc-border text-noc-accent border border-noc-border rounded cursor-pointer disabled:opacity-40"
                                  >
                                    + Conectar Equipos
                                  </button>
                                </div>

                                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                                  {links.map((lnk, lIdx) => (
                                    <div
                                      key={lnk.id}
                                      className="flex items-center gap-1.5 text-[11px] bg-noc-canvas p-1.5 rounded border border-noc-border"
                                    >
                                      <select
                                        value={lnk.fromDeviceId}
                                        onChange={(e) => {
                                          const copy = [...links];
                                          copy[lIdx] = { ...lnk, fromDeviceId: e.target.value };
                                          updateMissionAt(mIdx, {
                                            ...activePluginMission,
                                            initialTopology: {
                                              ...activePluginMission.initialTopology,
                                              links: copy,
                                            },
                                          });
                                        }}
                                        className="flex-1 min-w-0 px-1.5 py-1 bg-noc-surface border border-noc-border rounded text-slate-200"
                                      >
                                        {devices.map((d) => (
                                          <option key={d.id} value={d.id}>
                                            {d.name}
                                          </option>
                                        ))}
                                      </select>
                                      <span className="text-slate-500">↔</span>
                                      <select
                                        value={lnk.toDeviceId}
                                        onChange={(e) => {
                                          const copy = [...links];
                                          copy[lIdx] = { ...lnk, toDeviceId: e.target.value };
                                          updateMissionAt(mIdx, {
                                            ...activePluginMission,
                                            initialTopology: {
                                              ...activePluginMission.initialTopology,
                                              links: copy,
                                            },
                                          });
                                        }}
                                        className="flex-1 min-w-0 px-1.5 py-1 bg-noc-surface border border-noc-border rounded text-slate-200"
                                      >
                                        {devices.map((d) => (
                                          <option key={d.id} value={d.id}>
                                            {d.name}
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateMissionAt(mIdx, {
                                            ...activePluginMission,
                                            initialTopology: {
                                              ...activePluginMission.initialTopology,
                                              links: links.filter((_, i) => i !== lIdx),
                                            },
                                          })
                                        }
                                        className="text-slate-400 hover:text-red-400 p-1 cursor-pointer"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </div>

                              <div className="p-4 rounded border border-noc-border bg-noc-surface space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                  <h3 className="font-display text-sm font-semibold text-slate-100">
                                    Objetivos de Validación ({assertions.length})
                                  </h3>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextAssertion: ValidationAssertion = {
                                        id: createId('asrt'),
                                        description: 'Verificar conectividad PC-1 → SRV-1',
                                        type: 'reachability',
                                        fromDeviceName: devices[0]?.name || 'PC-1',
                                        toTarget: devices[devices.length - 1]?.name || 'SRV-1',
                                        expected: true,
                                      };
                                      updateMissionAt(mIdx, {
                                        ...activePluginMission,
                                        assertions: [...assertions, nextAssertion],
                                      });
                                    }}
                                    className="px-2.5 py-1 text-[11px] font-semibold bg-noc-elevated hover:bg-noc-border text-emerald-400 border border-noc-border rounded cursor-pointer"
                                  >
                                    + Agregar Objetivo
                                  </button>
                                </div>

                                <div className="space-y-2 max-h-48 overflow-y-auto">
                                  {assertions.map((asrt, aIdx) => (
                                    <div
                                      key={asrt.id}
                                      className="p-2 rounded border border-noc-border bg-noc-canvas space-y-1.5 text-[11px]"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono text-noc-accent uppercase">
                                          {asrt.type}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateMissionAt(mIdx, {
                                              ...activePluginMission,
                                              assertions: assertions.filter((_, i) => i !== aIdx),
                                            })
                                          }
                                          className="text-slate-400 hover:text-red-400 cursor-pointer"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </div>
                                      <input
                                        type="text"
                                        value={asrt.description}
                                        onChange={(e) => {
                                          const copy = [...assertions];
                                          copy[aIdx] = { ...asrt, description: e.target.value };
                                          updateMissionAt(mIdx, {
                                            ...activePluginMission,
                                            assertions: copy,
                                          });
                                        }}
                                        className="w-full px-2 py-1 bg-noc-surface border border-noc-border rounded text-slate-200"
                                      />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </section>
            )}

            {/* 6. NETPEDIA E IA */}
            {activeSection === 'docs' && (
              <section className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-noc-border pb-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-100">
                      06. Documentación en NetPedia y Contexto para IA
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Los artículos se convierten automáticamente en archivos .md dentro del .zip y aparecen en NetPedia al activar el plugin.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextTopic: PluginNetPediaTopic = {
                        id: createId('npt'),
                        packId: draft.id,
                        title: `Guía del Plugin ${docs.length + 1}`,
                        category: `Plugin · ${draft.name}`,
                        level: 'Intermedio',
                        summary: 'Resumen breve del funcionamiento técnico.',
                        howItWorks: ['Describe cómo actúa el plugin sobre los paquetes o nodos.'],
                        keyTakeaways: ['Punto clave para el estudiante o ingeniero.'],
                        cliTips: [{ command: 'status', note: 'Comando de ejemplo del plugin.' }],
                      };
                      setDraft({ ...draft, netpediaTopics: [...docs, nextTopic] });
                      setSelectedDocIdx(docs.length);
                    }}
                    className="px-3.5 py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar Artículo NetPedia
                  </button>
                </div>

                {docs.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {docs.map((doc, idx) => (
                        <div
                          key={doc.id}
                          className={`inline-flex items-center rounded border text-xs ${
                            idx === selectedDocIdx
                              ? 'border-noc-accent bg-noc-elevated text-slate-100'
                              : 'border-noc-border bg-noc-surface text-slate-300'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedDocIdx(idx)}
                            className="px-3 py-1.5 cursor-pointer"
                          >
                            {doc.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDraft({
                                ...draft,
                                netpediaTopics: docs.filter((_, i) => i !== idx),
                              });
                              setSelectedDocIdx(0);
                            }}
                            className="pr-2 text-slate-400 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {docs[selectedDocIdx] && (
                      <div className="p-4 rounded border border-noc-border bg-noc-surface space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Título</label>
                            <input
                              type="text"
                              value={docs[selectedDocIdx].title}
                              onChange={(e) => {
                                const copy = [...docs];
                                copy[selectedDocIdx] = {
                                  ...copy[selectedDocIdx],
                                  title: e.target.value,
                                };
                                setDraft({ ...draft, netpediaTopics: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">Resumen corto</label>
                            <input
                              type="text"
                              value={docs[selectedDocIdx].summary}
                              onChange={(e) => {
                                const copy = [...docs];
                                copy[selectedDocIdx] = {
                                  ...copy[selectedDocIdx],
                                  summary: e.target.value,
                                };
                                setDraft({ ...draft, netpediaTopics: copy });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">
                              Explicación técnica (1 párrafo por línea)
                            </label>
                            <textarea
                              rows={4}
                              value={docs[selectedDocIdx].howItWorks.join('\n')}
                              onChange={(e) => {
                                const copy = [...docs];
                                copy[selectedDocIdx] = {
                                  ...copy[selectedDocIdx],
                                  howItWorks: e.target.value.split('\n').filter(Boolean),
                                };
                                setDraft({ ...draft, netpediaTopics: copy });
                              }}
                              className="w-full p-2.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-400">
                              Puntos clave (1 punto por línea)
                            </label>
                            <textarea
                              rows={4}
                              value={docs[selectedDocIdx].keyTakeaways.join('\n')}
                              onChange={(e) => {
                                const copy = [...docs];
                                copy[selectedDocIdx] = {
                                  ...copy[selectedDocIdx],
                                  keyTakeaways: e.target.value.split('\n').filter(Boolean),
                                };
                                setDraft({ ...draft, netpediaTopics: copy });
                              }}
                              className="w-full p-2.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-400">
                            Comandos CLI sugeridos (formato: comando :: explicación por línea)
                          </label>
                          <textarea
                            rows={3}
                            value={docs[selectedDocIdx].cliTips
                              .map((c) => `${c.command} :: ${c.note}`)
                              .join('\n')}
                            onChange={(e) => {
                              const tips = e.target.value
                                .split('\n')
                                .map((line) => {
                                  const [cmd, ...rest] = line.split('::');
                                  return {
                                    command: (cmd || '').trim(),
                                    note: rest.join('::').trim(),
                                  };
                                })
                                .filter((t) => t.command);
                              const copy = [...docs];
                              copy[selectedDocIdx] = { ...copy[selectedDocIdx], cliTips: tips };
                              setDraft({ ...draft, netpediaTopics: copy });
                            }}
                            className="w-full p-2.5 font-mono text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2 pt-2">
                  <label className="block text-xs font-semibold text-slate-200">
                    Contexto Adicional para Prompts de IA (prompts/ai-context.txt)
                  </label>
                  <p className="text-[11px] text-slate-400">
                    Este texto se inyecta automáticamente en el botón Ayuda IA y al exportar esquemas de topología cuando el plugin está activo.
                  </p>
                  <textarea
                    rows={5}
                    value={draft.aiPromptContext || ''}
                    onChange={(e) => setDraft({ ...draft, aiPromptContext: e.target.value })}
                    placeholder="Describe los comandos CLI nuevos, atributos personalizados y reglas que la IA debe conocer..."
                    className="w-full p-3 font-mono text-xs bg-noc-surface border border-noc-border rounded text-slate-100 focus:outline-none focus:border-noc-accent"
                  />
                </div>
              </section>
            )}

            {/* 8. ESQUEMAS DE RETOS Y BOM */}
            {activeSection === 'schemas' && (
              <section className="space-y-6">
                <SchemaReferenceContent
                  compactHeader
                  onOpenImportModal={onOpenImportChallenge}
                />
              </section>
            )}

            {/* 9. PROBAR SANDBOX Y VISTA PREVIA .ZIP */}
            {activeSection === 'preview' && (
              <section className="space-y-6">
                <div className="border-b border-noc-border pb-3">
                  <h2 className="font-display text-lg font-semibold text-slate-100">
                    Banco de Pruebas en Web Worker y Vista Previa del .ZIP
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Ejecuta tus hooks TypeScript en el sandbox real antes de descargar o instalar el paquete .zip.
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                  {/* Simulador sandbox en vivo */}
                  <div className="p-4 rounded border border-noc-border bg-noc-surface space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-semibold text-slate-100">
                        Probador de Hooks (Web Worker)
                      </h3>
                      {testElapsedMs !== null && (
                        <span className="font-mono text-[11px] text-emerald-400 tabular-nums">
                          {testElapsedMs} ms
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-400">Hook a ejecutar</label>
                        <select
                          value={testHook}
                          onChange={(e) => setTestHook(e.target.value as PluginHookName)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                        >
                          <option value="onCliCommand">onCliCommand</option>
                          <option value="onBeforeTransmit">onBeforeTransmit</option>
                          <option value="onPacketHop">onPacketHop</option>
                          <option value="onAfterDeliver">onAfterDeliver</option>
                          <option value="onValidateAssertion">onValidateAssertion</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-400">Equipo simulado</label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={testDeviceName}
                            onChange={(e) => setTestDeviceName(e.target.value)}
                            className="flex-1 min-w-0 px-2 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                          />
                          <select
                            value={testDeviceType}
                            onChange={(e) => setTestDeviceType(e.target.value as DeviceType)}
                            className="px-2 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100"
                          >
                            {BASE_TYPES.map((bt) => (
                              <option key={bt} value={bt}>
                                {bt}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    {testHook === 'onCliCommand' ? (
                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-400">Comando CLI de prueba</label>
                        <input
                          type="text"
                          value={testCliCommand}
                          onChange={(e) => setTestCliCommand(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                        />
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-400">IP Origen</label>
                          <input
                            type="text"
                            value={testSrcIp}
                            onChange={(e) => setTestSrcIp(e.target.value)}
                            className="w-full px-2 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-400">IP Destino</label>
                          <input
                            type="text"
                            value={testDstIp}
                            onChange={(e) => setTestDstIp(e.target.value)}
                            className="w-full px-2 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-400">Protocolo</label>
                          <select
                            value={testProtocol}
                            onChange={(e) => setTestProtocol(e.target.value as PacketProtocol)}
                            className="w-full px-2 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                          >
                            <option value="ICMP">ICMP</option>
                            <option value="HTTP">HTTP</option>
                            <option value="DNS">DNS</option>
                            <option value="DHCP">DHCP</option>
                            <option value="ARP">ARP</option>
                          </select>
                        </div>
                      </div>
                    )}

                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">
                        Atributos del equipo de prueba (JSON)
                      </label>
                      <input
                        type="text"
                        value={testAttrsJson}
                        onChange={(e) => setTestAttrsJson(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={isTestingWorker}
                      onClick={handleRunSandboxTest}
                      className="w-full py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {isTestingWorker ? 'Ejecutando...' : 'Ejecutar en Web Worker Sandbox'}
                    </button>

                    <pre className="p-3 rounded border border-noc-border bg-noc-canvas font-mono text-[11px] text-slate-200 max-h-56 overflow-y-auto whitespace-pre-wrap">
                      {testOutput || '// Pulsa "Ejecutar en Web Worker Sandbox" para inspeccionar el retorno real.'}
                    </pre>
                  </div>

                  {/* Inspector de estructura .ZIP */}
                  <div className="p-4 rounded border border-noc-border bg-noc-surface space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-semibold text-slate-100">
                        Archivos dentro del .ZIP ({virtualFiles.length})
                      </h3>
                      <button
                        type="button"
                        onClick={handleDownloadZip}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-noc-elevated hover:bg-noc-border text-noc-accent border border-noc-border rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3 h-3" />
                        Descargar .ZIP
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {virtualFiles.map((f) => (
                        <button
                          key={f.path}
                          type="button"
                          onClick={() => setSelectedPreviewFile(f.path)}
                          className={`px-2.5 py-1 text-[11px] font-mono rounded border cursor-pointer ${
                            selectedPreviewFile === f.path
                              ? 'bg-noc-accent text-noc-accent-text border-noc-accent font-semibold'
                              : 'bg-noc-canvas border-noc-border text-slate-300 hover:text-white'
                          }`}
                        >
                          {f.path}
                        </button>
                      ))}
                    </div>

                    <pre className="p-3 rounded border border-noc-border bg-noc-canvas font-mono text-[11px] text-slate-300 max-h-80 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                      {selectedPreviewContent}
                    </pre>
                  </div>
                </div>
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

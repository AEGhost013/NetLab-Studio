/**
 * @file packSchema.ts
 * @description Validadores estrictos de JSON para Misiones individuales y Packs de Complementos
 * (Resource Packs con marcas/SO, misiones y retos), más prompts maestros listos para IA.
 */

import {
  CustomDeviceTypeDef,
  DeviceType,
  InteractiveTutorialStep,
  LevelPack,
  MissionDefinition,
  NetworkDevice,
  NetworkLink,
  PluginAttributeSchema,
  PluginAttributeValue,
  PluginNetPediaTopic,
  ResourcePack,
  ThemeDefinition,
  TutorialStepAutoTrigger,
  TutorialTargetId,
  ValidationAssertion,
  VendorProfile,
} from '../types/network';
import { createDevice } from './deviceFactory';
import { createId, isValidIpv4, parseIpCidr } from './ipUtils';
import { parseAndValidateChallengeJson } from './challengeSchema';

const VALID_TYPES: DeviceType[] = ['pc', 'switch', 'router', 'server', 'wan'];
const VALID_LEVELS = ['Principiante', 'Básico', 'Intermedio', 'Avanzado'] as const;
const VALID_TUTORIAL_TARGETS: TutorialTargetId[] = [
  'toolbox-panel',
  'tool-select',
  'tool-wire-cat6',
  'tool-wire-fiber',
  'tool-quick-ping',
  'add-pc',
  'add-switch',
  'add-router',
  'add-server',
  'add-wan',
  'add-custom-node',
  'canvas',
  'inspector-panel',
  'inspector-tab-cli',
  'inspector-tab-config',
  'inspector-cli-input',
  'inspector-ip-input',
  'task-panel',
  'verify-button',
  'packet-inspector',
  'vlan-button',
];

function parseTutorialAutoTrigger(raw: unknown): TutorialStepAutoTrigger | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const t = String(r.type || '');
  if (t === 'min_devices') {
    return {
      type: 'min_devices',
      deviceType: VALID_TYPES.includes(r.deviceType as DeviceType)
        ? (r.deviceType as DeviceType)
        : undefined,
      count: typeof r.count === 'number' && r.count > 0 ? r.count : 1,
      customDeviceTypeId:
        typeof r.customDeviceTypeId === 'string' ? r.customDeviceTypeId : undefined,
    };
  }
  if (
    t === 'tool_active' &&
    (r.tool === 'select' ||
      r.tool === 'wire-cat6' ||
      r.tool === 'wire-fiber' ||
      r.tool === 'quick-ping')
  ) {
    return { type: 'tool_active', tool: r.tool };
  }
  if (t === 'link_exists') {
    return {
      type: 'link_exists',
      minLinks: typeof r.minLinks === 'number' && r.minLinks > 0 ? r.minLinks : 1,
    };
  }
  if (t === 'device_selected') {
    return {
      type: 'device_selected',
      deviceName: typeof r.deviceName === 'string' ? r.deviceName : undefined,
      deviceType: VALID_TYPES.includes(r.deviceType as DeviceType)
        ? (r.deviceType as DeviceType)
        : undefined,
    };
  }
  if (t === 'ip_configured') {
    return {
      type: 'ip_configured',
      deviceName: typeof r.deviceName === 'string' ? r.deviceName : undefined,
    };
  }
  if (t === 'attribute_equals' && typeof r.attributeKey === 'string' && r.attributeKey.trim()) {
    const val = r.expectedValue;
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      return {
        type: 'attribute_equals',
        deviceName: typeof r.deviceName === 'string' ? r.deviceName : undefined,
        attributeKey: r.attributeKey.trim(),
        expectedValue: val,
      };
    }
  }
  if (t === 'trace_recorded') {
    return { type: 'trace_recorded', requireSuccess: Boolean(r.requireSuccess) };
  }
  if (t === 'cli_executed') {
    return {
      type: 'cli_executed',
      commandContains:
        typeof r.commandContains === 'string' ? r.commandContains : undefined,
    };
  }
  if (t === 'https_enabled') {
    return {
      type: 'https_enabled',
      deviceName: typeof r.deviceName === 'string' ? r.deviceName : undefined,
    };
  }
  if (
    t === 'panel_open' &&
    (r.panel === 'left' ||
      r.panel === 'task' ||
      r.panel === 'right' ||
      r.panel === 'bottom' ||
      r.panel === 'vlan' ||
      r.panel === 'netpedia')
  ) {
    return { type: 'panel_open', panel: r.panel };
  }
  return undefined;
}

function parseTutorialSteps(rawList: unknown): InteractiveTutorialStep[] | undefined {
  if (!Array.isArray(rawList) || rawList.length === 0) return undefined;
  const steps: InteractiveTutorialStep[] = [];
  rawList.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const r = item as Record<string, unknown>;
    const title = typeof r.title === 'string' ? r.title.trim() : '';
    const instruction = typeof r.instruction === 'string' ? r.instruction.trim() : '';
    if (!title && !instruction) return;
    const rawTarget = typeof r.targetId === 'string' ? r.targetId.trim() : '';
    const targetId = VALID_TUTORIAL_TARGETS.includes(rawTarget as TutorialTargetId)
      ? (rawTarget as TutorialTargetId)
      : undefined;
    steps.push({
      id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `tstep_${idx + 1}`,
      title: title || `Paso ${idx + 1}`,
      instruction: instruction || title,
      ...(typeof r.theory === 'string' && r.theory.trim() ? { theory: r.theory.trim() } : {}),
      ...(r.isTheoryStep === true ? { isTheoryStep: true } : {}),
      ...(targetId ? { targetId } : {}),
      ...(typeof r.targetDeviceName === 'string' && r.targetDeviceName.trim()
        ? { targetDeviceName: r.targetDeviceName.trim() }
        : {}),
      ...(typeof r.targetCustomTypeId === 'string' && r.targetCustomTypeId.trim()
        ? { targetCustomTypeId: r.targetCustomTypeId.trim() }
        : {}),
      ...(typeof r.calloutLabel === 'string' && r.calloutLabel.trim()
        ? { calloutLabel: r.calloutLabel.trim() }
        : {}),
      ...(r.autoAdvanceOn ? { autoAdvanceOn: parseTutorialAutoTrigger(r.autoAdvanceOn) } : {}),
    });
  });
  return steps.length > 0 ? steps : undefined;
}

interface RawMissionSpec {
  id?: string;
  order?: number;
  level?: string;
  title?: string;
  concept?: string;
  summary?: string;
  isTutorial?: boolean;
  tutorialSteps?: unknown[];
  stepsGuide?: string[];
  hints?: string[];
  recommendedCommands?: string[];
  devices?: Array<{
    name: string;
    type: DeviceType;
    x?: number;
    y?: number;
    locked?: boolean;
    ip?: string;
    gateway?: string;
    dnsServer?: string;
    httpEnabled?: boolean;
    httpTitle?: string;
    httpsEnabled?: boolean;
    httpsTitle?: string;
    dnsRecords?: Array<{ hostname: string; ip: string }>;
    customDeviceTypeId?: string;
    customAttributes?: Record<string, PluginAttributeValue>;
    vendorProfileId?: string;
    vendorBrand?: string;
    vendorLabel?: string;
    vendorColor?: string;
  }>;
  links?: Array<{
    fromDevice: string;
    fromInterface?: string;
    toDevice: string;
    toInterface?: string;
    media?: 'cat6' | 'fiber';
  }>;
  liveTrafficFlows?: Array<{
    id?: string;
    label?: string;
    fromDeviceName?: string;
    toTarget?: string;
    protocol?: string;
    method?: string;
    path?: string;
    intervalMs?: number;
  }>;
  assertions?: Array<Record<string, unknown>>;
}

export function validateMissionObject(
  data: RawMissionSpec,
  fallbackOrder = 99
): { ok: boolean; mission?: MissionDefinition; errors: string[] } {
  const errors: string[] = [];
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const summary = typeof data.summary === 'string' ? data.summary.trim() : '';
  const concept =
    typeof data.concept === 'string' && data.concept.trim()
      ? data.concept.trim()
      : 'Concepto de Red Personalizado';

  if (!title) errors.push('Falta el campo obligatorio "title" en la misión.');
  if (!summary) errors.push('Falta el campo obligatorio "summary" en la misión.');

  const levelRaw = typeof data.level === 'string' ? data.level : 'Intermedio';
  const level = (VALID_LEVELS as readonly string[]).includes(levelRaw)
    ? (levelRaw as MissionDefinition['level'])
    : 'Intermedio';

  const rawDevices = Array.isArray(data.devices) ? data.devices : [];
  if (rawDevices.length === 0) {
    errors.push('La misión debe definir al menos 1 equipo en "devices".');
  }

  const devices: NetworkDevice[] = [];
  rawDevices.forEach((raw, idx) => {
    if (!raw?.name || !VALID_TYPES.includes(raw.type)) {
      errors.push(`devices[${idx}] requiere "name" y "type" válido (${VALID_TYPES.join(', ')}).`);
      return;
    }
    const x = typeof raw.x === 'number' ? raw.x : 160 + (idx % 3) * 210;
    const y = typeof raw.y === 'number' ? raw.y : 120 + Math.floor(idx / 3) * 180;
    const dev = createDevice(raw.type, x, y, devices, raw.name.trim());

    if (typeof raw.customDeviceTypeId === 'string' && raw.customDeviceTypeId.trim()) {
      dev.customDeviceTypeId = raw.customDeviceTypeId.trim();
    }
    if (raw.customAttributes && typeof raw.customAttributes === 'object') {
      const cleanAttrs: Record<string, PluginAttributeValue> = {};
      for (const [k, v] of Object.entries(raw.customAttributes)) {
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
          cleanAttrs[k] = v;
        }
      }
      dev.customAttributes = { ...(dev.customAttributes || {}), ...cleanAttrs };
    }
    if (typeof raw.vendorProfileId === 'string' && raw.vendorProfileId.trim()) {
      dev.vendorProfileId = raw.vendorProfileId.trim();
    }
    if (typeof raw.vendorBrand === 'string' && raw.vendorBrand.trim()) {
      dev.vendorBrand = raw.vendorBrand.trim();
    }
    if (typeof raw.vendorLabel === 'string' && raw.vendorLabel.trim()) {
      dev.vendorLabel = raw.vendorLabel.trim();
    }
    if (typeof raw.vendorColor === 'string' && raw.vendorColor.trim()) {
      dev.vendorColor = raw.vendorColor.trim();
    }

    if (raw.ip) {
      const parsed = parseIpCidr(raw.ip);
      if (!parsed) {
        errors.push(`devices[${idx}].ip inválida: "${raw.ip}".`);
      } else if (dev.interfaces[0]) {
        dev.interfaces[0].ip = parsed.ip;
        dev.interfaces[0].cidr = parsed.cidr;
      }
    }
    if (raw.locked === true) dev.locked = true;
    if (raw.gateway && isValidIpv4(raw.gateway)) dev.defaultGateway = raw.gateway;
    if (raw.dnsServer && isValidIpv4(raw.dnsServer)) dev.dnsServer = raw.dnsServer;
    if (raw.httpEnabled !== undefined) dev.services.httpEnabled = Boolean(raw.httpEnabled);
    if (raw.httpTitle) dev.services.httpTitle = raw.httpTitle;
    if (raw.httpsEnabled !== undefined) dev.services.httpsEnabled = Boolean(raw.httpsEnabled);
    if (raw.httpsTitle) dev.services.httpsTitle = raw.httpsTitle;
    if (Array.isArray(raw.dnsRecords)) {
      dev.services.dnsEnabled = true;
      dev.services.dnsRecords = raw.dnsRecords.filter(
        (r) => r && typeof r.hostname === 'string' && isValidIpv4(r.ip)
      );
    }
    devices.push(dev);
  });

  const links: NetworkLink[] = [];
  (Array.isArray(data.links) ? data.links : []).forEach((rl, idx) => {
    const devA = devices.find((d) => d.name.toLowerCase() === rl.fromDevice?.toLowerCase());
    const devB = devices.find((d) => d.name.toLowerCase() === rl.toDevice?.toLowerCase());
    if (!devA || !devB) {
      errors.push(`links[${idx}]: equipo "${rl.fromDevice}" o "${rl.toDevice}" no existe.`);
      return;
    }
    const ifA =
      rl.fromInterface ||
      devA.interfaces.find(
        (i) =>
          !links.some(
            (l) =>
              (l.fromDeviceId === devA.id && l.fromInterface === i.name) ||
              (l.toDeviceId === devA.id && l.toInterface === i.name)
          )
      )?.name;
    const ifB =
      rl.toInterface ||
      devB.interfaces.find(
        (i) =>
          !links.some(
            (l) =>
              (l.fromDeviceId === devB.id && l.fromInterface === i.name) ||
              (l.toDeviceId === devB.id && l.toInterface === i.name)
          )
      )?.name;

    if (!ifA || !ifB) {
      errors.push(`links[${idx}]: sin interfaz libre.`);
      return;
    }
    links.push({
      id: createId('mlnk'),
      fromDeviceId: devA.id,
      fromInterface: ifA,
      toDeviceId: devB.id,
      toInterface: ifB,
      media: rl.media === 'fiber' ? 'fiber' : 'cat6',
    });
  });

  const assertions: ValidationAssertion[] = [];
  const rawAsserts = Array.isArray(data.assertions) ? data.assertions : [];
  if (rawAsserts.length === 0) {
    errors.push('La misión debe incluir al menos 1 regla en "assertions".');
  }

  rawAsserts.forEach((ra, idx) => {
    const desc = typeof ra.description === 'string' ? ra.description.trim() : '';
    const type = String(ra.type || '');
    if (!desc) {
      errors.push(`assertions[${idx}].description obligatoria.`);
      return;
    }
    const aid = typeof ra.id === 'string' ? ra.id : `ma_${idx + 1}`;
    if (type === 'reachability') {
      assertions.push({
        id: aid,
        description: desc,
        type: 'reachability',
        fromDeviceName: String(ra.fromDeviceName || ''),
        toTarget: String(ra.toTarget || ''),
        protocol:
          ra.protocol === 'HTTPS'
            ? 'HTTPS'
            : ra.protocol === 'HTTP'
            ? 'HTTP'
            : 'ICMP',
        expected: Boolean(ra.expected ?? true),
      });
    } else if (type === 'vlan_configured') {
      assertions.push({
        id: aid,
        description: desc,
        type: 'vlan_configured',
        vlanId: Number(ra.vlanId || 10),
        minPorts: Number(ra.minPorts || 1),
      });
    } else if (type === 'dhcp_leased') {
      assertions.push({
        id: aid,
        description: desc,
        type: 'dhcp_leased',
        deviceName: String(ra.deviceName || ''),
      });
    } else if (type === 'nat_active') {
      assertions.push({
        id: aid,
        description: desc,
        type: 'nat_active',
        routerName: typeof ra.routerName === 'string' ? ra.routerName : undefined,
      });
    } else if (type === 'link_exists') {
      assertions.push({
        id: aid,
        description: desc,
        type: 'link_exists',
        minLinks: Number(ra.minLinks || 1),
      });
    } else if (type === 'min_devices') {
      assertions.push({
        id: aid,
        description: desc,
        type: 'min_devices',
        deviceType: ra.deviceType as DeviceType | undefined,
        count: Number(ra.count || 1),
      });
    } else if (type === 'attribute_check') {
      assertions.push({
        id: aid,
        description: desc,
        type: 'attribute_check',
        deviceName: String(ra.deviceName || ''),
        attributeKey: String(ra.attributeKey || ''),
        expectedValue: (ra.expectedValue ?? true) as PluginAttributeValue,
      });
    } else if (type === 'plugin_assertion') {
      assertions.push({
        id: aid,
        description: desc,
        type: 'plugin_assertion',
        ruleId: String(ra.ruleId || ''),
        params:
          ra.params && typeof ra.params === 'object'
            ? (ra.params as Record<string, unknown>)
            : undefined,
      });
    } else {
      errors.push(`assertions[${idx}].type inválido: "${type}".`);
    }
  });

  if (errors.length > 0) return { ok: false, errors };

  const tutorialSteps = parseTutorialSteps(data.tutorialSteps);
  const isTutorial = Boolean(data.isTutorial) || Boolean(tutorialSteps && tutorialSteps.length > 0);
  const liveTrafficFlows = Array.isArray(data.liveTrafficFlows)
    ? data.liveTrafficFlows
        .filter((f) => f && typeof f.fromDeviceName === 'string' && typeof f.toTarget === 'string')
        .map((f, idx) => ({
          id: typeof f.id === 'string' && f.id.trim() ? f.id.trim() : `flow_${idx + 1}`,
          label:
            typeof f.label === 'string' && f.label.trim()
              ? f.label.trim()
              : `${f.fromDeviceName} -> ${f.toTarget}`,
          fromDeviceName: f.fromDeviceName!.trim(),
          toTarget: f.toTarget!.trim(),
          protocol: (f.protocol === 'HTTPS' ? 'HTTPS' : 'HTTP') as 'HTTP' | 'HTTPS',
          method: (f.method === 'POST' ? 'POST' : 'GET') as 'GET' | 'POST',
          path: typeof f.path === 'string' && f.path.trim() ? f.path.trim() : '/',
          intervalMs: typeof f.intervalMs === 'number' && f.intervalMs >= 800 ? f.intervalMs : 2200,
        }))
    : undefined;

  return {
    ok: true,
    errors: [],
    mission: {
      id: typeof data.id === 'string' && data.id.trim() ? data.id.trim() : createId('custom_m'),
      order: typeof data.order === 'number' ? data.order : fallbackOrder,
      level,
      title,
      concept,
      summary,
      ...(isTutorial ? { isTutorial: true } : {}),
      ...(tutorialSteps ? { tutorialSteps } : {}),
      ...(liveTrafficFlows && liveTrafficFlows.length > 0 ? { liveTrafficFlows } : {}),
      stepsGuide: Array.isArray(data.stepsGuide)
        ? data.stepsGuide.filter((s): s is string => typeof s === 'string')
        : ['Configura la topología y verifica los objetivos.'],
      hints: Array.isArray(data.hints)
        ? data.hints.filter((h): h is string => typeof h === 'string')
        : ['Usa "help" en la consola CLI de cada equipo para consultar comandos.'],
      recommendedCommands: Array.isArray(data.recommendedCommands)
        ? data.recommendedCommands.filter((c): c is string => typeof c === 'string')
        : [],
      isCustom: true,
      initialTopology: { devices, links },
      assertions,
    },
  };
}

export function parseAndValidateMissionJson(
  rawJson: string,
  nextOrder = 7
): { ok: boolean; mission?: MissionDefinition; errors: string[] } {
  try {
    const parsed = JSON.parse(rawJson) as RawMissionSpec;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, errors: ['La raíz del JSON debe ser un objeto `{ ... }`.'] };
    }
    return validateMissionObject(parsed, nextOrder);
  } catch (err) {
    return { ok: false, errors: [`JSON malformado: ${(err as Error).message}`] };
  }
}

export function parseAndValidateLevelPackJson(rawJson: string): {
  ok: boolean;
  levelPack?: LevelPack;
  errors: string[];
} {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(rawJson) as Record<string, unknown>;
  } catch (err) {
    return { ok: false, errors: [`JSON malformado: ${(err as Error).message}`] };
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, errors: ['La raíz del pack de niveles debe ser un objeto JSON `{ ... }`.'] };
  }

  const errors: string[] = [];
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const description =
    typeof data.description === 'string' && data.description.trim()
      ? data.description.trim()
      : 'Campaña de misiones personalizadas en formato JSON.';
  const version =
    typeof data.version === 'string' && data.version.trim() ? data.version.trim() : '1.0.0';
  const packId =
    typeof data.id === 'string' && data.id.trim() ? data.id.trim() : createId('lvlpack');

  if (!name) {
    errors.push('Falta el campo obligatorio "name" del pack de niveles.');
  }

  const rawList = Array.isArray(data.missions)
    ? data.missions
    : Array.isArray(data.levels)
    ? data.levels
    : [];

  if (rawList.length === 0) {
    errors.push('El pack de niveles debe incluir al menos 1 nivel dentro de "missions" (o "levels").');
  }

  const missions: MissionDefinition[] = [];
  rawList.forEach((rm, idx) => {
    const mRes = validateMissionObject(rm as RawMissionSpec, idx + 1);
    if (!mRes.ok || !mRes.mission) {
      errors.push(...mRes.errors.map((e) => `missions[${idx}]: ${e}`));
    } else {
      missions.push({
        ...mRes.mission,
        order: idx + 1,
        isCustom: true,
        packId,
      });
    }
  });

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    errors: [],
    levelPack: {
      id: packId,
      name,
      description,
      author: typeof data.author === 'string' ? data.author.trim() : undefined,
      version,
      createdAt: Date.now(),
      missions,
    },
  };
}

export function parseAndValidateResourcePackJson(
  rawJson: string,
  options: { allowEmptyCoreCollections?: boolean } = {}
): {
  ok: boolean;
  pack?: ResourcePack;
  errors: string[];
} {
  const errors: string[] = [];
  let data: Record<string, unknown>;

  try {
    data = JSON.parse(rawJson) as Record<string, unknown>;
  } catch (err) {
    return { ok: false, errors: [`JSON malformado: ${(err as Error).message}`] };
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, errors: ['La raíz del complemento debe ser un objeto JSON `{ ... }`.'] };
  }

  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const description = typeof data.description === 'string' ? data.description.trim() : '';
  const version = typeof data.version === 'string' && data.version.trim() ? data.version.trim() : '1.0.0';
  const packId =
    typeof data.id === 'string' && data.id.trim() ? data.id.trim() : createId('pack');

  if (!name) errors.push('Falta el campo obligatorio "name" del complemento.');
  if (!description) errors.push('Falta el campo obligatorio "description" del complemento.');

  const profiles: VendorProfile[] = [];
  const rawProfiles = Array.isArray(data.profiles) ? (data.profiles as Array<Record<string, unknown>>) : [];
  rawProfiles.forEach((rp, idx) => {
    const pName = typeof rp.name === 'string' ? rp.name.trim() : '';
    const brand = typeof rp.brand === 'string' ? rp.brand.trim() : '';
    const dType = rp.deviceType as DeviceType;
    if (!pName || !brand || !VALID_TYPES.includes(dType)) {
      errors.push(`profiles[${idx}] requiere "name", "brand" y "deviceType" válido.`);
      return;
    }
    const aliases: Record<string, string> = {};
    if (rp.commandAliases && typeof rp.commandAliases === 'object') {
      for (const [k, v] of Object.entries(rp.commandAliases as Record<string, unknown>)) {
        if (typeof v === 'string') aliases[k] = v;
      }
    }
    profiles.push({
      id: typeof rp.id === 'string' && rp.id.trim() ? rp.id.trim() : createId('prof'),
      packId,
      name: pName,
      brand,
      deviceType: dType,
      accentColor: typeof rp.accentColor === 'string' ? rp.accentColor : '#0EA5E9',
      promptTemplate:
        typeof rp.promptTemplate === 'string' && rp.promptTemplate.trim()
          ? rp.promptTemplate
          : '{name}>',
      defaultTtl: typeof rp.defaultTtl === 'number' ? rp.defaultTtl : 64,
      interfacePrefix: typeof rp.interfacePrefix === 'string' ? rp.interfacePrefix : undefined,
      welcomeBanner:
        typeof rp.welcomeBanner === 'string'
          ? rp.welcomeBanner
          : `${pName} (${brand}) listo.`,
      notes: typeof rp.notes === 'string' ? rp.notes : undefined,
      commandAliases: aliases,
    });
  });

  const missions: MissionDefinition[] = [];
  if (Array.isArray(data.tutorials)) {
    data.tutorials.forEach((rt, idx) => {
      const mRes = validateMissionObject(
        { level: 'Principiante', ...(rt as RawMissionSpec), isTutorial: true },
        idx + 1
      );
      if (!mRes.ok || !mRes.mission) {
        errors.push(...mRes.errors.map((e) => `tutorials[${idx}]: ${e}`));
      } else {
        missions.push({ ...mRes.mission, packId, isTutorial: true });
      }
    });
  }
  if (Array.isArray(data.missions)) {
    data.missions.forEach((rm, idx) => {
      const mRes = validateMissionObject(rm as RawMissionSpec, 10 + idx);
      if (!mRes.ok || !mRes.mission) {
        errors.push(...mRes.errors.map((e) => `missions[${idx}]: ${e}`));
      } else {
        missions.push({ ...mRes.mission, packId });
      }
    });
  }

  const challenges = [];
  if (Array.isArray(data.challenges)) {
    for (let idx = 0; idx < data.challenges.length; idx++) {
      const cRes = parseAndValidateChallengeJson(JSON.stringify(data.challenges[idx]));
      if (!cRes.ok || !cRes.challenge) {
        errors.push(...cRes.errors.map((e) => `challenges[${idx}]: ${e}`));
      } else {
        challenges.push(cRes.challenge);
      }
    }
  }

  const themes: ThemeDefinition[] = [];
  if (Array.isArray(data.themes)) {
    (data.themes as Array<Record<string, unknown>>).forEach((rt, idx) => {
      const tName = typeof rt.name === 'string' ? rt.name.trim() : '';
      const rawColors =
        rt.colors && typeof rt.colors === 'object'
          ? (rt.colors as Record<string, unknown>)
          : null;
      if (!tName || !rawColors) {
        errors.push(`themes[${idx}] requiere "name" y objeto "colors".`);
        return;
      }
      const hexOr = (key: string, fallback: string) =>
        typeof rawColors[key] === 'string' && /^#[0-9A-Fa-f]{3,8}$/.test(String(rawColors[key]).trim())
          ? String(rawColors[key]).trim()
          : fallback;

      themes.push({
        id: typeof rt.id === 'string' && rt.id.trim() ? rt.id.trim() : createId('theme'),
        packId,
        name: tName,
        description:
          typeof rt.description === 'string' && rt.description.trim()
            ? rt.description.trim()
            : 'Tema visual personalizado.',
        colors: {
          canvas: hexOr('canvas', '#0B1120'),
          surface: hexOr('surface', '#111827'),
          elevated: hexOr('elevated', '#1E293B'),
          titlebar: hexOr('titlebar', '#0F172A'),
          border: hexOr('border', '#263349'),
          accent: hexOr('accent', '#38BDF8'),
          accentHover: hexOr('accentHover', hexOr('accent', '#7DD3FC')),
          accentText: hexOr('accentText', '#020617'),
          gridLine: hexOr('gridLine', hexOr('accent', '#38BDF8')),
          sceneBg: hexOr('sceneBg', hexOr('canvas', '#070B14')),
          sceneFloor: hexOr('sceneFloor', hexOr('canvas', '#090F1D')),
          chassis: hexOr('chassis', hexOr('elevated', '#1E293B')),
        },
      });
    });
  }

  const customDeviceTypes: CustomDeviceTypeDef[] = [];
  if (Array.isArray(data.customDeviceTypes)) {
    (data.customDeviceTypes as Array<Record<string, unknown>>).forEach((dt, idx) => {
      const dtName = typeof dt.name === 'string' ? dt.name.trim() : '';
      const baseType = dt.baseType as DeviceType;
      if (!dtName || !VALID_TYPES.includes(baseType)) {
        errors.push(`customDeviceTypes[${idx}] requiere "name" y "baseType" válido.`);
        return;
      }
      customDeviceTypes.push({
        id: typeof dt.id === 'string' && dt.id.trim() ? dt.id.trim() : createId('ctype'),
        packId,
        name: dtName,
        categoryLabel: typeof dt.categoryLabel === 'string' ? dt.categoryLabel : undefined,
        baseType,
        accentColor: typeof dt.accentColor === 'string' ? dt.accentColor : '#F43F5E',
        defaultTtl: typeof dt.defaultTtl === 'number' ? dt.defaultTtl : undefined,
        interfacePrefix: typeof dt.interfacePrefix === 'string' ? dt.interfacePrefix : undefined,
        interfaceCount: typeof dt.interfaceCount === 'number' ? dt.interfaceCount : undefined,
        promptTemplate: typeof dt.promptTemplate === 'string' ? dt.promptTemplate : undefined,
        notes: typeof dt.notes === 'string' ? dt.notes : undefined,
        defaultAttributes:
          dt.defaultAttributes && typeof dt.defaultAttributes === 'object'
            ? (dt.defaultAttributes as Record<string, PluginAttributeValue>)
            : undefined,
      });
    });
  }

  const attributeSchemas: PluginAttributeSchema[] = [];
  if (Array.isArray(data.attributeSchemas)) {
    (data.attributeSchemas as Array<Record<string, unknown>>).forEach((as, idx) => {
      const key = typeof as.key === 'string' ? as.key.trim() : '';
      const label = typeof as.label === 'string' ? as.label.trim() : key;
      if (!key) {
        errors.push(`attributeSchemas[${idx}] requiere "key".`);
        return;
      }
      const valueType =
        as.valueType === 'boolean' ||
        as.valueType === 'number' ||
        as.valueType === 'select'
          ? as.valueType
          : 'string';
      attributeSchemas.push({
        key,
        label,
        target: as.target === 'interface' ? 'interface' : 'device',
        valueType,
        options: Array.isArray(as.options)
          ? as.options.filter((o): o is string => typeof o === 'string')
          : undefined,
        defaultValue: (as.defaultValue ?? (valueType === 'boolean' ? false : '')) as PluginAttributeValue,
        description: typeof as.description === 'string' ? as.description : undefined,
        appliesToTypes: Array.isArray(as.appliesToTypes)
          ? as.appliesToTypes.filter((t): t is DeviceType => VALID_TYPES.includes(t as DeviceType))
          : undefined,
        customTypeIds: Array.isArray(as.customTypeIds)
          ? as.customTypeIds.filter((s): s is string => typeof s === 'string')
          : undefined,
        packId,
      });
    });
  }

  const netpediaTopics: PluginNetPediaTopic[] = [];
  if (Array.isArray(data.netpediaTopics)) {
    (data.netpediaTopics as Array<Record<string, unknown>>).forEach((nt) => {
      if (typeof nt.title !== 'string' || !nt.title.trim()) return;
      netpediaTopics.push({
        id: typeof nt.id === 'string' && nt.id.trim() ? nt.id.trim() : createId('npt'),
        packId,
        title: nt.title.trim(),
        category: typeof nt.category === 'string' ? nt.category : `Plugin · ${name}`,
        level:
          nt.level === 'Fundamentos' || nt.level === 'Avanzado'
            ? nt.level
            : 'Intermedio',
        summary: typeof nt.summary === 'string' ? nt.summary : '',
        howItWorks: Array.isArray(nt.howItWorks)
          ? nt.howItWorks.filter((s): s is string => typeof s === 'string')
          : [],
        keyTakeaways: Array.isArray(nt.keyTakeaways)
          ? nt.keyTakeaways.filter((s): s is string => typeof s === 'string')
          : [],
        cliTips: Array.isArray(nt.cliTips)
          ? (nt.cliTips as Array<{ command: string; note: string }>).filter(
              (c) => c && typeof c.command === 'string'
            )
          : [],
      });
    });
  }

  const hasExtendedFields =
    customDeviceTypes.length > 0 ||
    attributeSchemas.length > 0 ||
    netpediaTopics.length > 0;

  if (
    !options.allowEmptyCoreCollections &&
    !hasExtendedFields &&
    profiles.length === 0 &&
    themes.length === 0 &&
    missions.length === 0 &&
    challenges.length === 0
  ) {
    errors.push(
      'El complemento debe incluir al menos un perfil ("profiles"), un tema ("themes"), nodos ("customDeviceTypes"), atributos ("attributeSchemas"), una misión ("missions") o un desafío ("challenges").'
    );
  }

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    errors: [],
    pack: {
      id: packId,
      name,
      version,
      author: typeof data.author === 'string' ? data.author : undefined,
      description,
      enabled: true,
      isBuiltin: false,
      sourceFormat: 'json',
      profiles,
      themes,
      missions,
      challenges,
      customDeviceTypes,
      attributeSchemas,
      netpediaTopics,
      aiPromptContext:
        typeof data.aiPromptContext === 'string' ? data.aiPromptContext : undefined,
    },
  };
}

/** Prompt maestro para generar Misiones específicas en JSON */
export const MISSION_GENERATOR_PROMPT = `Actúa como un instructor senior de redes. Genera UNA misión didáctica para el simulador NetLab Studio devolviendo ÚNICAMENTE un JSON válido (sin texto adicional) con este formato exacto:

{
  "title": "Nombre de la misión (ej. Enrutamiento Estático con Redundancia)",
  "level": "Principiante" | "Básico" | "Intermedio" | "Avanzado",
  "concept": "Concepto técnico clave que enseña la misión",
  "summary": "Resumen breve del escenario y qué aprenderá el estudiante.",
  "stepsGuide": [
    "Paso 1 claro y accionable...",
    "Paso 2 claro y accionable..."
  ],
  "hints": [
    "Pista útil para destrabar al estudiante..."
  ],
  "recommendedCommands": [
    "set ip eth0 192.168.10.10/24",
    "ping 192.168.10.20"
  ],
  "devices": [
    { "name": "PC-1", "type": "pc", "x": 180, "y": 240, "ip": "192.168.10.10/24" },
    { "name": "PC-2", "type": "pc", "x": 520, "y": 240 }
  ],
  "links": [
    { "fromDevice": "PC-1", "toDevice": "PC-2", "media": "cat6" }
  ],
  "assertions": [
    {
      "description": "PC-1 debe alcanzar por Ping a PC-2",
      "type": "reachability",
      "fromDeviceName": "PC-1",
      "toTarget": "PC-2",
      "expected": true
    }
  ]
}`;

/** Prompt maestro para generar Complementos (Resource Packs JSON) con marcas/SO y contenido extra */
export const RESOURCE_PACK_GENERATOR_PROMPT = `Actúa como arquitecto de simuladores de redes. Genera un Complemento (Resource Pack) en formato JSON válido para NetLab Studio devolviendo ÚNICAMENTE el objeto JSON (sin markdown ni texto extra).

Reglas del complemento:
1. "profiles": define variantes de marcas o sistemas operativos (ej. Juniper JunOS, Ubiquiti EdgeOS, Arista EOS, macOS, FreeBSD) para los tipos "pc", "switch", "router", "server" o "wan".
2. En "commandAliases" mapea comandos nativos de esa marca hacia comandos base del motor ("ip addr", "route -n", "arp -a", "show mac-address-table", "show vlan", "show nat", "dhclient").
3. Opcionalmente puedes incluir "missions" y "challenges" temáticos dentro del mismo pack.

Esquema JSON requerido:
{
  "name": "Pack Ubiquiti & Juniper Lab",
  "version": "1.0.0",
  "author": "Tu Nombre",
  "description": "Agrega routers Ubiquiti EdgeOS, switches Juniper y estaciones macOS.",
  "profiles": [
    {
      "id": "prof-ubiquiti-edge",
      "name": "Ubiquiti EdgeRouter",
      "brand": "Ubiquiti",
      "deviceType": "router",
      "accentColor": "#06B6D4",
      "promptTemplate": "ubnt@{name}:~$",
      "defaultTtl": 64,
      "interfacePrefix": "eth",
      "welcomeBanner": "EdgeOS v2 (Simulación). Usa show interfaces o comandos estándar.",
      "notes": "TTL=64 · Interfaces eth0..eth2 · Estilo EdgeOS.",
      "commandAliases": {
        "show interfaces": "ip addr",
        "show ip route": "route -n",
        "show arp": "arp -a"
      }
    }
  ],
  "themes": [],
  "missions": [],
  "challenges": []
}`;

/** Prompt maestro para generar exclusivamente Packs de Temas visuales en JSON */
export const THEME_PACK_GENERATOR_PROMPT = `Actúa como diseñador UI/UX de consolas técnicas y entornos 3D. Genera un Pack de Temas visuales en formato JSON válido para NetLab Studio devolviendo ÚNICAMENTE el objeto JSON (sin markdown ni explicaciones).

Reglas de diseño:
1. Todos los colores deben estar en formato hexadecimal (#RRGGBB).
2. Mantén alto contraste entre fondos oscuros ("canvas", "surface", "elevated") y textos claros ("#F1F5F9").
3. "accentText" es el color del texto encima de botones con color "accent" (usa "#020617" si el acento es brillante, o "#F8FAFC" si es oscuro).
4. Puedes incluir entre 1 y 4 temas distintos dentro de "themes".

Esquema JSON requerido:
{
  "name": "Pack de Temas: Cyberpunk Tokio NOC",
  "version": "1.0.0",
  "author": "Tu Nombre",
  "description": "Paletas oscuras de alto contraste para el laboratorio 2D/3D.",
  "profiles": [],
  "themes": [
    {
      "id": "theme-violet-core",
      "name": "Núcleo Violeta",
      "description": "Superficies pizarra profundas con acentos violeta eléctrico.",
      "colors": {
        "canvas": "#0B0816",
        "surface": "#130F24",
        "elevated": "#1F1938",
        "titlebar": "#0F0C1D",
        "border": "#302756",
        "accent": "#A78BFA",
        "accentHover": "#C4B5FD",
        "accentText": "#0B0618",
        "gridLine": "#8B5CF6",
        "sceneBg": "#06040E",
        "sceneFloor": "#0C091A",
        "chassis": "#211B3D"
      }
    }
  ]
}`;

/** Prompt maestro para generar Packs de Niveles (campañas con múltiples misiones) en JSON */
export const LEVEL_PACK_GENERATOR_PROMPT = `Actúa como instructor senior de redes. Genera un Pack de Niveles (campaña progresiva de 2 a 6 misiones) para NetLab Studio devolviendo ÚNICAMENTE un objeto JSON válido (sin markdown ni texto extra).

Reglas importantes:
1. Cada elemento en "missions" debe escalar progresivamente en dificultad ("Principiante" -> "Básico" -> "Intermedio" -> "Avanzado").
2. En "assertions" usa tipos válidos: "reachability", "link_exists", "min_devices", "vlan_configured", "dhcp_leased", "nat_active".
3. Los nombres en "links" ("fromDevice", "toDevice") y en "assertions" ("fromDeviceName", "toTarget") deben coincidir con los "name" de "devices".

Esquema JSON requerido:
{
  "name": "Campaña: Dominando Subredes y Routing",
  "version": "1.0.0",
  "author": "Tu Nombre",
  "description": "Serie guiada de niveles desde enlace directo hasta enrutamiento estático entre sucursales.",
  "missions": [
    {
      "title": "Nivel 1: Enlace Directo y Máscara /24",
      "level": "Principiante",
      "concept": "Direccionamiento IPv4 básico",
      "summary": "Conecta dos equipos e intercambian ping en la misma subred.",
      "stepsGuide": [
        "Conecta PC-1 con PC-2 mediante cable Cat6.",
        "Asigna 192.168.10.10/24 en PC-1 y 192.168.10.20/24 en PC-2."
      ],
      "hints": ["Usa set ip eth0 192.168.10.10/24 en la consola de PC-1."],
      "recommendedCommands": ["set ip eth0 192.168.10.10/24", "ping 192.168.10.20"],
      "devices": [
        { "name": "PC-1", "type": "pc", "x": 180, "y": 240 },
        { "name": "PC-2", "type": "pc", "x": 520, "y": 240 }
      ],
      "links": [],
      "assertions": [
        {
          "description": "PC-1 alcanza por Ping a PC-2",
          "type": "reachability",
          "fromDeviceName": "PC-1",
          "toTarget": "PC-2",
          "expected": true
        }
      ]
    }
  ]
}`;

/** Prompt maestro para crear Plugins modulares en formato .ZIP con scripts TypeScript */
export const PLUGIN_ZIP_GENERATOR_PROMPT = `Actúa como desarrollador senior TypeScript y arquitecto de plugins para NetLab Studio.
Diseña un Complemento modular en formato .ZIP que se ejecutará 100% en el navegador dentro de un Web Worker sandboxed.

Estructura requerida dentro del .zip:
1. manifest.json          -> Metadatos, customDeviceTypes, attributeSchemas, scripts (ej. ["scripts/main.ts"]) y aiPromptContext.
2. scripts/main.ts        -> Script TypeScript puro (sin imports externos ni fetch/DOM) exportando hooks opcionales.
3. docs/guia.md           -> Documentación Markdown que se inyectará automáticamente en NetPedia.
4. prompts/ai-context.txt -> Notas técnicas extra que se inyectarán en los prompts de ayuda IA del usuario.

Contrato TypeScript exacto que puedes exportar en scripts/main.ts:
- export function onCliCommand(ctx: { device, command, normalizedCommand, tokens })
  -> Retorna { handled: boolean, lines?: Array<{ kind: 'output'|'error'|'success'|'info', text: string }>, updatedAttributes?: Record<string, string|number|boolean>, updatedPluginData?: Record<string, unknown>, clearTerminal?: boolean }
- export function onBeforeTransmit(ctx: { sourceDevice, packet, targetDevice? })
  -> Retorna { action: 'ALLOW'|'DROP'|'ALERT'|'MUTATE', reason?: string, annotation?: string, mutatedFlags?: Record<string, string|number|boolean>, updatedAttributes?, updatedPluginData? }
- export function onPacketHop(ctx: { device, sourceDevice, ingressInterface, egressInterface, packet })
  -> Igual retorno; permite implementar Firewalls, ACLs, Portales Cautivos, IDS o túneles VPN por salto.
- export function onAfterDeliver(ctx: { sourceDevice, targetDevice, packet })
  -> Igual retorno para actualizar contadores o sesiones.
- export function onValidateAssertion(ctx: { assertion: { ruleId, params }, topology: { devices, links } })
  -> Retorna { handled: boolean, passed: boolean, detail?: string }

Ejemplo de manifest.json:
{
  "id": "plugin-ids-zero-trust",
  "name": "Zero Trust IDS & GeoBlock",
  "version": "1.0.0",
  "author": "Tu Nombre",
  "description": "Agrega atributos de confianza Zero Trust, nodo WAF/Firewall y comandos CLI personalizados.",
  "customDeviceTypes": [
    {
      "id": "zt-waf",
      "name": "WAF Zero Trust",
      "categoryLabel": "SecOps",
      "baseType": "router",
      "accentColor": "#F43F5E",
      "interfaceCount": 3,
      "defaultAttributes": { "zeroTrustEnforced": true }
    }
  ],
  "attributeSchemas": [
    {
      "key": "zeroTrustVerified",
      "label": "Identidad Zero Trust Verificada",
      "target": "device",
      "valueType": "boolean",
      "defaultValue": false,
      "appliesToTypes": ["pc", "server"]
    }
  ],
  "missions": [
    {
      "title": "Tutorial del Plugin: Verificar Zero Trust",
      "level": "Principiante",
      "isTutorial": true,
      "concept": "Uso guiado del plugin",
      "summary": "Aprende paso a paso a usar los nodos y comandos del plugin.",
      "tutorialSteps": [
        {
          "title": "Selecciona PC-1",
          "instruction": "Toca PC-1 en el lienzo para abrir su consola CLI.",
          "targetId": "canvas",
          "targetDeviceName": "PC-1",
          "calloutLabel": "Toca PC-1 aquí",
          "autoAdvanceOn": { "type": "device_selected", "deviceName": "PC-1" }
        }
      ],
      "devices": [{ "name": "PC-1", "type": "pc", "x": 220, "y": 240, "ip": "192.168.1.10/24" }],
      "links": [],
      "assertions": [{ "description": "PC-1 presente", "type": "min_devices", "deviceType": "pc", "count": 1 }]
    }
  ],
  "scripts": ["scripts/main.ts"],
  "aiPromptContext": "Los equipos tienen atributo zeroTrustVerified. Usa 'zt verify' en CLI."
}

Devuelve el contenido completo de cada archivo del .zip (manifest.json, scripts/main.ts, docs/guia.md y prompts/ai-context.txt) claramente separado para empaquetarlo.`;

/**
 * @file architectSchema.ts
 * @description Validador e importador JSON de proyectos para el modo Arquitectura Real,
 * junto con el prompt maestro para generar planos arquitectónicos y retos de cableado físico con IA.
 */

import {
  ArchitectChallengeDefinition,
  DeviceType,
  FloorplanRack,
  FloorplanRoom,
  FloorplanSpec,
  FloorplanWall,
  LinkMediaType,
  NetworkDevice,
  NetworkLink,
  ValidationAssertion,
} from '../types/network';
import { createDevice } from './deviceFactory';
import { createId, isValidIpv4, parseIpCidr } from './ipUtils';
import { DEFAULT_PHYSICAL_PRICING } from './physicalArchitecture';

interface RawDeviceSpec {
  name: string;
  type: DeviceType;
  physicalRole?: 'ap';
  x?: number;
  y?: number;
  ip?: string;
  gateway?: string;
  httpEnabled?: boolean;
  httpTitle?: string;
  extraInterfaceIps?: Array<{ index: number; ip: string }>;
}

interface RawLinkSpec {
  fromDevice: string;
  fromInterface?: string;
  toDevice: string;
  toInterface?: string;
  media?: LinkMediaType;
  waypoints?: Array<{ x: number; y: number }>;
}

interface RawAssertionSpec {
  id?: string;
  description: string;
  type:
    | 'budget_limit'
    | 'physical_integrity'
    | 'rack_placement'
    | 'reachability'
    | 'vlan_configured'
    | 'min_devices'
    | 'link_exists'
    | 'nat_active'
    | 'dhcp_leased';
  maxBudget?: number;
  allowPenalizedWalls?: boolean;
  rackId?: string;
  rackType?: 'MDF' | 'IDF';
  deviceType?: DeviceType;
  minDevices?: number;
  fromDeviceName?: string;
  toTarget?: string;
  protocol?: 'ICMP' | 'HTTP';
  expected?: boolean;
  vlanId?: number;
  minPorts?: number;
  count?: number;
  minLinks?: number;
  routerName?: string;
  deviceName?: string;
}

export interface ArchitectImportResult {
  ok: boolean;
  challenge?: ArchitectChallengeDefinition;
  errors: string[];
}

const VALID_TYPES: DeviceType[] = ['pc', 'switch', 'router', 'server', 'wan'];
const VALID_DIFFICULTIES = ['Estándar', 'Ingeniería', 'Experto'] as const;

export function parseAndValidateArchitectJson(rawJson: string): ArchitectImportResult {
  const errors: string[] = [];
  let data: Record<string, unknown>;

  try {
    data = JSON.parse(rawJson) as Record<string, unknown>;
  } catch (err) {
    return {
      ok: false,
      errors: [`JSON malformado: ${(err as Error).message}`],
    };
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, errors: ['La raíz del JSON debe ser un objeto `{ ... }`.'] };
  }

  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const description = typeof data.description === 'string' ? data.description.trim() : '';
  const category =
    typeof data.category === 'string' && data.category.trim()
      ? data.category.trim()
      : 'Arquitectura Física';
  const maxBudget = Number(data.maxBudget);

  if (!title) errors.push('Falta el campo obligatorio "title".');
  if (!description) errors.push('Falta el campo obligatorio "description".');
  if (!Number.isFinite(maxBudget) || maxBudget <= 0) {
    errors.push('El campo "maxBudget" debe ser un número positivo.');
  }

  const rawFp = data.floorplan as Partial<FloorplanSpec> | undefined;
  if (!rawFp || typeof rawFp !== 'object') {
    errors.push('Falta el objeto obligatorio "floorplan" con rooms, racks, walls y metersPerPixel.');
  }

  const metersPerPixel = Number(rawFp?.metersPerPixel ?? 0.25);
  if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0 || metersPerPixel > 5) {
    errors.push('floorplan.metersPerPixel debe estar entre 0.01 y 5.');
  }

  const rooms: FloorplanRoom[] = Array.isArray(rawFp?.rooms)
    ? rawFp.rooms
        .filter((r) => r && typeof r.name === 'string')
        .map((r, idx) => ({
          id: r.id || `room_${idx + 1}`,
          name: r.name,
          roomType: r.roomType || 'office',
          x: Number(r.x ?? 30),
          y: Number(r.y ?? 30),
          width: Math.max(60, Number(r.width ?? 200)),
          height: Math.max(60, Number(r.height ?? 160)),
          color: r.color,
        }))
    : [];

  const racks: FloorplanRack[] = Array.isArray(rawFp?.racks)
    ? rawFp.racks
        .filter((r) => r && typeof r.name === 'string')
        .map((r, idx) => ({
          id: r.id || `rack_${idx + 1}`,
          name: r.name,
          rackType: r.rackType === 'IDF' ? 'IDF' : 'MDF',
          x: Number(r.x ?? 40),
          y: Number(r.y ?? 40),
          width: Math.max(80, Number(r.width ?? 140)),
          height: Math.max(80, Number(r.height ?? 120)),
          installCost: Math.max(0, Number(r.installCost ?? 240)),
          included: Boolean(r.included),
        }))
    : [];

  const walls: FloorplanWall[] = Array.isArray(rawFp?.walls)
    ? rawFp.walls
        .filter((w) => w && typeof w.name === 'string')
        .map((w, idx) => ({
          id: w.id || `wall_${idx + 1}`,
          name: w.name,
          x1: Number(w.x1 ?? 0),
          y1: Number(w.y1 ?? 0),
          x2: Number(w.x2 ?? 0),
          y2: Number(w.y2 ?? 0),
          strictBlock: w.strictBlock !== false,
          drillingPenaltyCost: Math.max(0, Number(w.drillingPenaltyCost ?? 150)),
          conduitOpenings: Array.isArray(w.conduitOpenings) ? w.conduitOpenings : [],
        }))
    : [];

  const floorplan: FloorplanSpec = {
    width: Number(rawFp?.width ?? 820),
    height: Number(rawFp?.height ?? 480),
    metersPerPixel,
    rooms,
    racks,
    walls,
    pricing: {
      ...DEFAULT_PHYSICAL_PRICING,
      ...(rawFp?.pricing || {}),
    },
  };

  const rawDevices = Array.isArray(data.devices) ? (data.devices as RawDeviceSpec[]) : [];
  if (rawDevices.length === 0) {
    errors.push('El arreglo "devices" debe incluir al menos 1 equipo.');
  }

  const devices: NetworkDevice[] = [];
  const usedNames = new Set<string>();

  rawDevices.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object' || !raw.name || !VALID_TYPES.includes(raw.type)) {
      errors.push(`devices[${idx}] inválido (name y type requeridos).`);
      return;
    }
    if (usedNames.has(raw.name.toLowerCase())) {
      errors.push(`devices[${idx}].name duplicado: "${raw.name}".`);
      return;
    }
    usedNames.add(raw.name.toLowerCase());

    const x = typeof raw.x === 'number' ? raw.x : 120 + (idx % 3) * 200;
    const y = typeof raw.y === 'number' ? raw.y : 100 + Math.floor(idx / 3) * 160;
    const dev = createDevice(raw.type, x, y, devices, raw.name.trim());
    if (raw.physicalRole === 'ap') {
      dev.physicalRole = 'ap';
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

    if (Array.isArray(raw.extraInterfaceIps)) {
      for (const extra of raw.extraInterfaceIps) {
        const parsed = parseIpCidr(extra.ip);
        if (parsed && dev.interfaces[extra.index]) {
          dev.interfaces[extra.index].ip = parsed.ip;
          dev.interfaces[extra.index].cidr = parsed.cidr;
        }
      }
    }

    if (raw.gateway) {
      if (!isValidIpv4(raw.gateway)) {
        errors.push(`devices[${idx}].gateway inválido: "${raw.gateway}".`);
      } else {
        dev.defaultGateway = raw.gateway;
      }
    }

    if (raw.httpEnabled !== undefined) dev.services.httpEnabled = Boolean(raw.httpEnabled);
    if (raw.httpTitle) dev.services.httpTitle = raw.httpTitle;

    devices.push(dev);
  });

  const links: NetworkLink[] = [];
  const rawLinks = Array.isArray(data.links) ? (data.links as RawLinkSpec[]) : [];
  rawLinks.forEach((rl, idx) => {
    const devA = devices.find((d) => d.name.toLowerCase() === rl.fromDevice?.toLowerCase());
    const devB = devices.find((d) => d.name.toLowerCase() === rl.toDevice?.toLowerCase());
    if (!devA || !devB) {
      errors.push(`links[${idx}]: equipo no encontrado.`);
      return;
    }
    const ifA = rl.fromInterface || devA.interfaces[0]?.name;
    const ifB = rl.toInterface || devB.interfaces[0]?.name;
    if (!ifA || !ifB) return;
    links.push({
      id: createId('alink'),
      fromDeviceId: devA.id,
      fromInterface: ifA,
      toDeviceId: devB.id,
      toInterface: ifB,
      media: rl.media === 'fiber' ? 'fiber' : 'cat6',
      waypoints: Array.isArray(rl.waypoints) ? rl.waypoints : undefined,
    });
  });

  const rawAssertions = Array.isArray(data.assertions) ? (data.assertions as RawAssertionSpec[]) : [];
  if (rawAssertions.length === 0) {
    errors.push('El arreglo "assertions" debe tener al menos 1 validación.');
  }

  const assertions: ValidationAssertion[] = [];
  rawAssertions.forEach((ra, idx) => {
    const aid = ra.id || `arch_assert_${idx + 1}`;
    const desc = typeof ra.description === 'string' ? ra.description.trim() : '';
    if (!desc) {
      errors.push(`assertions[${idx}].description obligatoria.`);
      return;
    }
    switch (ra.type) {
      case 'budget_limit':
        assertions.push({
          id: aid,
          description: desc,
          type: 'budget_limit',
          maxBudget: Number(ra.maxBudget ?? maxBudget),
        });
        break;
      case 'physical_integrity':
        assertions.push({
          id: aid,
          description: desc,
          type: 'physical_integrity',
          allowPenalizedWalls: Boolean(ra.allowPenalizedWalls),
        });
        break;
      case 'rack_placement':
        assertions.push({
          id: aid,
          description: desc,
          type: 'rack_placement',
          rackId: ra.rackId,
          rackType: ra.rackType,
          deviceType: ra.deviceType,
          minDevices: Number(ra.minDevices ?? 1),
        });
        break;
      case 'reachability':
        if (!ra.fromDeviceName || !ra.toTarget || typeof ra.expected !== 'boolean') {
          errors.push(`assertions[${idx}] (reachability) requiere fromDeviceName, toTarget y expected.`);
        } else {
          assertions.push({
            id: aid,
            description: desc,
            type: 'reachability',
            fromDeviceName: ra.fromDeviceName,
            toTarget: ra.toTarget,
            protocol: ra.protocol === 'HTTP' ? 'HTTP' : 'ICMP',
            expected: ra.expected,
          });
        }
        break;
      case 'vlan_configured':
        assertions.push({
          id: aid,
          description: desc,
          type: 'vlan_configured',
          vlanId: Number(ra.vlanId ?? 10),
          minPorts: ra.minPorts ?? 1,
        });
        break;
      case 'min_devices':
        assertions.push({
          id: aid,
          description: desc,
          type: 'min_devices',
          deviceType: ra.deviceType,
          count: Number(ra.count ?? 1),
        });
        break;
      case 'link_exists':
        assertions.push({
          id: aid,
          description: desc,
          type: 'link_exists',
          minLinks: Number(ra.minLinks ?? 1),
        });
        break;
      case 'nat_active':
        assertions.push({
          id: aid,
          description: desc,
          type: 'nat_active',
          routerName: ra.routerName,
        });
        break;
      case 'dhcp_leased':
        if (ra.deviceName) {
          assertions.push({
            id: aid,
            description: desc,
            type: 'dhcp_leased',
            deviceName: ra.deviceName,
          });
        }
        break;
      default:
        errors.push(`assertions[${idx}].type no soportado: "${String(ra.type)}".`);
    }
  });

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const diffRaw = typeof data.difficulty === 'string' ? data.difficulty : 'Ingeniería';
  const difficulty = (VALID_DIFFICULTIES as readonly string[]).includes(diffRaw)
    ? (diffRaw as ArchitectChallengeDefinition['difficulty'])
    : 'Ingeniería';

  const constraints = Array.isArray(data.constraints)
    ? data.constraints.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    : [`Presupuesto máximo físico: $${maxBudget} USD.`];

  const hints = Array.isArray(data.hints)
    ? data.hints.filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
    : [];

  return {
    ok: true,
    errors: [],
    challenge: {
      id: typeof data.id === 'string' && data.id.trim() ? data.id.trim() : createId('custom_arch'),
      title,
      difficulty,
      category,
      description,
      maxBudget,
      enableAccessPoints: Boolean(data.enableAccessPoints ?? true),
      constraints,
      hints,
      isCustom: true,
      floorplan,
      initialTopology: {
        devices,
        links,
        floorplan,
      },
      assertions,
    },
  };
}

export const ARCHITECT_GENERATOR_PROMPT = `Actúa como un ingeniero senior de infraestructura física de redes y cableado estructurado. Genera un proyecto de "Arquitectura Real" para NetLab Studio devolviendo ÚNICAMENTE un bloque JSON válido (sin texto ni markdown) con plano métrico, salas, racks MDF/IDF, muros con ductos, dispositivos y aserciones físicas:

Reglas físicas y tarifas base:
- Lienzo 2D: 820 x 480 px. Cada nodo mide 132 x 76 px (su centro es x+66, y+38).
- Escala: "metersPerPixel" (ej. 0.25 a 0.40 m/px). Cualquier cable Cat6 > 100 m falla por atenuación L1; la Fibra Óptica no tiene ese límite pero cuesta más.
- Tarifas estándar: PC $150, Switch $220, Router $450, Server $380, AP (physicalRole:"ap") $180 + $65 montaje.
- Cableado: Cat6 = $15 terminación + $2.5/m | Fibra = $45 terminación + $9/m | +2.5m holgura por extremo en rack/AP.
- Racks IDF con "included": false cobran "installCost" (ej. $240-$280) cuando el jugador coloca un equipo dentro.
- Los muros ("walls") bloquean cables fuera de "conduitOpenings" (fracción startRatio..endRatio entre 0 y 1).

Esquema JSON requerido:
{
  "title": "Nombre del proyecto arquitectónico",
  "difficulty": "Estándar" | "Ingeniería" | "Experto",
  "category": "Infraestructura Física & Fibra",
  "description": "Descripción clara del edificio, distancias reales y objetivos.",
  "maxBudget": 3200,
  "enableAccessPoints": true,
  "constraints": [
    "Presupuesto físico máximo: $3,200 USD.",
    "Respetar límite de 100 m en Cat6 y cruzar muros por ductos."
  ],
  "hints": [
    "Consejo práctico de diseño o ubicación de IDF..."
  ],
  "floorplan": {
    "width": 820,
    "height": 480,
    "metersPerPixel": 0.30,
    "rooms": [
      { "id": "r1", "name": "Cuarto MDF", "roomType": "mdf", "x": 30, "y": 30, "width": 230, "height": 420 },
      { "id": "r2", "name": "Ala Remota", "roomType": "office", "x": 350, "y": 30, "width": 440, "height": 420 }
    ],
    "racks": [
      { "id": "rack-mdf", "name": "RACK-MDF", "rackType": "MDF", "x": 50, "y": 50, "width": 150, "height": 130, "installCost": 0, "included": true },
      { "id": "rack-idf", "name": "RACK-IDF-1", "rackType": "IDF", "x": 380, "y": 50, "width": 150, "height": 130, "installCost": 250, "included": false }
    ],
    "walls": [
      {
        "id": "w1",
        "name": "Muro Cortafuegos",
        "x1": 290,
        "y1": 30,
        "x2": 290,
        "y2": 450,
        "strictBlock": true,
        "drillingPenaltyCost": 0,
        "conduitOpenings": [
          { "id": "c1", "startRatio": 0.14, "endRatio": 0.28, "label": "Ducto Principal" }
        ]
      }
    ]
  },
  "devices": [
    { "name": "SW-MDF", "type": "switch", "x": 60, "y": 75 },
    { "name": "SRV-App", "type": "server", "x": 60, "y": 290, "ip": "10.10.1.50/24", "httpEnabled": true, "httpTitle": "App Interna" },
    { "name": "PC-Ala", "type": "pc", "x": 620, "y": 280, "ip": "10.10.1.20/24" }
  ],
  "links": [],
  "assertions": [
    { "description": "Presupuesto físico <= $3,200", "type": "budget_limit", "maxBudget": 3200 },
    { "description": "Sin cables Cat6 > 100 m ni cruces de muro sin ducto", "type": "physical_integrity", "allowPenalizedWalls": false },
    { "description": "Switch instalado en RACK-IDF-1", "type": "rack_placement", "rackId": "rack-idf", "deviceType": "switch", "minDevices": 1 },
    { "description": "PC-Ala accede vía HTTP a SRV-App", "type": "reachability", "fromDeviceName": "PC-Ala", "toTarget": "SRV-App", "protocol": "HTTP", "expected": true }
  ]
}`;

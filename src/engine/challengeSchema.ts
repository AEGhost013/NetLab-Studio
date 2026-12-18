/**
 * @file challengeSchema.ts
 * @description Validador estricto de archivos JSON para importar nuevos desafíos técnicos,
 * transformador ergonómico de esquema simplificado a topología ejecutable y generador
 * del prompt maestro para crear retos compatibles con cualquier LLM.
 */

import {
  ChallengeDefinition,
  DeviceType,
  LinkMediaType,
  NetworkDevice,
  NetworkLink,
  ValidationAssertion,
} from '../types/network';
import { createDevice } from './deviceFactory';
import { createId, isValidIpv4, parseIpCidr } from './ipUtils';

interface RawDeviceSpec {
  name: string;
  type: DeviceType;
  x?: number;
  y?: number;
  ip?: string; // Formato "192.168.10.10/24" o "192.168.10.10"
  gateway?: string;
  dnsServer?: string;
  httpEnabled?: boolean;
  httpTitle?: string;
  httpsEnabled?: boolean;
  httpsTitle?: string;
  dnsRecords?: Array<{ hostname: string; ip: string }>;
}

interface RawLinkSpec {
  fromDevice: string;
  fromInterface?: string;
  toDevice: string;
  toInterface?: string;
  media?: LinkMediaType;
}

interface RawAssertionSpec {
  id?: string;
  description: string;
  type:
    | 'min_devices'
    | 'link_exists'
    | 'reachability'
    | 'vlan_configured'
    | 'dhcp_leased'
    | 'nat_active'
    | 'budget_limit';
  deviceType?: DeviceType;
  count?: number;
  minLinks?: number;
  fromDeviceName?: string;
  toTarget?: string;
  protocol?: 'ICMP' | 'HTTP' | 'HTTPS';
  expected?: boolean;
  vlanId?: number;
  minPorts?: number;
  deviceName?: string;
  routerName?: string;
  maxBudget?: number;
}

export interface ChallengeImportResult {
  ok: boolean;
  challenge?: ChallengeDefinition;
  errors: string[];
}

const VALID_TYPES: DeviceType[] = ['pc', 'switch', 'router', 'server', 'wan'];
const VALID_DIFFICULTIES = ['Estándar', 'Ingeniería', 'Experto'] as const;

/** Parsea y valida un JSON de reto personalizado devolviendo errores descriptivos */
export function parseAndValidateChallengeJson(rawJson: string): ChallengeImportResult {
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
  const category = typeof data.category === 'string' && data.category.trim() ? data.category.trim() : 'Personalizado';
  const maxBudget = Number(data.maxBudget);

  if (!title) errors.push('Falta el campo obligatorio "title" (string no vacío).');
  if (!description) errors.push('Falta el campo obligatorio "description" (string no vacío).');
  if (!Number.isFinite(maxBudget) || maxBudget <= 0) {
    errors.push('El campo "maxBudget" debe ser un número positivo (ej. 1200).');
  }

  const difficultyRaw = typeof data.difficulty === 'string' ? data.difficulty : 'Ingeniería';
  const difficulty = (VALID_DIFFICULTIES as readonly string[]).includes(difficultyRaw)
    ? (difficultyRaw as ChallengeDefinition['difficulty'])
    : 'Ingeniería';

  const constraints = Array.isArray(data.constraints)
    ? data.constraints.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    : [];

  // Validar dispositivos iniciales
  const rawDevices = Array.isArray(data.devices) ? (data.devices as RawDeviceSpec[]) : [];
  if (rawDevices.length === 0) {
    errors.push('El arreglo "devices" debe incluir al menos 1 equipo inicial.');
  }

  const devices: NetworkDevice[] = [];
  const usedNames = new Set<string>();

  rawDevices.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') {
      errors.push(`devices[${idx}] debe ser un objeto.`);
      return;
    }
    if (!raw.name || typeof raw.name !== 'string') {
      errors.push(`devices[${idx}].name es obligatorio.`);
      return;
    }
    if (!VALID_TYPES.includes(raw.type)) {
      errors.push(`devices[${idx}].type inválido ("${String(raw.type)}"). Usa: ${VALID_TYPES.join(', ')}.`);
      return;
    }
    if (usedNames.has(raw.name.toLowerCase())) {
      errors.push(`devices[${idx}].name duplicado: "${raw.name}".`);
      return;
    }
    usedNames.add(raw.name.toLowerCase());

    const x = typeof raw.x === 'number' ? raw.x : 160 + (idx % 3) * 210;
    const y = typeof raw.y === 'number' ? raw.y : 120 + Math.floor(idx / 3) * 180;
    const dev = createDevice(raw.type, x, y, devices, raw.name.trim());

    if (raw.ip) {
      const parsed = parseIpCidr(raw.ip);
      if (!parsed) {
        errors.push(`devices[${idx}].ip inválida: "${raw.ip}". Usa formato "192.168.1.10/24".`);
      } else if (dev.interfaces[0]) {
        dev.interfaces[0].ip = parsed.ip;
        dev.interfaces[0].cidr = parsed.cidr;
      }
    }

    if (raw.gateway) {
      if (!isValidIpv4(raw.gateway)) {
        errors.push(`devices[${idx}].gateway inválido: "${raw.gateway}".`);
      } else {
        dev.defaultGateway = raw.gateway;
      }
    }

    if (raw.dnsServer) {
      if (!isValidIpv4(raw.dnsServer)) {
        errors.push(`devices[${idx}].dnsServer inválido: "${raw.dnsServer}".`);
      } else {
        dev.dnsServer = raw.dnsServer;
      }
    }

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

  // Validar enlaces iniciales opcionales
  const links: NetworkLink[] = [];
  const rawLinks = Array.isArray(data.links) ? (data.links as RawLinkSpec[]) : [];
  rawLinks.forEach((rl, idx) => {
    const devA = devices.find((d) => d.name.toLowerCase() === rl.fromDevice?.toLowerCase());
    const devB = devices.find((d) => d.name.toLowerCase() === rl.toDevice?.toLowerCase());
    if (!devA || !devB) {
      errors.push(`links[${idx}]: equipo "${rl.fromDevice}" o "${rl.toDevice}" no existe en devices.`);
      return;
    }
    const ifA = rl.fromInterface || devA.interfaces.find((i) => !links.some((l) => l.fromDeviceId === devA.id && l.fromInterface === i.name))?.name;
    const ifB = rl.toInterface || devB.interfaces.find((i) => !links.some((l) => l.toDeviceId === devB.id && l.toInterface === i.name))?.name;
    if (!ifA || !ifB) {
      errors.push(`links[${idx}]: sin interfaz disponible para conectar.`);
      return;
    }
    links.push({
      id: createId('clink'),
      fromDeviceId: devA.id,
      fromInterface: ifA,
      toDeviceId: devB.id,
      toInterface: ifB,
      media: rl.media === 'fiber' ? 'fiber' : 'cat6',
    });
  });

  // Validar aserciones
  const rawAssertions = Array.isArray(data.assertions) ? (data.assertions as RawAssertionSpec[]) : [];
  if (rawAssertions.length === 0) {
    errors.push('El arreglo "assertions" debe tener al menos 1 regla de validación.');
  }

  const assertions: ValidationAssertion[] = [];
  rawAssertions.forEach((ra, idx) => {
    const aid = ra.id || `assert_${idx + 1}`;
    const desc = typeof ra.description === 'string' ? ra.description.trim() : '';
    if (!desc) {
      errors.push(`assertions[${idx}].description es obligatoria.`);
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
      case 'reachability':
        if (!ra.fromDeviceName || !ra.toTarget || typeof ra.expected !== 'boolean') {
          errors.push(`assertions[${idx}] (reachability) requiere fromDeviceName, toTarget y expected (boolean).`);
        } else {
          assertions.push({
            id: aid,
            description: desc,
            type: 'reachability',
            fromDeviceName: ra.fromDeviceName,
            toTarget: ra.toTarget,
            protocol:
              ra.protocol === 'HTTPS'
                ? 'HTTPS'
                : ra.protocol === 'HTTP'
                ? 'HTTP'
                : 'ICMP',
            expected: ra.expected,
          });
        }
        break;
      case 'vlan_configured':
        if (!Number.isInteger(ra.vlanId)) {
          errors.push(`assertions[${idx}] (vlan_configured) requiere vlanId entero.`);
        } else {
          assertions.push({
            id: aid,
            description: desc,
            type: 'vlan_configured',
            vlanId: Number(ra.vlanId),
            minPorts: ra.minPorts ?? 1,
          });
        }
        break;
      case 'dhcp_leased':
        if (!ra.deviceName) {
          errors.push(`assertions[${idx}] (dhcp_leased) requiere deviceName.`);
        } else {
          assertions.push({
            id: aid,
            description: desc,
            type: 'dhcp_leased',
            deviceName: ra.deviceName,
          });
        }
        break;
      case 'nat_active':
        assertions.push({
          id: aid,
          description: desc,
          type: 'nat_active',
          routerName: ra.routerName,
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
      default:
        errors.push(`assertions[${idx}].type desconocido: "${String(ra.type)}".`);
    }
  });

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const liveTrafficFlows = Array.isArray(data.liveTrafficFlows)
    ? (data.liveTrafficFlows as Array<Record<string, unknown>>)
        .filter((f) => f && typeof f.fromDeviceName === 'string' && typeof f.toTarget === 'string')
        .map((f, idx) => ({
          id: typeof f.id === 'string' && f.id.trim() ? f.id.trim() : `cflow_${idx + 1}`,
          label:
            typeof f.label === 'string' && f.label.trim()
              ? f.label.trim()
              : `${String(f.fromDeviceName)} -> ${String(f.toTarget)}`,
          fromDeviceName: String(f.fromDeviceName).trim(),
          toTarget: String(f.toTarget).trim(),
          protocol: (f.protocol === 'HTTPS' ? 'HTTPS' : 'HTTP') as 'HTTP' | 'HTTPS',
          method: (f.method === 'POST' ? 'POST' : 'GET') as 'GET' | 'POST',
          path: typeof f.path === 'string' && f.path.trim() ? f.path.trim() : '/',
          intervalMs:
            typeof f.intervalMs === 'number' && f.intervalMs >= 800 ? f.intervalMs : 2200,
        }))
    : undefined;

  const challenge: ChallengeDefinition = {
    id: typeof data.id === 'string' && data.id.trim() ? data.id.trim() : createId('custom_ch'),
    title,
    difficulty,
    category,
    description,
    maxBudget,
    constraints:
      constraints.length > 0
        ? constraints
        : [`Presupuesto máximo total permitido: $${maxBudget} USD.`],
    isCustom: true,
    initialTopology: { devices, links },
    ...(liveTrafficFlows && liveTrafficFlows.length > 0 ? { liveTrafficFlows } : {}),
    assertions,
  };

  return { ok: true, challenge, errors: [] };
}

/** Prompt maestro listo para copiar y generar nuevos retos compatibles en formato JSON */
export const CHALLENGE_GENERATOR_PROMPT = `Actúa como un arquitecto senior de redes. Genera un reto de laboratorio técnico para el simulador NetLab Studio devolviendo ÚNICAMENTE un bloque JSON válido (sin texto adicional ni comentarios) que siga exactamente este esquema y catálogo de costos BOM:

Catálogo de costos (USD):
- pc: $150 | switch: $220 | router: $450 | server: $380 | wan: $0
- cable cat6: $15 | enlace fiber: $45

Reglas de diseño:
1. Calcula la suma de los dispositivos iniciales + los dispositivos y cables que el estudiante necesitará añadir, y fija "maxBudget" con un margen realista (que obligue a elegir una arquitectura eficiente).
2. Cada dispositivo en "devices" usa coordenadas sugeridas dentro de x: 100..680, y: 80..380.
3. Incluye al menos una aserción "budget_limit" y pruebas de conectividad/aislamiento "reachability" coherentes con las IPs y subredes definidas.

Esquema JSON requerido:
{
  "title": "Nombre técnico del reto",
  "difficulty": "Estándar" | "Ingeniería" | "Experto",
  "category": "Categoría (ej. VLANs & NAT)",
  "description": "Descripción clara del problema y requisitos de red.",
  "maxBudget": 1350,
  "constraints": [
    "Presupuesto total máximo: $1350 USD.",
    "Requisito técnico 1...",
    "Requisito técnico 2..."
  ],
  "devices": [
    {
      "name": "PC-Ventas",
      "type": "pc",
      "x": 160,
      "y": 320,
      "ip": "10.10.10.10/24",
      "gateway": "10.10.10.1"
    },
    {
      "name": "SRV-Web",
      "type": "server",
      "x": 540,
      "y": 140,
      "ip": "10.10.20.50/24",
      "gateway": "10.10.20.1",
      "httpEnabled": true,
      "httpTitle": "Portal Interno"
    }
  ],
  "links": [],
  "assertions": [
    {
      "description": "Presupuesto total <= $1350 USD",
      "type": "budget_limit",
      "maxBudget": 1350
    },
    {
      "description": "PC-Ventas accede por HTTP a SRV-Web",
      "type": "reachability",
      "fromDeviceName": "PC-Ventas",
      "toTarget": "SRV-Web",
      "protocol": "HTTP",
      "expected": true
    }
  ]
}`;

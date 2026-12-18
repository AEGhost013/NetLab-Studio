/**
 * @file ipUtils.ts
 * @description Utilidades puras de aritmética IPv4, máscaras CIDR, generación de direcciones MAC
 * y cálculo del catálogo de costos de materiales (BOM).
 */

import { DeviceType, LinkMediaType, NetworkTopology } from '../types/network';

/** Catálogo oficial de costos unitarios en USD para el Modo Desafío */
export const BOM_DEVICE_COSTS: Record<DeviceType, number> = {
  pc: 150,
  switch: 220,
  router: 450,
  server: 380,
  wan: 0, // La nube pública externa no suma costo de hardware local
};

export const BOM_LINK_COSTS: Record<LinkMediaType, number> = {
  cat6: 15,
  fiber: 45,
};

export const DEVICE_TYPE_LABELS: Record<DeviceType, string> = {
  pc: 'PC / Estación',
  switch: 'Switch L2',
  router: 'Router L3',
  server: 'Servidor',
  wan: 'Red WAN',
};

/** Valida si una cadena corresponde a una dirección IPv4 válida */
export function isValidIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const num = Number(part);
    return num >= 0 && num <= 255;
  });
}

/** Valida formato CIDR tipo "192.168.1.10/24" */
export function parseIpCidr(input: string): { ip: string; cidr: number } | null {
  const trimmed = input.trim();
  const [ip, maskStr] = trimmed.split('/');
  if (!ip || !isValidIpv4(ip)) return null;
  if (maskStr === undefined) {
    return { ip, cidr: 24 };
  }
  if (!/^\d{1,2}$/.test(maskStr)) return null;
  const cidr = Number(maskStr);
  if (cidr < 0 || cidr > 32) return null;
  return { ip, cidr };
}

/** Convierte una IPv4 en entero sin signo de 32 bits */
export function ipToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0);
}

/** Convierte un entero de 32 bits sin signo a formato IPv4 */
export function intToIp(intVal: number): string {
  return [
    (intVal >>> 24) & 255,
    (intVal >>> 16) & 255,
    (intVal >>> 8) & 255,
    intVal & 255,
  ].join('.');
}

/** Calcula la máscara de bits para un prefijo CIDR (0..32) */
export function cidrToMaskInt(cidr: number): number {
  if (cidr <= 0) return 0;
  if (cidr >= 32) return 0xffffffff >>> 0;
  return (0xffffffff << (32 - cidr)) >>> 0;
}

/** Devuelve la máscara decimal punteada de un CIDR */
export function cidrToNetmask(cidr: number): string {
  return intToIp(cidrToMaskInt(cidr));
}

/** Calcula la dirección de red de una IP/CIDR */
export function getNetworkAddress(ip: string, cidr: number): string {
  const mask = cidrToMaskInt(cidr);
  return intToIp((ipToInt(ip) & mask) >>> 0);
}

/** Determina si dos direcciones IP pertenecen a la misma subred respecto al CIDR */
export function isSameSubnet(ipA: string, cidrA: number, ipB: string): boolean {
  if (!isValidIpv4(ipA) || !isValidIpv4(ipB)) return false;
  const mask = cidrToMaskInt(cidrA);
  return (ipToInt(ipA) & mask) === (ipToInt(ipB) & mask);
}

/** Comprueba si una IP destino coincide con un prefijo de ruta (destino/cidr) */
export function ipMatchesPrefix(ip: string, network: string, cidr: number): boolean {
  if (!isValidIpv4(ip) || !isValidIpv4(network)) return false;
  const mask = cidrToMaskInt(cidr);
  return (ipToInt(ip) & mask) === (ipToInt(network) & mask);
}

/** Genera una dirección MAC determinista o aleatoria con prefijo de laboratorio */
export function generateMac(seed?: number): string {
  const hex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  const base = seed ?? Math.floor(Math.random() * 0xffffff);
  const b3 = (base >>> 16) & 0xff;
  const b4 = (base >>> 8) & 0xff;
  const b5 = base & 0xff;
  return `02:4E:4C:${hex(b3)}:${hex(b4)}:${hex(b5)}`;
}

/** Calcula el desglose completo de costos de materiales (BOM) de una topología */
export interface BomBreakdown {
  deviceCost: number;
  linkCost: number;
  totalCost: number;
  deviceCounts: Record<DeviceType, number>;
  linkCounts: Record<LinkMediaType, number>;
}

export function calculateBom(topology: NetworkTopology): BomBreakdown {
  const deviceCounts: Record<DeviceType, number> = {
    pc: 0,
    switch: 0,
    router: 0,
    server: 0,
    wan: 0,
  };
  const linkCounts: Record<LinkMediaType, number> = {
    cat6: 0,
    fiber: 0,
  };

  let deviceCost = 0;
  for (const dev of topology.devices) {
    deviceCounts[dev.type] += 1;
    deviceCost += BOM_DEVICE_COSTS[dev.type];
  }

  let linkCost = 0;
  for (const link of topology.links) {
    linkCounts[link.media] += 1;
    linkCost += BOM_LINK_COSTS[link.media];
  }

  return {
    deviceCost,
    linkCost,
    totalCost: deviceCost + linkCost,
    deviceCounts,
    linkCounts,
  };
}

/** Genera un identificador único breve */
export function createId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

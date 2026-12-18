/**
 * @file physicalArchitecture.ts
 * @description Motor de física L1 y cálculo de costos arquitectónicos para el modo Arquitectura Real.
 * Calcula longitudes métricas reales de cables (Cat6/Fibra) incluyendo waypoints y holgura vertical en racks,
 * valida el límite físico de 100 m para cobre Cat6, detecta cruces de muros fuera de ductos canalizados
 * y desglosa el presupuesto BOM real (hardware, racks MDF/IDF, puntos de acceso, cableado por metro y obra civil).
 */

import {
  DeviceType,
  FloorplanRack,
  FloorplanRoom,
  FloorplanSpec,
  FloorplanWall,
  LinkMediaType,
  NetworkDevice,
  NetworkLink,
  NetworkTopology,
  PhysicalPricingConfig,
} from '../types/network';
import { BOM_DEVICE_COSTS } from './ipUtils';

export const CANVAS_NODE_WIDTH = 132;
export const CANVAS_NODE_HEIGHT = 76;

export const DEFAULT_PHYSICAL_PRICING: PhysicalPricingConfig = {
  cat6PerMeter: 2.5,
  cat6TerminationCost: 15,
  fiberPerMeter: 9,
  fiberTerminationCost: 45,
  maxCat6Meters: 100,
  rackDropMeters: 2.5,
  apHardwareCost: 180,
  apInstallCost: 65,
};

export interface WallCrossingViolation {
  wallId: string;
  wallName: string;
  strictBlock: boolean;
  drillingPenaltyCost: number;
  crossingPoint: { x: number; y: number };
}

export interface LinkPhysicalStatus {
  linkId: string;
  media: LinkMediaType;
  pixelLength: number;
  horizontalMeters: number;
  verticalSlackMeters: number;
  lengthMeters: number;
  cableCost: number;
  exceedsCat6Limit: boolean;
  maxAllowedMeters: number | null;
  wallViolations: WallCrossingViolation[];
  blockedByWall: boolean;
  civilPenaltyCost: number;
  isPhysicallyUp: boolean;
  reason?: string;
}

export interface RackUsageSummary {
  rack: FloorplanRack;
  devicesInside: NetworkDevice[];
  isOccupied: boolean;
  appliedInstallCost: number;
}

export interface PhysicalBomBreakdown {
  deviceCost: number;
  apInstallCost: number;
  rackInstallCost: number;
  cat6Meters: number;
  fiberMeters: number;
  cat6Cost: number;
  fiberCost: number;
  linkCost: number;
  civilPenaltyCost: number;
  totalCost: number;
  apCount: number;
  deviceCounts: Record<DeviceType, number>;
  linkCounts: Record<LinkMediaType, number>;
  rackUsages: RackUsageSummary[];
  linkStatuses: Record<string, LinkPhysicalStatus>;
  violationsCount: number;
}

export function getDeviceCenterPoint(device: NetworkDevice): { x: number; y: number } {
  return {
    x: device.x + CANVAS_NODE_WIDTH / 2,
    y: device.y + CANVAS_NODE_HEIGHT / 2,
  };
}

/** Devuelve la polilínea completa en coordenadas 2D de un enlace (origen -> waypoints -> destino) */
export function getLinkPolylinePoints(
  link: NetworkLink,
  topology: NetworkTopology
): Array<{ x: number; y: number }> {
  const devA = topology.devices.find((d) => d.id === link.fromDeviceId);
  const devB = topology.devices.find((d) => d.id === link.toDeviceId);
  if (!devA || !devB) return [];

  const start = getDeviceCenterPoint(devA);
  const end = getDeviceCenterPoint(devB);
  const mid = (link.waypoints || []).map((p) => ({ x: p.x, y: p.y }));
  return [start, ...mid, end];
}

/** Comprueba si el centro de un dispositivo se encuentra dentro de un rectángulo */
export function isDeviceInsideRect(
  device: NetworkDevice,
  rect: { x: number; y: number; width: number; height: number }
): boolean {
  const c = getDeviceCenterPoint(device);
  return (
    c.x >= rect.x &&
    c.x <= rect.x + rect.width &&
    c.y >= rect.y &&
    c.y <= rect.y + rect.height
  );
}

/** Devuelve el rack MDF/IDF en el que está alojado un equipo, si corresponde */
export function findDeviceRack(
  device: NetworkDevice,
  floorplan?: FloorplanSpec
): FloorplanRack | undefined {
  if (!floorplan) return undefined;
  return floorplan.racks.find((rack) => isDeviceInsideRect(device, rack));
}

/** Devuelve la sala arquitectónica en la que está ubicado un equipo */
export function findDeviceRoom(
  device: NetworkDevice,
  floorplan?: FloorplanSpec
): FloorplanRoom | undefined {
  if (!floorplan) return undefined;
  return floorplan.rooms.find((room) => isDeviceInsideRect(device, room));
}

/**
 * Calcula intersección exacta entre el segmento AB y el segmento CD (muro).
 * Devuelve null si son paralelos o no se cruzan, o { t, u, x, y } con t,u en [0, 1].
 */
function intersectSegments(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): { t: number; u: number; x: number; y: number } | null {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;

  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-6) return null;

  const qPx = cx - ax;
  const qPy = cy - ay;
  const t = (qPx * sY - qPy * sX) / denom;
  const u = (qPx * rY - qPy * rX) / denom;

  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return {
      t,
      u,
      x: ax + t * rX,
      y: ay + t * rY,
    };
  }
  return null;
}

/** Comprueba si una coordenada normalizada `u` sobre un muro cae dentro de un ducto autorizado */
function isThroughConduit(wall: FloorplanWall, u: number): boolean {
  if (!wall.conduitOpenings || wall.conduitOpenings.length === 0) return false;
  const wallLen = Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1);
  // Pequeña tolerancia de 3px en los bordes visuales del ducto
  const eps = wallLen > 0 ? Math.min(0.02, 3 / wallLen) : 0;
  return wall.conduitOpenings.some(
    (open) => u >= open.startRatio - eps && u <= open.endRatio + eps
  );
}

/** Evalúa todas las métricas y restricciones físicas de un enlace dentro de un plano */
export function evaluateLinkPhysicalStatus(
  link: NetworkLink,
  topology: NetworkTopology
): LinkPhysicalStatus {
  const floorplan = topology.floorplan;
  const pricing = floorplan?.pricing || DEFAULT_PHYSICAL_PRICING;
  const points = getLinkPolylinePoints(link, topology);

  let pixelLength = 0;
  for (let i = 0; i < points.length - 1; i++) {
    pixelLength += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
  }

  const metersPerPixel = floorplan?.metersPerPixel ?? 0.25;
  const horizontalMeters = Number((pixelLength * metersPerPixel).toFixed(1));

  const devA = topology.devices.find((d) => d.id === link.fromDeviceId);
  const devB = topology.devices.find((d) => d.id === link.toDeviceId);

  let verticalSlackMeters = 0;
  if (floorplan && devA && devB) {
    if (findDeviceRack(devA, floorplan)) verticalSlackMeters += pricing.rackDropMeters;
    if (findDeviceRack(devB, floorplan)) verticalSlackMeters += pricing.rackDropMeters;
    if (devA.physicalRole === 'ap') verticalSlackMeters += pricing.rackDropMeters;
    if (devB.physicalRole === 'ap') verticalSlackMeters += pricing.rackDropMeters;
  }

  const lengthMeters = Number((horizontalMeters + verticalSlackMeters).toFixed(1));
  const maxAllowedMeters = link.media === 'cat6' ? pricing.maxCat6Meters : null;
  const exceedsCat6Limit =
    Boolean(floorplan) && link.media === 'cat6' && lengthMeters > pricing.maxCat6Meters;

  const wallViolations: WallCrossingViolation[] = [];
  if (floorplan) {
    for (const wall of floorplan.walls) {
      let wallCrossedOutsideConduit: { x: number; y: number } | null = null;
      for (let i = 0; i < points.length - 1; i++) {
        const hit = intersectSegments(
          points[i].x,
          points[i].y,
          points[i + 1].x,
          points[i + 1].y,
          wall.x1,
          wall.y1,
          wall.x2,
          wall.y2
        );
        if (hit && !isThroughConduit(wall, hit.u)) {
          wallCrossedOutsideConduit = { x: hit.x, y: hit.y };
          break;
        }
      }

      if (wallCrossedOutsideConduit) {
        wallViolations.push({
          wallId: wall.id,
          wallName: wall.name,
          strictBlock: wall.strictBlock,
          drillingPenaltyCost: wall.drillingPenaltyCost,
          crossingPoint: wallCrossedOutsideConduit,
        });
      }
    }
  }

  const blockedByWall = wallViolations.some((w) => w.strictBlock);
  const civilPenaltyCost = wallViolations.reduce((sum, w) => sum + w.drillingPenaltyCost, 0);

  const cableCost =
    link.media === 'fiber'
      ? Math.round(pricing.fiberTerminationCost + lengthMeters * pricing.fiberPerMeter)
      : Math.round(pricing.cat6TerminationCost + lengthMeters * pricing.cat6PerMeter);

  const isPhysicallyUp = !exceedsCat6Limit && !blockedByWall;

  let reason: string | undefined;
  if (exceedsCat6Limit) {
    reason = `Cat6 de ${lengthMeters}m excede el límite IEEE de ${pricing.maxCat6Meters}m`;
  } else if (blockedByWall) {
    const firstBlocked = wallViolations.find((w) => w.strictBlock);
    reason = `Cruza ${firstBlocked?.wallName || 'muro'} sin ducto`;
  } else if (wallViolations.length > 0) {
    reason = `Perforación en ${wallViolations[0].wallName} (+$${civilPenaltyCost})`;
  }

  return {
    linkId: link.id,
    media: link.media,
    pixelLength: Math.round(pixelLength),
    horizontalMeters,
    verticalSlackMeters,
    lengthMeters,
    cableCost,
    exceedsCat6Limit,
    maxAllowedMeters,
    wallViolations,
    blockedByWall,
    civilPenaltyCost,
    isPhysicallyUp,
    reason,
  };
}

/** Calcula el BOM físico completo de una topología en modo Arquitectura Real */
export function calculatePhysicalBom(topology: NetworkTopology): PhysicalBomBreakdown {
  const floorplan = topology.floorplan;
  const pricing = floorplan?.pricing || DEFAULT_PHYSICAL_PRICING;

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
  let apInstallCost = 0;
  let apCount = 0;

  for (const dev of topology.devices) {
    deviceCounts[dev.type] += 1;
    if (dev.physicalRole === 'ap') {
      apCount += 1;
      deviceCost += pricing.apHardwareCost;
      apInstallCost += pricing.apInstallCost;
    } else {
      deviceCost += BOM_DEVICE_COSTS[dev.type];
    }
  }

  const rackUsages: RackUsageSummary[] = (floorplan?.racks || []).map((rack) => {
    const devicesInside = topology.devices.filter((d) => isDeviceInsideRect(d, rack));
    const isOccupied = devicesInside.length > 0;
    const appliedInstallCost = rack.included ? 0 : isOccupied ? rack.installCost : 0;
    return {
      rack,
      devicesInside,
      isOccupied,
      appliedInstallCost,
    };
  });

  const rackInstallCost = rackUsages.reduce((sum, r) => sum + r.appliedInstallCost, 0);

  let cat6Meters = 0;
  let fiberMeters = 0;
  let cat6Cost = 0;
  let fiberCost = 0;
  let civilPenaltyCost = 0;
  let violationsCount = 0;
  const linkStatuses: Record<string, LinkPhysicalStatus> = {};

  for (const link of topology.links) {
    linkCounts[link.media] += 1;
    const status = evaluateLinkPhysicalStatus(link, topology);
    linkStatuses[link.id] = status;

    if (link.media === 'fiber') {
      fiberMeters += status.lengthMeters;
      fiberCost += status.cableCost;
    } else {
      cat6Meters += status.lengthMeters;
      cat6Cost += status.cableCost;
    }

    civilPenaltyCost += status.civilPenaltyCost;
    if (status.exceedsCat6Limit) violationsCount += 1;
    violationsCount += status.wallViolations.length;
  }

  cat6Meters = Number(cat6Meters.toFixed(1));
  fiberMeters = Number(fiberMeters.toFixed(1));
  const linkCost = cat6Cost + fiberCost;
  const totalCost = deviceCost + apInstallCost + rackInstallCost + linkCost + civilPenaltyCost;

  return {
    deviceCost,
    apInstallCost,
    rackInstallCost,
    cat6Meters,
    fiberMeters,
    cat6Cost,
    fiberCost,
    linkCost,
    civilPenaltyCost,
    totalCost,
    apCount,
    deviceCounts,
    linkCounts,
    rackUsages,
    linkStatuses,
    violationsCount,
  };
}

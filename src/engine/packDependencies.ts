/**
 * @file packDependencies.ts
 * @description Resolución y validación de dependencias de complementos (Resource Packs)
 * para partidas guardadas: detecta qué complementos requiere una topología o escenario
 * al guardar y verifica que estén instalados y activos al intentar cargarla.
 */

import {
  LabMode,
  NetworkTopology,
  PackDependency,
  ResourcePack,
  SavedGameSession,
} from '../types/network';

export interface DependencyCheckResult {
  ok: boolean;
  required: PackDependency[];
  disabledPacks: PackDependency[];
  missingPacks: PackDependency[];
}

/**
 * Recopila los complementos requeridos por la topología actual (equipos con perfil de
 * fabricante/SO) y el escenario activo (misión o desafío proveniente de un complemento).
 */
export function collectSessionPackDependencies(
  topology: NetworkTopology,
  mode: LabMode,
  scenarioId: string | undefined,
  resourcePacks: ResourcePack[]
): PackDependency[] {
  const depsMap = new Map<string, PackDependency>();

  const registerPack = (pack: ResourcePack) => {
    if (!depsMap.has(pack.id)) {
      depsMap.set(pack.id, {
        packId: pack.id,
        packName: pack.name,
        version: pack.version,
      });
    }
  };

  // 1. Perfiles de fabricante/SO y tipos de dispositivo extendidos utilizados en la topología
  for (const dev of topology.devices) {
    if (dev.vendorProfileId) {
      const ownerPack = resourcePacks.find((p) =>
        p.profiles.some((prof) => prof.id === dev.vendorProfileId)
      );
      if (ownerPack) registerPack(ownerPack);
    }
    if (dev.customDeviceTypeId) {
      const customTypePack = resourcePacks.find((p) =>
        (p.customDeviceTypes || []).some((ct) => ct.id === dev.customDeviceTypeId)
      );
      if (customTypePack) registerPack(customTypePack);
    }
  }

  // 2. Misiones o retos que pertenezcan a un complemento
  if (scenarioId && mode === 'mission') {
    const missionPack = resourcePacks.find((p) =>
      (p.missions || []).some((m) => m.id === scenarioId)
    );
    if (missionPack) registerPack(missionPack);
  } else if (scenarioId && mode === 'challenge') {
    const challengePack = resourcePacks.find((p) =>
      (p.challenges || []).some((c) => c.id === scenarioId)
    );
    if (challengePack) registerPack(challengePack);
  }

  return Array.from(depsMap.values());
}

/**
 * Evalúa si una partida guardada puede cargarse con los complementos instalados y activos.
 * Combina la lista explícita `requiredPacks` y la inspección directa de los equipos guardados.
 */
export function evaluateSessionDependencies(
  session: SavedGameSession,
  resourcePacks: ResourcePack[]
): DependencyCheckResult {
  const combinedMap = new Map<string, PackDependency>();

  for (const dep of session.requiredPacks || []) {
    combinedMap.set(dep.packId, dep);
  }

  // Respaldo: detectar dependencias por perfiles de equipos aunque la partida sea importada/previa
  const inferred = collectSessionPackDependencies(
    session.topology,
    session.mode,
    session.scenarioId,
    resourcePacks
  );
  for (const dep of inferred) {
    if (!combinedMap.has(dep.packId)) {
      combinedMap.set(dep.packId, dep);
    }
  }

  const required = Array.from(combinedMap.values());
  const disabledPacks: PackDependency[] = [];
  const missingPacks: PackDependency[] = [];

  for (const dep of required) {
    const installed = resourcePacks.find((p) => p.id === dep.packId);
    if (!installed) {
      missingPacks.push(dep);
    } else if (!installed.enabled) {
      disabledPacks.push({
        packId: installed.id,
        packName: installed.name,
        version: installed.version,
      });
    }
  }

  return {
    ok: disabledPacks.length === 0 && missingPacks.length === 0,
    required,
    disabledPacks,
    missingPacks,
  };
}

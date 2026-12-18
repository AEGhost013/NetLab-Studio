/**
 * @file storage.ts
 * @description Capa de persistencia local (localStorage) para partidas guardadas en los 3 modos,
 * progreso de misiones/retos completados, misiones personalizadas JSON, retos personalizados
 * y complementos (Resource Packs) con estado activo/inactivo.
 */

import {
  ArchitectChallengeDefinition,
  ChallengeDefinition,
  LabMode,
  LevelPack,
  MissionDefinition,
  NetworkTopology,
  ResourcePack,
  SavedGameSession,
  UiLayoutMode,
  ViewportMode,
  ViewportPreference,
} from '../types/network';
import { BUILTIN_RESOURCE_PACKS } from '../data/builtinPacks';
import { createId } from './ipUtils';

const STORAGE_KEYS = {
  SAVES: 'netlab_studio_saved_sessions_v1',
  CUSTOM_CHALLENGES: 'netlab_studio_custom_challenges_v1',
  CUSTOM_MISSIONS: 'netlab_studio_custom_missions_v1',
  LEVEL_PACKS: 'netlab_studio_level_packs_v1',
  CUSTOM_PACKS: 'netlab_studio_custom_packs_v1',
  DISABLED_BUILTIN_PACKS: 'netlab_studio_disabled_builtin_packs_v1',
  COMPLETED_MISSIONS: 'netlab_studio_completed_missions_v1',
  COMPLETED_CHALLENGES: 'netlab_studio_completed_challenges_v1',
  COMPLETED_ARCHITECT: 'netlab_studio_completed_architect_v1',
  CUSTOM_ARCHITECT: 'netlab_studio_custom_architect_v1',
  AUTOSAVE: 'netlab_studio_autosave_v1',
  VIEWPORT_MODE: 'netlab_studio_viewport_mode_v1',
  VIEWPORT_PREFERENCE: 'netlab_studio_viewport_pref_v1',
  UI_LAYOUT_MODE: 'netlab_studio_ui_layout_v1',
  ACTIVE_THEME: 'netlab_studio_active_theme_v1',
  MISSION_LIST_VIEW: 'netlab_studio_mission_list_view_v1',
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Silenciar errores de cuota si localStorage está restringido
  }
}

/** Resuelve la vista efectiva ('2d' en móvil y '3d' en PC cuando está en modo automático) */
export function resolveViewportMode(pref: ViewportPreference): ViewportMode {
  if (pref === '2d' || pref === '3d') return pref;
  if (typeof window !== 'undefined' && window.innerWidth < 768) {
    return '2d';
  }
  return '3d';
}

export function loadViewportPreference(): ViewportPreference {
  const raw = safeReadJson<string>(STORAGE_KEYS.VIEWPORT_PREFERENCE, 'auto');
  if (raw === '2d' || raw === '3d') return raw;
  return 'auto';
}

export function saveViewportPreference(pref: ViewportPreference): void {
  safeWriteJson(STORAGE_KEYS.VIEWPORT_PREFERENCE, pref);
}

export function loadViewportMode(): ViewportMode {
  const pref = loadViewportPreference();
  if (pref === '2d' || pref === '3d') return pref;
  return resolveViewportMode('auto');
}

export function saveViewportMode(mode: ViewportMode): void {
  safeWriteJson(STORAGE_KEYS.VIEWPORT_MODE, mode);
}

export function loadUiLayoutMode(): UiLayoutMode {
  const raw = safeReadJson<string>(STORAGE_KEYS.UI_LAYOUT_MODE, 'studio');
  return raw === 'legacy' ? 'legacy' : 'studio';
}

export function saveUiLayoutMode(mode: UiLayoutMode): void {
  safeWriteJson(STORAGE_KEYS.UI_LAYOUT_MODE, mode);
}

export function loadActiveThemeId(): string {
  return safeReadJson<string>(STORAGE_KEYS.ACTIVE_THEME, 'theme-noc-classic');
}

export function saveActiveThemeId(themeId: string): void {
  safeWriteJson(STORAGE_KEYS.ACTIVE_THEME, themeId);
}

export function loadMissionListView(): 'grid' | 'map' {
  const raw = safeReadJson<string>(STORAGE_KEYS.MISSION_LIST_VIEW, 'map');
  return raw === 'grid' ? 'grid' : 'map';
}

export function saveMissionListView(view: 'grid' | 'map'): void {
  safeWriteJson(STORAGE_KEYS.MISSION_LIST_VIEW, view);
}

/** Obtiene todas las partidas guardadas ordenadas por fecha más reciente */
export function loadSavedSessions(): SavedGameSession[] {
  const list = safeReadJson<SavedGameSession[]>(STORAGE_KEYS.SAVES, []);
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Guarda o actualiza una partida nombrada */
export function upsertSavedSession(
  session: Omit<SavedGameSession, 'id' | 'updatedAt'> & { id?: string }
): SavedGameSession {
  const list = loadSavedSessions();
  const id = session.id || createId('save');
  const updated: SavedGameSession = {
    ...session,
    id,
    updatedAt: Date.now(),
  };
  const idx = list.findIndex((s) => s.id === id);
  if (idx >= 0) {
    list[idx] = updated;
  } else {
    list.unshift(updated);
  }
  safeWriteJson(STORAGE_KEYS.SAVES, list);
  return updated;
}

/** Elimina una partida guardada por su identificador */
export function deleteSavedSession(id: string): SavedGameSession[] {
  const next = loadSavedSessions().filter((s) => s.id !== id);
  safeWriteJson(STORAGE_KEYS.SAVES, next);
  return next;
}

/** Guarda el estado de autoguardado por modo y escenario */
export interface AutosaveMap {
  [key: string]: {
    mode: LabMode;
    scenarioId?: string;
    scenarioTitle?: string;
    updatedAt: number;
    topology: NetworkTopology;
  };
}

export function saveAutosaveSnapshot(
  mode: LabMode,
  scenarioId: string | undefined,
  scenarioTitle: string | undefined,
  topology: NetworkTopology
): void {
  const map = safeReadJson<AutosaveMap>(STORAGE_KEYS.AUTOSAVE, {});
  const key = `${mode}:${scenarioId || 'sandbox'}`;
  map[key] = {
    mode,
    scenarioId,
    scenarioTitle,
    updatedAt: Date.now(),
    topology,
  };
  safeWriteJson(STORAGE_KEYS.AUTOSAVE, map);
}

export function loadAutosaveSnapshot(
  mode: LabMode,
  scenarioId?: string
): AutosaveMap[string] | undefined {
  const map = safeReadJson<AutosaveMap>(STORAGE_KEYS.AUTOSAVE, {});
  return map[`${mode}:${scenarioId || 'sandbox'}`];
}

export function clearAutosaveSnapshot(mode: LabMode, scenarioId?: string): void {
  const map = safeReadJson<AutosaveMap>(STORAGE_KEYS.AUTOSAVE, {});
  delete map[`${mode}:${scenarioId || 'sandbox'}`];
  safeWriteJson(STORAGE_KEYS.AUTOSAVE, map);
}

export function loadLatestAutosaveByMode(mode: LabMode): AutosaveMap[string] | undefined {
  const map = safeReadJson<AutosaveMap>(STORAGE_KEYS.AUTOSAVE, {});
  const entries = Object.values(map).filter((e) => e.mode === mode);
  if (entries.length === 0) return undefined;
  return entries.sort((a, b) => b.updatedAt - a.updatedAt)[0];
}

/** Gestión de misiones, retos y proyectos de arquitectura completados */
export function loadCompletedIds(kind: 'mission' | 'challenge' | 'architect'): string[] {
  const key =
    kind === 'mission'
      ? STORAGE_KEYS.COMPLETED_MISSIONS
      : kind === 'architect'
      ? STORAGE_KEYS.COMPLETED_ARCHITECT
      : STORAGE_KEYS.COMPLETED_CHALLENGES;
  return safeReadJson<string[]>(key, []);
}

export function markScenarioCompleted(
  kind: 'mission' | 'challenge' | 'architect',
  id: string
): string[] {
  const key =
    kind === 'mission'
      ? STORAGE_KEYS.COMPLETED_MISSIONS
      : kind === 'architect'
      ? STORAGE_KEYS.COMPLETED_ARCHITECT
      : STORAGE_KEYS.COMPLETED_CHALLENGES;
  const current = loadCompletedIds(kind);
  if (!current.includes(id)) {
    const next = [...current, id];
    safeWriteJson(key, next);
    return next;
  }
  return current;
}

/** Gestión de proyectos personalizados de Arquitectura Real importados en JSON */
export function loadCustomArchitectChallenges(): ArchitectChallengeDefinition[] {
  return safeReadJson<ArchitectChallengeDefinition[]>(STORAGE_KEYS.CUSTOM_ARCHITECT, []);
}

export function saveCustomArchitectChallenge(
  challenge: ArchitectChallengeDefinition
): ArchitectChallengeDefinition[] {
  const list = loadCustomArchitectChallenges().filter((c) => c.id !== challenge.id);
  const next = [challenge, ...list];
  safeWriteJson(STORAGE_KEYS.CUSTOM_ARCHITECT, next);
  return next;
}

export function deleteCustomArchitectChallenge(id: string): ArchitectChallengeDefinition[] {
  const next = loadCustomArchitectChallenges().filter((c) => c.id !== id);
  safeWriteJson(STORAGE_KEYS.CUSTOM_ARCHITECT, next);
  return next;
}

/** Gestión de retos personalizados importados en formato JSON */
export function loadCustomChallenges(): ChallengeDefinition[] {
  return safeReadJson<ChallengeDefinition[]>(STORAGE_KEYS.CUSTOM_CHALLENGES, []);
}

export function saveCustomChallenge(challenge: ChallengeDefinition): ChallengeDefinition[] {
  const list = loadCustomChallenges();
  const filtered = list.filter((c) => c.id !== challenge.id);
  const next = [challenge, ...filtered];
  safeWriteJson(STORAGE_KEYS.CUSTOM_CHALLENGES, next);
  return next;
}

export function deleteCustomChallenge(id: string): ChallengeDefinition[] {
  const next = loadCustomChallenges().filter((c) => c.id !== id);
  safeWriteJson(STORAGE_KEYS.CUSTOM_CHALLENGES, next);
  return next;
}

/** Gestión de misiones personalizadas importadas en formato JSON */
export function loadCustomMissions(): MissionDefinition[] {
  return safeReadJson<MissionDefinition[]>(STORAGE_KEYS.CUSTOM_MISSIONS, []);
}

export function saveCustomMission(mission: MissionDefinition): MissionDefinition[] {
  const list = loadCustomMissions();
  const filtered = list.filter((m) => m.id !== mission.id);
  const next = [...filtered, mission];
  safeWriteJson(STORAGE_KEYS.CUSTOM_MISSIONS, next);
  return next;
}

export function deleteCustomMission(id: string): MissionDefinition[] {
  const next = loadCustomMissions().filter((m) => m.id !== id);
  safeWriteJson(STORAGE_KEYS.CUSTOM_MISSIONS, next);
  return next;
}

/** Gestión de Complementos (Resource Packs) integrados y personalizados */
export function loadAllResourcePacks(): ResourcePack[] {
  const disabledBuiltins = new Set(
    safeReadJson<string[]>(STORAGE_KEYS.DISABLED_BUILTIN_PACKS, [])
  );
  const builtins = BUILTIN_RESOURCE_PACKS.map((p) => ({
    ...p,
    enabled: !disabledBuiltins.has(p.id),
  }));
  const customs = safeReadJson<ResourcePack[]>(STORAGE_KEYS.CUSTOM_PACKS, []);
  return [...builtins, ...customs];
}

export function saveCustomResourcePack(pack: ResourcePack): ResourcePack[] {
  const customs = safeReadJson<ResourcePack[]>(STORAGE_KEYS.CUSTOM_PACKS, []);
  const filtered = customs.filter((p) => p.id !== pack.id);
  safeWriteJson(STORAGE_KEYS.CUSTOM_PACKS, [{ ...pack, isBuiltin: false }, ...filtered]);
  return loadAllResourcePacks();
}

export function toggleResourcePackEnabled(packId: string): ResourcePack[] {
  const isBuiltin = BUILTIN_RESOURCE_PACKS.some((p) => p.id === packId);
  if (isBuiltin) {
    const disabled = new Set(
      safeReadJson<string[]>(STORAGE_KEYS.DISABLED_BUILTIN_PACKS, [])
    );
    if (disabled.has(packId)) {
      disabled.delete(packId);
    } else {
      disabled.add(packId);
    }
    safeWriteJson(STORAGE_KEYS.DISABLED_BUILTIN_PACKS, Array.from(disabled));
  } else {
    const customs = safeReadJson<ResourcePack[]>(STORAGE_KEYS.CUSTOM_PACKS, []);
    const updated = customs.map((p) =>
      p.id === packId ? { ...p, enabled: !p.enabled } : p
    );
    safeWriteJson(STORAGE_KEYS.CUSTOM_PACKS, updated);
  }
  return loadAllResourcePacks();
}

export function enableResourcePacks(packIds: string[]): ResourcePack[] {
  const idSet = new Set(packIds);
  const disabled = new Set(
    safeReadJson<string[]>(STORAGE_KEYS.DISABLED_BUILTIN_PACKS, [])
  );
  for (const id of idSet) {
    disabled.delete(id);
  }
  safeWriteJson(STORAGE_KEYS.DISABLED_BUILTIN_PACKS, Array.from(disabled));

  const customs = safeReadJson<ResourcePack[]>(STORAGE_KEYS.CUSTOM_PACKS, []);
  const updated = customs.map((p) => (idSet.has(p.id) ? { ...p, enabled: true } : p));
  safeWriteJson(STORAGE_KEYS.CUSTOM_PACKS, updated);

  return loadAllResourcePacks();
}

export function deleteCustomResourcePack(packId: string): ResourcePack[] {
  const customs = safeReadJson<ResourcePack[]>(STORAGE_KEYS.CUSTOM_PACKS, []).filter(
    (p) => p.id !== packId
  );
  safeWriteJson(STORAGE_KEYS.CUSTOM_PACKS, customs);
  return loadAllResourcePacks();
}

/** Gestión de Packs de Niveles (campañas JSON guardadas localmente) */
export function loadLevelPacks(): LevelPack[] {
  return safeReadJson<LevelPack[]>(STORAGE_KEYS.LEVEL_PACKS, []);
}

export function saveLevelPack(pack: LevelPack): LevelPack[] {
  const list = loadLevelPacks().filter((p) => p.id !== pack.id);
  const next = [pack, ...list];
  safeWriteJson(STORAGE_KEYS.LEVEL_PACKS, next);
  return next;
}

export function deleteLevelPack(packId: string): LevelPack[] {
  const next = loadLevelPacks().filter((p) => p.id !== packId);
  safeWriteJson(STORAGE_KEYS.LEVEL_PACKS, next);
  return next;
}

/**
 * @file router.ts
 * @description Enrutador SPA basado en History API para asignar una URL limpia a cada apartado
 * y escenario de NetLab Studio, permitiendo navegación directa, recarga y soporte de atrás/adelante.
 */

import { AppView, LabMode, PacksTab } from '../types/network';

export interface ParsedAppRoute {
  view: AppView;
  campaignKey?: string;
  packsTab?: PacksTab;
  labMode?: LabMode;
  scenarioId?: string;
}

export interface NetLabHistoryState {
  __netlabRole: 'sentinel' | 'app';
  path: string;
}

function normalizePathname(rawPathname: string): string {
  const trimmed = (rawPathname || '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withoutTrailing = trimmed.replace(/\/+$/, '');
  return withoutTrailing.startsWith('/') ? withoutTrailing : `/${withoutTrailing}`;
}

/**
 * Convierte una ruta de URL en el estado de vista/escenario correspondiente.
 */
export function parseAppRoute(rawPathname: string): ParsedAppRoute {
  const path = normalizePathname(rawPathname);
  const segments = path === '/' ? [] : path.slice(1).split('/');
  const root = (segments[0] || '').toLowerCase();

  if (!root || root === 'inicio') {
    return { view: 'hub' };
  }

  if (root === 'misiones') {
    const sub = (segments[1] || '').toLowerCase();
    if (!sub || sub === 'vanila') {
      return { view: 'missions', campaignKey: 'vanilla' };
    }
    if (sub === 'fundamentos' || sub === 'tutoriales') {
      return { view: 'missions', campaignKey: 'tutorials' };
    }
    if (sub === 'json' || sub === 'personalizadas') {
      return { view: 'missions', campaignKey: 'custom' };
    }
    if (sub === 'plugin' && segments[2]) {
      return {
        view: 'missions',
        campaignKey: `plugin:${decodeURIComponent(segments[2])}`,
      };
    }
    if (sub === 'pack' && segments[2]) {
      return {
        view: 'missions',
        campaignKey: `pack:${decodeURIComponent(segments[2])}`,
      };
    }
    return { view: 'missions', campaignKey: 'vanilla' };
  }

  if (root === 'partidas') return { view: 'saves' };
  if (root === 'complementos') {
    const sub = (segments[1] || '').toLowerCase();
    if (sub === 'temas') return { view: 'packs', packsTab: 'themes' };
    if (sub === 'esquemas') return { view: 'packs', packsTab: 'schemas' };
    return { view: 'packs', packsTab: 'plugins' };
  }
  if (root === 'plugin-tool') return { view: 'plugin-tool' };
  if (root === 'referencia-cli') return { view: 'cli-ref' };
  if (root === 'esquema-retos') return { view: 'packs', packsTab: 'schemas' };
  if (root === 'configuracion') return { view: 'settings' };

  if (root === 'laboratorio') {
    const modeSlug = (segments[1] || '').toLowerCase();
    const scenarioId = segments[2] ? decodeURIComponent(segments[2]) : undefined;
    if (modeSlug === 'mision') {
      return { view: 'lab', labMode: 'mission', scenarioId };
    }
    if (modeSlug === 'libre') {
      return { view: 'lab', labMode: 'free', scenarioId };
    }
    if (modeSlug === 'reto') {
      return { view: 'lab', labMode: 'challenge', scenarioId };
    }
    if (modeSlug === 'arquitectura') {
      return { view: 'lab', labMode: 'architect', scenarioId };
    }
    return { view: 'lab' };
  }

  return { view: 'hub' };
}

/**
 * Construye la ruta de URL canónica para una vista y subestado de la aplicación.
 */
export function buildAppPath(route: ParsedAppRoute): string {
  switch (route.view) {
    case 'hub':
      return '/';
    case 'missions': {
      const key = route.campaignKey || 'vanilla';
      if (key === 'tutorials') return '/misiones/fundamentos';
      if (key === 'custom') return '/misiones/json';
      if (key.startsWith('plugin:')) {
        return `/misiones/plugin/${encodeURIComponent(key.slice(7))}`;
      }
      if (key.startsWith('pack:')) {
        return `/misiones/pack/${encodeURIComponent(key.slice(5))}`;
      }
      return '/misiones/vanila';
    }
    case 'saves':
      return '/partidas';
    case 'packs':
      if (route.packsTab === 'themes') return '/complementos/temas';
      if (route.packsTab === 'schemas') return '/complementos/esquemas';
      return '/complementos';
    case 'plugin-tool':
      return '/plugin-tool';
    case 'cli-ref':
      return '/referencia-cli';
    case 'schema-ref':
      return '/complementos/esquemas';
    case 'settings':
      return '/configuracion';
    case 'lab': {
      const mode = route.labMode || 'mission';
      const idPart = route.scenarioId ? `/${encodeURIComponent(route.scenarioId)}` : '';
      if (mode === 'mission') return `/laboratorio/mision${idPart}`;
      if (mode === 'free') return `/laboratorio/libre${idPart}`;
      if (mode === 'challenge') return `/laboratorio/reto${idPart}`;
      if (mode === 'architect') return `/laboratorio/arquitectura${idPart}`;
      return '/laboratorio';
    }
  }
}

/**
 * Devuelve un título descriptivo de pestaña acorde a la ruta activa.
 */
export function getRouteDocumentTitle(
  view: AppView,
  scenarioTitle?: string
): string {
  const brand = 'NetLab Studio';
  switch (view) {
    case 'hub':
      return `${brand} — Laboratorio Interactivo de Redes`;
    case 'missions':
      return `Misiones · ${brand}`;
    case 'saves':
      return `Partidas Guardadas · ${brand}`;
    case 'packs':
      return `Complementos y Esquemas · ${brand}`;
    case 'plugin-tool':
      return `Plugin Tool · ${brand}`;
    case 'cli-ref':
      return `Referencia CLI · ${brand}`;
    case 'schema-ref':
      return `Esquemas y Retos · ${brand}`;
    case 'settings':
      return `Configuración · ${brand}`;
    case 'lab':
      return scenarioTitle ? `${scenarioTitle} · ${brand}` : `Laboratorio · ${brand}`;
  }
}

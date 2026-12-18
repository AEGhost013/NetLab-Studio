/**
 * @file PacksView.tsx
 * @description Gestor de Complementos y Packs de Temas (Resource Packs JSON): permite activar o
 * desactivar paquetes de marcas/SO y paletas visuales, aplicar temas en vivo o importar JSON.
 */

import React, { useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileJson,
  GraduationCap,
  Map,
  Package,
  Palette,
  Play,
  Power,
  Shield,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { PluginMissionPromptsModal } from './Modals';
import { SchemaReferenceContent } from './ReferenceViews';
import {
  MissionDefinition,
  PacksTab,
  ResourcePack,
  ThemeDefinition,
} from '../types/network';
import {
  MISSION_GENERATOR_PROMPT,
  PLUGIN_ZIP_GENERATOR_PROMPT,
  RESOURCE_PACK_GENERATOR_PROMPT,
  THEME_PACK_GENERATOR_PROMPT,
} from '../engine/packSchema';
import {
  buildExampleFirewallPluginZip,
  triggerPluginZipDownload,
} from '../engine/pluginZip';

interface PacksViewProps {
  packs: ResourcePack[];
  availableThemes: ThemeDefinition[];
  activeThemeId: string;
  activeTab: PacksTab;
  onChangeTab: (tab: PacksTab) => void;
  onSelectTheme: (themeId: string) => void;
  onTogglePack: (packId: string) => void;
  onDeletePack: (packId: string) => void;
  onOpenImportPack: () => void;
  onOpenImportThemePack: () => void;
  onOpenImportMission: () => void;
  onOpenImportLevelPack?: () => void;
  onOpenImportChallenge?: () => void;
  onOpenPluginTool: (pack?: ResourcePack) => void;
  onStartPluginMission?: (pack: ResourcePack, mission: MissionDefinition) => void;
}

export const PacksView: React.FC<PacksViewProps> = ({
  packs,
  availableThemes,
  activeThemeId,
  activeTab,
  onChangeTab,
  onSelectTheme,
  onTogglePack,
  onDeletePack,
  onOpenImportPack,
  onOpenImportThemePack,
  onOpenImportMission,
  onOpenImportLevelPack,
  onOpenImportChallenge,
  onOpenPluginTool,
  onStartPluginMission,
}) => {
  const [copiedKey, setCopiedKey] = useState<
    'pack' | 'theme' | 'mission' | 'pluginZip' | null
  >(null);
  const [isDownloadingExample, setIsDownloadingExample] = useState(false);
  const [selectedPackForPrompts, setSelectedPackForPrompts] =
    useState<ResourcePack | null>(null);

  const handleCopy = async (
    key: 'pack' | 'theme' | 'mission' | 'pluginZip',
    text: string
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setCopiedKey(null);
    }
  };

  const handleDownloadExampleZip = async () => {
    setIsDownloadingExample(true);
    try {
      const blob = await buildExampleFirewallPluginZip();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'netlab-secops-firewall-plugin.zip';
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsDownloadingExample(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-noc-canvas">
      <div className="max-w-[1160px] mx-auto px-3.5 sm:px-6 py-4 sm:py-8 space-y-5 sm:space-y-6">
        {/* Cabecera limpia */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 border-b border-noc-border pb-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-slate-100">
              Centro de Complementos y Esquemas
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 line-clamp-2 sm:line-clamp-none">
              Gestiona plugins modulares (.ZIP / JSON), temas visuales, el constructor Plugin Tool y los esquemas para generar retos o misiones.
            </p>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => onOpenPluginTool()}
              className="px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              Abrir Plugin Tool
            </button>
            <button
              type="button"
              disabled={isDownloadingExample}
              onClick={handleDownloadExampleZip}
              className="px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              {isDownloadingExample ? 'ZIP...' : 'ZIP Ejemplo'}
            </button>
            <button
              type="button"
              onClick={onOpenImportPack}
              className="px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Cargar Plugin
            </button>
          </div>
        </div>

        {/* Pestañas organizadas del centro de complementos */}
        <div
          role="tablist"
          aria-label="Secciones de complementos"
          className="flex items-center gap-1.5 p-1 bg-noc-surface border border-noc-border rounded-lg overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'plugins'}
            onClick={() => onChangeTab('plugins')}
            className={`px-3 py-2 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'plugins'
                ? 'bg-noc-elevated text-slate-100 font-semibold border border-noc-border'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Package className="w-3.5 h-3.5 text-noc-accent" />
            Plugins Instalados ({packs.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'themes'}
            onClick={() => onChangeTab('themes')}
            className={`px-3 py-2 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'themes'
                ? 'bg-noc-elevated text-slate-100 font-semibold border border-noc-border'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Palette className="w-3.5 h-3.5 text-sky-400" />
            Temas Visuales ({availableThemes.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'schemas'}
            onClick={() => onChangeTab('schemas')}
            className={`px-3 py-2 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'schemas'
                ? 'bg-noc-elevated text-slate-100 font-semibold border border-noc-border'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <FileJson className="w-3.5 h-3.5 text-amber-400" />
            Esquemas, Retos y Prompts
          </button>

          <button
            type="button"
            onClick={() => onOpenPluginTool()}
            className="ml-auto px-3 py-2 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 text-emerald-300 hover:bg-emerald-500/15 border border-transparent hover:border-emerald-500/40 transition-colors"
          >
            <Wrench className="w-3.5 h-3.5" />
            Constructor Plugin Tool
          </button>
        </div>

        {/* PESTAÑA 2: TEMAS VISUALES */}
        {activeTab === 'themes' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5 rounded-lg border border-noc-border bg-noc-surface">
              <div>
                <h2 className="font-display text-base sm:text-lg font-semibold text-slate-100">
                  Temas Visuales Activos ({availableThemes.length})
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Sincronizados en vivo con toda la interfaz, el lienzo 2D y la escena 3D.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenImportThemePack}
                className="px-3.5 py-2 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-noc-accent" />
                Importar Pack de Temas JSON
              </button>
            </div>

            {availableThemes.length === 0 ? (
              <div className="p-8 rounded-lg border border-noc-border bg-noc-surface text-center text-xs text-slate-400">
                No hay temas disponibles. Activa algún pack de temas en la pestaña Plugins o importa uno nuevo.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {availableThemes.map((theme) => {
                  const isActive = theme.id === activeThemeId;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => onSelectTheme(theme.id)}
                      className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer space-y-2.5 ${
                        isActive
                          ? 'border-noc-accent bg-noc-elevated'
                          : 'border-noc-border bg-noc-surface hover:border-noc-accent/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {theme.name}
                        </span>
                        {isActive && (
                          <span className="font-mono text-[10px] font-semibold text-noc-accent shrink-0">
                            ACTIVO
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2 leading-snug">
                        {theme.description}
                      </p>
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <span
                          className="w-4 h-4 rounded-sm border border-white/15"
                          style={{ backgroundColor: theme.colors.canvas }}
                          title="Canvas"
                        />
                        <span
                          className="w-4 h-4 rounded-sm border border-white/15"
                          style={{ backgroundColor: theme.colors.surface }}
                          title="Superficie"
                        />
                        <span
                          className="w-4 h-4 rounded-sm border border-white/15"
                          style={{ backgroundColor: theme.colors.elevated }}
                          title="Panel elevado"
                        />
                        <span
                          className="w-4 h-4 rounded-sm border border-white/15"
                          style={{ backgroundColor: theme.colors.accent }}
                          title="Color acento"
                        />
                        <span
                          className="w-4 h-4 rounded-sm border border-white/15"
                          style={{ backgroundColor: theme.colors.sceneFloor }}
                          title="Suelo 3D"
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* PESTAÑA 1: LISTA DE COMPLEMENTOS INSTALADOS */}
        {activeTab === 'plugins' && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-slate-100 tabular-nums">
                Complementos y Plugins Instalados ({packs.length})
              </h2>
              <span className="text-xs text-slate-400">
                Haz clic en cualquier plugin para abrir sus prompts IA de mapas de misiones
              </span>
            </div>
            <div className="space-y-3">
            {packs.map((pack) => {
              const packThemes = pack.themes || [];
              const customNodes = pack.customDeviceTypes || [];
              const attrSchemas = pack.attributeSchemas || [];
              const scripts = pack.scripts || [];
              const npTopics = pack.netpediaTopics || [];

              return (
                <div
                  key={pack.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedPackForPrompts(pack)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedPackForPrompts(pack);
                    }
                  }}
                  title="Clic para abrir prompts IA y generar mapas de misiones con este plugin"
                  className="p-4 sm:p-5 rounded-lg border border-noc-border bg-noc-surface hover:border-noc-accent/70 transition-colors cursor-pointer space-y-4 focus:outline-none focus:border-noc-accent"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        {scripts.length > 0 || customNodes.length > 0 ? (
                          <Shield className="w-4 h-4 text-rose-400 shrink-0" />
                        ) : packThemes.length > 0 && pack.profiles.length === 0 ? (
                          <Palette className="w-4 h-4 text-noc-accent shrink-0" />
                        ) : (
                          <Package className="w-4 h-4 text-noc-accent shrink-0" />
                        )}
                        <span className="font-display text-base font-semibold text-slate-100">
                          {pack.name}
                        </span>
                        <span className="font-mono text-xs text-slate-500">
                          v{pack.version} · {pack.isBuiltin ? 'Integrado' : 'Personalizado'} ·{' '}
                          {pack.sourceFormat === 'zip' || scripts.length > 0 ? 'ZIP / TS' : 'JSON'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {pack.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPackForPrompts(pack);
                        }}
                        title="Generar mapas de misiones o retos usando este plugin"
                        className="px-2.5 py-1.5 text-xs font-semibold bg-noc-accent/15 hover:bg-noc-accent/25 text-noc-accent border border-noc-accent/40 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Map className="w-3.5 h-3.5" />
                        Prompts Misiones
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerPluginZipDownload(pack);
                        }}
                        title="Descargar complemento empaquetado en formato .zip"
                        className="px-2.5 py-1.5 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5 text-noc-accent" />
                        Descargar .ZIP
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenPluginTool(pack);
                        }}
                        title="Abrir y modificar este plugin en NetLab Studio Plugin Tool"
                        className="px-2.5 py-1.5 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-200 border border-noc-border rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Wrench className="w-3.5 h-3.5 text-emerald-400" />
                        Editar
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePack(pack.id);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                          pack.enabled
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-noc-elevated text-slate-400 border border-noc-border hover:text-slate-200'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        {pack.enabled ? 'ACTIVO' : 'DESACTIVADO'}
                      </button>

                      {!pack.isBuiltin && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeletePack(pack.id);
                          }}
                          title="Eliminar complemento"
                          className="p-1.5 text-slate-400 hover:text-red-400 border border-noc-border rounded-md cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Capacidades modulares declaradas por el plugin */}
                  {(customNodes.length > 0 ||
                    attrSchemas.length > 0 ||
                    scripts.length > 0 ||
                    npTopics.length > 0 ||
                    Boolean(pack.aiPromptContext)) && (
                    <div className="pt-3 border-t border-noc-border grid grid-cols-1 md:grid-cols-2 gap-3">
                      {customNodes.length > 0 && (
                        <div className="p-3 rounded border border-noc-border bg-noc-canvas space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-200">
                            Nodos Extendidos ({customNodes.length})
                          </div>
                          <div className="space-y-1">
                            {customNodes.map((dt) => (
                              <div key={dt.id} className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
                                <span className="text-slate-200 font-medium">{dt.name}</span>
                                <span className="font-mono text-[10px] text-slate-500">
                                  base:{dt.baseType} · {dt.categoryLabel || 'Plugin'}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {scripts.length > 0 && (
                        <div className="p-3 rounded border border-noc-border bg-noc-canvas space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
                            <Code2 className="w-3.5 h-3.5 text-noc-accent" />
                            Scripts en Web Worker Sandbox ({scripts.length})
                          </div>
                          <div className="space-y-1">
                            {scripts.map((scr) => (
                              <div
                                key={scr.id}
                                className="font-mono text-[10px] text-slate-300 flex items-center justify-between gap-2"
                              >
                                <span className="truncate">{scr.path}</span>
                                <span className="text-emerald-400 shrink-0">
                                  {scr.language.toUpperCase()} compilado
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {attrSchemas.length > 0 && (
                        <div className="p-3 rounded border border-noc-border bg-noc-canvas space-y-1">
                          <div className="text-[11px] font-semibold text-slate-200">
                            Atributos Personalizados ({attrSchemas.length})
                          </div>
                          <div className="font-mono text-[10px] text-slate-400 leading-relaxed">
                            {attrSchemas.map((a) => `${a.key} (${a.valueType})`).join(' · ')}
                          </div>
                        </div>
                      )}

                      {(npTopics.length > 0 || pack.aiPromptContext) && (
                        <div className="p-3 rounded border border-noc-border bg-noc-canvas space-y-1">
                          <div className="text-[11px] font-semibold text-slate-200">
                            Documentación y Contexto IA
                          </div>
                          <div className="text-[11px] text-slate-400 leading-relaxed">
                            {npTopics.length > 0
                              ? `${npTopics.length} artículo(s) inyectados en NetPedia`
                              : 'Sin artículos NetPedia'}
                            {pack.aiPromptContext
                              ? ' · Contexto técnico inyectado automáticamente en los prompts de ayuda IA.'
                              : ''}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Perfiles de marcas/SO incluidos en este pack */}
                  {pack.profiles.length > 0 && (
                    <div className="pt-3 border-t border-noc-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {pack.profiles.map((prof) => (
                        <div
                          key={prof.id}
                          className="p-2.5 rounded border border-noc-border bg-noc-canvas space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-200 truncate">
                              {prof.name}
                            </span>
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: prof.accentColor }}
                            />
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {prof.brand} · {prof.deviceType.toUpperCase()} · TTL {prof.defaultTtl}
                          </div>
                          {prof.notes && (
                            <p className="text-[10px] text-slate-500 leading-snug">
                              {prof.notes}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Temas visuales incluidos en este pack */}
                  {packThemes.length > 0 && (
                    <div className="pt-3 border-t border-noc-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {packThemes.map((theme) => {
                        const isActive = pack.enabled && theme.id === activeThemeId;
                        return (
                          <div
                            key={theme.id}
                            className={`p-3 rounded border space-y-2.5 flex flex-col justify-between ${
                              isActive
                                ? 'border-noc-accent bg-noc-elevated'
                                : 'border-noc-border bg-noc-canvas'
                            }`}
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-100 truncate">
                                  {theme.name}
                                </span>
                                <span
                                  className="w-3 h-3 rounded-sm shrink-0 border border-white/15"
                                  style={{ backgroundColor: theme.colors.accent }}
                                />
                              </div>
                              <p className="text-[11px] text-slate-400 leading-snug">
                                {theme.description}
                              </p>
                              <div className="flex items-center gap-1 pt-0.5">
                                <span
                                  className="h-2.5 flex-1 rounded-xs border border-white/10"
                                  style={{ backgroundColor: theme.colors.canvas }}
                                />
                                <span
                                  className="h-2.5 flex-1 rounded-xs border border-white/10"
                                  style={{ backgroundColor: theme.colors.surface }}
                                />
                                <span
                                  className="h-2.5 flex-1 rounded-xs border border-white/10"
                                  style={{ backgroundColor: theme.colors.elevated }}
                                />
                                <span
                                  className="h-2.5 flex-1 rounded-xs border border-white/10"
                                  style={{ backgroundColor: theme.colors.accent }}
                                />
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={!pack.enabled || isActive}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectTheme(theme.id);
                              }}
                              className={`w-full py-1.5 text-[11px] font-semibold rounded transition-colors ${
                                isActive
                                  ? 'bg-noc-accent/20 text-noc-accent border border-noc-accent/40 cursor-default'
                                  : !pack.enabled
                                  ? 'bg-noc-elevated text-slate-500 border border-noc-border cursor-not-allowed'
                                  : 'bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text cursor-pointer'
                              }`}
                            >
                              {isActive
                                ? 'Tema Activo'
                                : !pack.enabled
                                ? 'Activa el pack para usar'
                                : 'Aplicar Tema'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {(pack.missions?.length || 0) > 0 && (
                    <div className="pt-3 border-t border-noc-border space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1.5">
                          <GraduationCap className="w-3.5 h-3.5 text-amber-300" />
                          Tutoriales y Misiones del Plugin ({pack.missions!.length})
                        </span>
                        {!pack.enabled && (
                          <span className="text-[10px] text-amber-300/90">
                            Se activará el plugin automáticamente al iniciar
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {pack.missions!.map((pm) => {
                          const isTut = Boolean(pm.isTutorial || pm.tutorialSteps?.length);
                          return (
                            <div
                              key={pm.id}
                              onClick={(e) => e.stopPropagation()}
                              className="p-3 rounded border border-noc-border bg-noc-canvas flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                                  <span
                                    className={
                                      isTut
                                        ? 'text-amber-300 font-semibold'
                                        : 'text-noc-accent font-semibold'
                                    }
                                  >
                                    {isTut ? 'TUTORIAL INTERACTIVO' : 'MISIÓN PLUGIN'}
                                  </span>
                                  {pm.tutorialSteps && pm.tutorialSteps.length > 0 && (
                                    <span className="text-slate-400 tabular-nums">
                                      · {pm.tutorialSteps.length} pasos guiados
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs font-semibold text-slate-100 truncate">
                                  {pm.title}
                                </div>
                                <p className="text-[11px] text-slate-400 line-clamp-1">
                                  {pm.summary}
                                </p>
                              </div>
                              {onStartPluginMission && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onStartPluginMission(pack, pm);
                                  }}
                                  className={`px-3 py-1.5 text-xs font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                                    isTut
                                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                      : 'bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text'
                                  }`}
                                >
                                  <Play className="w-3.5 h-3.5" />
                                  {isTut ? 'Iniciar Tutorial' : 'Iniciar Misión'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(pack.challenges?.length || 0) > 0 && (
                    <div className="text-xs font-mono text-noc-accent">
                      Desafíos extra incluidos en este plugin: {pack.challenges?.length || 0}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
        )}

        {/* PESTAÑA 3: ESQUEMAS DE RETOS, MISIONES Y PROMPTS IA */}
        {activeTab === 'schemas' && (
          <div className="space-y-8">
            {/* Importadores rápidos de JSON */}
            <section className="p-4 sm:p-5 rounded-lg border border-noc-border bg-noc-surface flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Importadores Directos de Contenido JSON
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Carga aquí retos presupuestados, misiones sueltas, packs de niveles o packs de temas generados con los esquemas.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onOpenImportChallenge && (
                  <button
                    type="button"
                    onClick={onOpenImportChallenge}
                    className="px-3 py-1.5 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Subir Reto JSON
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenImportMission}
                  className="px-3 py-1.5 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-noc-accent" />
                  Misión JSON
                </button>
                {onOpenImportLevelPack && (
                  <button
                    type="button"
                    onClick={onOpenImportLevelPack}
                    className="px-3 py-1.5 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-emerald-400" />
                    Pack de Niveles
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenImportThemePack}
                  className="px-3 py-1.5 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Palette className="w-3.5 h-3.5 text-sky-400" />
                  Pack de Temas
                </button>
              </div>
            </section>

            {/* Esquema de Retos y Catálogo Oficial BOM */}
            <section className="p-4 sm:p-6 rounded-lg border border-noc-border bg-noc-surface/60">
              <SchemaReferenceContent
                compactHeader
                onOpenImportModal={onOpenImportChallenge}
              />
            </section>

            {/* Prompts maestros para Plugins, Complementos, Temas y Misiones */}
            <section className="space-y-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-100">
                  Prompts Maestros para Plugins, Misiones y Temas
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Copia cualquier plantilla de prompt para generar complementos .ZIP en TypeScript, misiones guiadas o paletas visuales con IA.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="border border-noc-border rounded-lg bg-noc-surface p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-slate-100">
                      Prompt IA: Plugin Modular .ZIP (TypeScript)
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleCopy('pluginZip', PLUGIN_ZIP_GENERATOR_PROMPT)}
                      className="px-2.5 py-1 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 rounded inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedKey === 'pluginZip' ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedKey === 'pluginZip' ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                  <pre className="p-3 rounded bg-noc-canvas border border-noc-border font-mono text-[11px] text-slate-300 max-h-64 overflow-y-auto whitespace-pre-wrap">
                    {PLUGIN_ZIP_GENERATOR_PROMPT}
                  </pre>
                </div>

                <div className="border border-noc-border rounded-lg bg-noc-surface p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-slate-100">
                      Prompt IA: Complementos (Marcas / SO JSON)
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleCopy('pack', RESOURCE_PACK_GENERATOR_PROMPT)}
                      className="px-2.5 py-1 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 rounded inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedKey === 'pack' ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedKey === 'pack' ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                  <pre className="p-3 rounded bg-noc-canvas border border-noc-border font-mono text-[11px] text-slate-300 max-h-64 overflow-y-auto whitespace-pre-wrap">
                    {RESOURCE_PACK_GENERATOR_PROMPT}
                  </pre>
                </div>

                <div className="border border-noc-border rounded-lg bg-noc-surface p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-slate-100">
                      Prompt IA: Pack de Temas (JSON)
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleCopy('theme', THEME_PACK_GENERATOR_PROMPT)}
                      className="px-2.5 py-1 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 rounded inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedKey === 'theme' ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedKey === 'theme' ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                  <pre className="p-3 rounded bg-noc-canvas border border-noc-border font-mono text-[11px] text-slate-300 max-h-64 overflow-y-auto whitespace-pre-wrap">
                    {THEME_PACK_GENERATOR_PROMPT}
                  </pre>
                </div>

                <div className="border border-noc-border rounded-lg bg-noc-surface p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-slate-100">
                      Prompt IA: Misiones Específicas
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleCopy('mission', MISSION_GENERATOR_PROMPT)}
                      className="px-2.5 py-1 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 rounded inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedKey === 'mission' ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedKey === 'mission' ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                  <pre className="p-3 rounded bg-noc-canvas border border-noc-border font-mono text-[11px] text-slate-300 max-h-64 overflow-y-auto whitespace-pre-wrap">
                    {MISSION_GENERATOR_PROMPT}
                  </pre>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>

      <PluginMissionPromptsModal
        pack={selectedPackForPrompts}
        onClose={() => setSelectedPackForPrompts(null)}
        onOpenImportLevelPack={onOpenImportLevelPack}
        onOpenImportMission={onOpenImportMission}
        onOpenImportChallenge={onOpenImportChallenge}
      />
    </div>
  );
};

/**
 * @file HubView.tsx
 * @description Pantalla inicial de NetLab Studio con las 4 modalidades independientes de entrenamiento:
 * Misiones Guiadas (Mapa 3D), Modo Libre, Modo Desafío y Arquitectura Real (planos métricos físicos),
 * más el listado de partidas guardadas recientes con indicador de complementos requeridos.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  Compass,
  FolderOpen,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
} from 'lucide-react';
import {
  ArchitectChallengeDefinition,
  ChallengeDefinition,
  LabMode,
  MissionDefinition,
  ResourcePack,
  SavedGameSession,
} from '../types/network';
import { FREE_TEMPLATES, FreeTemplate } from '../data/templates';
import { evaluateSessionDependencies } from '../engine/packDependencies';

interface HubViewProps {
  missions: MissionDefinition[];
  challenges: ChallengeDefinition[];
  architectChallenges: ArchitectChallengeDefinition[];
  completedMissionIds: string[];
  completedChallengeIds: string[];
  completedArchitectIds: string[];
  savedSessions: SavedGameSession[];
  resourcePacks: ResourcePack[];
  latestAutosaves: Partial<
    Record<LabMode, { scenarioId?: string; scenarioTitle?: string; updatedAt: number }>
  >;
  onOpenMissionsScreen: (initialTab?: 'vanilla' | 'tutorials') => void;
  onStartMission: (mission: MissionDefinition, resumeAutosave?: boolean) => void;
  onStartFreeMode: (template: FreeTemplate, resumeAutosave?: boolean) => void;
  onStartChallenge: (challenge: ChallengeDefinition, resumeAutosave?: boolean) => void;
  onStartArchitect: (
    challenge: ArchitectChallengeDefinition,
    resumeAutosave?: boolean
  ) => void;
  onLoadSavedSession: (session: SavedGameSession) => void;
  onOpenImportChallenge: () => void;
  onOpenImportArchitect: () => void;
  onDeleteCustomChallenge: (id: string) => void;
  onDeleteCustomArchitect: (id: string) => void;
  onOpenAllSaves: () => void;
}

export const HubView: React.FC<HubViewProps> = ({
  missions,
  challenges,
  architectChallenges,
  completedMissionIds,
  completedChallengeIds,
  completedArchitectIds,
  savedSessions,
  resourcePacks,
  latestAutosaves,
  onOpenMissionsScreen,
  onStartMission,
  onStartFreeMode,
  onStartChallenge,
  onStartArchitect,
  onLoadSavedSession,
  onOpenImportChallenge,
  onOpenImportArchitect,
  onDeleteCustomChallenge,
  onDeleteCustomArchitect,
  onOpenAllSaves,
}) => {
  const [expandedPanel, setExpandedPanel] = useState<
    'free' | 'challenge' | 'architect' | null
  >(null);
  const expandedPanelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!expandedPanel) return;
    const raf = requestAnimationFrame(() => {
      expandedPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    return () => cancelAnimationFrame(raf);
  }, [expandedPanel]);

  const completedMissionsCount = missions.filter((m) =>
    completedMissionIds.includes(m.id)
  ).length;
  const completedChallengesCount = completedChallengeIds.length;
  const completedArchitectCount = architectChallenges.filter((a) =>
    completedArchitectIds.includes(a.id)
  ).length;

  return (
    <div className="flex-1 overflow-y-auto bg-noc-canvas">
      <div className="max-w-[1260px] mx-auto px-3.5 sm:px-6 py-4 sm:py-10 space-y-5 sm:space-y-10">
        {/* Encabezado limpio y directo */}
        <section className="space-y-2 sm:space-y-3 max-w-3xl">
          <p className="text-[11px] sm:text-xs font-medium text-noc-accent tracking-wide">
            Simulador L1/L2/L3 · Planos Métricos · VLAN 802.1Q · Consola CLI
          </p>
          <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-semibold text-slate-100 leading-tight">
            Elige tu modo de entrenamiento y diseña redes reales paso a paso
          </h1>
          <p className="text-xs sm:text-sm md:text-base text-slate-400 leading-relaxed">
            Entrena en el mapa 3D de misiones, experimenta en modo libre, optimiza costos BOM o resuelve proyectos de arquitectura física con longitudes reales de cableado y racks.
          </p>
        </section>

        {/* Las 4 opciones principales de entrada */}
        <section
          aria-label="Modos del laboratorio"
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-5 items-stretch"
        >
          {/* Opción 1: Misiones Guiadas */}
          <div className="flex flex-col justify-between p-4 sm:p-6 rounded-lg border border-noc-border hover:border-noc-accent/70 transition-colors bg-noc-surface">
            <div className="space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between">
                <BookOpen className="w-5 h-5 text-noc-accent" />
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {completedMissionsCount}/{missions.length} completadas
                </span>
              </div>
              <div className="space-y-1.5 sm:space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-100">
                  Misiones Guiadas
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Entra al mapa 3D de nodos por campañas desde el tutorial inicial hasta VLANs y NAT.
                </p>
              </div>
              <div className="hidden sm:block text-xs text-slate-500 pt-1">
                Mapa 3D · Packs de Niveles JSON
              </div>
            </div>

            <div className="pt-4 mt-4 sm:pt-6 sm:mt-6 border-t border-noc-border flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenMissionsScreen('vanilla')}
                className="px-3.5 py-2 text-xs font-semibold rounded-md bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                Abrir Mapa
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenMissionsScreen('tutorials')}
                className="px-3 py-2 text-xs font-semibold rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 transition-colors cursor-pointer whitespace-nowrap"
              >
                Tutorial Redes
              </button>
              {latestAutosaves.mission && (
                <button
                  type="button"
                  onClick={() => {
                    const target =
                      missions.find((m) => m.id === latestAutosaves.mission?.scenarioId) ||
                      missions[0];
                    onStartMission(target, true);
                  }}
                  className="px-3 py-2 text-xs font-medium text-sky-300 hover:text-sky-200 border border-noc-border rounded-md cursor-pointer whitespace-nowrap"
                >
                  Reanudar
                </button>
              )}
            </div>
          </div>

          {/* Opción 2: Modo Libre */}
          <div
            className={`flex flex-col justify-between p-4 sm:p-6 rounded-lg border transition-colors bg-noc-surface ${
              expandedPanel === 'free'
                ? 'border-noc-accent/80'
                : 'border-noc-border hover:border-slate-600'
            }`}
          >
            <div className="space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between">
                <Compass className="w-5 h-5 text-emerald-400" />
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {FREE_TEMPLATES.length} plantillas
                </span>
              </div>
              <div className="space-y-1.5 sm:space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-100">
                  Modo Libre
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Lienzo abierto sin restricciones para experimentar con routers, switches y trazas de paquetes.
                </p>
              </div>
              <div className="hidden sm:block text-xs text-slate-500 pt-1">
                Topologías libres · Exportación JSON
              </div>
            </div>

            <div className="pt-4 mt-4 sm:pt-6 sm:mt-6 border-t border-noc-border flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setExpandedPanel((prev) => (prev === 'free' ? null : 'free'))
                }
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  expandedPanel === 'free'
                    ? 'bg-noc-accent text-noc-accent-text'
                    : 'bg-noc-elevated text-slate-200 hover:bg-slate-700'
                }`}
              >
                {expandedPanel === 'free' ? 'Ocultar' : 'Plantillas'}
              </button>
              {latestAutosaves.free ? (
                <button
                  type="button"
                  onClick={() => onStartFreeMode(FREE_TEMPLATES[0], true)}
                  className="px-3 py-2 text-xs font-medium text-emerald-300 hover:text-emerald-200 border border-noc-border rounded-md cursor-pointer whitespace-nowrap"
                >
                  Continuar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onStartFreeMode(FREE_TEMPLATES[0], false)}
                  className="px-3 py-2 text-xs font-medium text-slate-300 hover:text-white border border-noc-border rounded-md cursor-pointer whitespace-nowrap"
                >
                  Lienzo vacío
                </button>
              )}
            </div>
          </div>

          {/* Opción 3: Modo Desafío */}
          <div
            className={`flex flex-col justify-between p-4 sm:p-6 rounded-lg border transition-colors bg-noc-surface ${
              expandedPanel === 'challenge'
                ? 'border-noc-accent/80'
                : 'border-noc-border hover:border-slate-600'
            }`}
          >
            <div className="space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between">
                <Trophy className="w-5 h-5 text-amber-400" />
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {completedChallengesCount}/{challenges.length} superados
                </span>
              </div>
              <div className="space-y-1.5 sm:space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-100">
                  Modo Desafío
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Resuelve problemas lógicos con límite estricto de presupuesto de equipos y aislamiento.
                </p>
              </div>
              <div className="hidden sm:block text-xs text-slate-500 pt-1">
                Costos de hardware · Importador JSON
              </div>
            </div>

            <div className="pt-4 mt-4 sm:pt-6 sm:mt-6 border-t border-noc-border flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setExpandedPanel((prev) => (prev === 'challenge' ? null : 'challenge'))
                }
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  expandedPanel === 'challenge'
                    ? 'bg-noc-accent text-noc-accent-text'
                    : 'bg-noc-elevated text-slate-200 hover:bg-slate-700'
                }`}
              >
                {expandedPanel === 'challenge' ? 'Ocultar' : 'Ver Desafíos'}
              </button>
              <button
                type="button"
                onClick={onOpenImportChallenge}
                className="px-3 py-2 text-xs font-medium text-amber-300 hover:text-amber-200 border border-noc-border rounded-md flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Subir JSON
              </button>
            </div>
          </div>

          {/* Opción 4: Arquitectura Real */}
          <div
            className={`flex flex-col justify-between p-4 sm:p-6 rounded-lg border transition-colors bg-noc-surface ${
              expandedPanel === 'architect'
                ? 'border-cyan-400/80'
                : 'border-noc-border hover:border-cyan-500/60'
            }`}
          >
            <div className="space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between">
                <Building2 className="w-5 h-5 text-cyan-400" />
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {completedArchitectCount}/{architectChallenges.length} proyectos
                </span>
              </div>
              <div className="space-y-1.5 sm:space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-100">
                  Arquitectura Real
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Planos con salas, racks MDF/IDF, muros con ductos, límite de 100 m en Cat6 y costo por metro.
                </p>
              </div>
              <div className="hidden sm:block text-xs text-slate-500 pt-1">
                Escala métrica · Fibra / Cat6 · Racks & APs
              </div>
            </div>

            <div className="pt-4 mt-4 sm:pt-6 sm:mt-6 border-t border-noc-border flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setExpandedPanel((prev) => (prev === 'architect' ? null : 'architect'))
                }
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  expandedPanel === 'architect'
                    ? 'bg-cyan-400 text-slate-950'
                    : 'bg-noc-elevated text-slate-200 hover:bg-slate-700'
                }`}
              >
                {expandedPanel === 'architect' ? 'Ocultar' : 'Ver Proyectos'}
              </button>
              <button
                type="button"
                onClick={onOpenImportArchitect}
                className="px-3 py-2 text-xs font-medium text-cyan-300 hover:text-cyan-200 border border-noc-border rounded-md flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Subir Plano
              </button>
              {latestAutosaves.architect && (
                <button
                  type="button"
                  onClick={() => {
                    const target =
                      architectChallenges.find(
                        (a) => a.id === latestAutosaves.architect?.scenarioId
                      ) || architectChallenges[0];
                    if (target) onStartArchitect(target, true);
                  }}
                  className="px-2.5 py-2 text-xs font-medium text-emerald-300 hover:text-emerald-200 border border-noc-border rounded-md cursor-pointer whitespace-nowrap"
                >
                  Reanudar
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Detalle expandible para Modo Libre, Desafío o Arquitectura Real */}
        {expandedPanel && (
          <section
            ref={expandedPanelRef}
            className="border border-noc-border rounded-lg bg-noc-surface p-4 sm:p-6 space-y-5"
          >
            {expandedPanel === 'free' && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-noc-border pb-4">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-100">
                      Modo Libre: Diseña tu Propia Topología
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      Inicia con un lienzo en blanco o parte de una arquitectura base lista para modificar.
                    </p>
                  </div>
                  {latestAutosaves.free && (
                    <button
                      type="button"
                      onClick={() => onStartFreeMode(FREE_TEMPLATES[0], true)}
                      className="px-4 py-2 text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 rounded-md cursor-pointer whitespace-nowrap"
                    >
                      Reanudar Último Diseño Libre
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {FREE_TEMPLATES.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="flex flex-col justify-between p-4 rounded-md border border-noc-border bg-noc-canvas hover:border-slate-600 transition-colors"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-xs text-emerald-400 font-mono">
                          <Layers className="w-3.5 h-3.5" />
                          Plantilla Sandbox
                        </div>
                        <h4 className="font-display text-base font-semibold text-slate-100">
                          {tpl.name}
                        </h4>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          {tpl.description}
                        </p>
                      </div>
                      <div className="pt-4 mt-4 border-t border-noc-border flex justify-end">
                        <button
                          type="button"
                          onClick={() => onStartFreeMode(tpl, false)}
                          className="px-3 py-1.5 text-xs font-semibold bg-noc-elevated hover:bg-noc-accent hover:text-noc-accent-text text-slate-100 rounded transition-colors flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Crear en Lienzo
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {expandedPanel === 'challenge' && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-noc-border pb-4">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-100">
                      Desafíos de Ingeniería con Presupuesto (BOM)
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      Cumple todas las pruebas técnicas sin sobrepasar el límite de costos, o sube nuevos retos generados en JSON.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenImportChallenge}
                    className="px-4 py-2 text-xs font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 rounded-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Importar JSON / Obtener Prompt
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {challenges.map((challenge) => {
                    const isDone = completedChallengeIds.includes(challenge.id);
                    return (
                      <div
                        key={challenge.id}
                        className="flex flex-col justify-between p-4 rounded-md border border-noc-border bg-noc-canvas hover:border-slate-600 transition-colors"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-mono text-amber-400 tabular-nums">
                              {challenge.difficulty} · Máx ${challenge.maxBudget}
                            </span>
                            <div className="flex items-center gap-2">
                              {isDone && (
                                <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  SUPERADO
                                </span>
                              )}
                              {challenge.isCustom && (
                                <button
                                  type="button"
                                  title="Eliminar reto personalizado"
                                  onClick={() => onDeleteCustomChallenge(challenge.id)}
                                  className="text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <h4 className="font-display text-base font-semibold text-slate-100">
                            {challenge.title}
                          </h4>
                          <p className="text-xs text-slate-400 leading-relaxed">
                            {challenge.description}
                          </p>
                        </div>
                        <div className="pt-4 mt-4 border-t border-noc-border flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500 truncate">
                            {challenge.isCustom ? 'Reto JSON importado' : challenge.category}
                          </span>
                          <button
                            type="button"
                            onClick={() => onStartChallenge(challenge, false)}
                            className="px-3 py-1.5 text-xs font-semibold bg-noc-elevated hover:bg-noc-accent hover:text-noc-accent-text text-slate-100 rounded transition-colors flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            Aceptar Reto
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {expandedPanel === 'architect' && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-noc-border pb-4">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-100">
                      Arquitectura Real: Infraestructura Física y Cableado Métrico
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      Calcula metros de Cat6 (límite 100 m) y Fibra Óptica, evita cruzar muros sin ducto usando waypoints y ubica switches en racks MDF/IDF.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenImportArchitect}
                    className="px-4 py-2 text-xs font-semibold bg-cyan-400 text-slate-950 hover:bg-cyan-300 rounded-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Importar Plano JSON / Prompt IA
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {architectChallenges.map((proj) => {
                    const isDone = completedArchitectIds.includes(proj.id);
                    return (
                      <div
                        key={proj.id}
                        className="flex flex-col justify-between p-4 rounded-md border border-noc-border bg-noc-canvas hover:border-cyan-500/50 transition-colors"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-mono text-cyan-400 tabular-nums">
                              {proj.difficulty} · Máx ${proj.maxBudget}
                            </span>
                            <div className="flex items-center gap-2">
                              {isDone && (
                                <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  SUPERADO
                                </span>
                              )}
                              {proj.isCustom && (
                                <button
                                  type="button"
                                  title="Eliminar proyecto personalizado"
                                  onClick={() => onDeleteCustomArchitect(proj.id)}
                                  className="text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <h4 className="font-display text-base font-semibold text-slate-100">
                            {proj.title}
                          </h4>
                          <p className="text-xs text-slate-400 leading-relaxed">
                            {proj.description}
                          </p>
                          <div className="font-mono text-[10px] text-slate-500 tabular-nums pt-1">
                            {proj.floorplan.rooms.length} salas · {proj.floorplan.racks.length} racks ·{' '}
                            {proj.floorplan.walls.length} muros · {proj.floorplan.metersPerPixel} m/px
                          </div>
                        </div>
                        <div className="pt-4 mt-4 border-t border-noc-border flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500 truncate">
                            {proj.category}
                          </span>
                          <button
                            type="button"
                            onClick={() => onStartArchitect(proj, false)}
                            className="px-3 py-1.5 text-xs font-semibold bg-noc-elevated hover:bg-cyan-400 hover:text-slate-950 text-slate-100 rounded transition-colors flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            Iniciar Proyecto
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        )}

        {/* Partidas Guardadas Recientes */}
        <section className="border border-noc-border rounded-lg bg-noc-surface p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-100">
                Partidas Guardadas Recientes
              </h3>
              <p className="text-xs text-slate-400">
                Puedes guardar y retomar sesiones en Misiones, Modo Libre, Desafíos o Arquitectura Real con verificación automática de complementos.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAllSaves}
              className="text-xs font-medium text-noc-accent hover:text-sky-300 cursor-pointer whitespace-nowrap"
            >
              Ver todas ({savedSessions.length})
            </button>
          </div>

          {savedSessions.length === 0 ? (
            <div className="py-6 text-center border border-dashed border-noc-border rounded-md text-xs text-slate-500">
              Aún no has guardado partidas nombradas. Entra a cualquier modo y usa el botón "Guardar" dentro del laboratorio.
            </div>
          ) : (
            <div className="divide-y divide-noc-border">
              {savedSessions.slice(0, 4).map((s) => {
                const depCheck = evaluateSessionDependencies(s, resourcePacks);
                return (
                  <div
                    key={s.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-slate-100">{s.name}</div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums">
                        {s.mode === 'mission'
                          ? 'Misión'
                          : s.mode === 'challenge'
                          ? 'Desafío'
                          : s.mode === 'architect'
                          ? 'Arquitectura Real'
                          : 'Modo Libre'}{' '}
                        · {s.scenarioTitle || 'Topología personalizada'} ·{' '}
                        {s.topology.devices.length} equipos ·{' '}
                        {new Date(s.updatedAt).toLocaleString('es-ES', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </div>
                      {depCheck.required.length > 0 && (
                        <div className="text-[11px] flex flex-wrap items-center gap-1.5">
                          {!depCheck.ok ? (
                            <span className="inline-flex items-center gap-1 text-amber-400">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              Requiere complemento:{' '}
                              {depCheck.required.map((r) => r.packName).join(', ')} (
                              {depCheck.missingPacks.length > 0 ? 'no instalado' : 'desactivado'})
                            </span>
                          ) : (
                            <span className="text-slate-500">
                              Complementos activos: {depCheck.required.map((r) => r.packName).join(', ')}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onLoadSavedSession(s)}
                      className="px-3 py-1.5 text-xs font-semibold bg-noc-elevated hover:bg-noc-accent hover:text-noc-accent-text text-slate-100 rounded inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Cargar Partida
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

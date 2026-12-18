/**
 * @file MissionsScreenView.tsx
 * @description Pantalla dedicada para explorar las Misiones Vanila, los Packs de Niveles guardados
 * y las misiones de complementos, con alternancia entre el Mapa 3D con Nodos y la vista Cuadrícula.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Box,
  CheckCircle2,
  GraduationCap,
  LayoutGrid,
  Map as MapIcon,
  Package,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  LevelPack,
  MissionDefinition,
  ResourcePack,
  ThemeDefinition,
  ViewportMode,
  ViewportPreference,
} from '../types/network';
import { resolveViewportMode } from '../engine/storage';
import { MissionMap2D } from './MissionMap2D';
import { MissionMap3D } from './MissionMap3D';

export interface PluginMissionCampaign {
  pack: ResourcePack;
  missions: MissionDefinition[];
}

interface MissionsScreenViewProps {
  vanillaMissions: MissionDefinition[];
  tutorialMissions: MissionDefinition[];
  pluginCampaigns: PluginMissionCampaign[];
  customMissions: MissionDefinition[];
  levelPacks: LevelPack[];
  initialCampaignKey?: string;
  completedMissionIds: string[];
  missionListView: 'grid' | 'map';
  viewportPreference?: ViewportPreference;
  activeTheme: ThemeDefinition;
  onChangeMissionListView: (view: 'grid' | 'map') => void;
  onStartMission: (mission: MissionDefinition, resumeAutosave?: boolean) => void;
  onOpenImportMission: () => void;
  onOpenImportLevelPack: () => void;
  onDeleteCustomMission: (id: string) => void;
  onDeleteLevelPack: (packId: string) => void;
  onSelectCampaign?: (campaignKey: string) => void;
  onBackToHub: () => void;
}

export const MissionsScreenView: React.FC<MissionsScreenViewProps> = ({
  vanillaMissions,
  tutorialMissions,
  pluginCampaigns,
  customMissions,
  levelPacks,
  initialCampaignKey = 'vanilla',
  completedMissionIds,
  missionListView,
  viewportPreference = 'auto',
  activeTheme,
  onChangeMissionListView,
  onStartMission,
  onOpenImportMission,
  onOpenImportLevelPack,
  onDeleteCustomMission,
  onDeleteLevelPack,
  onSelectCampaign,
  onBackToHub,
}) => {
  // 'vanilla' | 'tutorials' | 'custom' | `plugin:${id}` | `pack:${id}`
  const [selectedCampaignKey, setSelectedCampaignKey] = useState<string>(initialCampaignKey);
  const [manualMapDimension, setManualMapDimension] = useState<ViewportMode | null>(null);
  const [isNarrowScreen, setIsNarrowScreen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    setSelectedCampaignKey(initialCampaignKey);
  }, [initialCampaignKey]);

  useEffect(() => {
    setManualMapDimension(null);
  }, [viewportPreference]);

  useEffect(() => {
    const onResize = () => setIsNarrowScreen(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const effectiveMapDimension: ViewportMode =
    manualMapDimension ??
    (viewportPreference === 'auto'
      ? isNarrowScreen
        ? '2d'
        : '3d'
      : resolveViewportMode(viewportPreference));

  const handleChooseCampaign = (key: string) => {
    setSelectedCampaignKey(key);
    onSelectCampaign?.(key);
  };

  const activeCampaign = useMemo(() => {
    if (selectedCampaignKey === 'tutorials') {
      return {
        key: 'tutorials',
        title: 'Tutorial: Fundamentos de Redes',
        subtitle:
          'Aprende desde cero qué es una red, una dirección IP, un Ping, un Switch y un Router paso a paso.',
        missions: tutorialMissions,
        pack: undefined,
        allowDeleteCustom: false,
      };
    }
    if (selectedCampaignKey.startsWith('plugin:')) {
      const packId = selectedCampaignKey.slice(7);
      const found = pluginCampaigns.find((pc) => pc.pack.id === packId);
      if (found) {
        return {
          key: selectedCampaignKey,
          title: found.pack.name,
          subtitle: `${found.pack.description}${found.pack.author ? ` · ${found.pack.author}` : ''}`,
          missions: found.missions,
          pack: undefined,
          allowDeleteCustom: false,
        };
      }
    }
    if (selectedCampaignKey.startsWith('pack:')) {
      const packId = selectedCampaignKey.slice(5);
      const pack = levelPacks.find((p) => p.id === packId);
      if (pack) {
        return {
          key: selectedCampaignKey,
          title: pack.name,
          subtitle: `${pack.description}${pack.author ? ` · ${pack.author}` : ''}`,
          missions: pack.missions,
          pack,
          allowDeleteCustom: false,
        };
      }
    }
    if (selectedCampaignKey === 'custom' && customMissions.length > 0) {
      return {
        key: 'custom',
        title: 'Misiones Importadas (JSON)',
        subtitle: 'Misiones individuales cargadas manualmente en formato JSON.',
        missions: customMissions,
        pack: undefined,
        allowDeleteCustom: true,
      };
    }
    return {
      key: 'vanilla',
      title: 'Misiones Vanila',
      subtitle:
        'Campaña principal progresiva: desde primeros pasos hasta VLANs, DHCP/DNS y NAT.',
      missions: vanillaMissions,
      pack: undefined,
      allowDeleteCustom: false,
    };
  }, [
    selectedCampaignKey,
    tutorialMissions,
    pluginCampaigns,
    levelPacks,
    customMissions,
    vanillaMissions,
  ]);

  const doneInCampaign = activeCampaign.missions.filter((m) =>
    completedMissionIds.includes(m.id)
  ).length;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-noc-canvas">
      {/* Cabecera de la pantalla de Misiones (compacta en móvil) */}
      <div className="px-3 sm:px-5 py-2 sm:py-3 border-b border-noc-border bg-noc-surface flex flex-col lg:flex-row lg:items-center justify-between gap-2 lg:gap-3 shrink-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToHub}
              className="px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white border border-noc-border rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">Inicio</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="font-display text-sm sm:text-base font-semibold text-slate-100 truncate">
                  {activeCampaign.title}
                </h1>
                <span className="font-mono text-[11px] sm:text-xs text-noc-accent tabular-nums whitespace-nowrap shrink-0">
                  {doneInCampaign}/{activeCampaign.missions.length}
                </span>
              </div>
              <p className="hidden sm:block text-xs text-slate-400 truncate max-w-xl">
                {activeCampaign.subtitle}
              </p>
            </div>
          </div>

          {/* Selector de Vista visible en la misma línea en móvil (2D por defecto en teléfono) */}
          <div className="lg:hidden flex items-center p-0.5 bg-noc-canvas border border-noc-border rounded-md shrink-0">
            <button
              type="button"
              onClick={() => {
                setManualMapDimension('2d');
                onChangeMissionListView('map');
              }}
              className={`px-2 py-1 text-[11px] font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                missionListView === 'map' && effectiveMapDimension === '2d'
                  ? 'bg-noc-accent text-noc-accent-text font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <MapIcon className="w-3 h-3" />
              2D
            </button>
            <button
              type="button"
              onClick={() => {
                setManualMapDimension('3d');
                onChangeMissionListView('map');
              }}
              className={`px-2 py-1 text-[11px] font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                missionListView === 'map' && effectiveMapDimension === '3d'
                  ? 'bg-noc-accent text-noc-accent-text font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Box className="w-3 h-3" />
              3D
            </button>
            <button
              type="button"
              onClick={() => onChangeMissionListView('grid')}
              className={`px-2 py-1 text-[11px] font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                missionListView === 'grid'
                  ? 'bg-noc-accent text-noc-accent-text font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="w-3 h-3" />
              Lista
            </button>
          </div>
        </div>

        <div className="hidden lg:flex flex-wrap items-center gap-2 shrink-0">
          {/* Selector de Vista: Mapa 3D vs Mapa 2D vs Cuadrícula (Desktop) */}
          <div className="flex items-center p-0.5 bg-noc-canvas border border-noc-border rounded-md">
            <button
              type="button"
              onClick={() => {
                setManualMapDimension('3d');
                onChangeMissionListView('map');
              }}
              className={`px-2.5 py-1.5 text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                missionListView === 'map' && effectiveMapDimension === '3d'
                  ? 'bg-noc-accent text-noc-accent-text font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              Mapa 3D
            </button>
            <button
              type="button"
              onClick={() => {
                setManualMapDimension('2d');
                onChangeMissionListView('map');
              }}
              className={`px-2.5 py-1.5 text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                missionListView === 'map' && effectiveMapDimension === '2d'
                  ? 'bg-noc-accent text-noc-accent-text font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              Mapa 2D
            </button>
            <button
              type="button"
              onClick={() => onChangeMissionListView('grid')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                missionListView === 'grid'
                  ? 'bg-noc-accent text-noc-accent-text font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cuadrícula
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenImportMission}
            className="px-3 py-1.5 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-noc-accent" />
            Subir Misión JSON
          </button>

          <button
            type="button"
            onClick={onOpenImportLevelPack}
            className="px-3 py-1.5 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Package className="w-3.5 h-3.5" />
            Subir Pack de Niveles
          </button>
        </div>
      </div>

      {/* Selector de campañas: Tutorial Fundamentos + Vanila + Plugins por separado + Packs */}
      <div className="px-3 sm:px-5 py-1.5 sm:py-2 border-b border-noc-border bg-noc-canvas flex items-center justify-between gap-2 overflow-x-auto shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleChooseCampaign('tutorials')}
            className={`px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeCampaign.key === 'tutorials'
                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/60 font-semibold'
                : 'text-amber-300/80 hover:text-amber-200 border border-transparent'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5 shrink-0" />
            Tutorial: Fundamentos ({tutorialMissions.length})
          </button>

          <button
            type="button"
            onClick={() => handleChooseCampaign('vanilla')}
            className={`px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeCampaign.key === 'vanilla'
                ? 'bg-noc-elevated text-slate-100 border border-noc-accent/60'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            Misiones Vanila ({vanillaMissions.length})
          </button>

          {pluginCampaigns.map((pc) => {
            const key = `plugin:${pc.pack.id}`;
            const isSelected = activeCampaign.key === key;
            return (
              <button
                key={pc.pack.id}
                type="button"
                onClick={() => handleChooseCampaign(key)}
                title={`Misiones incluidas por el complemento ${pc.pack.name}`}
                className={`px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? 'bg-noc-elevated text-slate-100 border border-noc-accent/60'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Shield className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                {pc.pack.name} ({pc.missions.length})
              </button>
            );
          })}

          {levelPacks.map((pack) => {
            const key = `pack:${pack.id}`;
            const isSelected = activeCampaign.key === key;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => handleChooseCampaign(key)}
                className={`px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? 'bg-noc-elevated text-slate-100 border border-noc-accent/60'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Package className="w-3.5 h-3.5 text-noc-accent shrink-0" />
                {pack.name} ({pack.missions.length})
              </button>
            );
          })}

          {customMissions.length > 0 && (
            <button
              type="button"
              onClick={() => handleChooseCampaign('custom')}
              className={`px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeCampaign.key === 'custom'
                  ? 'bg-noc-elevated text-slate-100 border border-noc-accent/60'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              Misiones JSON ({customMissions.length})
            </button>
          )}

          <button
            type="button"
            onClick={onOpenImportMission}
            className="lg:hidden px-2.5 py-1 text-[11px] font-medium bg-noc-elevated text-slate-200 border border-noc-border rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3 h-3 text-noc-accent" />
            + Misión
          </button>
        </div>

        {activeCampaign.pack && (
          <button
            type="button"
            onClick={() => {
              const targetId = activeCampaign.pack!.id;
              setSelectedCampaignKey('vanilla');
              onDeleteLevelPack(targetId);
            }}
            className="px-2 py-1 text-[11px] font-medium text-red-400 hover:text-red-300 border border-noc-border rounded inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Trash2 className="w-3 h-3" />
            <span className="hidden sm:inline">Eliminar Pack</span>
          </button>
        )}
      </div>

      {/* Área principal: Mapa 2D (teléfono) / Mapa 3D (PC) o Cuadrícula */}
      {missionListView === 'map' ? (
        effectiveMapDimension === '2d' ? (
          <MissionMap2D
            missions={activeCampaign.missions}
            completedMissionIds={completedMissionIds}
            activeTheme={activeTheme}
            allowDeleteCustom={activeCampaign.allowDeleteCustom}
            onStartMission={onStartMission}
            onDeleteCustomMission={onDeleteCustomMission}
          />
        ) : (
          <MissionMap3D
            missions={activeCampaign.missions}
            completedMissionIds={completedMissionIds}
            activeTheme={activeTheme}
            allowDeleteCustom={activeCampaign.allowDeleteCustom}
            onStartMission={onStartMission}
            onDeleteCustomMission={onDeleteCustomMission}
          />
        )
      ) : (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-[1200px] mx-auto space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeCampaign.missions.map((mission) => {
                const isDone = completedMissionIds.includes(mission.id);
                const isTut = Boolean(mission.isTutorial || mission.tutorialSteps?.length);
                return (
                  <div
                    key={mission.id}
                    className={`flex flex-col justify-between p-4 rounded-md border bg-noc-surface hover:border-slate-600 transition-colors ${
                      isTut ? 'border-amber-500/40' : 'border-noc-border'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-mono text-noc-accent tabular-nums">
                          {isTut ? (
                            <span className="text-amber-300 font-semibold">TUTORIAL · </span>
                          ) : null}
                          Misión {String(mission.order).padStart(2, '0')} · {mission.level}
                        </span>
                        <div className="flex items-center gap-2">
                          {isDone && (
                            <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              COMPLETADA
                            </span>
                          )}
                          {activeCampaign.allowDeleteCustom && mission.isCustom && (
                            <button
                              type="button"
                              title="Eliminar misión JSON"
                              onClick={() => onDeleteCustomMission(mission.id)}
                              className="text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <h3 className="font-display text-base font-semibold text-slate-100">
                        {mission.title}
                      </h3>
                      <p className="text-xs text-slate-400 leading-relaxed">{mission.summary}</p>
                    </div>
                    <div className="pt-4 mt-4 border-t border-noc-border flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 truncate">
                        {mission.concept}
                      </span>
                      <button
                        type="button"
                        onClick={() => onStartMission(mission, false)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap ${
                          isTut
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            : 'bg-noc-elevated hover:bg-noc-accent hover:text-noc-accent-text text-slate-100'
                        }`}
                      >
                        {isTut ? 'Iniciar Tutorial' : 'Iniciar'}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * @file App.tsx
 * @description Componente raíz de NetLab Studio. Coordina pantalla de inicio, modos de entrenamiento,
 * vista 3D/2D Legacy, complementos y packs de temas JSON activables, sincronización de paleta CSS/3D y autoguardado.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppView,
  ArchitectChallengeDefinition,
  ChallengeDefinition,
  LabMode,
  LevelPack,
  MissionDefinition,
  NetworkTopology,
  PacksTab,
  ResourcePack,
  SavedGameSession,
  UiLayoutMode,
  ViewportMode,
  ViewportPreference,
} from './types/network';
import { FUNDAMENTALS_TUTORIAL_MISSIONS, GUIDED_MISSIONS } from './data/missions';
import { BUILTIN_CHALLENGES } from './data/challenges';
import { BUILTIN_ARCHITECT_CHALLENGES } from './data/architectChallenges';
import { FREE_TEMPLATES, FreeTemplate } from './data/templates';
import { DEFAULT_THEME } from './data/builtinPacks';
import { cloneTopology } from './engine/deviceFactory';
import {
  clearAutosaveSnapshot,
  deleteCustomArchitectChallenge,
  deleteCustomChallenge,
  deleteCustomMission,
  deleteCustomResourcePack,
  deleteLevelPack,
  deleteSavedSession,
  enableResourcePacks,
  loadActiveThemeId,
  loadAllResourcePacks,
  loadAutosaveSnapshot,
  loadCompletedIds,
  loadCustomArchitectChallenges,
  loadCustomChallenges,
  loadCustomMissions,
  loadLatestAutosaveByMode,
  loadLevelPacks,
  loadMissionListView,
  loadSavedSessions,
  loadUiLayoutMode,
  loadViewportMode,
  loadViewportPreference,
  markScenarioCompleted,
  resolveViewportMode,
  saveActiveThemeId,
  saveAutosaveSnapshot,
  saveCustomArchitectChallenge,
  saveCustomChallenge,
  saveCustomMission,
  saveCustomResourcePack,
  saveLevelPack,
  saveMissionListView,
  saveUiLayoutMode,
  saveViewportMode,
  saveViewportPreference,
  toggleResourcePackEnabled,
  upsertSavedSession,
} from './engine/storage';
import {
  collectSessionPackDependencies,
  DependencyCheckResult,
  evaluateSessionDependencies,
} from './engine/packDependencies';
import { TopBar } from './components/TopBar';
import { HubView } from './components/HubView';
import { MissionsScreenView } from './components/MissionsScreenView';
import { SavesView } from './components/SavesView';
import { PacksView } from './components/PacksView';
import { PluginToolView } from './components/PluginToolView';
import { CliReferenceView, SchemaReferenceView } from './components/ReferenceViews';
import { SettingsView } from './components/SettingsView';
import { LabWorkspace } from './components/LabWorkspace';
import {
  ExitConfirmationModal,
  ImportArchitectModal,
  ImportChallengeModal,
  ImportLevelPackModal,
  ImportMissionModal,
  ImportPackModal,
  ImportThemePackModal,
  KeyboardShortcutsModal,
  SavePackDependencyModal,
  SaveSessionModal,
} from './components/Modals';
import { isEditableEventTarget } from './engine/keyboardShortcuts';
import {
  buildAppPath,
  getRouteDocumentTitle,
  NetLabHistoryState,
  parseAppRoute,
  ParsedAppRoute,
} from './engine/router';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  if (full.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(56, 189, 248, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function App() {
  const initialRoute = useMemo(
    () =>
      parseAppRoute(
        typeof window !== 'undefined' ? window.location.pathname : '/'
      ),
    []
  );

  const [currentView, setCurrentView] = useState<AppView>(initialRoute.view);
  const [labMode, setLabMode] = useState<LabMode>(initialRoute.labMode || 'mission');
  const [viewportPreference, setViewportPreference] = useState<ViewportPreference>(() =>
    loadViewportPreference()
  );
  const [viewportMode, setViewportMode] = useState<ViewportMode>(() =>
    initialRoute.view === 'lab'
      ? resolveViewportMode(loadViewportPreference())
      : loadViewportMode()
  );
  const [uiLayoutMode, setUiLayoutMode] = useState<UiLayoutMode>(() => loadUiLayoutMode());
  const [hasActiveLabSession, setHasActiveLabSession] = useState(
    initialRoute.view === 'lab'
  );
  const [panelLayoutResetSignal, setPanelLayoutResetSignal] = useState(0);

  const [resourcePacks, setResourcePacks] = useState<ResourcePack[]>(() =>
    loadAllResourcePacks()
  );
  const [activeThemeId, setActiveThemeId] = useState<string>(() => loadActiveThemeId());

  const [customMissions, setCustomMissions] = useState<MissionDefinition[]>(() =>
    loadCustomMissions()
  );
  const [levelPacks, setLevelPacks] = useState<LevelPack[]>(() => loadLevelPacks());
  const [missionListView, setMissionListView] = useState<'grid' | 'map'>(() =>
    loadMissionListView()
  );
  const [preferredMissionCampaign, setPreferredMissionCampaign] = useState<string>(
    initialRoute.campaignKey || 'vanilla'
  );
  const [packsTab, setPacksTab] = useState<PacksTab>(
    initialRoute.packsTab || 'plugins'
  );
  const [customChallenges, setCustomChallenges] = useState<ChallengeDefinition[]>(() =>
    loadCustomChallenges()
  );
  const [customArchitectChallenges, setCustomArchitectChallenges] = useState<
    ArchitectChallengeDefinition[]
  >(() => loadCustomArchitectChallenges());

  const activePacks = useMemo(
    () => resourcePacks.filter((p) => p.enabled),
    [resourcePacks]
  );

  // Perfiles de marcas/SO, temas visuales, misiones y retos provenientes de packs activos
  const activeProfiles = useMemo(
    () => activePacks.flatMap((p) => p.profiles),
    [activePacks]
  );

  const availableThemes = useMemo(
    () =>
      resourcePacks
        .filter((p) => p.enabled)
        .flatMap((p) => p.themes || []),
    [resourcePacks]
  );

  const activeTheme = useMemo(
    () =>
      availableThemes.find((t) => t.id === activeThemeId) ||
      availableThemes[0] ||
      DEFAULT_THEME,
    [availableThemes, activeThemeId]
  );

  // Sincronizar variables CSS globales con el tema activo
  useEffect(() => {
    const root = document.documentElement;
    const c = activeTheme.colors;
    root.style.setProperty('--noc-canvas', c.canvas);
    root.style.setProperty('--noc-surface', c.surface);
    root.style.setProperty('--noc-elevated', c.elevated);
    root.style.setProperty('--noc-titlebar', c.titlebar);
    root.style.setProperty('--noc-border', c.border);
    root.style.setProperty('--noc-accent', c.accent);
    root.style.setProperty('--noc-accent-hover', c.accentHover);
    root.style.setProperty('--noc-accent-text', c.accentText);
    root.style.setProperty('--noc-grid-rgba', hexToRgba(c.gridLine, 0.13));
  }, [activeTheme]);

  const standaloneCustomMissions = useMemo(
    () =>
      customMissions.map((m, idx) => ({
        ...m,
        order: idx + 1,
      })),
    [customMissions]
  );

  const pluginMissionCampaigns = useMemo(
    () =>
      resourcePacks
        .filter((p) => p.enabled && (p.missions?.length || 0) > 0)
        .map((pack) => ({
          pack,
          missions: (pack.missions || []).map((m, idx) => ({
            ...m,
            packId: pack.id,
            order: idx + 1,
          })),
        })),
    [resourcePacks]
  );

  const allMissions = useMemo(() => {
    return [
      ...FUNDAMENTALS_TUTORIAL_MISSIONS,
      ...GUIDED_MISSIONS,
      ...standaloneCustomMissions,
      ...pluginMissionCampaigns.flatMap((g) => g.missions),
      ...levelPacks.flatMap((lp) => lp.missions),
    ];
  }, [standaloneCustomMissions, pluginMissionCampaigns, levelPacks]);

  const allChallenges = useMemo(() => {
    const packChallenges = resourcePacks
      .filter((p) => p.enabled)
      .flatMap((p) => p.challenges || []);
    return [...customChallenges, ...packChallenges, ...BUILTIN_CHALLENGES];
  }, [customChallenges, resourcePacks]);

  const allArchitectChallenges = useMemo(
    () => [...customArchitectChallenges, ...BUILTIN_ARCHITECT_CHALLENGES],
    [customArchitectChallenges]
  );

  const initialScenarioState = useMemo(() => {
    let mission = GUIDED_MISSIONS[0];
    let challenge = BUILTIN_CHALLENGES[0];
    let architect = BUILTIN_ARCHITECT_CHALLENGES[0];
    let freeTemplate = FREE_TEMPLATES[0];
    let topo = cloneTopology(GUIDED_MISSIONS[0].initialTopology);

    if (initialRoute.view === 'lab') {
      const mode = initialRoute.labMode || 'mission';
      if (mode === 'mission') {
        mission =
          allMissions.find((m) => m.id === initialRoute.scenarioId) || GUIDED_MISSIONS[0];
        const snap = loadAutosaveSnapshot('mission', mission.id);
        topo = cloneTopology(snap ? snap.topology : mission.initialTopology);
      } else if (mode === 'challenge') {
        challenge =
          allChallenges.find((c) => c.id === initialRoute.scenarioId) ||
          BUILTIN_CHALLENGES[0];
        const snap = loadAutosaveSnapshot('challenge', challenge.id);
        topo = cloneTopology(snap ? snap.topology : challenge.initialTopology);
      } else if (mode === 'architect') {
        architect =
          allArchitectChallenges.find((a) => a.id === initialRoute.scenarioId) ||
          BUILTIN_ARCHITECT_CHALLENGES[0];
        const snap = loadAutosaveSnapshot('architect', architect.id);
        topo = cloneTopology(snap ? snap.topology : architect.initialTopology);
      } else if (mode === 'free') {
        freeTemplate =
          FREE_TEMPLATES.find((t) => t.id === initialRoute.scenarioId) || FREE_TEMPLATES[0];
        const snap = loadAutosaveSnapshot('free', 'sandbox');
        topo = cloneTopology(snap ? snap.topology : freeTemplate.build());
      }
    }

    return { mission, challenge, architect, freeTemplate, topo };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [activeMission, setActiveMission] = useState<MissionDefinition>(
    initialScenarioState.mission
  );
  const [activeChallenge, setActiveChallenge] = useState<ChallengeDefinition>(
    initialScenarioState.challenge
  );
  const [activeArchitectChallenge, setActiveArchitectChallenge] =
    useState<ArchitectChallengeDefinition>(initialScenarioState.architect);
  const [activeFreeTemplate, setActiveFreeTemplate] = useState<FreeTemplate>(
    initialScenarioState.freeTemplate
  );

  const [topology, setTopology] = useState<NetworkTopology>(initialScenarioState.topo);
  const [activeSaveId, setActiveSaveId] = useState<string | undefined>(undefined);

  const [completedMissionIds, setCompletedMissionIds] = useState<string[]>(() =>
    loadCompletedIds('mission')
  );
  const [completedChallengeIds, setCompletedChallengeIds] = useState<string[]>(() =>
    loadCompletedIds('challenge')
  );
  const [completedArchitectIds, setCompletedArchitectIds] = useState<string[]>(() =>
    loadCompletedIds('architect')
  );
  const [savedSessions, setSavedSessions] = useState<SavedGameSession[]>(() =>
    loadSavedSessions()
  );

  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [isImportChallengeOpen, setIsImportChallengeOpen] = useState(false);
  const [isImportArchitectOpen, setIsImportArchitectOpen] = useState(false);
  const [isImportMissionOpen, setIsImportMissionOpen] = useState(false);
  const [isImportLevelPackOpen, setIsImportLevelPackOpen] = useState(false);
  const [isImportPackOpen, setIsImportPackOpen] = useState(false);
  const [isImportThemePackOpen, setIsImportThemePackOpen] = useState(false);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [pendingSessionPrompt, setPendingSessionPrompt] = useState<{
    session: SavedGameSession;
    check: DependencyCheckResult;
  } | null>(null);
  const [editingPluginPack, setEditingPluginPack] = useState<ResourcePack | null>(null);
  const [exitDialogKind, setExitDialogKind] = useState<'exit-app' | 'leave-lab' | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (exitDialogKind) {
          e.preventDefault();
          setExitDialogKind(null);
          return;
        }
        if (isShortcutsModalOpen) {
          e.preventDefault();
          setIsShortcutsModalOpen(false);
          return;
        }
        if (pendingSessionPrompt) {
          e.preventDefault();
          setPendingSessionPrompt(null);
          return;
        }
        if (isSaveModalOpen) {
          e.preventDefault();
          setIsSaveModalOpen(false);
          return;
        }
        if (isImportChallengeOpen) {
          e.preventDefault();
          setIsImportChallengeOpen(false);
          return;
        }
        if (isImportArchitectOpen) {
          e.preventDefault();
          setIsImportArchitectOpen(false);
          return;
        }
        if (isImportMissionOpen) {
          e.preventDefault();
          setIsImportMissionOpen(false);
          return;
        }
        if (isImportLevelPackOpen) {
          e.preventDefault();
          setIsImportLevelPackOpen(false);
          return;
        }
        if (isImportPackOpen) {
          e.preventDefault();
          setIsImportPackOpen(false);
          return;
        }
        if (isImportThemePackOpen) {
          e.preventDefault();
          setIsImportThemePackOpen(false);
          return;
        }
      }

      if (isEditableEventTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === '?' || e.key === 'F1') {
        e.preventDefault();
        setIsShortcutsModalOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    isShortcutsModalOpen,
    exitDialogKind,
    pendingSessionPrompt,
    isSaveModalOpen,
    isImportChallengeOpen,
    isImportArchitectOpen,
    isImportMissionOpen,
    isImportLevelPackOpen,
    isImportPackOpen,
    isImportThemePackOpen,
  ]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Ruta URL canónica y título del navegador sincronizados con la vista y escenario activos
  const activeRoute = useMemo<ParsedAppRoute>(() => {
    if (currentView === 'missions') {
      return { view: 'missions', campaignKey: preferredMissionCampaign };
    }
    if (currentView === 'packs') {
      return { view: 'packs', packsTab };
    }
    if (currentView === 'lab') {
      const scenarioId =
        labMode === 'mission'
          ? activeMission.id
          : labMode === 'challenge'
          ? activeChallenge.id
          : labMode === 'architect'
          ? activeArchitectChallenge.id
          : activeFreeTemplate.id;
      return { view: 'lab', labMode, scenarioId };
    }
    return { view: currentView };
  }, [
    currentView,
    preferredMissionCampaign,
    packsTab,
    labMode,
    activeMission.id,
    activeChallenge.id,
    activeArchitectChallenge.id,
    activeFreeTemplate.id,
  ]);

  const activePath = useMemo(() => buildAppPath(activeRoute), [activeRoute]);

  const currentViewRef = useRef<AppView>(currentView);
  currentViewRef.current = currentView;
  const currentPathRef = useRef<string>(activePath);
  const allowBrowserExitRef = useRef(false);
  const skipLabBackGuardRef = useRef(false);

  useEffect(() => {
    const scenarioTitle =
      labMode === 'mission'
        ? `Misión 0${activeMission.order}: ${activeMission.title}`
        : labMode === 'challenge'
        ? activeChallenge.title
        : labMode === 'architect'
        ? activeArchitectChallenge.title
        : activeFreeTemplate.name;
    document.title = getRouteDocumentTitle(currentView, scenarioTitle);
  }, [
    currentView,
    labMode,
    activeMission,
    activeChallenge,
    activeArchitectChallenge,
    activeFreeTemplate,
  ]);

  // Inicializar centinela de historial al arrancar para interceptar la flecha Atrás de salida
  useEffect(() => {
    const cur = window.history.state as Partial<NetLabHistoryState> | null;
    if (cur?.__netlabRole !== 'app') {
      window.history.replaceState(
        { __netlabRole: 'sentinel', path: currentPathRef.current } satisfies NetLabHistoryState,
        '',
        currentPathRef.current
      );
      window.history.pushState(
        { __netlabRole: 'app', path: currentPathRef.current } satisfies NetLabHistoryState,
        '',
        currentPathRef.current
      );
    }
  }, []);

  // Sincronizar cambios de ruta internos hacia el historial del navegador
  useEffect(() => {
    if (activePath !== currentPathRef.current) {
      currentPathRef.current = activePath;
      window.history.pushState(
        { __netlabRole: 'app', path: activePath } satisfies NetLabHistoryState,
        '',
        activePath
      );
    }
  }, [activePath]);

  const applyParsedRoute = useCallback(
    (parsed: ParsedAppRoute) => {
      currentPathRef.current = buildAppPath(parsed);
      if (parsed.view === 'missions' && parsed.campaignKey) {
        setPreferredMissionCampaign(parsed.campaignKey);
      }
      if (parsed.view === 'packs' && parsed.packsTab) {
        setPacksTab(parsed.packsTab);
      }
      if (parsed.view === 'lab') {
        const mode = parsed.labMode || 'mission';
        setLabMode(mode);
        setHasActiveLabSession(true);
        setViewportMode(resolveViewportMode(viewportPreference));
        if (mode === 'mission' && parsed.scenarioId) {
          const found = allMissions.find((m) => m.id === parsed.scenarioId);
          if (found) {
            setActiveMission(found);
            const snap = loadAutosaveSnapshot('mission', found.id);
            setTopology(cloneTopology(snap ? snap.topology : found.initialTopology));
          }
        } else if (mode === 'challenge' && parsed.scenarioId) {
          const found = allChallenges.find((c) => c.id === parsed.scenarioId);
          if (found) {
            setActiveChallenge(found);
            const snap = loadAutosaveSnapshot('challenge', found.id);
            setTopology(cloneTopology(snap ? snap.topology : found.initialTopology));
          }
        } else if (mode === 'architect' && parsed.scenarioId) {
          const found = allArchitectChallenges.find((a) => a.id === parsed.scenarioId);
          if (found) {
            setActiveArchitectChallenge(found);
            const snap = loadAutosaveSnapshot('architect', found.id);
            setTopology(cloneTopology(snap ? snap.topology : found.initialTopology));
          }
        } else if (mode === 'free' && parsed.scenarioId) {
          const found = FREE_TEMPLATES.find((t) => t.id === parsed.scenarioId);
          if (found) {
            setActiveFreeTemplate(found);
            const snap = loadAutosaveSnapshot('free', 'sandbox');
            setTopology(cloneTopology(snap ? snap.topology : found.build()));
          }
        }
      }
      setCurrentView(parsed.view);
    },
    [allMissions, allChallenges, allArchitectChallenges, viewportPreference]
  );

  // Confirmación nativa al cerrar pestaña, recargar o salir hacia otro sitio web
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (allowBrowserExitRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Interceptar botón Atrás del navegador / gesto atrás en móvil
  useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      if (allowBrowserExitRef.current) return;

      const st = e.state as Partial<NetLabHistoryState> | null;
      if (!st || st.__netlabRole === 'sentinel') {
        window.history.pushState(
          { __netlabRole: 'app', path: currentPathRef.current } satisfies NetLabHistoryState,
          '',
          currentPathRef.current
        );
        setExitDialogKind('exit-app');
        return;
      }

      const targetParsed = parseAppRoute(st.path || window.location.pathname);

      // Si el usuario estaba dentro del laboratorio y pulsó Atrás en el navegador, confirmar primero
      if (currentViewRef.current === 'lab' && targetParsed.view !== 'lab') {
        if (skipLabBackGuardRef.current) {
          skipLabBackGuardRef.current = false;
          applyParsedRoute(targetParsed);
          return;
        }
        window.history.pushState(
          { __netlabRole: 'app', path: currentPathRef.current } satisfies NetLabHistoryState,
          '',
          currentPathRef.current
        );
        setExitDialogKind('leave-lab');
        return;
      }

      applyParsedRoute(targetParsed);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [applyParsedRoute]);

  const handleConfirmExitDialog = () => {
    const kind = exitDialogKind;
    setExitDialogKind(null);
    if (kind === 'leave-lab') {
      skipLabBackGuardRef.current = true;
      window.history.back();
      return;
    }
    if (kind === 'exit-app') {
      allowBrowserExitRef.current = true;
      window.history.go(-2);
      window.setTimeout(() => {
        allowBrowserExitRef.current = false;
        showToast(
          'No hay una página anterior en esta pestaña. Puedes cerrar la pestaña directamente.'
        );
      }, 220);
    }
  };

  // Autoguardado continuo mientras se trabaja en el laboratorio
  useEffect(() => {
    if (currentView !== 'lab') return;
    const scenarioId =
      labMode === 'mission'
        ? activeMission.id
        : labMode === 'challenge'
        ? activeChallenge.id
        : labMode === 'architect'
        ? activeArchitectChallenge.id
        : 'sandbox';
    const scenarioTitle =
      labMode === 'mission'
        ? `Misión 0${activeMission.order}: ${activeMission.title}`
        : labMode === 'challenge'
        ? activeChallenge.title
        : labMode === 'architect'
        ? activeArchitectChallenge.title
        : 'Modo Libre';

    saveAutosaveSnapshot(labMode, scenarioId, scenarioTitle, topology);
  }, [topology, currentView, labMode, activeMission, activeChallenge, activeArchitectChallenge]);

  const latestAutosaves = useMemo(() => {
    return {
      mission: loadLatestAutosaveByMode('mission'),
      free: loadLatestAutosaveByMode('free'),
      challenge: loadLatestAutosaveByMode('challenge'),
      architect: loadLatestAutosaveByMode('architect'),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentView, topology]);

  const handleChangeViewportMode = (mode: ViewportMode) => {
    setViewportMode(mode);
    saveViewportMode(mode);
  };

  const handleChangeViewportPreference = (pref: ViewportPreference) => {
    setViewportPreference(pref);
    saveViewportPreference(pref);
    const resolved = resolveViewportMode(pref);
    setViewportMode(resolved);
    saveViewportMode(resolved);
    showToast(
      pref === 'auto'
        ? 'Vista automática activada (2D en móvil · 3D en PC).'
        : `Vista predeterminada fijada en ${pref.toUpperCase()}.`
    );
  };

  const handleChangeUiLayoutMode = (mode: UiLayoutMode) => {
    setUiLayoutMode(mode);
    saveUiLayoutMode(mode);
    showToast(
      mode === 'legacy'
        ? 'Interfaz Legacy (Ribbon clásico) activada.'
        : 'Interfaz Moderna (Studio) activada.'
    );
  };

  const handleResetLabPanels = () => {
    try {
      localStorage.removeItem('netlab_floating_panels_v2');
      localStorage.removeItem('netlab_floating_panels_v1');
    } catch {
      // Ignorar
    }
    setPanelLayoutResetSignal((n) => n + 1);
    showToast('Posición y tamaño de paneles restablecidos.');
  };

  const handleSelectTheme = (themeId: string) => {
    setActiveThemeId(themeId);
    saveActiveThemeId(themeId);
    const chosen = availableThemes.find((t) => t.id === themeId);
    if (chosen) {
      showToast(`Tema aplicado: ${chosen.name}`);
    }
  };

  const enterLabWithPreferredViewport = () => {
    setHasActiveLabSession(true);
    setViewportMode(resolveViewportMode(viewportPreference));
    setCurrentView('lab');
  };

  const handleStartMission = (mission: MissionDefinition, resumeAutosave = false) => {
    setLabMode('mission');
    setActiveMission(mission);
    setActiveSaveId(undefined);

    if (resumeAutosave) {
      const snap = loadAutosaveSnapshot('mission', mission.id);
      if (snap) {
        setTopology(cloneTopology(snap.topology));
        enterLabWithPreferredViewport();
        return;
      }
    }
    setTopology(cloneTopology(mission.initialTopology));
    enterLabWithPreferredViewport();
  };

  const handleStartPluginMission = (pack: ResourcePack, mission: MissionDefinition) => {
    if (!pack.enabled) {
      setResourcePacks(enableResourcePacks([pack.id]));
      showToast(`Plugin "${pack.name}" activado para iniciar su tutorial.`);
    }
    handleStartMission({ ...mission, packId: pack.id }, false);
  };

  const activeCampaignMissions = useMemo(() => {
    if (FUNDAMENTALS_TUTORIAL_MISSIONS.some((m) => m.id === activeMission.id)) {
      return FUNDAMENTALS_TUTORIAL_MISSIONS;
    }
    if (GUIDED_MISSIONS.some((m) => m.id === activeMission.id)) {
      return GUIDED_MISSIONS;
    }
    for (const grp of pluginMissionCampaigns) {
      if (grp.missions.some((m) => m.id === activeMission.id)) {
        return grp.missions;
      }
    }
    for (const lp of levelPacks) {
      if (lp.missions.some((m) => m.id === activeMission.id)) {
        return lp.missions;
      }
    }
    if (standaloneCustomMissions.some((m) => m.id === activeMission.id)) {
      return standaloneCustomMissions;
    }
    return GUIDED_MISSIONS;
  }, [
    activeMission.id,
    pluginMissionCampaigns,
    levelPacks,
    standaloneCustomMissions,
  ]);

  const currentMissionIdx = activeCampaignMissions.findIndex(
    (m) => m.id === activeMission.id
  );
  const hasNextMission =
    currentMissionIdx >= 0 && currentMissionIdx < activeCampaignMissions.length - 1;
  const handleNextMission = () => {
    if (!hasNextMission) return;
    const next = activeCampaignMissions[currentMissionIdx + 1];
    handleStartMission(next, false);
    showToast(`Iniciando 0${next.order}: ${next.title}`);
  };

  const handleStartFreeMode = (template: FreeTemplate, resumeAutosave = false) => {
    setLabMode('free');
    setActiveFreeTemplate(template);
    setActiveSaveId(undefined);

    if (resumeAutosave) {
      const snap = loadAutosaveSnapshot('free', 'sandbox');
      if (snap) {
        setTopology(cloneTopology(snap.topology));
        enterLabWithPreferredViewport();
        return;
      }
    }
    setTopology(cloneTopology(template.build()));
    enterLabWithPreferredViewport();
  };

  const handleStartChallenge = (challenge: ChallengeDefinition, resumeAutosave = false) => {
    setLabMode('challenge');
    setActiveChallenge(challenge);
    setActiveSaveId(undefined);

    if (resumeAutosave) {
      const snap = loadAutosaveSnapshot('challenge', challenge.id);
      if (snap) {
        setTopology(cloneTopology(snap.topology));
        enterLabWithPreferredViewport();
        return;
      }
    }
    setTopology(cloneTopology(challenge.initialTopology));
    enterLabWithPreferredViewport();
  };

  const handleStartArchitect = (
    challenge: ArchitectChallengeDefinition,
    resumeAutosave = false
  ) => {
    setLabMode('architect');
    setActiveArchitectChallenge(challenge);
    setActiveSaveId(undefined);

    if (resumeAutosave) {
      const snap = loadAutosaveSnapshot('architect', challenge.id);
      if (snap) {
        setTopology(cloneTopology(snap.topology));
        enterLabWithPreferredViewport();
        return;
      }
    }
    setTopology(cloneTopology(challenge.initialTopology));
    enterLabWithPreferredViewport();
  };

  const handleResetScenario = () => {
    if (labMode === 'mission') {
      clearAutosaveSnapshot('mission', activeMission.id);
      setTopology(cloneTopology(activeMission.initialTopology));
    } else if (labMode === 'challenge') {
      clearAutosaveSnapshot('challenge', activeChallenge.id);
      setTopology(cloneTopology(activeChallenge.initialTopology));
    } else if (labMode === 'architect') {
      clearAutosaveSnapshot('architect', activeArchitectChallenge.id);
      setTopology(cloneTopology(activeArchitectChallenge.initialTopology));
    } else {
      clearAutosaveSnapshot('free', 'sandbox');
      setTopology(cloneTopology(activeFreeTemplate.build()));
    }
    showToast('Escenario reiniciado al estado inicial.');
  };

  const handleScenarioCompleted = (
    kind: 'mission' | 'challenge' | 'architect',
    id: string
  ) => {
    const next = markScenarioCompleted(kind, id);
    if (kind === 'mission') {
      setCompletedMissionIds(next);
      showToast('Misión completada con éxito.');
    } else if (kind === 'architect') {
      setCompletedArchitectIds(next);
      showToast('Proyecto de Arquitectura Real validado con éxito.');
    } else {
      setCompletedChallengeIds(next);
      showToast('Desafío superado dentro del presupuesto.');
    }
  };

  const currentSessionDeps = useMemo(() => {
    const scenarioId =
      labMode === 'mission'
        ? activeMission.id
        : labMode === 'challenge'
        ? activeChallenge.id
        : labMode === 'architect'
        ? activeArchitectChallenge.id
        : activeFreeTemplate.id;
    return collectSessionPackDependencies(topology, labMode, scenarioId, resourcePacks);
  }, [
    topology,
    labMode,
    activeMission.id,
    activeChallenge.id,
    activeArchitectChallenge.id,
    activeFreeTemplate.id,
    resourcePacks,
  ]);

  const handleConfirmSaveSession = (name: string, notes: string) => {
    const scenarioId =
      labMode === 'mission'
        ? activeMission.id
        : labMode === 'challenge'
        ? activeChallenge.id
        : labMode === 'architect'
        ? activeArchitectChallenge.id
        : activeFreeTemplate.id;
    const scenarioTitle =
      labMode === 'mission'
        ? activeMission.title
        : labMode === 'challenge'
        ? activeChallenge.title
        : labMode === 'architect'
        ? activeArchitectChallenge.title
        : activeFreeTemplate.name;

    const saved = upsertSavedSession({
      id: activeSaveId,
      name,
      mode: labMode,
      scenarioId,
      scenarioTitle,
      topology: cloneTopology(topology),
      notes,
      requiredPacks: currentSessionDeps,
    });
    setActiveSaveId(saved.id);
    setSavedSessions(loadSavedSessions());
    showToast(`Partida "${saved.name}" guardada.`);
  };

  const applySavedSession = (session: SavedGameSession, packsSnapshot: ResourcePack[]) => {
    setLabMode(session.mode);
    setActiveSaveId(session.id);

    if (session.mode === 'mission') {
      const packMissions = packsSnapshot
        .filter((p) => p.enabled)
        .flatMap((p) => p.missions || []);
      const searchPool = [...allMissions, ...packMissions];
      const found = searchPool.find((m) => m.id === session.scenarioId) || allMissions[0];
      setActiveMission(found);
    } else if (session.mode === 'challenge') {
      const packChallenges = packsSnapshot
        .filter((p) => p.enabled)
        .flatMap((p) => p.challenges || []);
      const searchPool = [...allChallenges, ...packChallenges];
      const found =
        searchPool.find((c) => c.id === session.scenarioId) || BUILTIN_CHALLENGES[0];
      setActiveChallenge(found);
    } else if (session.mode === 'architect') {
      const found =
        allArchitectChallenges.find((a) => a.id === session.scenarioId) ||
        BUILTIN_ARCHITECT_CHALLENGES[0];
      setActiveArchitectChallenge(found);
    }

    setTopology(cloneTopology(session.topology));
    enterLabWithPreferredViewport();
    showToast(`Partida "${session.name}" cargada.`);
  };

  const handleLoadSavedSession = (session: SavedGameSession) => {
    const check = evaluateSessionDependencies(session, resourcePacks);
    if (!check.ok) {
      setPendingSessionPrompt({ session, check });
      return;
    }
    applySavedSession(session, resourcePacks);
  };

  const handleEnableAndLoadSession = (packIds: string[]) => {
    if (!pendingSessionPrompt) return;
    const updatedPacks = enableResourcePacks(packIds);
    setResourcePacks(updatedPacks);
    const targetSession = pendingSessionPrompt.session;
    setPendingSessionPrompt(null);
    applySavedSession(targetSession, updatedPacks);
  };

  const handleDeleteSavedSession = (id: string) => {
    const next = deleteSavedSession(id);
    setSavedSessions(next);
    if (activeSaveId === id) setActiveSaveId(undefined);
  };

  const handleImportSessionJson = (rawJson: string): string | null => {
    try {
      const parsed = JSON.parse(rawJson) as SavedGameSession;
      if (
        !parsed ||
        !parsed.topology ||
        !Array.isArray(parsed.topology.devices) ||
        !Array.isArray(parsed.topology.links)
      ) {
        return 'El archivo JSON no contiene una estructura válida de partida NetLab Studio.';
      }
      upsertSavedSession({
        name: parsed.name || 'Partida Importada',
        mode: parsed.mode || 'free',
        scenarioId: parsed.scenarioId,
        scenarioTitle: parsed.scenarioTitle || 'Topología Importada',
        topology: parsed.topology,
        notes: parsed.notes,
        requiredPacks: parsed.requiredPacks,
      });
      setSavedSessions(loadSavedSessions());
      showToast('Partida importada correctamente.');
      return null;
    } catch {
      return 'No se pudo leer el archivo JSON. Verifica que la sintaxis sea válida.';
    }
  };

  const handleImportCustomChallenge = (challenge: ChallengeDefinition) => {
    const next = saveCustomChallenge(challenge);
    setCustomChallenges(next);
    setLabMode('challenge');
    setActiveChallenge(challenge);
    setTopology(cloneTopology(challenge.initialTopology));
    enterLabWithPreferredViewport();
    showToast(`Reto "${challenge.title}" importado y listo.`);
  };

  const handleImportCustomArchitect = (challenge: ArchitectChallengeDefinition) => {
    const next = saveCustomArchitectChallenge(challenge);
    setCustomArchitectChallenges(next);
    setLabMode('architect');
    setActiveArchitectChallenge(challenge);
    setTopology(cloneTopology(challenge.initialTopology));
    enterLabWithPreferredViewport();
    showToast(`Proyecto "${challenge.title}" importado y listo.`);
  };

  const handleImportCustomMission = (mission: MissionDefinition) => {
    const next = saveCustomMission(mission);
    setCustomMissions(next);
    const assignedOrder = allMissions.length + 1;
    const withOrder = { ...mission, order: assignedOrder };
    setLabMode('mission');
    setActiveMission(withOrder);
    setTopology(cloneTopology(withOrder.initialTopology));
    enterLabWithPreferredViewport();
    showToast(`Misión "${mission.title}" agregada.`);
  };

  const handleImportPack = (pack: ResourcePack) => {
    const next = saveCustomResourcePack(pack);
    setResourcePacks(next);
    if (pack.themes && pack.themes.length > 0) {
      const firstTheme = pack.themes[0];
      setActiveThemeId(firstTheme.id);
      saveActiveThemeId(firstTheme.id);
      showToast(`Pack "${pack.name}" instalado. Tema "${firstTheme.name}" aplicado.`);
      return;
    }
    showToast(`Complemento "${pack.name}" instalado y activado.`);
  };

  const handleImportLevelPack = (levelPack: LevelPack) => {
    const next = saveLevelPack(levelPack);
    setLevelPacks(next);
    showToast(
      `Pack de niveles "${levelPack.name}" guardado (${levelPack.missions.length} niveles).`
    );
  };

  const handleDeleteLevelPack = (packId: string) => {
    setLevelPacks(deleteLevelPack(packId));
    showToast('Pack de niveles eliminado.');
  };

  const handleChangeMissionListView = (view: 'grid' | 'map') => {
    setMissionListView(view);
    saveMissionListView(view);
  };

  const handleTogglePack = (packId: string) => {
    setResourcePacks(toggleResourcePackEnabled(packId));
  };

  const handleDeletePack = (packId: string) => {
    setResourcePacks(deleteCustomResourcePack(packId));
    showToast('Complemento eliminado.');
  };

  const defaultSaveName =
    labMode === 'mission'
      ? `Misión 0${activeMission.order} - ${activeMission.title}`
      : labMode === 'challenge'
      ? `Reto - ${activeChallenge.title}`
      : labMode === 'architect'
      ? `Arquitectura - ${activeArchitectChallenge.title}`
      : `Red Libre ${new Date().toLocaleDateString('es-ES')}`;

  return (
    <div className="h-dvh w-full flex flex-col overflow-hidden bg-noc-canvas text-slate-100">
      {currentView !== 'lab' && (
        <TopBar
          currentView={currentView}
          onNavigate={(view) => {
            if (view === 'plugin-tool') {
              setEditingPluginPack(null);
            }
            setCurrentView(view);
          }}
          primaryActionLabel={
            currentView === 'packs' || currentView === 'plugin-tool' || currentView === 'schema-ref'
              ? 'Cargar Plugin (.ZIP / JSON)'
              : currentView === 'missions'
              ? 'Subir Pack de Niveles'
              : hasActiveLabSession
              ? 'Volver al Laboratorio'
              : 'Ir a Misiones'
          }
          onPrimaryAction={() => {
            if (currentView === 'packs' || currentView === 'plugin-tool' || currentView === 'schema-ref') {
              setIsImportPackOpen(true);
            } else if (currentView === 'missions') {
              setIsImportLevelPackOpen(true);
            } else if (hasActiveLabSession) {
              setCurrentView('lab');
            } else {
              setCurrentView('missions');
            }
          }}
        />
      )}

      {currentView === 'hub' && (
        <HubView
          missions={allMissions}
          challenges={allChallenges}
          architectChallenges={allArchitectChallenges}
          completedMissionIds={completedMissionIds}
          completedChallengeIds={completedChallengeIds}
          completedArchitectIds={completedArchitectIds}
          savedSessions={savedSessions}
          resourcePacks={resourcePacks}
          latestAutosaves={latestAutosaves}
          onOpenMissionsScreen={(initialTab) => {
            setPreferredMissionCampaign(initialTab || 'vanilla');
            setCurrentView('missions');
          }}
          onStartMission={handleStartMission}
          onStartFreeMode={handleStartFreeMode}
          onStartChallenge={handleStartChallenge}
          onStartArchitect={handleStartArchitect}
          onLoadSavedSession={handleLoadSavedSession}
          onOpenImportChallenge={() => setIsImportChallengeOpen(true)}
          onOpenImportArchitect={() => setIsImportArchitectOpen(true)}
          onDeleteCustomChallenge={(id) => setCustomChallenges(deleteCustomChallenge(id))}
          onDeleteCustomArchitect={(id) =>
            setCustomArchitectChallenges(deleteCustomArchitectChallenge(id))
          }
          onOpenAllSaves={() => setCurrentView('saves')}
        />
      )}

      {currentView === 'missions' && (
        <MissionsScreenView
          vanillaMissions={GUIDED_MISSIONS}
          tutorialMissions={FUNDAMENTALS_TUTORIAL_MISSIONS}
          pluginCampaigns={pluginMissionCampaigns}
          customMissions={standaloneCustomMissions}
          levelPacks={levelPacks}
          initialCampaignKey={preferredMissionCampaign}
          completedMissionIds={completedMissionIds}
          missionListView={missionListView}
          viewportPreference={viewportPreference}
          activeTheme={activeTheme}
          onChangeMissionListView={handleChangeMissionListView}
          onStartMission={handleStartMission}
          onOpenImportMission={() => setIsImportMissionOpen(true)}
          onOpenImportLevelPack={() => setIsImportLevelPackOpen(true)}
          onDeleteCustomMission={(id) => setCustomMissions(deleteCustomMission(id))}
          onDeleteLevelPack={handleDeleteLevelPack}
          onSelectCampaign={(key) => setPreferredMissionCampaign(key)}
          onBackToHub={() => setCurrentView('hub')}
        />
      )}

      {currentView === 'saves' && (
        <SavesView
          sessions={savedSessions}
          resourcePacks={resourcePacks}
          onLoadSession={handleLoadSavedSession}
          onDeleteSession={handleDeleteSavedSession}
          onImportSessionJson={handleImportSessionJson}
          onGoHome={() => setCurrentView('hub')}
        />
      )}

      {currentView === 'packs' && (
        <PacksView
          packs={resourcePacks}
          availableThemes={availableThemes}
          activeThemeId={activeTheme.id}
          activeTab={packsTab}
          onChangeTab={setPacksTab}
          onSelectTheme={handleSelectTheme}
          onTogglePack={handleTogglePack}
          onDeletePack={handleDeletePack}
          onOpenImportPack={() => setIsImportPackOpen(true)}
          onOpenImportThemePack={() => setIsImportThemePackOpen(true)}
          onOpenImportMission={() => setIsImportMissionOpen(true)}
          onOpenImportLevelPack={() => setIsImportLevelPackOpen(true)}
          onOpenImportChallenge={() => setIsImportChallengeOpen(true)}
          onOpenPluginTool={(packToEdit) => {
            setEditingPluginPack(packToEdit || null);
            setCurrentView('plugin-tool');
          }}
          onStartPluginMission={handleStartPluginMission}
        />
      )}

      {currentView === 'plugin-tool' && (
        <PluginToolView
          initialPack={editingPluginPack}
          onInstallPack={(pack) => {
            handleImportPack(pack);
          }}
          onBackToPacks={() => setCurrentView('packs')}
          onOpenImportChallenge={() => setIsImportChallengeOpen(true)}
        />
      )}

      {currentView === 'cli-ref' && <CliReferenceView activePacks={activePacks} />}

      {currentView === 'schema-ref' && (
        <SchemaReferenceView onOpenImportModal={() => setIsImportChallengeOpen(true)} />
      )}

      {currentView === 'settings' && (
        <SettingsView
          uiLayoutMode={uiLayoutMode}
          viewportPreference={viewportPreference}
          activeTheme={activeTheme}
          availableThemes={availableThemes}
          canReturnToLab={hasActiveLabSession}
          onChangeUiLayoutMode={handleChangeUiLayoutMode}
          onChangeViewportPreference={handleChangeViewportPreference}
          onSelectTheme={handleSelectTheme}
          onResetLabPanels={handleResetLabPanels}
          onOpenShortcuts={() => setIsShortcutsModalOpen(true)}
          onOpenCliRef={() => setCurrentView('cli-ref')}
          onReturnToLab={() => setCurrentView('lab')}
        />
      )}

      {currentView === 'lab' && (
        <LabWorkspace
          mode={labMode}
          viewportMode={viewportMode}
          uiLayoutMode={uiLayoutMode}
          panelLayoutResetSignal={panelLayoutResetSignal}
          mission={labMode === 'mission' ? activeMission : undefined}
          hasNextMission={hasNextMission}
          challenge={labMode === 'challenge' ? activeChallenge : undefined}
          architectChallenge={
            labMode === 'architect' ? activeArchitectChallenge : undefined
          }
          topology={topology}
          activeProfiles={activeProfiles}
          activePacks={activePacks}
          activeTheme={activeTheme}
          availableThemes={availableThemes}
          onSelectTheme={handleSelectTheme}
          onChangeViewportMode={handleChangeViewportMode}
          onTopologyChange={setTopology}
          onScenarioCompleted={handleScenarioCompleted}
          onNextMission={handleNextMission}
          onResetScenario={handleResetScenario}
          onExitToHub={() => {
            if (labMode === 'mission') {
              if (FUNDAMENTALS_TUTORIAL_MISSIONS.some((m) => m.id === activeMission.id)) {
                setPreferredMissionCampaign('tutorials');
              } else if (activeMission.packId) {
                setPreferredMissionCampaign(`plugin:${activeMission.packId}`);
              } else {
                const ownerPack = levelPacks.find((lp) =>
                  lp.missions.some((m) => m.id === activeMission.id)
                );
                if (ownerPack) {
                  setPreferredMissionCampaign(`pack:${ownerPack.id}`);
                } else if (standaloneCustomMissions.some((m) => m.id === activeMission.id)) {
                  setPreferredMissionCampaign('custom');
                } else {
                  setPreferredMissionCampaign('vanilla');
                }
              }
              setCurrentView('missions');
              return;
            }
            setCurrentView('hub');
          }}
          onOpenSaveModal={() => setIsSaveModalOpen(true)}
          onOpenImportChallenge={() => setIsImportChallengeOpen(true)}
          onOpenImportMission={() => setIsImportMissionOpen(true)}
          onOpenImportArchitect={() => setIsImportArchitectOpen(true)}
          onOpenPluginTool={() => {
            setEditingPluginPack(null);
            setCurrentView('plugin-tool');
          }}
          onOpenSettings={() => setCurrentView('settings')}
          isShortcutsOpen={isShortcutsModalOpen}
          onOpenShortcutsModal={() => setIsShortcutsModalOpen(true)}
        />
      )}

      <SaveSessionModal
        isOpen={isSaveModalOpen}
        defaultName={defaultSaveName}
        modeLabel={
          labMode === 'mission'
            ? 'Misiones Guiadas'
            : labMode === 'challenge'
            ? 'Modo Desafío'
            : labMode === 'architect'
            ? 'Arquitectura Real'
            : 'Modo Libre'
        }
        requiredPacks={currentSessionDeps}
        onClose={() => setIsSaveModalOpen(false)}
        onConfirmSave={handleConfirmSaveSession}
      />

      <SavePackDependencyModal
        session={pendingSessionPrompt?.session || null}
        check={pendingSessionPrompt?.check || null}
        onClose={() => setPendingSessionPrompt(null)}
        onEnableAndLoad={handleEnableAndLoadSession}
        onGoToPacks={() => {
          setPendingSessionPrompt(null);
          setCurrentView('packs');
        }}
      />

      <ImportChallengeModal
        isOpen={isImportChallengeOpen}
        onClose={() => setIsImportChallengeOpen(false)}
        onImportSuccess={handleImportCustomChallenge}
      />

      <ImportArchitectModal
        isOpen={isImportArchitectOpen}
        onClose={() => setIsImportArchitectOpen(false)}
        onImportSuccess={handleImportCustomArchitect}
      />

      <ImportMissionModal
        isOpen={isImportMissionOpen}
        nextOrder={allMissions.length + 1}
        onClose={() => setIsImportMissionOpen(false)}
        onImportSuccess={handleImportCustomMission}
      />

      <ImportPackModal
        isOpen={isImportPackOpen}
        onClose={() => setIsImportPackOpen(false)}
        onImportSuccess={handleImportPack}
      />

      <ImportThemePackModal
        isOpen={isImportThemePackOpen}
        onClose={() => setIsImportThemePackOpen(false)}
        onImportSuccess={handleImportPack}
      />

      <ImportLevelPackModal
        isOpen={isImportLevelPackOpen}
        onClose={() => setIsImportLevelPackOpen(false)}
        onImportSuccess={handleImportLevelPack}
      />

      <KeyboardShortcutsModal
        isOpen={isShortcutsModalOpen}
        onClose={() => setIsShortcutsModalOpen(false)}
      />

      <ExitConfirmationModal
        kind={exitDialogKind}
        onStay={() => setExitDialogKind(null)}
        onConfirmExit={handleConfirmExitDialog}
      />

      {toastMessage && (
        <div className="fixed bottom-16 sm:bottom-5 left-3 right-3 sm:left-auto sm:right-5 z-50 px-4 py-2.5 rounded-md border border-noc-accent/50 bg-noc-surface text-xs font-medium text-slate-100 shadow-lg text-center sm:text-left">
          {toastMessage}
        </div>
      )}
    </div>
  );
}

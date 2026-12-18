/**
 * @file LabWorkspace.tsx
 * @description Espacio de trabajo principal del laboratorio: barra de herramientas con cambio entre
 * Vista 3D (Juego) y Vista 2D (Legacy), paneles colapsables para evitar saturación visual,
 * selector de perfiles de marca/SO (Complementos), paso a siguiente misión e inspector de paquetes.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Box,
  Cable,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  EyeOff,
  Globe,
  HelpCircle,
  Keyboard,
  Layers,
  LayoutGrid,
  LayoutPanelLeft,
  Monitor,
  MoreHorizontal,
  MousePointer2,
  Network,
  Palette,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Radio,
  Redo2,
  RotateCcw,
  Router,
  Save,
  Server,
  Settings,
  Share2,
  Shield,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wifi,
  Wrench,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import {
  ArchitectChallengeDefinition,
  ChallengeDefinition,
  CustomDeviceTypeDef,
  DeviceType,
  InteractiveTutorialStep,
  LabMode,
  LinkMediaType,
  LivePacketPulse,
  LiveTrafficFlow,
  MissionDefinition,
  NetworkDevice,
  NetworkTopology,
  PacketTrace,
  ResourcePack,
  ThemeDefinition,
  TutorialTargetId,
  UiLayoutMode,
  VendorProfile,
  ViewportMode,
} from '../types/network';
import { TutorialOverlay } from './TutorialOverlay';
import {
  BOM_DEVICE_COSTS,
  BOM_LINK_COSTS,
  calculateBom,
  createId,
} from '../engine/ipUtils';
import {
  calculatePhysicalBom,
  DEFAULT_PHYSICAL_PRICING,
} from '../engine/physicalArchitecture';
import { cloneTopology, createDevice } from '../engine/deviceFactory';
import { executeCliCommandWithPlugins } from '../engine/cliParser';
import {
  runHttpSimulationWithPlugins,
  runPingSimulationWithPlugins,
} from '../engine/networkEngine';
import { evaluateAssertionsWithPlugins, EvaluationSummary } from '../engine/validator';
import {
  getActiveAttributeSchemas,
  getActiveCustomDeviceTypes,
  getActivePluginScripts,
} from '../engine/pluginRegistry';
import { isEditableEventTarget } from '../engine/keyboardShortcuts';
import { CanvasTool, TopologyCanvas } from './TopologyCanvas';
import { TopologyCanvas3D } from './TopologyCanvas3D';
import { DeviceInspector } from './DeviceInspector';
import { PacketInspectorBar } from './PacketInspectorBar';
import { FloatingPanel, PanelRect } from './FloatingPanel';
import { NetPediaPanel } from './NetPediaPanel';
import { VlanTopologyPanel } from './VlanTopologyPanel';
import { AiContextHelpModal, AiPromptTab, MissionCompletionModal } from './Modals';

type RibbonTab = 'inicio' | 'topologia' | 'vista' | 'herramientas' | 'ia';

type PanelKey = 'left' | 'task' | 'right' | 'bottom' | 'netpedia' | 'vlan';
type PanelLayoutMap = Record<PanelKey, PanelRect>;

const PANEL_LAYOUT_STORAGE_KEY = 'netlab_floating_panels_v2';
const MAX_UNDO_HISTORY = 50;

function buildDefaultPanelLayout(w: number, h: number): PanelLayoutMap {
  const safeW = Math.max(800, w);
  const safeH = Math.max(520, h);
  const leftW = 276;
  const rightW = 372;
  const sideH = Math.max(320, Math.min(620, safeH - 28));
  const taskW = Math.max(270, Math.min(340, safeW - leftW - rightW - 56));
  const taskH = Math.max(280, Math.min(410, safeH - 246));
  const bottomW = Math.max(380, Math.min(680, safeW - leftW - rightW - 56));
  const bottomH = 204;
  const netpediaW = Math.max(460, Math.min(820, safeW - 80));
  const netpediaH = Math.max(380, Math.min(590, safeH - 76));
  const vlanW = Math.max(500, Math.min(860, safeW - 90));
  const vlanH = Math.max(400, Math.min(610, safeH - 76));

  return {
    left: {
      x: 12,
      y: 12,
      width: leftW,
      height: sideH,
    },
    task: {
      x: leftW + 24,
      y: 12,
      width: taskW,
      height: taskH,
    },
    right: {
      x: Math.max(12, safeW - rightW - 12),
      y: 12,
      width: rightW,
      height: sideH,
    },
    bottom: {
      x: Math.max(12, Math.round((safeW - bottomW) / 2)),
      y: Math.max(54, safeH - bottomH - 12),
      width: bottomW,
      height: bottomH,
    },
    netpedia: {
      x: Math.max(14, Math.round((safeW - netpediaW) / 2)),
      y: Math.max(44, Math.round((safeH - netpediaH) / 2)),
      width: netpediaW,
      height: netpediaH,
    },
    vlan: {
      x: Math.max(14, Math.round((safeW - vlanW) / 2)),
      y: Math.max(44, Math.round((safeH - vlanH) / 2)),
      width: vlanW,
      height: vlanH,
    },
  };
}

function loadStoredPanelLayout(w: number, h: number): PanelLayoutMap {
  const defaults = buildDefaultPanelLayout(w, h);
  try {
    const raw = localStorage.getItem(PANEL_LAYOUT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PanelLayoutMap>;
    if (parsed.left && parsed.right && parsed.bottom) {
      return {
        left: parsed.left,
        task: parsed.task || defaults.task,
        right: parsed.right,
        bottom: parsed.bottom,
        netpedia: parsed.netpedia || defaults.netpedia,
        vlan: parsed.vlan || defaults.vlan,
      };
    }
  } catch {
    // Ignorar error de almacenamiento local
  }
  return defaults;
}

interface LabWorkspaceProps {
  mode: LabMode;
  viewportMode: ViewportMode;
  uiLayoutMode?: UiLayoutMode;
  panelLayoutResetSignal?: number;
  mission?: MissionDefinition;
  hasNextMission?: boolean;
  challenge?: ChallengeDefinition;
  architectChallenge?: ArchitectChallengeDefinition;
  topology: NetworkTopology;
  activeProfiles: VendorProfile[];
  activePacks?: ResourcePack[];
  activeTheme: ThemeDefinition;
  availableThemes: ThemeDefinition[];
  onSelectTheme: (themeId: string) => void;
  onChangeViewportMode: (mode: ViewportMode) => void;
  onTopologyChange: (next: NetworkTopology) => void;
  onScenarioCompleted: (kind: 'mission' | 'challenge' | 'architect', id: string) => void;
  onNextMission?: () => void;
  onResetScenario: () => void;
  onExitToHub: () => void;
  onOpenSaveModal: () => void;
  onOpenImportChallenge: () => void;
  onOpenImportMission: () => void;
  onOpenImportArchitect?: () => void;
  onOpenPluginTool?: () => void;
  onOpenSettings?: () => void;
  isShortcutsOpen?: boolean;
  onOpenShortcutsModal?: () => void;
}

export const LabWorkspace: React.FC<LabWorkspaceProps> = ({
  mode,
  viewportMode,
  uiLayoutMode = 'studio',
  panelLayoutResetSignal = 0,
  mission,
  hasNextMission = false,
  challenge,
  architectChallenge,
  topology,
  activeProfiles,
  activePacks = [],
  activeTheme,
  availableThemes,
  onSelectTheme,
  onChangeViewportMode,
  onTopologyChange,
  onScenarioCompleted,
  onNextMission,
  onResetScenario,
  onExitToHub,
  onOpenSaveModal,
  onOpenImportChallenge,
  onOpenImportMission,
  onOpenImportArchitect,
  onOpenPluginTool,
  onOpenSettings,
  isShortcutsOpen = false,
  onOpenShortcutsModal,
}) => {
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(
    topology.devices[0]?.id || null
  );
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<CanvasTool>('select');
  const [pingSourceId, setPingSourceId] = useState<string | null>(null);
  const [ribbonTab, setRibbonTab] = useState<RibbonTab>('inicio');
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  // Visibilidad independiente: Caja de Herramientas, Tarea desacoplada, Inspector CLI y Paquetes
  const [showLeftPanel, setShowLeftPanel] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [showTaskPanel, setShowTaskPanel] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [showRightPanel, setShowRightPanel] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [showBottomBar, setShowBottomBar] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerWidth >= 1024 && uiLayoutMode === 'legacy'
      : false
  );
  const [showNetPedia, setShowNetPedia] = useState(false);
  const [showVlanView, setShowVlanView] = useState(false);
  const [isAiHelpOpen, setIsAiHelpOpen] = useState(false);
  const [aiModalInitialTab, setAiModalInitialTab] = useState<AiPromptTab>('full');
  const [focusCliSignal, setFocusCliSignal] = useState(0);

  // Historial de Deshacer / Rehacer para operaciones sobre la topología
  const [undoStack, setUndoStack] = useState<NetworkTopology[]>([]);
  const [redoStack, setRedoStack] = useState<NetworkTopology[]>([]);
  const dragSnapshotTimerRef = useRef<number | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 1360, height: 740 });
  const hasCustomLayoutRef = useRef<boolean>((() => {
    try {
      return Boolean(localStorage.getItem(PANEL_LAYOUT_STORAGE_KEY));
    } catch {
      return false;
    }
  })());
  const [panelLayout, setPanelLayout] = useState<PanelLayoutMap>(() =>
    loadStoredPanelLayout(1360, 740)
  );
  const [panelOrder, setPanelOrder] = useState<PanelKey[]>([
    'left',
    'task',
    'bottom',
    'right',
    'netpedia',
    'vlan',
  ]);

  // Perfil de marca/SO seleccionado por defecto al añadir equipo
  const [selectedProfileByType, setSelectedProfileByType] = useState<
    Partial<Record<DeviceType, string>>
  >({});

  const [traces, setTraces] = useState<PacketTrace[]>([]);
  const [activeTraceId, setActiveTraceId] = useState<string | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Estado del tráfico HTTP/HTTPS en tiempo real
  const [liveTrafficPaused, setLiveTrafficPaused] = useState(false);
  const [autoFollowLive, setAutoFollowLive] = useState(true);
  const [livePulses, setLivePulses] = useState<LivePacketPulse[]>([]);
  const topologyRef = useRef(topology);
  topologyRef.current = topology;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const autoFollowLiveRef = useRef(autoFollowLive);
  autoFollowLiveRef.current = autoFollowLive;
  const liveFlowCursorRef = useRef(0);

  const [evaluation, setEvaluation] = useState<EvaluationSummary | null>(null);
  const [showHints, setShowHints] = useState(false);
  const [showCompletionModal, setShowCompletionModal] = useState(false);

  // Estado del Tutorial Interactivo paso a paso
  const tutorialSteps = useMemo(
    () => (mode === 'mission' ? mission?.tutorialSteps || [] : []),
    [mode, mission?.tutorialSteps]
  );
  const [tutorialStepIndex, setTutorialStepIndex] = useState(0);
  const [tutorialOpen, setTutorialOpen] = useState(true);
  const [tutorialLayoutTick, setTutorialLayoutTick] = useState(0);
  const [lastCliEvent, setLastCliEvent] = useState<{
    deviceId: string;
    command: string;
    tick: number;
  } | null>(null);

  // Medir contenedor central para mantener las ventanas flotantes dentro del área visible
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setStageSize({ width: w, height: h });
        if (!hasCustomLayoutRef.current) {
          setPanelLayout(buildDefaultPanelLayout(w, h));
        }
      }
    };
    updateSize();

    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!hasCustomLayoutRef.current) return;
    try {
      localStorage.setItem(PANEL_LAYOUT_STORAGE_KEY, JSON.stringify(panelLayout));
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }, [panelLayout]);

  const bringPanelToFront = (key: PanelKey) => {
    setPanelOrder((prev) => (prev[prev.length - 1] === key ? prev : [...prev.filter((k) => k !== key), key]));
  };

  const updatePanelRect = (key: PanelKey, next: PanelRect) => {
    hasCustomLayoutRef.current = true;
    setPanelLayout((prev) => ({ ...prev, [key]: next }));
  };

  useEffect(() => {
    if (!showMoreMenu) return;
    const onOutside = (ev: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(ev.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    window.addEventListener('pointerdown', onOutside);
    return () => window.removeEventListener('pointerdown', onOutside);
  }, [showMoreMenu]);

  useEffect(() => {
    if (panelLayoutResetSignal === 0) return;
    hasCustomLayoutRef.current = false;
    setPanelLayout(buildDefaultPanelLayout(stageSize.width, stageSize.height));
  }, [panelLayoutResetSignal, stageSize.width, stageSize.height]);

  const isMobileLayout = stageSize.width > 0 && stageSize.width < 768;

  const toggleOrFocusPanel = (target: PanelKey | 'canvas') => {
    if (target === 'canvas') {
      setShowLeftPanel(false);
      setShowTaskPanel(false);
      setShowRightPanel(false);
      setShowBottomBar(false);
      setShowNetPedia(false);
      setShowVlanView(false);
      return;
    }

    const isCurrentlyOpen =
      (target === 'left' && showLeftPanel) ||
      (target === 'task' && showTaskPanel) ||
      (target === 'right' && showRightPanel) ||
      (target === 'bottom' && showBottomBar) ||
      (target === 'netpedia' && showNetPedia) ||
      (target === 'vlan' && showVlanView);

    if (isMobileLayout) {
      setShowLeftPanel(target === 'left' && !isCurrentlyOpen);
      setShowTaskPanel(target === 'task' && !isCurrentlyOpen);
      setShowRightPanel(target === 'right' && !isCurrentlyOpen);
      setShowBottomBar(target === 'bottom' && !isCurrentlyOpen);
      setShowNetPedia(target === 'netpedia' && !isCurrentlyOpen);
      setShowVlanView(target === 'vlan' && !isCurrentlyOpen);
      if (!isCurrentlyOpen) bringPanelToFront(target);
      return;
    }

    if (target === 'left') setShowLeftPanel((v) => !v);
    else if (target === 'task') setShowTaskPanel((v) => !v);
    else if (target === 'right') setShowRightPanel((v) => !v);
    else if (target === 'bottom') setShowBottomBar((v) => !v);
    else if (target === 'netpedia') setShowNetPedia((v) => !v);
    else if (target === 'vlan') setShowVlanView((v) => !v);
    if (!isCurrentlyOpen) bringPanelToFront(target);
  };

  const handleResetPanelLayout = () => {
    hasCustomLayoutRef.current = false;
    try {
      localStorage.removeItem(PANEL_LAYOUT_STORAGE_KEY);
    } catch {
      // Ignorar
    }
    setPanelLayout(buildDefaultPanelLayout(stageSize.width, stageSize.height));
    if (isMobileLayout) {
      toggleOrFocusPanel('canvas');
    } else {
      setShowLeftPanel(true);
      setShowTaskPanel(true);
      setShowRightPanel(true);
      if (uiLayoutMode === 'legacy') setShowBottomBar(true);
    }
  };

  const activeTrace = useMemo(
    () => traces.find((t) => t.id === activeTraceId) || traces[0],
    [traces, activeTraceId]
  );

  useEffect(() => {
    if (!isPlaying || !activeTrace || activeTrace.steps.length === 0) return;
    const timer = setInterval(() => {
      setActiveStepIndex((prev) => {
        if (prev >= activeTrace.steps.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 650);
    return () => clearInterval(timer);
  }, [isPlaying, activeTrace]);

  useEffect(() => {
    setEvaluation(null);
    setShowHints(false);
    setShowCompletionModal(false);
    setTraces([]);
    setActiveTraceId(null);
    setActiveStepIndex(0);
    setIsPlaying(false);
    setLivePulses([]);
    setLiveTrafficPaused(false);
    setAutoFollowLive(true);
    liveFlowCursorRef.current = 0;
    setUndoStack([]);
    setRedoStack([]);
    if (dragSnapshotTimerRef.current !== null) {
      window.clearTimeout(dragSnapshotTimerRef.current);
      dragSnapshotTimerRef.current = null;
    }
    setSelectedLinkId(null);
    const hasInteractiveTutorial =
      mode === 'mission' && Boolean(mission?.tutorialSteps && mission.tutorialSteps.length > 0);
    setSelectedDeviceId(hasInteractiveTutorial ? null : topology.devices[0]?.id || null);
    setTutorialStepIndex(0);
    setTutorialOpen(hasInteractiveTutorial);
    setLastCliEvent(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, mission?.id, challenge?.id, architectChallenge?.id]);

  // Evaluar avance automático del tutorial interactivo cuando el usuario realiza la acción esperada
  const activeTutorialStep: InteractiveTutorialStep | undefined =
    tutorialSteps[tutorialStepIndex];

  // En escritorio, abrir automáticamente el panel dueño del paso si está cerrado
  useEffect(() => {
    if (
      mode !== 'mission' ||
      !tutorialOpen ||
      !activeTutorialStep ||
      isMobileLayout
    ) {
      return;
    }
    const tid: TutorialTargetId | undefined = activeTutorialStep.targetId;
    if (!tid) return;
    if (
      tid === 'toolbox-panel' ||
      tid === 'tool-select' ||
      tid === 'tool-wire-cat6' ||
      tid === 'tool-wire-fiber' ||
      tid === 'tool-quick-ping' ||
      tid === 'add-pc' ||
      tid === 'add-switch' ||
      tid === 'add-router' ||
      tid === 'add-server' ||
      tid === 'add-wan' ||
      tid === 'add-custom-node'
    ) {
      setShowLeftPanel(true);
      bringPanelToFront('left');
    } else if (tid === 'task-panel' || tid === 'verify-button') {
      if (uiLayoutMode === 'studio') {
        setShowTaskPanel(true);
        bringPanelToFront('task');
      } else {
        setShowLeftPanel(true);
        bringPanelToFront('left');
      }
    } else if (
      tid === 'inspector-panel' ||
      tid === 'inspector-tab-cli' ||
      tid === 'inspector-tab-config' ||
      tid === 'inspector-cli-input' ||
      tid === 'inspector-ip-input'
    ) {
      if (selectedDeviceId) {
        setShowRightPanel(true);
        bringPanelToFront('right');
      }
    } else if (tid === 'packet-inspector') {
      setShowBottomBar(true);
      bringPanelToFront('bottom');
    }
  }, [mode, tutorialOpen, activeTutorialStep, isMobileLayout, uiLayoutMode, selectedDeviceId]);

  useEffect(() => {
    if (
      mode !== 'mission' ||
      !tutorialOpen ||
      !activeTutorialStep?.autoAdvanceOn ||
      tutorialStepIndex >= tutorialSteps.length - 1
    ) {
      return;
    }

    const trigger = activeTutorialStep.autoAdvanceOn;
    let satisfied = false;

    switch (trigger.type) {
      case 'min_devices': {
        const count = topology.devices.filter((d) => {
          if (trigger.customDeviceTypeId && d.customDeviceTypeId !== trigger.customDeviceTypeId) {
            return false;
          }
          if (trigger.deviceType && d.type !== trigger.deviceType) {
            return false;
          }
          return true;
        }).length;
        satisfied = count >= trigger.count;
        break;
      }
      case 'tool_active': {
        satisfied = activeTool === trigger.tool;
        break;
      }
      case 'link_exists': {
        satisfied = topology.links.length >= trigger.minLinks;
        break;
      }
      case 'device_selected': {
        const sel = topology.devices.find((d) => d.id === selectedDeviceId);
        if (sel) {
          if (trigger.deviceName) {
            satisfied = sel.name.toLowerCase() === trigger.deviceName.toLowerCase();
          } else if (trigger.deviceType) {
            satisfied = sel.type === trigger.deviceType;
          } else {
            satisfied = true;
          }
        }
        break;
      }
      case 'ip_configured': {
        const candidates = trigger.deviceName
          ? topology.devices.filter(
              (d) => d.name.toLowerCase() === trigger.deviceName?.toLowerCase()
            )
          : topology.devices;
        satisfied = candidates.some((d) =>
          d.interfaces.some((i) => Boolean(i.ip && i.ip.trim().length > 0))
        );
        break;
      }
      case 'attribute_equals': {
        const candidates = trigger.deviceName
          ? topology.devices.filter(
              (d) => d.name.toLowerCase() === trigger.deviceName?.toLowerCase()
            )
          : topology.devices;
        satisfied = candidates.some(
          (d) => d.customAttributes?.[trigger.attributeKey] === trigger.expectedValue
        );
        break;
      }
      case 'trace_recorded': {
        satisfied = trigger.requireSuccess
          ? traces.some((t) => t.success)
          : traces.length > 0;
        break;
      }
      case 'cli_executed': {
        if (lastCliEvent) {
          satisfied = trigger.commandContains
            ? lastCliEvent.command.toLowerCase().includes(trigger.commandContains.toLowerCase())
            : true;
        }
        break;
      }
      case 'panel_open': {
        satisfied =
          trigger.panel === 'left'
            ? showLeftPanel
            : trigger.panel === 'task'
            ? showTaskPanel
            : trigger.panel === 'right'
            ? showRightPanel
            : trigger.panel === 'bottom'
            ? showBottomBar
            : trigger.panel === 'vlan'
            ? showVlanView
            : showNetPedia;
        break;
      }
      case 'https_enabled': {
        const candidates = trigger.deviceName
          ? topology.devices.filter(
              (d) => d.name.toLowerCase() === trigger.deviceName?.toLowerCase()
            )
          : topology.devices.filter((d) => d.type === 'server' || d.type === 'wan');
        satisfied = candidates.some((d) => Boolean(d.services.httpsEnabled));
        break;
      }
    }

    if (!satisfied) return;
    const timer = window.setTimeout(() => {
      setTutorialStepIndex((prev) => Math.min(tutorialSteps.length - 1, prev + 1));
    }, 280);
    return () => window.clearTimeout(timer);
  }, [
    mode,
    tutorialOpen,
    activeTutorialStep,
    tutorialStepIndex,
    tutorialSteps.length,
    topology,
    activeTool,
    selectedDeviceId,
    traces,
    lastCliEvent,
    showLeftPanel,
    showTaskPanel,
    showRightPanel,
    showBottomBar,
    showVlanView,
    showNetPedia,
  ]);

  // Limpiar temporizador de arrastre al desmontar
  useEffect(() => {
    return () => {
      if (dragSnapshotTimerRef.current !== null) {
        window.clearTimeout(dragSnapshotTimerRef.current);
      }
    };
  }, []);

  const selectedDevice = useMemo(
    () => topology.devices.find((d) => d.id === selectedDeviceId) || null,
    [topology.devices, selectedDeviceId]
  );

  const selectedLink = useMemo(
    () => topology.links.find((l) => l.id === selectedLinkId) || null,
    [topology.links, selectedLinkId]
  );

  const canDeleteSelection = Boolean(
    (selectedLink && !selectedLink.locked) || (selectedDevice && !selectedDevice.locked)
  );

  const bom = useMemo(() => calculateBom(topology), [topology]);
  const physicalBom = useMemo(
    () => (topology.floorplan ? calculatePhysicalBom(topology) : null),
    [topology]
  );

  const allPanelsHidden =
    !showLeftPanel && !showTaskPanel && !showRightPanel && !showBottomBar;
  const toggleZenMode = () => {
    const nextVisible = allPanelsHidden;
    setShowLeftPanel(nextVisible);
    setShowTaskPanel(nextVisible);
    setShowRightPanel(nextVisible);
    setShowBottomBar(nextVisible);
  };

  const pushTrace = (trace: PacketTrace) => {
    setTraces((prev) => [trace, ...prev].slice(0, 20));
    setActiveTraceId(trace.id);
    setActiveStepIndex(0);
    setIsPlaying(trace.steps.length > 0);
    if (!isMobileLayout) {
      setShowBottomBar(true);
    }
  };

  /** Registra una instantánea antes de mutar la topología para habilitar Deshacer/Rehacer */
  const commitTopologyChange = (next: NetworkTopology, recordHistory = true) => {
    if (recordHistory) {
      const snapshot = cloneTopology(topology);
      setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), snapshot]);
      setRedoStack([]);
    }
    onTopologyChange(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    if (dragSnapshotTimerRef.current !== null) {
      window.clearTimeout(dragSnapshotTimerRef.current);
      dragSnapshotTimerRef.current = null;
    }
    const previous = cloneTopology(undoStack[undoStack.length - 1]);
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), cloneTopology(topology)]);
    onTopologyChange(previous);

    if (selectedDeviceId && !previous.devices.some((d) => d.id === selectedDeviceId)) {
      setSelectedDeviceId(null);
    }
    if (selectedLinkId && !previous.links.some((l) => l.id === selectedLinkId)) {
      setSelectedLinkId(null);
    }
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    if (dragSnapshotTimerRef.current !== null) {
      window.clearTimeout(dragSnapshotTimerRef.current);
      dragSnapshotTimerRef.current = null;
    }
    const next = cloneTopology(redoStack[redoStack.length - 1]);
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), cloneTopology(topology)]);
    onTopologyChange(next);

    if (selectedDeviceId && !next.devices.some((d) => d.id === selectedDeviceId)) {
      setSelectedDeviceId(null);
    }
    if (selectedLinkId && !next.links.some((l) => l.id === selectedLinkId)) {
      setSelectedLinkId(null);
    }
  };

  const customDeviceTypes = useMemo(
    () => getActiveCustomDeviceTypes(activePacks),
    [activePacks]
  );
  const attributeSchemas = useMemo(
    () => getActiveAttributeSchemas(activePacks),
    [activePacks]
  );
  const activeScripts = useMemo(
    () => getActivePluginScripts(activePacks),
    [activePacks]
  );
  const activeScriptsRef = useRef(activeScripts);
  activeScriptsRef.current = activeScripts;

  const activeLiveFlows = useMemo<LiveTrafficFlow[]>(() => {
    if (mode === 'mission' && mission?.liveTrafficFlows?.length) {
      return mission.liveTrafficFlows;
    }
    if (mode === 'challenge' && challenge?.liveTrafficFlows?.length) {
      return challenge.liveTrafficFlows;
    }
    if (mode === 'architect' && architectChallenge?.liveTrafficFlows?.length) {
      return architectChallenge.liveTrafficFlows;
    }
    return topology.liveTrafficFlows || [];
  }, [
    mode,
    mission?.liveTrafficFlows,
    challenge?.liveTrafficFlows,
    architectChallenge?.liveTrafficFlows,
    topology.liveTrafficFlows,
  ]);

  useEffect(() => {
    if (activeLiveFlows.length === 0 || liveTrafficPaused || showCompletionModal) {
      return;
    }

    let cancelled = false;

    const emitLiveTrafficTick = async () => {
      const topo = topologyRef.current;
      const flow = activeLiveFlows[liveFlowCursorRef.current % activeLiveFlows.length];
      liveFlowCursorRef.current += 1;

      const sourceDev = topo.devices.find(
        (d) => d.name.toLowerCase() === flow.fromDeviceName.toLowerCase()
      );
      if (!sourceDev) return;

      const result = await runHttpSimulationWithPlugins(
        cloneTopology(topo),
        sourceDev.id,
        flow.toTarget,
        activeScriptsRef.current,
        {
          protocol: flow.protocol,
          method: flow.method || 'GET',
          path: flow.path,
          isLiveTraffic: true,
          flowLabel: flow.label,
        }
      );
      if (cancelled) return;

      const trace = result.trace;
      setTraces((prev) => [trace, ...prev].slice(0, 35));
      if (autoFollowLiveRef.current && !isPlayingRef.current) {
        setActiveTraceId(trace.id);
        setActiveStepIndex(0);
      }

      if (trace.steps.length > 0 && typeof performance !== 'undefined') {
        const baseTime = performance.now();
        const hopDuration = 420;
        const hopStagger = 330;
        const pulses: LivePacketPulse[] = trace.steps.map((st, idx) => ({
          id: createId('pulse'),
          linkId: st.linkId,
          fromDeviceId: st.fromDeviceId,
          toDeviceId: st.toDeviceId,
          protocol:
            st.protocol === 'HTTPS'
              ? 'HTTPS'
              : st.protocol === 'HTTP'
              ? 'HTTP'
              : flow.protocol,
          status: st.status === 'DROP' ? 'DROP' : 'FORWARD',
          label: st.status === 'DROP' ? 'DROP' : flow.protocol,
          startTime: baseTime + idx * hopStagger,
          durationMs: hopDuration,
        }));

        setLivePulses((prev) => {
          const alive = prev.filter((p) => p.startTime + p.durationMs + 150 >= baseTime);
          return [...alive, ...pulses].slice(-24);
        });
      }
    };

    const initialDelay = window.setTimeout(() => {
      void emitLiveTrafficTick();
    }, 450);
    const interval = window.setInterval(() => {
      void emitLiveTrafficTick();
    }, 1850);
    return () => {
      cancelled = true;
      window.clearTimeout(initialDelay);
      window.clearInterval(interval);
    };
  }, [activeLiveFlows, liveTrafficPaused, showCompletionModal]);

  const handleAddDevice = (type: DeviceType) => {
    const offset = (topology.devices.length % 5) * 32;
    const chosenProfId = selectedProfileByType[type];
    const profile = chosenProfId
      ? activeProfiles.find((p) => p.id === chosenProfId)
      : undefined;

    const newDev = createDevice(
      type,
      200 + offset,
      140 + offset,
      topology.devices,
      undefined,
      profile
    );
    commitTopologyChange({
      ...topology,
      devices: [...topology.devices, newDev],
    });
    setSelectedLinkId(null);
    setSelectedDeviceId(newDev.id);
    setActiveTool('select');
    if (isMobileLayout) setShowLeftPanel(false);
  };

  const handleAddCustomDevice = (customType: CustomDeviceTypeDef) => {
    const offset = (topology.devices.length % 5) * 32;
    const newDev = createDevice(
      customType.baseType,
      200 + offset,
      140 + offset,
      topology.devices,
      undefined,
      undefined,
      customType
    );
    commitTopologyChange({
      ...topology,
      devices: [...topology.devices, newDev],
    });
    setSelectedLinkId(null);
    setSelectedDeviceId(newDev.id);
    setActiveTool('select');
    if (isMobileLayout) setShowLeftPanel(false);
  };

  const handleMoveDevice = (id: string, x: number, y: number) => {
    const target = topology.devices.find((d) => d.id === id);
    if (!target || target.positionLocked) return;

    // Agrupar el arrastre continuo en un único paso de historial al iniciar el gesto
    if (dragSnapshotTimerRef.current === null) {
      const snapshot = cloneTopology(topology);
      setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), snapshot]);
      setRedoStack([]);
    } else {
      window.clearTimeout(dragSnapshotTimerRef.current);
    }
    dragSnapshotTimerRef.current = window.setTimeout(() => {
      dragSnapshotTimerRef.current = null;
    }, 350);

    onTopologyChange({
      ...topology,
      devices: topology.devices.map((d) => (d.id === id ? { ...d, x, y } : d)),
    });
  };

  const handleCreateLink = (
    fromDeviceId: string,
    fromInterface: string,
    toDeviceId: string,
    toInterface: string,
    media: LinkMediaType
  ) => {
    const newLinkId = createId('lnk');
    commitTopologyChange({
      ...topology,
      links: [
        ...topology.links,
        {
          id: newLinkId,
          fromDeviceId,
          fromInterface,
          toDeviceId,
          toInterface,
          media,
        },
      ],
    });
    setSelectedDeviceId(null);
    setSelectedLinkId(newLinkId);
  };

  const handleChangeLinkInterfaces = (
    linkId: string,
    side: 'from' | 'to',
    nextInterface: string
  ) => {
    commitTopologyChange({
      ...topology,
      links: topology.links.map((l) =>
        l.id === linkId
          ? side === 'from'
            ? { ...l, fromInterface: nextInterface }
            : { ...l, toInterface: nextInterface }
          : l
      ),
    });
  };

  const handleAddAccessPoint = () => {
    const offset = (topology.devices.length % 5) * 32;
    const apCount = topology.devices.filter((d) => d.physicalRole === 'ap').length + 1;
    const newAp = createDevice(
      'pc',
      220 + offset,
      150 + offset,
      topology.devices,
      `AP-${apCount}`
    );
    newAp.physicalRole = 'ap';
    commitTopologyChange({
      ...topology,
      devices: [...topology.devices, newAp],
    });
    setSelectedLinkId(null);
    setSelectedDeviceId(newAp.id);
    setActiveTool('select');
    if (isMobileLayout) setShowLeftPanel(false);
  };

  const handleUpdateLinkWaypoints = (
    linkId: string,
    waypoints: Array<{ x: number; y: number }>
  ) => {
    onTopologyChange({
      ...topology,
      links: topology.links.map((l) => (l.id === linkId ? { ...l, waypoints } : l)),
    });
  };

  const handleToggleLinkMedia = (linkId: string) => {
    commitTopologyChange({
      ...topology,
      links: topology.links.map((l) =>
        l.id === linkId ? { ...l, media: l.media === 'cat6' ? 'fiber' : 'cat6' } : l
      ),
    });
  };

  const handleDeleteLink = (linkId: string) => {
    const target = topology.links.find((l) => l.id === linkId);
    if (!target || target.locked) return;
    commitTopologyChange({
      ...topology,
      links: topology.links.filter((l) => l.id !== linkId),
    });
    setSelectedLinkId(null);
  };

  const handleDeleteDevice = (deviceId: string) => {
    const target = topology.devices.find((d) => d.id === deviceId);
    if (!target || target.locked) return;
    commitTopologyChange({
      ...topology,
      devices: topology.devices.filter((d) => d.id !== deviceId),
      links: topology.links.filter(
        (l) => l.fromDeviceId !== deviceId && l.toDeviceId !== deviceId
      ),
    });
    if (selectedDeviceId === deviceId) setSelectedDeviceId(null);
  };

  const handleDeleteSelected = () => {
    if (selectedLinkId) {
      handleDeleteLink(selectedLinkId);
      return;
    }
    if (selectedDeviceId) {
      handleDeleteDevice(selectedDeviceId);
    }
  };

  const handleUpdateDevice = (updated: NetworkDevice) => {
    commitTopologyChange({
      ...topology,
      devices: topology.devices.map((d) => (d.id === updated.id ? updated : d)),
    });
  };

  const handleExecuteCli = async (deviceId: string, command: string) => {
    const res = await executeCliCommandWithPlugins(
      topology,
      deviceId,
      command,
      activeProfiles,
      activeScripts
    );
    commitTopologyChange(res.updatedTopology);
    setLastCliEvent({ deviceId, command: command.trim(), tick: Date.now() });
    if (res.trace) {
      pushTrace(res.trace);
    }
  };

  const handleDuplicateSelectedDevice = () => {
    if (!selectedDevice) return;
    const copy = JSON.parse(JSON.stringify(selectedDevice)) as NetworkDevice;
    const baseName = selectedDevice.name.replace(/-\d+$/, '');
    let suffix = 2;
    while (topology.devices.some((d) => d.name === `${baseName}-${suffix}`)) {
      suffix += 1;
    }

    copy.id = createId('dev');
    copy.name = `${baseName}-${suffix}`;
    copy.x = Math.round(selectedDevice.x + 40);
    copy.y = Math.round(selectedDevice.y + 40);
    copy.locked = false;
    copy.positionLocked = false;
    copy.macTable = [];
    copy.arpTable = [];
    copy.natTranslations = [];
    copy.commandLog = [];
    copy.cliHistory = [
      {
        id: createId('cli'),
        kind: 'info',
        text: `Equipo duplicado desde ${selectedDevice.name}.`,
      },
    ];
    if (copy.services.dhcp) {
      copy.services.dhcp.leases = {};
    }
    copy.interfaces = copy.interfaces.map((iface) => ({
      ...iface,
      id: createId('if'),
      mac: `02:${Math.floor(10 + Math.random() * 89)}:${Math.floor(10 + Math.random() * 89)}:${Math.floor(10 + Math.random() * 89)}:${Math.floor(10 + Math.random() * 89)}:${Math.floor(10 + Math.random() * 89)}`,
      subinterfaces: iface.subinterfaces.map((sub) => ({
        ...sub,
        id: createId('sub'),
      })),
    }));

    commitTopologyChange({
      ...topology,
      devices: [...topology.devices, copy],
    });
    setSelectedLinkId(null);
    setSelectedDeviceId(copy.id);
    setActiveTool('select');
  };

  const handleFocusCliInput = () => {
    const targetId = selectedDeviceId || topology.devices[0]?.id || null;
    if (!targetId) return;
    if (!selectedDeviceId) {
      setSelectedDeviceId(targetId);
    }
    setSelectedLinkId(null);
    setShowRightPanel(true);
    bringPanelToFront('right');
    setFocusCliSignal((s) => s + 1);
  };

  const handleRunEvaluation = async () => {
    const assertions =
      mode === 'mission'
        ? mission?.assertions
        : mode === 'challenge'
        ? challenge?.assertions
        : mode === 'architect'
        ? architectChallenge?.assertions
        : undefined;
    if (!assertions) return;

    const result = await evaluateAssertionsWithPlugins(topology, assertions, activeScripts);
    setEvaluation(result);
    onTopologyChange(result.updatedTopology);

    if (result.traces.length > 0) {
      pushTrace(result.traces[result.traces.length - 1]);
    }

    if (result.allPassed) {
      if (mode === 'mission' && mission) {
        onScenarioCompleted('mission', mission.id);
        setShowCompletionModal(true);
      } else if (mode === 'challenge' && challenge) {
        onScenarioCompleted('challenge', challenge.id);
      } else if (mode === 'architect' && architectChallenge) {
        onScenarioCompleted('architect', architectChallenge.id);
      }
    }
  };

  // Mantener referencias frescas para atajos de teclado globales del laboratorio
  const shortcutActionsRef = useRef({
    handleUndo,
    handleRedo,
    handleDeleteSelected,
    handleDuplicateSelectedDevice,
    handleMoveDevice,
    handleRunEvaluation,
    handleResetPanelLayout,
    handleFocusCliInput,
    toggleZenMode,
    bringPanelToFront,
    onChangeViewportMode,
    onOpenSaveModal,
    setActiveTool,
    setPingSourceId,
    setRibbonTab,
    setShowLeftPanel,
    setShowTaskPanel,
    setShowRightPanel,
    setShowBottomBar,
    setShowNetPedia,
    setShowVlanView,
    setSelectedDeviceId,
    setSelectedLinkId,
    setAiModalInitialTab,
    setIsAiHelpOpen,
    setIsPlaying,
    setActiveStepIndex,
    activeTool,
    pingSourceId,
    showNetPedia,
    showVlanView,
    selectedDevice,
    activeTrace,
    mode,
  });
  shortcutActionsRef.current = {
    handleUndo,
    handleRedo,
    handleDeleteSelected,
    handleDuplicateSelectedDevice,
    handleMoveDevice,
    handleRunEvaluation,
    handleResetPanelLayout,
    handleFocusCliInput,
    toggleZenMode,
    bringPanelToFront,
    onChangeViewportMode,
    onOpenSaveModal,
    setActiveTool,
    setPingSourceId,
    setRibbonTab,
    setShowLeftPanel,
    setShowTaskPanel,
    setShowRightPanel,
    setShowBottomBar,
    setShowNetPedia,
    setShowVlanView,
    setSelectedDeviceId,
    setSelectedLinkId,
    setAiModalInitialTab,
    setIsAiHelpOpen,
    setIsPlaying,
    setActiveStepIndex,
    activeTool,
    pingSourceId,
    showNetPedia,
    showVlanView,
    selectedDevice,
    activeTrace,
    mode,
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isShortcutsOpen) return;

      if (e.key === 'Escape') {
        if (showCompletionModal) {
          e.preventDefault();
          setShowCompletionModal(false);
          return;
        }
        if (isAiHelpOpen) {
          e.preventDefault();
          setIsAiHelpOpen(false);
          return;
        }
      }

      if (isAiHelpOpen || showCompletionModal) return;
      if (isEditableEventTarget(e.target)) return;

      const actions = shortcutActionsRef.current;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (actions.activeTool !== 'select' || actions.pingSourceId !== null) {
          actions.setActiveTool('select');
          actions.setPingSourceId(null);
        } else if (actions.showVlanView) {
          actions.setShowVlanView(false);
        } else if (actions.showNetPedia) {
          actions.setShowNetPedia(false);
        } else {
          actions.setSelectedDeviceId(null);
          actions.setSelectedLinkId(null);
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        actions.handleDeleteSelected();
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod) {
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          actions.handleUndo();
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          actions.handleRedo();
        } else if (key === 'd') {
          e.preventDefault();
          actions.handleDuplicateSelectedDevice();
        } else if (key === 's') {
          e.preventDefault();
          actions.onOpenSaveModal();
        } else if (key === 'e') {
          e.preventDefault();
          actions.setAiModalInitialTab('topology');
          actions.setIsAiHelpOpen(true);
        } else if (
          e.key === 'Enter' &&
          (actions.mode === 'mission' ||
            actions.mode === 'challenge' ||
            actions.mode === 'architect')
        ) {
          e.preventDefault();
          actions.handleRunEvaluation();
        }
        return;
      }

      if (e.altKey) {
        const tabByNum: Record<string, RibbonTab> = {
          '1': 'inicio',
          '2': 'topologia',
          '3': 'vista',
          '4': 'herramientas',
          '5': 'ia',
        };
        if (tabByNum[e.key]) {
          e.preventDefault();
          actions.setRibbonTab(tabByNum[e.key]);
        }
        return;
      }

      // Movimiento fino/rápido de equipo seleccionado con flechas
      if (
        actions.selectedDevice &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 48 : 16;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        actions.handleMoveDevice(
          actions.selectedDevice.id,
          Math.max(12, Math.round(actions.selectedDevice.x + dx)),
          Math.max(12, Math.round(actions.selectedDevice.y + dy))
        );
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        actions.handleFocusCliInput();
        return;
      }

      if (e.code === 'Space') {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) {
          return;
        }
        if (actions.activeTrace && actions.activeTrace.steps.length > 0) {
          e.preventDefault();
          actions.setIsPlaying((prev) => !prev);
        }
        return;
      }

      if (e.key === '[' && actions.activeTrace && actions.activeTrace.steps.length > 0) {
        e.preventDefault();
        actions.setIsPlaying(false);
        actions.setActiveStepIndex((prev) => Math.max(0, prev - 1));
        return;
      }

      if (e.key === ']' && actions.activeTrace && actions.activeTrace.steps.length > 0) {
        e.preventDefault();
        actions.setIsPlaying(false);
        const maxIdx = actions.activeTrace.steps.length - 1;
        actions.setActiveStepIndex((prev) => Math.min(maxIdx, prev + 1));
        return;
      }

      switch (key) {
        case 'v':
          e.preventDefault();
          actions.setActiveTool('select');
          actions.setPingSourceId(null);
          break;
        case 'c':
          e.preventDefault();
          actions.setActiveTool('wire-cat6');
          actions.setPingSourceId(null);
          break;
        case 'f':
          e.preventDefault();
          actions.setActiveTool('wire-fiber');
          actions.setPingSourceId(null);
          break;
        case 'p':
          e.preventDefault();
          actions.setActiveTool('quick-ping');
          actions.setPingSourceId(null);
          break;
        case '1':
          e.preventDefault();
          actions.onChangeViewportMode('3d');
          break;
        case '2':
          e.preventDefault();
          actions.onChangeViewportMode('2d');
          break;
        case 'l':
          e.preventDefault();
          actions.setShowVlanView((prev) => {
            const next = !prev;
            if (next) actions.bringPanelToFront('vlan');
            return next;
          });
          break;
        case 'n':
          e.preventDefault();
          actions.setShowNetPedia((prev) => {
            const next = !prev;
            if (next) actions.bringPanelToFront('netpedia');
            return next;
          });
          break;
        case 'e':
          e.preventDefault();
          actions.setShowLeftPanel((prev) => {
            const next = !prev;
            if (next) actions.bringPanelToFront('left');
            return next;
          });
          break;
        case 'm':
          e.preventDefault();
          actions.setShowTaskPanel((prev) => {
            const next = !prev;
            if (next) actions.bringPanelToFront('task');
            return next;
          });
          break;
        case 't':
          e.preventDefault();
          actions.setShowRightPanel((prev) => {
            const next = !prev;
            if (next) actions.bringPanelToFront('right');
            return next;
          });
          break;
        case 'i':
          e.preventDefault();
          actions.setShowBottomBar((prev) => {
            const next = !prev;
            if (next) actions.bringPanelToFront('bottom');
            return next;
          });
          break;
        case 'z':
          e.preventDefault();
          actions.toggleZenMode();
          break;
        case 'r':
          e.preventDefault();
          actions.handleResetPanelLayout();
          break;
        case 'h':
          e.preventDefault();
          actions.setAiModalInitialTab('full');
          actions.setIsAiHelpOpen(true);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAiHelpOpen, showCompletionModal, isShortcutsOpen]);

  const handleQuickPingStep = async (deviceId: string) => {
    if (!pingSourceId) {
      setPingSourceId(deviceId);
      return;
    }
    if (pingSourceId === deviceId) {
      setPingSourceId(null);
      return;
    }
    const targetDev = topology.devices.find((d) => d.id === deviceId);
    const targetIp =
      targetDev?.interfaces.find((i) => i.ip)?.ip ||
      targetDev?.interfaces.flatMap((i) => i.subinterfaces).find((s) => s.ip)?.ip;

    if (targetIp) {
      const res = await runPingSimulationWithPlugins(
        topology,
        pingSourceId,
        targetIp,
        activeScripts
      );
      onTopologyChange(res.updatedTopology);
      pushTrace(res.trace);
    } else {
      const srcDev = topology.devices.find((d) => d.id === pingSourceId);
      pushTrace({
        id: createId('tr'),
        title: `Ping ${srcDev?.name || ''} -> ${targetDev?.name || ''}`,
        protocol: 'ICMP',
        sourceDeviceId: pingSourceId,
        targetLabel: targetDev?.name || '',
        success: false,
        summary: `${targetDev?.name || 'Destino'} no tiene una dirección IPv4 asignada.`,
        steps: [],
        createdAt: Date.now(),
      });
    }
    setPingSourceId(null);
    setActiveTool('select');
  };

  const handleExportTopology = () => {
    const blob = new Blob([JSON.stringify(topology, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `netlab-topologia-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const paletteItems: Array<{ type: DeviceType; label: string; icon: React.ReactNode }> = [
    { type: 'pc', label: 'PC / Estación', icon: <Monitor className="w-4 h-4 text-sky-400" /> },
    { type: 'switch', label: 'Switch L2', icon: <Network className="w-4 h-4 text-emerald-400" /> },
    { type: 'router', label: 'Router L3', icon: <Router className="w-4 h-4 text-amber-400" /> },
    { type: 'server', label: 'Servidor', icon: <Server className="w-4 h-4 text-indigo-400" /> },
    { type: 'wan', label: 'Red WAN', icon: <Globe className="w-4 h-4 text-cyan-400" /> },
  ];

  const activeStep =
    activeTrace && activeTrace.steps[activeStepIndex] ? activeTrace.steps[activeStepIndex] : null;

  const budgetOver = Boolean(
    (challenge && bom.totalCost > challenge.maxBudget) ||
      (architectChallenge && physicalBom && physicalBom.totalCost > architectChallenge.maxBudget)
  );

  const pricing = topology.floorplan?.pricing || DEFAULT_PHYSICAL_PRICING;

  const scenarioLabel =
    mode === 'mission' && mission
      ? `Misión 0${mission.order}: ${mission.title}`
      : mode === 'challenge' && challenge
      ? `Desafío: ${challenge.title}`
      : mode === 'architect' && architectChallenge
      ? `Arquitectura: ${architectChallenge.title}`
      : 'Modo Libre';

  const taskPanelTitle =
    mode === 'mission' && mission
      ? `Tarea · Misión 0${mission.order}`
      : mode === 'challenge' && challenge
      ? 'Tarea · Desafío BOM'
      : mode === 'architect' && architectChallenge
      ? 'Tarea · Arquitectura Real'
      : 'Resumen de Topología';

  const renderToolboxContent = (includeWiringTools: boolean) => (
    <div className="p-2.5 sm:p-3.5 space-y-2.5 sm:space-y-4">
      {includeWiringTools && (
        <div className="space-y-1.5 sm:space-y-2 pb-2.5 sm:pb-3.5 border-b border-noc-border">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-200">
              Herramientas y Cableado
            </span>
            {activeTool !== 'select' && (
              <button
                type="button"
                onClick={() => {
                  setActiveTool('select');
                  setPingSourceId(null);
                }}
                className="text-[11px] font-medium text-noc-accent hover:text-noc-accent-hover cursor-pointer"
              >
                Soltar
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-tour="tool-select"
              title="Seleccionar / Mover equipos (V)"
              onClick={() => {
                setActiveTool('select');
                setPingSourceId(null);
                if (isMobileLayout) setShowLeftPanel(false);
              }}
              className={`min-h-[34px] sm:min-h-[42px] px-2 sm:px-2.5 py-1 sm:py-2 rounded-md border text-left transition-colors cursor-pointer flex flex-col justify-between gap-0.5 ${
                activeTool === 'select'
                  ? 'border-noc-accent bg-noc-accent text-noc-accent-text font-semibold'
                  : 'border-noc-border bg-noc-canvas text-slate-200 hover:border-slate-500'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs">
                <MousePointer2 className="w-3.5 h-3.5 shrink-0" />
                Seleccionar
              </span>
              <span
                className={`hidden sm:inline font-mono text-[10px] ${
                  activeTool === 'select' ? 'opacity-80' : 'text-slate-500'
                }`}
              >
                Atajo: V
              </span>
            </button>

            <button
              type="button"
              data-tour="tool-wire-cat6"
              title="Cable Ethernet Cat6 (C)"
              onClick={() => {
                setActiveTool('wire-cat6');
                setPingSourceId(null);
                if (isMobileLayout) setShowLeftPanel(false);
              }}
              className={`min-h-[34px] sm:min-h-[42px] px-2 sm:px-2.5 py-1 sm:py-2 rounded-md border text-left transition-colors cursor-pointer flex flex-col justify-between gap-0.5 ${
                activeTool === 'wire-cat6'
                  ? 'border-noc-accent bg-noc-accent text-noc-accent-text font-semibold'
                  : 'border-noc-border bg-noc-canvas text-slate-200 hover:border-slate-500'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs">
                <Cable className="w-3.5 h-3.5 shrink-0" />
                Cable Cat6
              </span>
              <span
                className={`hidden sm:inline font-mono text-[10px] tabular-nums ${
                  activeTool === 'wire-cat6' ? 'opacity-85' : 'text-amber-400'
                }`}
              >
                {mode === 'challenge'
                  ? `$${BOM_LINK_COSTS.cat6} · C`
                  : mode === 'architect'
                  ? `$${pricing.cat6PerMeter}/m · C`
                  : 'Atajo: C'}
              </span>
            </button>

            <button
              type="button"
              data-tour="tool-wire-fiber"
              title="Enlace de Fibra Óptica (F)"
              onClick={() => {
                setActiveTool('wire-fiber');
                setPingSourceId(null);
                if (isMobileLayout) setShowLeftPanel(false);
              }}
              className={`min-h-[34px] sm:min-h-[42px] px-2 sm:px-2.5 py-1 sm:py-2 rounded-md border text-left transition-colors cursor-pointer flex flex-col justify-between gap-0.5 ${
                activeTool === 'wire-fiber'
                  ? 'border-amber-400 bg-amber-400 text-slate-950 font-semibold'
                  : 'border-noc-border bg-noc-canvas text-slate-200 hover:border-slate-500'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs">
                <Cable className="w-3.5 h-3.5 shrink-0" />
                Cable Fibra
              </span>
              <span
                className={`hidden sm:inline font-mono text-[10px] tabular-nums ${
                  activeTool === 'wire-fiber' ? 'opacity-85' : 'text-amber-400'
                }`}
              >
                {mode === 'challenge'
                  ? `$${BOM_LINK_COSTS.fiber} · F`
                  : mode === 'architect'
                  ? `$${pricing.fiberPerMeter}/m · F`
                  : 'Atajo: F'}
              </span>
            </button>

            <button
              type="button"
              data-tour="tool-quick-ping"
              title="Ping Rápido punto a punto (P)"
              onClick={() => {
                setActiveTool('quick-ping');
                setPingSourceId(null);
                if (isMobileLayout) setShowLeftPanel(false);
              }}
              className={`min-h-[34px] sm:min-h-[42px] px-2 sm:px-2.5 py-1 sm:py-2 rounded-md border text-left transition-colors cursor-pointer flex flex-col justify-between gap-0.5 ${
                activeTool === 'quick-ping'
                  ? 'border-emerald-400 bg-emerald-400 text-slate-950 font-semibold'
                  : 'border-noc-border bg-noc-canvas text-slate-200 hover:border-slate-500'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs">
                <Activity className="w-3.5 h-3.5 shrink-0" />
                Ping Rápido
              </span>
              <span
                className={`hidden sm:inline font-mono text-[10px] ${
                  activeTool === 'quick-ping' ? 'opacity-85' : 'text-slate-500'
                }`}
              >
                Atajo: P
              </span>
            </button>
          </div>

          {(activeTool === 'wire-cat6' || activeTool === 'wire-fiber') && (
            <p className="text-[11px] text-slate-400 leading-snug">
              Arrastra de equipo a equipo en el lienzo para cablear rápido, o haz clic para elegir puerto.
            </p>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="text-[11px] sm:text-xs font-semibold text-slate-200">
          Equipos Colocables
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-1 gap-1.5 sm:gap-2">
          {paletteItems.map((item) => {
            const vendorOptions = activeProfiles.filter(
              (p) => p.deviceType === item.type
            );
            return (
              <div
                key={item.type}
                className="rounded-md border border-noc-border bg-noc-canvas p-1.5 sm:p-2 space-y-1 sm:space-y-1.5 min-w-0"
              >
                <button
                  type="button"
                  data-tour={`add-${item.type}`}
                  onClick={() => handleAddDevice(item.type)}
                  className="w-full min-h-[28px] sm:min-h-[32px] flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-200 hover:text-noc-accent transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 sm:gap-2 font-medium truncate">
                    {item.icon}
                    <span className="truncate">+ {item.label}</span>
                  </span>
                  {(mode === 'challenge' || mode === 'architect') && (
                    <span className="font-mono text-[10px] sm:text-[11px] text-amber-400 tabular-nums shrink-0">
                      ${BOM_DEVICE_COSTS[item.type]}
                    </span>
                  )}
                </button>

                {vendorOptions.length > 0 && (
                  <select
                    value={selectedProfileByType[item.type] || ''}
                    onChange={(e) =>
                      setSelectedProfileByType((prev) => ({
                        ...prev,
                        [item.type]: e.target.value,
                      }))
                    }
                    className="w-full px-1.5 sm:px-2 py-1 text-[10px] font-mono bg-noc-surface border border-noc-border rounded text-slate-300 focus:outline-none truncate"
                  >
                    <option value="">Modelo estándar (Vanilla)</option>
                    {vendorOptions.map((vp) => (
                      <option key={vp.id} value={vp.id}>
                        {vp.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}

          {mode === 'architect' && (
            <div className="col-span-2 sm:col-span-1 rounded-md border border-noc-border bg-noc-canvas p-1.5 sm:p-2">
              <button
                type="button"
                onClick={handleAddAccessPoint}
                className="w-full min-h-[28px] sm:min-h-[32px] flex items-center justify-between text-[11px] sm:text-xs text-slate-200 hover:text-teal-300 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 sm:gap-2 font-medium">
                  <Wifi className="w-4 h-4 text-teal-400" />
                  + Punto de Acceso (AP)
                </span>
                <span className="font-mono text-[11px] text-teal-400 tabular-nums">
                  ${pricing.apHardwareCost + pricing.apInstallCost}
                </span>
              </button>
            </div>
          )}
        </div>

        {customDeviceTypes.length > 0 && (
          <div className="pt-1.5 sm:pt-2 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-400">
              Nodos Extendidos (Plugins)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-1 gap-1.5">
              {customDeviceTypes.map((dt) => (
                <button
                  key={dt.id}
                  type="button"
                  data-tour="add-custom-node"
                  data-tour-custom={dt.id}
                  onClick={() => handleAddCustomDevice(dt)}
                  className="w-full min-h-[32px] sm:min-h-[36px] rounded-md border border-noc-border bg-noc-canvas hover:border-noc-accent p-1.5 sm:p-2 flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-200 hover:text-noc-accent transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 font-medium truncate">
                    <Shield
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: dt.accentColor }}
                    />
                    <span className="truncate">+ {dt.name}</span>
                  </span>
                  <span className="hidden sm:inline font-mono text-[10px] text-slate-500 shrink-0">
                    {dt.baseType.toUpperCase()}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const renderLiveTrafficCard = () => {
    if (activeLiveFlows.length === 0) return null;
    return (
      <div className="p-2.5 rounded-md border border-sky-500/35 bg-sky-950/20 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-200 min-w-0">
            <Radio
              className={`w-3.5 h-3.5 shrink-0 ${
                liveTrafficPaused ? 'text-slate-400' : 'text-emerald-400 animate-pulse'
              }`}
            />
            <span className="truncate">Tráfico Web en Vivo</span>
          </div>
          <button
            type="button"
            onClick={() => setLiveTrafficPaused((p) => !p)}
            className={`px-2 py-0.5 rounded text-[10px] font-medium border inline-flex items-center gap-1 cursor-pointer shrink-0 ${
              liveTrafficPaused
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
            }`}
          >
            {liveTrafficPaused ? <Play className="w-2.5 h-2.5" /> : <Pause className="w-2.5 h-2.5" />}
            {liveTrafficPaused ? 'Reanudar' : 'Pausar'}
          </button>
        </div>

        <div className="space-y-1">
          {activeLiveFlows.map((flow) => (
            <div
              key={flow.id}
              className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-noc-canvas/80 border border-noc-border/70 text-[10px] font-mono"
            >
              <span className="text-slate-300 truncate">{flow.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded shrink-0 border ${
                  flow.protocol === 'HTTPS'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                }`}
              >
                {flow.protocol} :{flow.protocol === 'HTTPS' ? '443' : '80'}
              </span>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            if (isMobileLayout) {
              setShowLeftPanel(false);
              setShowTaskPanel(false);
              setShowRightPanel(false);
              setShowNetPedia(false);
              setShowVlanView(false);
            }
            setShowBottomBar(true);
            bringPanelToFront('bottom');
          }}
          className="w-full py-1.5 px-2.5 text-[11px] font-medium rounded bg-noc-elevated hover:bg-noc-border text-sky-200 border border-sky-500/30 inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Activity className="w-3.5 h-3.5 text-sky-400" />
          Ver Paquetes en Vivo ({traces.length})
        </button>
      </div>
    );
  };

  const renderTaskContent = () => (
    <>
      {/* Guía de Misión */}
      {mode === 'mission' && mission && (
        <div className="p-4 space-y-4">
          <div className="space-y-1">
            <div className="font-mono text-[11px] text-noc-accent">
              Misión 0{mission.order} · {mission.level}
            </div>
            <h3 className="font-display text-sm font-semibold text-slate-100">
              {mission.concept}
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">{mission.summary}</p>
          </div>

          {renderLiveTrafficCard()}

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-200">Pasos sugeridos</div>
            <ol className="list-decimal pl-4 space-y-1.5 text-xs text-slate-300 leading-relaxed">
              {mission.stepsGuide.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowHints(!showHints)}
              className="text-xs font-medium text-noc-accent hover:text-noc-accent-hover inline-flex items-center gap-1 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              {showHints ? 'Ocultar pistas' : 'Mostrar pistas técnicas'}
            </button>
            {showHints && (
              <ul className="space-y-1.5 text-[11px] text-slate-300 bg-noc-canvas border border-noc-border rounded p-2.5">
                {mission.hints.map((h, i) => (
                  <li key={i}>· {h}</li>
                ))}
              </ul>
            )}
          </div>

          {tutorialSteps.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTutorialStepIndex(0);
                setTutorialOpen(true);
              }}
              className="w-full min-h-[36px] py-1.5 px-3 text-xs font-semibold bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 border border-amber-400/40 rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {tutorialOpen ? 'Reiniciar Guía Interactiva' : 'Abrir Guía Interactiva'}
            </button>
          )}

          <button
            type="button"
            data-tour="verify-button"
            onClick={handleRunEvaluation}
            className="w-full min-h-[40px] py-2 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Verificar Objetivos de Misión
          </button>
        </div>
      )}

      {/* Panel de Desafío con Presupuesto BOM */}
      {mode === 'challenge' && challenge && (
        <div className="p-4 space-y-4">
          <div className="space-y-1.5">
            <div className="font-mono text-[11px] text-amber-400">
              {challenge.difficulty} · {challenge.category}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {challenge.description}
            </p>
          </div>

          <div className="p-3 rounded-md border border-noc-border bg-noc-canvas space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Costo Materiales (BOM)</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  budgetOver ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                ${bom.totalCost} / ${challenge.maxBudget}
              </span>
            </div>
            <div className="h-1.5 w-full bg-noc-elevated rounded overflow-hidden">
              <div
                style={{
                  width: `${Math.min(100, (bom.totalCost / challenge.maxBudget) * 100)}%`,
                }}
                className={`h-full transition-all ${
                  budgetOver ? 'bg-red-500' : 'bg-emerald-500'
                }`}
              />
            </div>
            <div className="font-mono text-[10px] text-slate-400 tabular-nums">
              Equipos: ${bom.deviceCost} · Cables: ${bom.linkCost}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-200">Requisitos del Reto</div>
            <ul className="space-y-1 text-[11px] text-slate-400 leading-relaxed">
              {challenge.constraints.map((c, i) => (
                <li key={i}>· {c}</li>
              ))}
            </ul>
          </div>

          {renderLiveTrafficCard()}

          <button
            type="button"
            onClick={handleRunEvaluation}
            className="w-full min-h-[40px] py-2 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Validar Reto y Presupuesto
          </button>
        </div>
      )}

      {/* Panel de Arquitectura Real con Costos Métricos, Racks y Física L1 */}
      {mode === 'architect' && architectChallenge && physicalBom && (
        <div className="p-4 space-y-4">
          <div className="space-y-1.5">
            <div className="font-mono text-[11px] text-cyan-400">
              {architectChallenge.difficulty} · {architectChallenge.category}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {architectChallenge.description}
            </p>
            <p className="text-[11px] text-amber-300/90">
              Los nodos con candado están anclados a sus salas reales en el edificio.
            </p>
          </div>

          <div className="p-3 rounded-md border border-noc-border bg-noc-canvas space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Presupuesto Físico (BOM)</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  budgetOver ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                ${physicalBom.totalCost} / ${architectChallenge.maxBudget}
              </span>
            </div>
            <div className="h-1.5 w-full bg-noc-elevated rounded overflow-hidden">
              <div
                style={{
                  width: `${Math.min(
                    100,
                    (physicalBom.totalCost / architectChallenge.maxBudget) * 100
                  )}%`,
                }}
                className={`h-full transition-all ${
                  budgetOver ? 'bg-red-500' : 'bg-cyan-400'
                }`}
              />
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1 font-mono text-[10px] text-slate-400 tabular-nums pt-1">
              <span>Equipos: ${physicalBom.deviceCost}</span>
              <span>Montaje AP: ${physicalBom.apInstallCost}</span>
              <span>Racks IDF: ${physicalBom.rackInstallCost}</span>
              <span>Cat6 ({physicalBom.cat6Meters}m): ${physicalBom.cat6Cost}</span>
              <span>Fibra ({physicalBom.fiberMeters}m): ${physicalBom.fiberCost}</span>
              {physicalBom.civilPenaltyCost > 0 && (
                <span className="text-orange-400">
                  Muros: +${physicalBom.civilPenaltyCost}
                </span>
              )}
            </div>
          </div>

          {physicalBom.violationsCount > 0 && (
            <div className="p-2.5 rounded border border-red-500/40 bg-red-950/30 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Alertas Físicas ({physicalBom.violationsCount})
              </div>
              <div className="space-y-1 text-[10px] font-mono text-red-200/90">
                {Object.values(physicalBom.linkStatuses)
                  .filter((st) => st.exceedsCat6Limit || st.wallViolations.length > 0)
                  .slice(0, 4)
                  .map((st) => (
                    <div key={st.linkId}>· {st.reason}</div>
                  ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-200">
              Especificaciones de Obra
            </div>
            <ul className="space-y-1 text-[11px] text-slate-400 leading-relaxed">
              {architectChallenge.constraints.map((c, i) => (
                <li key={i}>· {c}</li>
              ))}
            </ul>
          </div>

          {renderLiveTrafficCard()}

          {architectChallenge.hints && architectChallenge.hints.length > 0 && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => setShowHints(!showHints)}
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                {showHints ? 'Ocultar consejos' : 'Ver guía de diseño'}
              </button>
              {showHints && (
                <ul className="space-y-1.5 text-[11px] text-slate-300 bg-noc-canvas border border-noc-border rounded p-2.5">
                  {architectChallenge.hints.map((h, i) => (
                    <li key={i}>· {h}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleRunEvaluation}
            className="w-full min-h-[40px] py-2 text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 text-slate-950 rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Validar Proyecto Físico
          </button>
        </div>
      )}

      {/* Resultados de validación y botón Siguiente Misión */}
      {evaluation && (
        <div className="px-4 pb-4 space-y-2.5">
          <div
            className={`p-2.5 rounded border text-xs font-semibold flex items-center justify-between ${
              evaluation.allPassed
                ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                : 'border-amber-500/40 bg-amber-950/30 text-amber-300'
            }`}
          >
            <span>
              {evaluation.allPassed ? 'PASS · Todo aprobado' : 'Revisión pendiente'}
            </span>
            <span className="font-mono tabular-nums">
              {evaluation.passedCount}/{evaluation.totalCount}
            </span>
          </div>

          {evaluation.allPassed && mode === 'mission' && hasNextMission && onNextMission && (
            <button
              type="button"
              onClick={onNextMission}
              className="w-full min-h-[40px] py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              Pasar a la Siguiente Misión
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}

          <div className="space-y-1.5">
            {evaluation.results.map((r) => (
              <div
                key={r.assertionId}
                className="p-2 rounded border border-noc-border bg-noc-canvas space-y-0.5"
              >
                <div className="flex items-start gap-1.5 text-[11px] font-medium text-slate-200">
                  {r.passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                  )}
                  <span>{r.description}</span>
                </div>
                <div className="pl-5 text-[10px] text-slate-400 font-mono">
                  {r.detail}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {mode === 'free' && (
        <div className="p-4 space-y-3 text-xs text-slate-400">
          <div className="font-semibold text-slate-200">Resumen de Topología</div>
          <div className="font-mono text-[11px] tabular-nums space-y-1.5">
            <div>Equipos activos: {topology.devices.length}</div>
            <div>Enlaces conectados: {topology.links.length}</div>
            <div>Costo estimado BOM: ${bom.totalCost}</div>
          </div>
          <button
            type="button"
            onClick={handleExportTopology}
            className="w-full min-h-[36px] px-3 py-1.5 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-200 border border-noc-border rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar Topología JSON
          </button>
        </div>
      )}
    </>
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-noc-canvas">
      {uiLayoutMode === 'studio' ? (
        <header className="border-b border-noc-border bg-noc-titlebar shrink-0 z-30">
          <div className="h-12 px-2.5 sm:px-4 flex items-center justify-between gap-2">
            {/* Zona izquierda: Volver + Título del escenario */}
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={onExitToHub}
                className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white border border-noc-border bg-noc-surface rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{mode === 'mission' ? 'Mapa' : 'Inicio'}</span>
              </button>

              <div className="min-w-0 flex items-center gap-2">
                <span className="font-display text-xs sm:text-sm font-semibold text-slate-100 truncate max-w-[130px] sm:max-w-[240px]">
                  {scenarioLabel}
                </span>
                {(mode === 'challenge' || mode === 'architect') && (
                  <span
                    className={`hidden xl:inline font-mono text-[11px] tabular-nums whitespace-nowrap ${
                      budgetOver ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    · $
                    {mode === 'architect' && physicalBom
                      ? `${physicalBom.totalCost}/${architectChallenge?.maxBudget}`
                      : `${bom.totalCost}/${challenge?.maxBudget}`}
                  </span>
                )}
              </div>
            </div>

            {/* Zona centro: Selector 2D/3D y acciones rápidas de edición */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center p-0.5 bg-noc-canvas border border-noc-border rounded-md shrink-0">
                <button
                  type="button"
                  title="Vista 2D (2)"
                  onClick={() => onChangeViewportMode('2d')}
                  className={`px-2 sm:px-2.5 py-1 text-[11px] font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    viewportMode === '2d'
                      ? 'bg-noc-accent text-noc-accent-text font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-3 h-3" />
                  <span>2D</span>
                </button>
                <button
                  type="button"
                  title="Vista 3D (1)"
                  onClick={() => onChangeViewportMode('3d')}
                  className={`px-2 sm:px-2.5 py-1 text-[11px] font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    viewportMode === '3d'
                      ? 'bg-noc-accent text-noc-accent-text font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Box className="w-3 h-3" />
                  <span>3D</span>
                </button>
              </div>

              <div className="hidden sm:flex items-center gap-0.5 pl-1 border-l border-noc-border">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={undoStack.length === 0}
                  title="Deshacer (Ctrl+Z)"
                  className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-noc-elevated disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={redoStack.length === 0}
                  title="Rehacer (Ctrl+Y)"
                  className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-noc-elevated disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  disabled={!canDeleteSelection}
                  title="Eliminar selección (Supr)"
                  className="p-1.5 rounded text-slate-300 hover:text-red-400 hover:bg-noc-elevated disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUndoStack([]);
                    setRedoStack([]);
                    onResetScenario();
                  }}
                  title="Reiniciar escenario"
                  className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-noc-elevated cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Zona derecha: Toggles de paneles (desktop), Guardar y Más/Configuración */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="hidden lg:flex items-center gap-1 pr-1.5 border-r border-noc-border">
                <button
                  type="button"
                  data-tour="toolbox-toggle"
                  title="Caja de Herramientas (E)"
                  onClick={() => toggleOrFocusPanel('left')}
                  className={`px-2 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showLeftPanel
                      ? 'border-noc-accent/60 bg-noc-accent/15 text-noc-accent'
                      : 'border-noc-border text-slate-400 hover:text-white'
                  }`}
                >
                  <Wrench className="w-3 h-3" />
                  Herramientas
                </button>
                <button
                  type="button"
                  data-tour="task-toggle"
                  title="Panel de Tarea y Objetivos (M)"
                  onClick={() => toggleOrFocusPanel('task')}
                  className={`px-2 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showTaskPanel
                      ? 'border-noc-accent/60 bg-noc-accent/15 text-noc-accent'
                      : 'border-noc-border text-slate-400 hover:text-white'
                  }`}
                >
                  <ClipboardList className="w-3 h-3" />
                  Tarea
                </button>
                <button
                  type="button"
                  data-tour="inspector-toggle"
                  title="Inspector y Consola CLI (T)"
                  onClick={() => toggleOrFocusPanel('right')}
                  className={`px-2 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showRightPanel
                      ? 'border-noc-accent/60 bg-noc-accent/15 text-noc-accent'
                      : 'border-noc-border text-slate-400 hover:text-white'
                  }`}
                >
                  <PanelRight className="w-3 h-3" />
                  CLI
                </button>
                <button
                  type="button"
                  data-tour="packet-toggle"
                  title="Inspector de Paquetes (I)"
                  onClick={() => toggleOrFocusPanel('bottom')}
                  className={`px-2 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showBottomBar
                      ? 'border-noc-accent/60 bg-noc-accent/15 text-noc-accent'
                      : 'border-noc-border text-slate-400 hover:text-white'
                  }`}
                >
                  <Activity className="w-3 h-3" />
                  {activeLiveFlows.length > 0 && !liveTrafficPaused && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  )}
                  Paquetes{traces.length > 0 ? ` (${traces.length})` : ''}
                </button>
                <button
                  type="button"
                  data-tour="vlan-button"
                  title="Vista VLAN (L)"
                  onClick={() => toggleOrFocusPanel('vlan')}
                  className={`px-2 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showVlanView
                      ? 'border-noc-accent/60 bg-noc-accent/15 text-noc-accent'
                      : 'border-noc-border text-slate-400 hover:text-white'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  VLAN
                </button>
                <button
                  type="button"
                  title="NetPedia (N)"
                  onClick={() => toggleOrFocusPanel('netpedia')}
                  className={`px-2 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showNetPedia
                      ? 'border-noc-accent/60 bg-noc-accent/15 text-noc-accent'
                      : 'border-noc-border text-slate-400 hover:text-white'
                  }`}
                >
                  <BookOpen className="w-3 h-3" />
                  NetPedia
                </button>
              </div>

              <button
                type="button"
                onClick={onOpenSaveModal}
                title="Guardar partida (Ctrl+S)"
                className="min-h-[34px] px-2.5 sm:px-3 py-1 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Guardar</span>
              </button>

              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  title="Configuración (cambiar a Legacy, vista 2D/3D o tema)"
                  className="hidden sm:inline-flex min-h-[34px] px-2 py-1 text-xs font-medium text-slate-300 hover:text-white border border-noc-border bg-noc-surface rounded-md items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              )}

              <div ref={moreMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowMoreMenu((prev) => !prev)}
                  title="Más herramientas y opciones"
                  aria-expanded={showMoreMenu}
                  className="min-h-[34px] px-2 py-1 text-xs font-medium text-slate-300 hover:text-white border border-noc-border bg-noc-surface rounded-md inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>

                {showMoreMenu && (
                  <div className="absolute right-0 top-full mt-1.5 w-60 rounded-lg border border-noc-border bg-noc-surface shadow-2xl p-1.5 space-y-1 z-50">
                    {/* Controles de edición en teléfonos */}
                    <div className="sm:hidden grid grid-cols-4 gap-1 pb-1.5 mb-1 border-b border-noc-border">
                      <button
                        type="button"
                        onClick={() => {
                          handleUndo();
                          setShowMoreMenu(false);
                        }}
                        disabled={undoStack.length === 0}
                        className="p-2 rounded bg-noc-canvas text-slate-300 disabled:opacity-35 flex items-center justify-center"
                        title="Deshacer"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleRedo();
                          setShowMoreMenu(false);
                        }}
                        disabled={redoStack.length === 0}
                        className="p-2 rounded bg-noc-canvas text-slate-300 disabled:opacity-35 flex items-center justify-center"
                        title="Rehacer"
                      >
                        <Redo2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleDeleteSelected();
                          setShowMoreMenu(false);
                        }}
                        disabled={!canDeleteSelection}
                        className="p-2 rounded bg-noc-canvas text-red-400 disabled:opacity-35 flex items-center justify-center"
                        title="Eliminar"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUndoStack([]);
                          setRedoStack([]);
                          onResetScenario();
                          setShowMoreMenu(false);
                        }}
                        className="p-2 rounded bg-noc-canvas text-slate-300 flex items-center justify-center"
                        title="Reiniciar"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Toggles de paneles en tablets md..lg */}
                    <div className="hidden md:grid lg:hidden grid-cols-2 gap-1 pb-1.5 mb-1 border-b border-noc-border">
                      <button
                        type="button"
                        onClick={() => {
                          toggleOrFocusPanel('left');
                          setShowMoreMenu(false);
                        }}
                        className="px-2 py-1.5 text-[11px] rounded bg-noc-canvas text-slate-200 text-left"
                      >
                        {showLeftPanel ? 'Ocultar Herram.' : 'Mostrar Herram.'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          toggleOrFocusPanel('task');
                          setShowMoreMenu(false);
                        }}
                        className="px-2 py-1.5 text-[11px] rounded bg-noc-canvas text-slate-200 text-left"
                      >
                        {showTaskPanel ? 'Ocultar Tarea' : 'Mostrar Tarea'}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        toggleOrFocusPanel('vlan');
                        setShowMoreMenu(false);
                      }}
                      className="w-full px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-noc-elevated rounded flex items-center gap-2 cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 text-noc-accent" />
                      Vista VLAN (802.1Q)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        toggleOrFocusPanel('netpedia');
                        setShowMoreMenu(false);
                      }}
                      className="w-full px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-noc-elevated rounded flex items-center gap-2 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-sky-400" />
                      NetPedia (Enciclopedia)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAiModalInitialTab('topology');
                        setIsAiHelpOpen(true);
                        setShowMoreMenu(false);
                      }}
                      className="w-full px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-noc-elevated rounded flex items-center gap-2 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                      Exportar Esquema + Prompt IA
                    </button>
                    {mode === 'free' && (
                      <button
                        type="button"
                        onClick={() => {
                          handleExportTopology();
                          setShowMoreMenu(false);
                        }}
                        className="w-full px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-noc-elevated rounded flex items-center gap-2 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-slate-300" />
                        Exportar Topología JSON
                      </button>
                    )}
                    {mode === 'mission' && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenImportMission();
                          setShowMoreMenu(false);
                        }}
                        className="w-full px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-noc-elevated rounded flex items-center gap-2 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-noc-accent" />
                        Importar Misión JSON
                      </button>
                    )}
                    {mode === 'challenge' && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenImportChallenge();
                          setShowMoreMenu(false);
                        }}
                        className="w-full px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-noc-elevated rounded flex items-center gap-2 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-amber-400" />
                        Importar Reto JSON
                      </button>
                    )}
                    {mode === 'architect' && onOpenImportArchitect && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenImportArchitect();
                          setShowMoreMenu(false);
                        }}
                        className="w-full px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-noc-elevated rounded flex items-center gap-2 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-cyan-400" />
                        Importar Plano JSON
                      </button>
                    )}
                    {onOpenPluginTool && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenPluginTool();
                          setShowMoreMenu(false);
                        }}
                        className="w-full px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-noc-elevated rounded flex items-center gap-2 cursor-pointer"
                      >
                        <Wrench className="w-3.5 h-3.5 text-emerald-400" />
                        Plugin Tool
                      </button>
                    )}
                    <div className="border-t border-noc-border pt-1 mt-1 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          handleResetPanelLayout();
                          setShowMoreMenu(false);
                        }}
                        className="w-full px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-noc-elevated rounded flex items-center gap-2 cursor-pointer"
                      >
                        <LayoutPanelLeft className="w-3.5 h-3.5 text-slate-300" />
                        Reacomodar ventanas (R)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          toggleZenMode();
                          setShowMoreMenu(false);
                        }}
                        className="w-full px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-noc-elevated rounded flex items-center gap-2 cursor-pointer"
                      >
                        {allPanelsHidden ? (
                          <Eye className="w-3.5 h-3.5 text-slate-300" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5 text-slate-300" />
                        )}
                        {allPanelsHidden ? 'Mostrar paneles (Z)' : 'Despejar lienzo (Z)'}
                      </button>
                      {onOpenShortcutsModal && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenShortcutsModal();
                            setShowMoreMenu(false);
                          }}
                          className="w-full px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-noc-elevated rounded flex items-center gap-2 cursor-pointer"
                        >
                          <Keyboard className="w-3.5 h-3.5 text-noc-accent" />
                          Atajos de teclado (?)
                        </button>
                      )}
                      {onOpenSettings && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenSettings();
                            setShowMoreMenu(false);
                          }}
                          className="w-full px-2.5 py-2 text-left text-xs text-amber-300 hover:bg-noc-elevated rounded flex items-center gap-2 cursor-pointer font-medium"
                        >
                          <Settings className="w-3.5 h-3.5" />
                          Configuración / Modo Legacy
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>
      ) : (
        /* Barra superior compacta estilo Ribbon clásico (Interfaz Legacy) */
        <header className="border-b border-noc-border bg-noc-surface shrink-0">
          {/* Fila 1: Navegación, pestañas del Ribbon y accesos rápidos */}
          <div className="min-h-9 py-1 sm:py-0 sm:h-9 px-2 sm:px-3 bg-noc-titlebar border-b border-noc-border/80 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 order-1">
              <button
                type="button"
                onClick={onExitToHub}
                className="px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white border border-noc-border rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3 h-3" />
                <span className="hidden sm:inline">{mode === 'mission' ? 'Mapa' : 'Inicio'}</span>
              </button>

              <span className="text-xs font-medium text-slate-200 whitespace-nowrap max-w-[125px] sm:max-w-[200px] truncate pr-2 sm:border-r border-noc-border">
                {scenarioLabel}
              </span>
            </div>

            {/* Pestañas compactas estilo Microsoft 365 */}
            <nav
              aria-label="Pestañas de herramientas"
              className="order-3 w-full sm:order-none sm:w-auto sm:flex-1 flex items-end h-8 sm:h-9 gap-0.5 overflow-x-auto border-t border-noc-border/40 sm:border-t-0 pt-0.5 sm:pt-0"
            >
              {(
                [
                  { id: 'inicio', label: 'Inicio' },
                  { id: 'topologia', label: 'Topología' },
                  { id: 'vista', label: 'Vista' },
                  { id: 'herramientas', label: 'Herramientas' },
                  { id: 'ia', label: 'IA' },
                ] as const
              ).map((t) => {
                const isActive = ribbonTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRibbonTab(t.id)}
                    className={`h-7 sm:h-8 px-2.5 sm:px-3 text-[11px] sm:text-xs font-medium rounded-t border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-noc-accent bg-noc-surface text-slate-100 font-semibold'
                        : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-noc-elevated/40'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </nav>

            {/* Barra de acceso rápido derecha */}
            <div className="order-2 sm:order-none flex items-center gap-0.5 sm:gap-1 shrink-0">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title="Deshacer (Ctrl+Z)"
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-noc-elevated disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                title="Rehacer (Ctrl+Y / Ctrl+Shift+Z)"
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-noc-elevated disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDeleteSelected}
                disabled={!canDeleteSelection}
                title="Eliminar elemento seleccionado (Supr / Delete)"
                className="p-1 rounded text-slate-300 hover:text-red-400 hover:bg-noc-elevated disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setUndoStack([]);
                  setRedoStack([]);
                  onResetScenario();
                }}
                title="Reiniciar escenario"
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-noc-elevated cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  title="Configuración (volver a interfaz moderna Studio)"
                  className="p-1 rounded text-slate-300 hover:text-noc-accent hover:bg-noc-elevated cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              )}
              {onOpenShortcutsModal && (
                <button
                  type="button"
                  onClick={onOpenShortcutsModal}
                  title="Atajos de teclado (?)"
                  className="hidden sm:inline-flex px-2 py-1 rounded text-[11px] font-medium text-slate-300 hover:text-white hover:bg-noc-elevated items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Keyboard className="w-3.5 h-3.5 text-noc-accent" />
                  Atajos
                </button>
              )}
              <button
                type="button"
                onClick={onOpenSaveModal}
                title="Guardar partida (Ctrl+S)"
                className="ml-0.5 sm:ml-1 px-2 sm:px-2.5 py-1 text-[11px] font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3 h-3" />
                <span className="hidden sm:inline">Guardar</span>
              </button>
            </div>
          </div>

        {/* Fila 2: Comandos contextuales de la pestaña seleccionada */}
        <div className="h-10 px-3 bg-noc-surface flex items-center gap-2 overflow-x-auto">
          {ribbonTab === 'inicio' && (
            <>
              <div className="flex items-center gap-1 pr-2.5 border-r border-noc-border shrink-0">
                <button
                  type="button"
                  title="Herramienta Seleccionar (V)"
                  onClick={() => {
                    setActiveTool('select');
                    setPingSourceId(null);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    activeTool === 'select'
                      ? 'bg-noc-accent text-noc-accent-text font-semibold'
                      : 'bg-noc-elevated text-slate-300 hover:text-white'
                  }`}
                >
                  <MousePointer2 className="w-3.5 h-3.5" />
                  Seleccionar
                </button>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={undoStack.length === 0}
                  title="Deshacer (Ctrl+Z)"
                  className="px-2 py-1 text-xs font-medium rounded bg-noc-elevated text-slate-300 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  Deshacer
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={redoStack.length === 0}
                  title="Rehacer (Ctrl+Y / Ctrl+Shift+Z)"
                  className="px-2 py-1 text-xs font-medium rounded bg-noc-elevated text-slate-300 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                  Rehacer
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  disabled={!canDeleteSelection}
                  title="Eliminar elemento seleccionado (Supr)"
                  className="px-2 py-1 text-xs font-medium rounded bg-noc-elevated text-slate-300 hover:text-red-400 disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Eliminar
                </button>
              </div>

              <div className="flex items-center gap-1 pr-2.5 border-r border-noc-border shrink-0">
                <button
                  type="button"
                  title="Cable Cat6 (C)"
                  onClick={() => {
                    setActiveTool('wire-cat6');
                    setPingSourceId(null);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    activeTool === 'wire-cat6'
                      ? 'bg-noc-accent text-noc-accent-text font-semibold'
                      : 'bg-noc-elevated text-slate-300 hover:text-white'
                  }`}
                >
                  <Cable className="w-3.5 h-3.5" />
                  Cat6
                </button>
                <button
                  type="button"
                  title="Ping Rápido (P)"
                  onClick={() => {
                    setActiveTool('quick-ping');
                    setPingSourceId(null);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    activeTool === 'quick-ping'
                      ? 'bg-emerald-400 text-slate-950 font-semibold'
                      : 'bg-noc-elevated text-slate-300 hover:text-white'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5" />
                  Ping Rápido
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  title="Vista de Conexión VLAN (L)"
                  onClick={() => toggleOrFocusPanel('vlan')}
                  className={`px-2.5 py-1 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showVlanView
                      ? 'bg-noc-accent text-noc-accent-text font-semibold'
                      : 'bg-noc-elevated text-slate-300 hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Vista VLAN
                </button>
                <button
                  type="button"
                  title="Exportar esquema de red con Prompt IA (Ctrl+E)"
                  onClick={() => {
                    setAiModalInitialTab('topology');
                    setIsAiHelpOpen(true);
                  }}
                  className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-emerald-300 border border-noc-border rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Exportar IA
                </button>
              </div>
            </>
          )}

          {ribbonTab === 'topologia' && (
            <>
              <div className="flex items-center gap-1.5 pr-2.5 border-r border-noc-border shrink-0">
                <button
                  type="button"
                  title="Seleccionar / Mover (V)"
                  onClick={() => {
                    setActiveTool('select');
                    setPingSourceId(null);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    activeTool === 'select'
                      ? 'bg-noc-accent text-noc-accent-text font-semibold'
                      : 'bg-noc-elevated text-slate-300 hover:text-white'
                  }`}
                >
                  <MousePointer2 className="w-3.5 h-3.5" />
                  Seleccionar
                </button>
                <button
                  type="button"
                  title="Cable Cat6 (C)"
                  onClick={() => {
                    setActiveTool('wire-cat6');
                    setPingSourceId(null);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    activeTool === 'wire-cat6'
                      ? 'bg-noc-accent text-noc-accent-text font-semibold'
                      : 'bg-noc-elevated text-slate-300 hover:text-white'
                  }`}
                >
                  <Cable className="w-3.5 h-3.5" />
                  Cable Cat6{' '}
                  {mode === 'challenge'
                    ? `($${BOM_LINK_COSTS.cat6})`
                    : mode === 'architect'
                    ? `($${pricing.cat6PerMeter}/m)`
                    : ''}
                </button>
                <button
                  type="button"
                  title="Enlace Fibra Óptica (F)"
                  onClick={() => {
                    setActiveTool('wire-fiber');
                    setPingSourceId(null);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    activeTool === 'wire-fiber'
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'bg-noc-elevated text-slate-300 hover:text-white'
                  }`}
                >
                  <Cable className="w-3.5 h-3.5" />
                  Enlace Fibra{' '}
                  {mode === 'challenge'
                    ? `($${BOM_LINK_COSTS.fiber})`
                    : mode === 'architect'
                    ? `($${pricing.fiberPerMeter}/m)`
                    : ''}
                </button>
              </div>

              <div className="flex items-center gap-1.5 pr-2.5 border-r border-noc-border shrink-0">
                <button
                  type="button"
                  title="Ping Rápido (P)"
                  onClick={() => {
                    setActiveTool('quick-ping');
                    setPingSourceId(null);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    activeTool === 'quick-ping'
                      ? 'bg-emerald-400 text-slate-950 font-semibold'
                      : 'bg-noc-elevated text-slate-300 hover:text-white'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5" />
                  Ping Rápido
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {mode === 'free' && (
                  <button
                    type="button"
                    onClick={handleExportTopology}
                    className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-200 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar Topología JSON
                  </button>
                )}
                {mode === 'mission' && (
                  <button
                    type="button"
                    onClick={onOpenImportMission}
                    className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-noc-accent rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Importar Misión JSON
                  </button>
                )}
                {mode === 'challenge' && (
                  <button
                    type="button"
                    onClick={onOpenImportChallenge}
                    className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-amber-300 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Importar Reto JSON
                  </button>
                )}
                {mode === 'architect' && onOpenImportArchitect && (
                  <button
                    type="button"
                    onClick={onOpenImportArchitect}
                    className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-cyan-300 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Importar Plano JSON
                  </button>
                )}
              </div>
            </>
          )}

          {ribbonTab === 'vista' && (
            <>
              <div className="flex items-center p-0.5 bg-noc-canvas border border-noc-border rounded shrink-0">
                <button
                  type="button"
                  title="Cambiar a Vista 3D (1)"
                  onClick={() => onChangeViewportMode('3d')}
                  className={`px-2.5 py-0.5 text-[11px] font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    viewportMode === '3d'
                      ? 'bg-noc-accent text-noc-accent-text font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Box className="w-3 h-3" />
                  Vista 3D
                </button>
                <button
                  type="button"
                  title="Cambiar a Vista 2D Legacy (2)"
                  onClick={() => onChangeViewportMode('2d')}
                  className={`px-2.5 py-0.5 text-[11px] font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    viewportMode === '2d'
                      ? 'bg-noc-accent text-noc-accent-text font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-3 h-3" />
                  Vista 2D Legacy
                </button>
              </div>

              {availableThemes.length > 0 && (
                <label
                  title="Cambiar tema visual del laboratorio"
                  className="flex items-center gap-1.5 px-2 py-1 bg-noc-canvas border border-noc-border rounded text-xs text-slate-300 shrink-0"
                >
                  <Palette className="w-3.5 h-3.5 text-noc-accent shrink-0" />
                  <select
                    value={activeTheme.id}
                    onChange={(e) => onSelectTheme(e.target.value)}
                    aria-label="Tema visual activo"
                    className="bg-transparent text-[11px] font-medium text-slate-200 focus:outline-none cursor-pointer max-w-[140px]"
                  >
                    {availableThemes.map((t) => (
                      <option key={t.id} value={t.id} className="bg-noc-surface text-slate-200">
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="flex items-center gap-1 pl-2 border-l border-noc-border shrink-0">
                <button
                  type="button"
                  title="Mostrar u ocultar panel de Equipos (E)"
                  onClick={() => toggleOrFocusPanel('left')}
                  className={`px-2 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showLeftPanel
                      ? 'border-noc-accent/60 bg-noc-accent/15 text-noc-accent'
                      : 'border-noc-border text-slate-400 hover:text-white'
                  }`}
                >
                  <PanelLeft className="w-3.5 h-3.5" />
                  Equipos
                </button>
                <button
                  type="button"
                  title="Mostrar u ocultar Inspector de Paquetes (I)"
                  onClick={() => toggleOrFocusPanel('bottom')}
                  className={`px-2 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showBottomBar
                      ? 'border-noc-accent/60 bg-noc-accent/15 text-noc-accent'
                      : 'border-noc-border text-slate-400 hover:text-white'
                  }`}
                >
                  <PanelBottom className="w-3.5 h-3.5" />
                  Paquetes
                </button>
                <button
                  type="button"
                  title="Mostrar u ocultar Consola CLI (T)"
                  onClick={() => toggleOrFocusPanel('right')}
                  className={`px-2 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showRightPanel
                      ? 'border-noc-accent/60 bg-noc-accent/15 text-noc-accent'
                      : 'border-noc-border text-slate-400 hover:text-white'
                  }`}
                >
                  <PanelRight className="w-3.5 h-3.5" />
                  Consola CLI
                </button>
                <button
                  type="button"
                  title="Ocultar o mostrar todos los paneles (Z)"
                  onClick={toggleZenMode}
                  className="px-2 py-1 text-[11px] font-medium border border-noc-border text-slate-300 hover:text-white rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  {allPanelsHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  {allPanelsHidden ? 'Mostrar Paneles' : 'Despejar Vista'}
                </button>
                <button
                  type="button"
                  title="Reacomodar ventanas flotantes (R)"
                  onClick={handleResetPanelLayout}
                  className="px-2 py-1 text-[11px] font-medium border border-noc-border text-slate-300 hover:text-white rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <LayoutPanelLeft className="w-3.5 h-3.5" />
                  Reacomodar
                </button>
              </div>
            </>
          )}

          {ribbonTab === 'herramientas' && (
            <>
              <div className="flex items-center gap-1.5 pr-3 border-r border-noc-border shrink-0">
                <button
                  type="button"
                  title="Vista de Conexión VLAN 802.1Q (L)"
                  onClick={() => toggleOrFocusPanel('vlan')}
                  className={`px-2.5 py-1 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showVlanView
                      ? 'bg-noc-accent text-noc-accent-text font-semibold'
                      : 'bg-noc-elevated text-slate-300 hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Vista de Conexión VLAN (802.1Q)
                </button>
                <button
                  type="button"
                  title="Enciclopedia NetPedia (N)"
                  onClick={() => toggleOrFocusPanel('netpedia')}
                  className={`px-2.5 py-1 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showNetPedia
                      ? 'bg-noc-accent text-noc-accent-text font-semibold'
                      : 'bg-noc-elevated text-slate-300 hover:text-white'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  NetPedia (Enciclopedia)
                </button>
                {onOpenPluginTool && (
                  <button
                    type="button"
                    onClick={onOpenPluginTool}
                    className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-emerald-300 border border-noc-border rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    Plugin Tool
                  </button>
                )}
                {onOpenShortcutsModal && (
                  <button
                    type="button"
                    onClick={onOpenShortcutsModal}
                    title="Abrir guía de atajos de teclado (?)"
                    className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-200 border border-noc-border rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Keyboard className="w-3.5 h-3.5 text-noc-accent" />
                    Atajos (?)
                  </button>
                )}
              </div>

              <span className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                Plugins activos: {activeScripts.length} script(s) TS · {customDeviceTypes.length} nodo(s) propio(s) · {attributeSchemas.length} atributo(s)
              </span>
            </>
          )}

          {ribbonTab === 'ia' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setAiModalInitialTab('topology');
                  setIsAiHelpOpen(true);
                }}
                className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-emerald-300 border border-noc-border rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Share2 className="w-3.5 h-3.5" />
                Exportar Esquema de Red + Prompt IA
              </button>
              <button
                type="button"
                onClick={() => {
                  setAiModalInitialTab('full');
                  setIsAiHelpOpen(true);
                }}
                className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-200 border border-noc-border rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <HelpCircle className="w-3.5 h-3.5 text-noc-accent" />
                Contexto Completo + SDK Plugins
              </button>
              <button
                type="button"
                onClick={() => {
                  setAiModalInitialTab('cli');
                  setIsAiHelpOpen(true);
                }}
                className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-200 border border-noc-border rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                Sintaxis CLI y Atributos
              </button>
              <button
                type="button"
                onClick={() => {
                  setAiModalInitialTab('schemas');
                  setIsAiHelpOpen(true);
                }}
                className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-200 border border-noc-border rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                Esquemas JSON & Plugin ZIP
              </button>
            </>
          )}
        </div>
      </header>
      )}

      {/* Área principal full-bleed con paneles flotantes redimensionables */}
      <div ref={stageRef} className="flex-1 relative min-h-0 overflow-hidden">
        {/* Lienzo 3D o 2D Legacy ocupando el 100% del escenario */}
        <div data-tour="canvas" className="absolute inset-0 flex">
          {viewportMode === '3d' ? (
            <TopologyCanvas3D
              topology={topology}
              activeTheme={activeTheme}
              selectedDeviceId={selectedDeviceId}
              selectedLinkId={selectedLinkId}
              activeTool={activeTool}
              activeStep={activeStep}
              pingSourceId={pingSourceId}
              onSelectDevice={(id) => {
                setSelectedDeviceId(id);
                if (id) {
                  setSelectedLinkId(null);
                  if (isMobileLayout) {
                    setShowLeftPanel(false);
                    setShowTaskPanel(false);
                    setShowBottomBar(false);
                    setShowNetPedia(false);
                    setShowVlanView(false);
                  }
                  setShowRightPanel(true);
                  bringPanelToFront('right');
                }
              }}
              onSelectLink={(linkId) => {
                setSelectedLinkId(linkId);
                if (linkId) setSelectedDeviceId(null);
              }}
              onMoveDevice={handleMoveDevice}
              onCreateLink={handleCreateLink}
              onDeleteLink={handleDeleteLink}
              onQuickPingStep={handleQuickPingStep}
              onUpdateLinkWaypoints={handleUpdateLinkWaypoints}
              onToggleLinkMedia={handleToggleLinkMedia}
              onChangeLinkInterfaces={handleChangeLinkInterfaces}
              livePulses={livePulses}
            />
          ) : (
            <TopologyCanvas
              topology={topology}
              activeTheme={activeTheme}
              selectedDeviceId={selectedDeviceId}
              selectedLinkId={selectedLinkId}
              activeTool={activeTool}
              activeStep={activeStep}
              pingSourceId={pingSourceId}
              onSelectDevice={(id) => {
                setSelectedDeviceId(id);
                if (id) {
                  setSelectedLinkId(null);
                  if (isMobileLayout) {
                    setShowLeftPanel(false);
                    setShowTaskPanel(false);
                    setShowBottomBar(false);
                    setShowNetPedia(false);
                    setShowVlanView(false);
                  }
                  setShowRightPanel(true);
                  bringPanelToFront('right');
                }
              }}
              onSelectLink={(linkId) => {
                setSelectedLinkId(linkId);
                if (linkId) setSelectedDeviceId(null);
              }}
              onMoveDevice={handleMoveDevice}
              onCreateLink={handleCreateLink}
              onDeleteLink={handleDeleteLink}
              onDeleteDevice={handleDeleteDevice}
              onQuickPingStep={handleQuickPingStep}
              onUpdateLinkWaypoints={handleUpdateLinkWaypoints}
              onToggleLinkMedia={handleToggleLinkMedia}
              onChangeLinkInterfaces={handleChangeLinkInterfaces}
              livePulses={livePulses}
            />
          )}
        </div>

        {/* Panel Flotante Izquierdo: Caja de Herramientas (Studio) o Panel Unificado (Legacy) */}
        {showLeftPanel && (
          <FloatingPanel
            title={
              uiLayoutMode === 'studio'
                ? 'Caja de Herramientas'
                : mode === 'mission' && mission
                ? `Equipos y Misión 0${mission.order}`
                : mode === 'challenge' && challenge
                ? `Equipos y Desafío`
                : mode === 'architect' && architectChallenge
                ? `Arquitectura y Obra`
                : 'Equipos y Topología'
            }
            rect={panelLayout.left}
            zIndex={35 + panelOrder.indexOf('left')}
            minWidth={240}
            minHeight={260}
            boundsWidth={stageSize.width}
            boundsHeight={stageSize.height}
            mobileVariant="compact-sheet"
            onFocus={() => bringPanelToFront('left')}
            onChangeRect={(next) => updatePanelRect('left', next)}
            onClose={() => setShowLeftPanel(false)}
            onMobileHeightChange={() => setTutorialLayoutTick((t) => t + 1)}
          >
            <div data-tour="toolbox-panel" className="flex-1 overflow-y-auto">
              {renderToolboxContent(true)}
              {uiLayoutMode === 'legacy' && (
                <div data-tour="task-panel" className="border-t border-noc-border">{renderTaskContent()}</div>
              )}
            </div>
          </FloatingPanel>
        )}

        {/* Panel Flotante Desacoplado de Tarea / Objetivos / Presupuesto (Studio) */}
        {uiLayoutMode === 'studio' && showTaskPanel && (
          <FloatingPanel
            title={taskPanelTitle}
            rect={panelLayout.task}
            zIndex={35 + panelOrder.indexOf('task')}
            minWidth={260}
            minHeight={240}
            boundsWidth={stageSize.width}
            boundsHeight={stageSize.height}
            onFocus={() => bringPanelToFront('task')}
            onChangeRect={(next) => updatePanelRect('task', next)}
            onClose={() => setShowTaskPanel(false)}
          >
            <div data-tour="task-panel" className="flex-1 overflow-y-auto">{renderTaskContent()}</div>
          </FloatingPanel>
        )}

        {/* Panel Flotante Inferior: Inspector de Paquetes */}
        {showBottomBar && (
          <FloatingPanel
            title="Inspector de Paquetes"
            rect={panelLayout.bottom}
            zIndex={35 + panelOrder.indexOf('bottom')}
            minWidth={360}
            minHeight={160}
            boundsWidth={stageSize.width}
            boundsHeight={stageSize.height}
            onFocus={() => bringPanelToFront('bottom')}
            onChangeRect={(next) => updatePanelRect('bottom', next)}
            onClose={() => setShowBottomBar(false)}
          >
            <div data-tour="packet-inspector" className="flex-1 flex flex-col min-h-0">
            <PacketInspectorBar
              traces={traces}
              activeTraceId={activeTraceId}
              activeStepIndex={activeStepIndex}
              isPlaying={isPlaying}
              hasLiveTraffic={activeLiveFlows.length > 0}
              liveTrafficPaused={liveTrafficPaused}
              onToggleLiveTraffic={() => setLiveTrafficPaused((p) => !p)}
              autoFollowLive={autoFollowLive}
              onToggleAutoFollowLive={() => setAutoFollowLive((a) => !a)}
              onSelectTrace={(id) => {
                setActiveTraceId(id);
                setActiveStepIndex(0);
                setIsPlaying(false);
              }}
              onSelectStep={(idx) => {
                setActiveStepIndex(idx);
                setIsPlaying(false);
              }}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onStepForward={() => {
                if (!activeTrace) return;
                setIsPlaying(false);
                setActiveStepIndex((prev) =>
                  Math.min(activeTrace.steps.length - 1, prev + 1)
                );
              }}
              onResetPlayback={() => {
                setIsPlaying(false);
                setActiveStepIndex(0);
              }}
              onClearTraces={() => {
                setTraces([]);
                setActiveTraceId(null);
                setActiveStepIndex(0);
                setIsPlaying(false);
              }}
            />
            </div>
          </FloatingPanel>
        )}

        {/* Panel Flotante Derecho: Inspector de Equipo y Consola CLI */}
        {showRightPanel && (
          <FloatingPanel
            title={selectedDevice ? `CLI · ${selectedDevice.name}` : 'Inspector y Consola CLI'}
            rect={panelLayout.right}
            zIndex={35 + panelOrder.indexOf('right')}
            minWidth={290}
            minHeight={280}
            boundsWidth={stageSize.width}
            boundsHeight={stageSize.height}
            onFocus={() => bringPanelToFront('right')}
            onChangeRect={(next) => updatePanelRect('right', next)}
            onClose={() => setShowRightPanel(false)}
          >
            <div data-tour="inspector-panel" className="flex-1 flex flex-col min-h-0">
              <DeviceInspector
                device={selectedDevice}
                recommendedCommands={mode === 'mission' ? mission?.recommendedCommands : undefined}
                activeProfiles={activeProfiles}
                attributeSchemas={attributeSchemas}
                onUpdateDevice={handleUpdateDevice}
                onExecuteCli={handleExecuteCli}
                onDeleteDevice={handleDeleteDevice}
                focusCliSignal={focusCliSignal}
              />
            </div>
          </FloatingPanel>
        )}

        {/* Ventana Flotante: Enciclopedia Interactiva NetPedia */}
        {showNetPedia && (
          <FloatingPanel
            title="NetPedia · Enciclopedia Interactiva de Redes"
            rect={panelLayout.netpedia}
            zIndex={35 + panelOrder.indexOf('netpedia')}
            minWidth={440}
            minHeight={360}
            boundsWidth={stageSize.width}
            boundsHeight={stageSize.height}
            mobileVariant="full"
            onFocus={() => bringPanelToFront('netpedia')}
            onChangeRect={(next) => updatePanelRect('netpedia', next)}
            onClose={() => setShowNetPedia(false)}
          >
            <NetPediaPanel activePacks={activePacks} />
          </FloatingPanel>
        )}

        {/* Ventana Flotante: Vista de Conexión VLAN 802.1Q */}
        {showVlanView && (
          <FloatingPanel
            title="Vista de Conexión VLAN (IEEE 802.1Q)"
            rect={panelLayout.vlan}
            zIndex={35 + panelOrder.indexOf('vlan')}
            minWidth={480}
            minHeight={360}
            boundsWidth={stageSize.width}
            boundsHeight={stageSize.height}
            mobileVariant="full"
            onFocus={() => bringPanelToFront('vlan')}
            onChangeRect={(next) => updatePanelRect('vlan', next)}
            onClose={() => setShowVlanView(false)}
          >
            <VlanTopologyPanel
              topology={topology}
              onSelectDevice={(devId) => {
                setSelectedDeviceId(devId);
                if (isMobileLayout) {
                  setShowVlanView(false);
                  setShowLeftPanel(false);
                  setShowTaskPanel(false);
                  setShowBottomBar(false);
                  setShowNetPedia(false);
                }
                setShowRightPanel(true);
                bringPanelToFront('right');
              }}
            />
          </FloatingPanel>
        )}
      </div>

      {/* Barra inferior de acceso rápido exclusiva para teléfonos (< md) */}
      <nav
        aria-label="Paneles del laboratorio móvil"
        className="md:hidden h-13 border-t border-noc-border bg-noc-titlebar grid grid-cols-5 shrink-0 z-30"
      >
        <button
          type="button"
          onClick={() => toggleOrFocusPanel('canvas')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            !showLeftPanel &&
            !showTaskPanel &&
            !showRightPanel &&
            !showBottomBar &&
            !showVlanView &&
            !showNetPedia
              ? 'text-noc-accent bg-noc-surface/70 font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <LayoutGrid className="w-4 h-4" />
          <span>Lienzo</span>
        </button>

        <button
          type="button"
          data-tour="toolbox-toggle"
          onClick={() => toggleOrFocusPanel('left')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            showLeftPanel
              ? 'text-noc-accent bg-noc-surface/70 font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {uiLayoutMode === 'studio' ? (
            <Wrench className="w-4 h-4" />
          ) : (
            <PanelLeft className="w-4 h-4" />
          )}
          <span>{uiLayoutMode === 'studio' ? 'Herram.' : mode === 'free' ? 'Equipos' : 'Guía/Eq.'}</span>
        </button>

        {uiLayoutMode === 'studio' ? (
          <button
            type="button"
            data-tour="task-toggle"
            onClick={() => toggleOrFocusPanel('task')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
              showTaskPanel
                ? 'text-noc-accent bg-noc-surface/70 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>Tarea</span>
          </button>
        ) : (
          <button
            type="button"
            data-tour="vlan-button"
            onClick={() => toggleOrFocusPanel('vlan')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
              showVlanView
                ? 'text-noc-accent bg-noc-surface/70 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>VLAN</span>
          </button>
        )}

        <button
          type="button"
          data-tour="inspector-toggle"
          onClick={() => toggleOrFocusPanel('right')}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            showRightPanel
              ? 'text-noc-accent bg-noc-surface/70 font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <PanelRight className="w-4 h-4" />
          <span className="truncate max-w-[64px]">
            {selectedDevice ? selectedDevice.name : 'CLI'}
          </span>
        </button>

        <button
          type="button"
          data-tour="packet-toggle"
          onClick={() => toggleOrFocusPanel('bottom')}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            showBottomBar
              ? 'text-noc-accent bg-noc-surface/70 font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>Paquetes</span>
          {activeLiveFlows.length > 0 && !liveTrafficPaused && (
            <span className="absolute top-1.5 left-3.5 w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          )}
          {traces.length > 0 && (
            <span className="absolute top-1 right-2.5 min-w-[14px] h-3.5 px-1 rounded-full bg-noc-accent text-noc-accent-text font-mono text-[9px] font-bold flex items-center justify-center tabular-nums">
              {traces.length}
            </span>
          )}
        </button>
      </nav>

      {/* Guía Interactiva paso a paso (Tutorial inicial y Tutoriales de Plugins) */}
      {mode === 'mission' && mission && tutorialSteps.length > 0 && !showCompletionModal && (
        <TutorialOverlay
          missionTitle={mission.title}
          steps={tutorialSteps}
          currentStepIndex={tutorialStepIndex}
          isOpen={tutorialOpen}
          isMobileLayout={isMobileLayout}
          uiLayoutMode={uiLayoutMode}
          panelState={{
            showLeftPanel,
            showTaskPanel,
            showRightPanel,
            showBottomBar,
          }}
          layoutTick={
            topology.devices.length +
            topology.links.length +
            (selectedDeviceId ? 1 : 0) +
            panelLayout.left.x +
            panelLayout.left.y +
            panelLayout.task.x +
            panelLayout.right.x +
            tutorialLayoutTick
          }
          onPrevStep={() => setTutorialStepIndex((p) => Math.max(0, p - 1))}
          onNextStep={() =>
            setTutorialStepIndex((p) => Math.min(tutorialSteps.length - 1, p + 1))
          }
          onRestart={() => {
            setTutorialStepIndex(0);
            setTutorialOpen(true);
          }}
          onMinimize={() => setTutorialOpen(false)}
          onReopen={() => setTutorialOpen(true)}
        />
      )}

      {/* Modal de Ayuda y Exportación de Esquema de Red + Prompt para IA */}
      <AiContextHelpModal
        isOpen={isAiHelpOpen}
        onClose={() => setIsAiHelpOpen(false)}
        topology={topology}
        activePacks={activePacks}
        scenarioMode={mode}
        scenarioTitle={
          mode === 'mission' && mission
            ? `Misión 0${mission.order}: ${mission.title}`
            : mode === 'challenge' && challenge
            ? `Desafío: ${challenge.title}`
            : mode === 'architect' && architectChallenge
            ? `Arquitectura Real: ${architectChallenge.title}`
            : 'Laboratorio en Modo Libre'
        }
        scenarioObjective={
          mode === 'mission' && mission
            ? mission.summary
            : mode === 'challenge' && challenge
            ? challenge.description
            : mode === 'architect' && architectChallenge
            ? architectChallenge.description
            : undefined
        }
        initialTab={aiModalInitialTab}
      />

      {/* Pantalla emergente al finalizar una misión */}
      <MissionCompletionModal
        isOpen={showCompletionModal && mode === 'mission'}
        mission={mission}
        evaluation={evaluation}
        hasNextMission={Boolean(hasNextMission && onNextMission)}
        deviceCount={topology.devices.length}
        linkCount={topology.links.length}
        onGoToMap={() => {
          setShowCompletionModal(false);
          onExitToHub();
        }}
        onStayInLevel={() => setShowCompletionModal(false)}
        onAdvanceNext={() => {
          setShowCompletionModal(false);
          onNextMission?.();
        }}
      />
    </div>
  );
};

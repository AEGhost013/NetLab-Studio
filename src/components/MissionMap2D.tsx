/**
 * @file MissionMap2D.tsx
 * @description Mapa 2D interactivo de misiones para pantallas móviles y vista plana:
 * nodos conectados por conductos SVG animados en ruta serpentina, paneo y zoom táctil/ratón,
 * selección por toque y dock inferior colapsable coherente con el Mapa 3D.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  GraduationCap,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { MissionDefinition, ThemeDefinition } from '../types/network';

interface MissionMap2DProps {
  missions: MissionDefinition[];
  completedMissionIds: string[];
  activeTheme: ThemeDefinition;
  allowDeleteCustom?: boolean;
  onStartMission: (mission: MissionDefinition, resumeAutosave?: boolean) => void;
  onDeleteCustomMission?: (id: string) => void;
}

interface NodeLayout2D {
  mission: MissionDefinition;
  index: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
  status: 'done' | 'next' | 'pending';
  isTutorial: boolean;
}

export const MissionMap2D: React.FC<MissionMap2DProps> = ({
  missions,
  completedMissionIds,
  activeTheme,
  allowDeleteCustom = false,
  onStartMission,
  onDeleteCustomMission,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 380, height: 520 });
  const [selectedMissionId, setSelectedMissionId] = useState<string>(missions[0]?.id || '');
  const [hudCollapsed, setHudCollapsed] = useState(false);

  const [camera, setCamera] = useState({ x: 0, y: 40, scale: 1 });
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    origCamX: number;
    origCamY: number;
    moved: boolean;
    missionId: string | null;
  } | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startScale: number;
    worldMidX: number;
    worldMidY: number;
  } | null>(null);
  const lastTapRef = useRef<{ missionId: string; ts: number } | null>(null);
  const initializedCenterRef = useRef(false);

  useEffect(() => {
    if (missions.length > 0 && !missions.some((m) => m.id === selectedMissionId)) {
      setSelectedMissionId(missions[0].id);
    }
  }, [missions, selectedMissionId]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setStageSize({ width: w, height: h });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isCompact = stageSize.width < 640;

  const layout = useMemo(() => {
    const cols = isCompact
      ? missions.length <= 1
        ? 1
        : 2
      : missions.length <= 2
      ? Math.max(1, missions.length)
      : 3;

    const nodeW = isCompact ? 148 : 178;
    const nodeH = isCompact ? 88 : 98;
    const colGap = isCompact ? 174 : 238;
    const rowGap = isCompact ? 136 : 160;
    const padX = 28;
    const padY = 28;
    const rows = Math.max(1, Math.ceil(missions.length / Math.max(1, cols)));

    const nodes: NodeLayout2D[] = missions.map((mission, idx) => {
      const row = Math.floor(idx / Math.max(1, cols));
      const rawCol = idx % Math.max(1, cols);
      const col = row % 2 === 0 ? rawCol : cols - 1 - rawCol;
      const cx = padX + col * colGap + nodeW / 2;
      const cy = padY + row * rowGap + nodeH / 2;

      const isDone = completedMissionIds.includes(mission.id);
      const prevDone = idx === 0 || completedMissionIds.includes(missions[idx - 1].id);
      const status: 'done' | 'next' | 'pending' = isDone
        ? 'done'
        : prevDone
        ? 'next'
        : 'pending';

      return {
        mission,
        index: idx,
        cx,
        cy,
        width: nodeW,
        height: nodeH,
        status,
        isTutorial: Boolean(mission.isTutorial || mission.tutorialSteps?.length),
      };
    });

    const worldWidth = padX * 2 + Math.max(0, cols - 1) * colGap + nodeW;
    const worldHeight = padY * 2 + Math.max(0, rows - 1) * rowGap + nodeH;

    return { nodes, worldWidth, worldHeight };
  }, [missions, completedMissionIds, isCompact]);

  const centerMap = useCallback(() => {
    const availW = Math.max(220, stageSize.width - 24);
    const bottomReserve = hudCollapsed ? 52 : isCompact ? 156 : 132;
    const topReserve = 48;
    const availH = Math.max(180, stageSize.height - topReserve - bottomReserve);

    const fitScale = Math.max(
      0.55,
      Math.min(1.15, Math.min(availW / layout.worldWidth, availH / layout.worldHeight))
    );
    const x = Math.round((stageSize.width - layout.worldWidth * fitScale) / 2);
    const y = Math.round(topReserve + (availH - layout.worldHeight * fitScale) / 2);

    setCamera({ x, y, scale: Number(fitScale.toFixed(3)) });
  }, [stageSize.width, stageSize.height, layout.worldWidth, layout.worldHeight, hudCollapsed, isCompact]);

  // Centrar automáticamente al montar o al cambiar la campaña de misiones
  useEffect(() => {
    initializedCenterRef.current = false;
  }, [missions]);

  useEffect(() => {
    if (stageSize.width <= 0 || stageSize.height <= 0) return;
    if (!initializedCenterRef.current) {
      initializedCenterRef.current = true;
      centerMap();
    }
  }, [stageSize.width, stageSize.height, centerMap]);

  const selectedMission =
    missions.find((m) => m.id === selectedMissionId) || missions[0] || null;

  const zoomBy = (factor: number, clientX?: number, clientY?: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    const anchorX =
      clientX !== undefined && rect ? clientX - rect.left : stageSize.width / 2;
    const anchorY =
      clientY !== undefined && rect ? clientY - rect.top : stageSize.height / 2;

    setCamera((prev) => {
      const nextScale = Math.max(0.45, Math.min(2.1, prev.scale * factor));
      const worldX = (anchorX - prev.x) / prev.scale;
      const worldY = (anchorY - prev.y) / prev.scale;
      return {
        scale: nextScale,
        x: anchorX - worldX * nextScale,
        y: anchorY - worldY * nextScale,
      };
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const rect = stageRef.current?.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - (rect?.left || 0);
      const midY = (pts[0].y + pts[1].y) / 2 - (rect?.top || 0);
      pinchRef.current = {
        startDist: Math.max(10, dist),
        startScale: cameraRef.current.scale,
        worldMidX: (midX - cameraRef.current.x) / cameraRef.current.scale,
        worldMidY: (midY - cameraRef.current.y) / cameraRef.current.scale,
      };
      panDragRef.current = null;
      return;
    }

    const nodeTarget = (e.target as HTMLElement).closest<HTMLElement>('[data-mission-node-id]');
    const missionId = nodeTarget?.dataset.missionNodeId || null;

    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origCamX: cameraRef.current.x,
      origCamY: cameraRef.current.y,
      moved: false,
      missionId,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignorar si no soporta capture
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const rect = stageRef.current?.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - (rect?.left || 0);
      const midY = (pts[0].y + pts[1].y) / 2 - (rect?.top || 0);
      const nextScale = Math.max(
        0.45,
        Math.min(2.1, pinchRef.current.startScale * (dist / pinchRef.current.startDist))
      );
      setCamera({
        scale: nextScale,
        x: midX - pinchRef.current.worldMidX * nextScale,
        y: midY - pinchRef.current.worldMidY * nextScale,
      });
      return;
    }

    const st = panDragRef.current;
    if (!st) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.moved && Math.hypot(dx, dy) > 6) {
      st.moved = true;
    }
    if (st.moved) {
      setCamera((prev) => ({
        ...prev,
        x: st.origCamX + dx,
        y: st.origCamY + dy,
      }));
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    const st = panDragRef.current;
    panDragRef.current = null;

    if (st && !st.moved && st.missionId) {
      setSelectedMissionId(st.missionId);
      const now = Date.now();
      const last = lastTapRef.current;
      if (last && last.missionId === st.missionId && now - last.ts < 340) {
        lastTapRef.current = null;
        const target = missions.find((m) => m.id === st.missionId);
        if (target) onStartMission(target, false);
      } else {
        lastTapRef.current = { missionId: st.missionId, ts: now };
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    zoomBy(factor, e.clientX, e.clientY);
  };

  if (missions.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-400">
        No hay misiones cargadas en esta sección todavía.
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onWheel={handleWheel}
      className="flex-1 relative w-full h-full min-h-[300px] overflow-hidden bg-noc-canvas noc-grid-bg select-none touch-none cursor-grab active:cursor-grabbing"
    >
      {/* Mundo 2D transformable (conductos SVG + nodos interactivos) */}
      <div
        style={{
          width: layout.worldWidth,
          height: layout.worldHeight,
          transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`,
          transformOrigin: '0 0',
        }}
        className="absolute top-0 left-0"
      >
        {/* Conductos curvos SVG conectando el recorrido de misiones */}
        <svg
          width={layout.worldWidth}
          height={layout.worldHeight}
          className="absolute inset-0 pointer-events-none overflow-visible"
        >
          {layout.nodes.slice(0, -1).map((a, i) => {
            const b = layout.nodes[i + 1];
            const isPrevDone = completedMissionIds.includes(a.mission.id);
            const isHighlight =
              a.mission.id === selectedMission?.id ||
              b.mission.id === selectedMission?.id ||
              isPrevDone;

            const dx = b.cx - a.cx;
            const dy = b.cy - a.cy;
            const sameRow = Math.abs(dy) < 20;
            const d = sameRow
              ? `M ${a.cx} ${a.cy} C ${a.cx + dx * 0.45} ${a.cy - 22}, ${b.cx - dx * 0.45} ${b.cy - 22}, ${b.cx} ${b.cy}`
              : `M ${a.cx} ${a.cy} C ${a.cx} ${a.cy + dy * 0.55}, ${b.cx} ${b.cy - dy * 0.55}, ${b.cx} ${b.cy}`;

            const strokeColor = isPrevDone
              ? '#10b981'
              : isHighlight
              ? activeTheme.colors.accent
              : '#334155';

            return (
              <g key={`${a.mission.id}-${b.mission.id}`}>
                <path
                  d={d}
                  fill="none"
                  stroke={strokeColor}
                  strokeOpacity={isPrevDone ? 0.45 : isHighlight ? 0.35 : 0.6}
                  strokeWidth={isPrevDone ? 6 : 4}
                  strokeLinecap="round"
                />
                <path
                  d={d}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isPrevDone ? 2.5 : 2}
                  strokeDasharray={isPrevDone ? undefined : '6 6'}
                  strokeLinecap="round"
                />
                {isHighlight && (
                  <circle
                    r={4}
                    fill={isPrevDone ? '#34d399' : activeTheme.colors.accent}
                  >
                    <animateMotion dur="2.2s" repeatCount="indefinite" path={d} />
                  </circle>
                )}
              </g>
            );
          })}
        </svg>

        {/* Nodos interactivos de cada misión */}
        {layout.nodes.map((node) => {
          const isSelected = node.mission.id === selectedMission?.id;
          const statusBorder = isSelected
            ? 'border-noc-accent shadow-[0_0_0_3px_rgba(56,189,248,0.22)] bg-noc-elevated'
            : node.status === 'done'
            ? 'border-emerald-500/65 bg-noc-surface'
            : node.status === 'next'
            ? 'border-amber-400/70 bg-noc-surface'
            : 'border-noc-border bg-noc-surface/90';

          return (
            <div
              key={node.mission.id}
              data-mission-node-id={node.mission.id}
              style={{
                left: node.cx - node.width / 2,
                top: node.cy - node.height / 2,
                width: node.width,
                height: node.height,
              }}
              className={`absolute rounded-xl border-2 px-3 py-2 flex flex-col justify-between transition-colors cursor-pointer shadow-lg ${statusBorder}`}
            >
              <div className="flex items-center justify-between gap-1.5 font-mono text-[10px] tabular-nums">
                <span className="inline-flex items-center gap-1 text-noc-accent font-semibold">
                  {node.isTutorial && (
                    <GraduationCap className="w-3 h-3 text-amber-300 shrink-0" />
                  )}
                  #{String(node.mission.order).padStart(2, '0')}
                </span>

                {node.status === 'done' ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-3 h-3" />
                    OK
                  </span>
                ) : node.status === 'next' ? (
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 font-semibold text-[9px]">
                    SIG.
                  </span>
                ) : (
                  <span className="text-slate-400 truncate max-w-[74px]">
                    {node.mission.level}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                    node.status === 'done'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                      : node.status === 'next'
                      ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                      : 'border-noc-border bg-noc-canvas text-slate-400'
                  }`}
                >
                  {node.status === 'done' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : node.isTutorial ? (
                    <GraduationCap className="w-3.5 h-3.5" />
                  ) : (
                    <Cpu className="w-3.5 h-3.5" />
                  )}
                </div>

                <div className="text-[11px] sm:text-xs font-medium text-slate-100 leading-tight line-clamp-2 min-w-0">
                  {node.mission.title}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Barra superior discreta de controles 2D */}
      <div
        style={{ backgroundColor: 'rgba(11, 17, 32, 0.88)' }}
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute top-2 left-2 sm:top-3 sm:left-3 z-10 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded border border-noc-border text-[10px] sm:text-[11px] text-slate-300 inline-flex items-center gap-2 sm:gap-2.5 max-w-[calc(100%-1rem)]"
      >
        <span className="sm:hidden truncate">Toca nodo · Arrastra mapa</span>
        <span className="hidden sm:inline">
          Clic: seleccionar · Doble clic: iniciar · Arrastrar: mover mapa
        </span>
        <div className="flex items-center gap-1 border-l border-noc-border pl-2 shrink-0">
          <button
            type="button"
            title="Alejar"
            onClick={() => zoomBy(0.86)}
            className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
          >
            <Minus className="w-3 h-3" />
          </button>
          <button
            type="button"
            title="Acercar"
            onClick={() => zoomBy(1.16)}
            className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={centerMap}
            className="ml-1 text-noc-accent hover:text-noc-accent-hover inline-flex items-center gap-1 font-medium cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            Centrar
          </button>
        </div>
      </div>

      {/* Dock inferior ergonómico y colapsable */}
      {selectedMission && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            maxWidth: 'min(900px, calc(100% - 1rem))',
            transform: hudCollapsed
              ? 'translate(-50%, calc(100% + 12px))'
              : 'translate(-50%, 0)',
          }}
          className="absolute bottom-2.5 sm:bottom-4 left-1/2 w-[calc(100%-1rem)] z-20 transition-transform duration-200"
        >
          <div className="flex justify-center mb-1">
            <button
              type="button"
              onClick={() => setHudCollapsed((c) => !c)}
              style={{
                backgroundColor: 'rgba(17, 24, 39, 0.94)',
                transform: hudCollapsed ? 'translateY(-36px)' : 'none',
              }}
              className="px-2.5 py-0.5 sm:py-1 rounded-t border border-noc-border text-[10px] sm:text-[11px] font-medium text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              {hudCollapsed ? (
                <>
                  <ChevronUp className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  <span>Ver Nivel</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  <span>Ocultar</span>
                </>
              )}
            </button>
          </div>

          <div
            style={{ backgroundColor: 'rgba(17, 24, 39, 0.95)' }}
            className="rounded-lg border border-noc-border px-3 py-2.5 sm:px-5 sm:py-3.5 shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4"
          >
            <div className="space-y-0.5 sm:space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-mono">
                {(selectedMission.isTutorial || Boolean(selectedMission.tutorialSteps?.length)) && (
                  <>
                    <span className="text-amber-300 font-semibold">
                      <span className="sm:hidden">TUTORIAL</span>
                      <span className="hidden sm:inline">TUTORIAL INTERACTIVO</span>
                    </span>
                    <span className="text-slate-500">·</span>
                  </>
                )}
                <span className="text-noc-accent font-semibold tabular-nums">
                  Misión {String(selectedMission.order).padStart(2, '0')} · {selectedMission.level}
                </span>
                <span className="hidden sm:inline text-slate-500">·</span>
                <span className="hidden sm:inline text-slate-300">{selectedMission.concept}</span>
                <span className="hidden sm:inline text-slate-500">·</span>
                <span className="hidden sm:inline text-slate-400 tabular-nums">
                  {selectedMission.assertions.length} objetivos ·{' '}
                  {selectedMission.initialTopology.devices.length} equipos
                </span>
                {completedMissionIds.includes(selectedMission.id) && (
                  <>
                    <span className="text-slate-500">·</span>
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" />
                      Completada
                    </span>
                  </>
                )}
              </div>
              <div className="font-display text-sm sm:text-base font-semibold text-slate-100 truncate">
                {selectedMission.title}
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 line-clamp-1 sm:line-clamp-2">
                {selectedMission.summary}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {allowDeleteCustom && selectedMission.isCustom && onDeleteCustomMission && (
                <button
                  type="button"
                  title="Eliminar misión JSON"
                  onClick={() => onDeleteCustomMission(selectedMission.id)}
                  className="p-2 text-slate-400 hover:text-red-400 border border-noc-border rounded-md cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onStartMission(selectedMission, false)}
                className={`w-full sm:w-auto px-4 py-2 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  selectedMission.isTutorial || Boolean(selectedMission.tutorialSteps?.length)
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text'
                }`}
              >
                <Play className="w-3.5 h-3.5" />
                {selectedMission.isTutorial || Boolean(selectedMission.tutorialSteps?.length)
                  ? 'Iniciar Tutorial'
                  : 'Iniciar Nivel'}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

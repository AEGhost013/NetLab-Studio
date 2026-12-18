/**
 * @file TopologyCanvas.tsx
 * @description Lienzo interactivo 2D de topología de red con soporte de planos arquitectónicos
 * (salas, racks MDF/IDF, muros con ductos, escala métrica), cables polilínea con puntos de ruta
 * (waypoints) arrastrables, herramienta de Ping rápido y animación de paquetes hop-by-hop.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Globe,
  Lock,
  Magnet,
  Maximize2,
  Minus,
  Monitor,
  Network,
  Plus,
  RotateCcw,
  Router,
  Server,
  Trash2,
  Unlink,
  Wifi,
} from 'lucide-react';
import {
  DeviceType,
  FloorplanWall,
  LinkMediaType,
  LivePacketPulse,
  NetworkDevice,
  NetworkLink,
  NetworkTopology,
  PacketHopStep,
  ThemeDefinition,
} from '../types/network';
import { findLinkOnInterface } from '../engine/networkEngine';
import {
  CANVAS_NODE_HEIGHT,
  CANVAS_NODE_WIDTH,
  evaluateLinkPhysicalStatus,
  findDeviceRack,
  getLinkPolylinePoints,
  isDeviceInsideRect,
} from '../engine/physicalArchitecture';

export type CanvasTool = 'select' | 'wire-cat6' | 'wire-fiber' | 'quick-ping';

interface TopologyCanvasProps {
  topology: NetworkTopology;
  activeTheme?: ThemeDefinition;
  selectedDeviceId: string | null;
  selectedLinkId: string | null;
  activeTool: CanvasTool;
  activeStep: PacketHopStep | null;
  pingSourceId: string | null;
  onSelectDevice: (id: string | null) => void;
  onSelectLink: (id: string | null) => void;
  onMoveDevice: (id: string, x: number, y: number) => void;
  onCreateLink: (
    fromDeviceId: string,
    fromInterface: string,
    toDeviceId: string,
    toInterface: string,
    media: LinkMediaType
  ) => void;
  onDeleteLink: (linkId: string) => void;
  onDeleteDevice: (deviceId: string) => void;
  onQuickPingStep: (deviceId: string) => void;
  onUpdateLinkWaypoints?: (linkId: string, waypoints: Array<{ x: number; y: number }>) => void;
  onToggleLinkMedia?: (linkId: string) => void;
  onChangeLinkInterfaces?: (linkId: string, side: 'from' | 'to', nextInterface: string) => void;
  livePulses?: LivePacketPulse[];
}

const NODE_WIDTH = CANVAS_NODE_WIDTH;
const NODE_HEIGHT = CANVAS_NODE_HEIGHT;

function DeviceIcon({ type, physicalRole }: { type: DeviceType; physicalRole?: 'ap' }) {
  if (physicalRole === 'ap') {
    return <Wifi className="w-4 h-4 text-teal-400" />;
  }
  switch (type) {
    case 'pc':
      return <Monitor className="w-4 h-4 text-sky-400" />;
    case 'switch':
      return <Network className="w-4 h-4 text-emerald-400" />;
    case 'router':
      return <Router className="w-4 h-4 text-amber-400" />;
    case 'server':
      return <Server className="w-4 h-4 text-indigo-400" />;
    case 'wan':
      return <Globe className="w-4 h-4 text-cyan-400" />;
  }
}

/** Divide un muro en tramos sólidos y aperturas de ductos autorizados */
function splitWallSegments(wall: FloorplanWall): {
  solidSegments: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  conduitSegments: Array<{ x1: number; y1: number; x2: number; y2: number; label?: string }>;
} {
  const openings = [...(wall.conduitOpenings || [])].sort(
    (a, b) => a.startRatio - b.startRatio
  );
  const lerpPt = (r: number) => ({
    x: wall.x1 + (wall.x2 - wall.x1) * r,
    y: wall.y1 + (wall.y2 - wall.y1) * r,
  });

  const solidSegments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const conduitSegments: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    label?: string;
  }> = [];

  let cursor = 0;
  for (const op of openings) {
    const startR = Math.max(cursor, Math.min(1, op.startRatio));
    const endR = Math.max(startR, Math.min(1, op.endRatio));
    if (startR > cursor + 0.005) {
      const p1 = lerpPt(cursor);
      const p2 = lerpPt(startR);
      solidSegments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
    }
    const c1 = lerpPt(startR);
    const c2 = lerpPt(endR);
    conduitSegments.push({
      x1: c1.x,
      y1: c1.y,
      x2: c2.x,
      y2: c2.y,
      label: op.label,
    });
    cursor = endR;
  }

  if (cursor < 0.995) {
    const p1 = lerpPt(cursor);
    const p2 = lerpPt(1);
    solidSegments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
  }

  return { solidSegments, conduitSegments };
}

/** Calcula punto sobre una polilínea en proporción t (0..1) */
function samplePolylineAt(
  pts: Array<{ x: number; y: number }>,
  t: number
): { x: number; y: number } {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1) return pts[0];
  let total = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    segLens.push(d);
    total += d;
  }
  if (total <= 0) return pts[0];
  const target = total * Math.max(0, Math.min(1, t));
  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    const len = segLens[i];
    if (acc + len >= target) {
      const localT = len > 0 ? (target - acc) / len : 0;
      return {
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * localT,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * localT,
      };
    }
    acc += len;
  }
  return pts[pts.length - 1];
}

export const TopologyCanvas: React.FC<TopologyCanvasProps> = ({
  topology,
  activeTheme,
  selectedDeviceId,
  selectedLinkId,
  activeTool,
  activeStep,
  pingSourceId,
  onSelectDevice,
  onSelectLink,
  onMoveDevice,
  onCreateLink,
  onDeleteLink,
  onDeleteDevice,
  onQuickPingStep,
  onUpdateLinkWaypoints,
  onToggleLinkMedia,
  onChangeLinkInterfaces,
  livePulses = [],
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [liveNow, setLiveNow] = useState<number>(() =>
    typeof performance !== 'undefined' ? performance.now() : 0
  );

  useEffect(() => {
    if (livePulses.length === 0) return;
    let rafId = 0;
    const stepFrame = () => {
      setLiveNow(performance.now());
      rafId = requestAnimationFrame(stepFrame);
    };
    rafId = requestAnimationFrame(stepFrame);
    return () => cancelAnimationFrame(rafId);
  }, [livePulses.length]);

  // Estado de cámara 2D (pan y zoom libre sobre plano técnico infinito)
  const [view, setView] = useState<{ x: number; y: number; scale: number }>({
    x: 0,
    y: 0,
    scale: 1,
  });
  const viewRef = useRef(view);
  viewRef.current = view;

  const [snapToGrid, setSnapToGrid] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);

  const [panning, setPanning] = useState<{
    startClientX: number;
    startClientY: number;
    startViewX: number;
    startViewY: number;
    moved: boolean;
    deselectOnClick: boolean;
  } | null>(null);

  const [dragging, setDragging] = useState<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const [draggingWaypoint, setDraggingWaypoint] = useState<{
    linkId: string;
    index: number;
  } | null>(null);

  const [wirePending, setWirePending] = useState<{
    deviceId: string;
    interfaceName: string;
  } | null>(null);

  const [dragWire, setDragWire] = useState<{
    fromDeviceId: string;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    hoverDeviceId: string | null;
    didDrag: boolean;
  } | null>(null);

  const [wireNotice, setWireNotice] = useState<string | null>(null);

  const [portPicker, setPortPicker] = useState<{
    deviceId: string;
    role: 'source' | 'target';
  } | null>(null);

  const isWiringTool = activeTool === 'wire-cat6' || activeTool === 'wire-fiber';
  const wireMedia: LinkMediaType = activeTool === 'wire-fiber' ? 'fiber' : 'cat6';
  const floorplan = topology.floorplan;
  const lastFitKeyRef = useRef<string | null>(null);
  const activePointersRef = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);

  const toWorld = useCallback((clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const v = viewRef.current;
    return {
      x: (clientX - rect.left - v.x) / v.scale,
      y: (clientY - rect.top - v.y) / v.scale,
    };
  }, []);

  const zoomAtPoint = useCallback((nextScaleRaw: number, clientX?: number, clientY?: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const prev = viewRef.current;
    const nextScale = Math.max(0.3, Math.min(2.4, Number(nextScaleRaw.toFixed(3))));
    const pivotX = clientX !== undefined ? clientX - rect.left : rect.width / 2;
    const pivotY = clientY !== undefined ? clientY - rect.top : rect.height / 2;
    const worldX = (pivotX - prev.x) / prev.scale;
    const worldY = (pivotY - prev.y) / prev.scale;
    setView({
      x: pivotX - worldX * nextScale,
      y: pivotY - worldY * nextScale,
      scale: nextScale,
    });
  }, []);

  const fitView = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const d of topology.devices) {
      minX = Math.min(minX, d.x);
      minY = Math.min(minY, d.y);
      maxX = Math.max(maxX, d.x + NODE_WIDTH);
      maxY = Math.max(maxY, d.y + NODE_HEIGHT);
    }

    if (floorplan) {
      for (const r of floorplan.rooms) {
        minX = Math.min(minX, r.x);
        minY = Math.min(minY, r.y);
        maxX = Math.max(maxX, r.x + r.width);
        maxY = Math.max(maxY, r.y + r.height);
      }
      for (const rack of floorplan.racks) {
        minX = Math.min(minX, rack.x);
        minY = Math.min(minY, rack.y);
        maxX = Math.max(maxX, rack.x + rack.width);
        maxY = Math.max(maxY, rack.y + rack.height);
      }
      for (const w of floorplan.walls) {
        minX = Math.min(minX, w.x1, w.x2);
        minY = Math.min(minY, w.y1, w.y2);
        maxX = Math.max(maxX, w.x1, w.x2);
        maxY = Math.max(maxY, w.y1, w.y2);
      }
    }

    if (!Number.isFinite(minX)) {
      setView({ x: 0, y: 0, scale: 1 });
      return;
    }

    const contentW = Math.max(220, maxX - minX);
    const contentH = Math.max(160, maxY - minY);
    const padX = Math.min(180, rect.width * 0.16);
    const padY = Math.min(130, rect.height * 0.18);
    const availW = Math.max(120, rect.width - padX);
    const availH = Math.max(120, rect.height - padY);
    const scale = Math.max(0.35, Math.min(1.15, Math.min(availW / contentW, availH / contentH)));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    setView({
      x: rect.width / 2 - centerX * scale,
      y: rect.height / 2 - centerY * scale,
      scale,
    });
  }, [floorplan, topology.devices]);

  const centerOnDevice = useCallback(
    (deviceId: string) => {
      const rect = containerRef.current?.getBoundingClientRect();
      const dev = topology.devices.find((d) => d.id === deviceId);
      if (!rect || !dev) return;
      const scale = Math.max(0.85, viewRef.current.scale);
      setView({
        x: rect.width / 2 - (dev.x + NODE_WIDTH / 2) * scale,
        y: rect.height / 2 - (dev.y + NODE_HEIGHT / 2) * scale,
        scale,
      });
    },
    [topology.devices]
  );

  // Encuadrar automáticamente al abrir o cambiar de mapa/plano físico
  const fpFitKey = floorplan
    ? `${floorplan.width}x${floorplan.height}:${floorplan.rooms.map((r) => r.id).join(',')}`
    : `nodes:${topology.devices.slice(0, 3).map((d) => d.id).join(',')}`;

  useEffect(() => {
    if (lastFitKeyRef.current !== fpFitKey) {
      lastFitKeyRef.current = fpFitKey;
      const timer = window.requestAnimationFrame(() => fitView());
      return () => window.cancelAnimationFrame(timer);
    }
  }, [fpFitKey, fitView]);

  // Limpiar estados de cableado pendientes al cambiar de herramienta
  useEffect(() => {
    if (!isWiringTool) {
      setWirePending(null);
      setPortPicker(null);
      setDragWire(null);
      setWireNotice(null);
    }
  }, [isWiringTool]);

  useEffect(() => {
    if (!wireNotice) return;
    const t = window.setTimeout(() => setWireNotice(null), 2600);
    return () => window.clearTimeout(t);
  }, [wireNotice]);

  // Zoom con rueda del mouse centrado en el puntero (y paneo con Shift+rueda)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.shiftKey) {
        const dx = Math.abs(e.deltaX) > 0 ? e.deltaX : e.deltaY;
        setView((prev) => ({
          ...prev,
          x: prev.x - dx * 0.8,
          y: prev.y - (Math.abs(e.deltaX) > 0 ? e.deltaY * 0.8 : 0),
        }));
        return;
      }
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      zoomAtPoint(viewRef.current.scale * factor, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [zoomAtPoint]);

  // Movilidad por teclado en vista 2D (Flechas, Espacio para pan, +, -, 0)
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName?.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return;
      if (e.code === 'Space') {
        setSpacePressed(true);
        return;
      }
      const step = e.shiftKey ? 120 : 48;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setView((prev) => ({ ...prev, x: prev.x + step }));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setView((prev) => ({ ...prev, x: prev.x - step }));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setView((prev) => ({ ...prev, y: prev.y + step }));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setView((prev) => ({ ...prev, y: prev.y - step }));
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomAtPoint(viewRef.current.scale * 1.15);
      } else if (e.key === '-') {
        e.preventDefault();
        zoomAtPoint(viewRef.current.scale * 0.87);
      } else if (e.key === '0') {
        e.preventDefault();
        fitView();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [fitView, zoomAtPoint]);

  const findFirstFreeIface = (deviceId: string): string | null => {
    const dev = topology.devices.find((d) => d.id === deviceId);
    if (!dev) return null;
    const free = dev.interfaces.find(
      (iface) => !findLinkOnInterface(topology, deviceId, iface.name)
    );
    return free ? free.name : null;
  };

  const startPanning = (e: React.PointerEvent, deselectOnClick: boolean) => {
    setPanning({
      startClientX: e.clientX,
      startClientY: e.clientY,
      startViewX: viewRef.current.x,
      startViewY: viewRef.current.y,
      moved: false,
      deselectOnClick,
    });
  };

  const handlePointerDownCaptureCanvas = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement | null)?.closest('[data-canvas-hud="true"]')) return;
    activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

    if (activePointersRef.current.size === 2) {
      // Segundo dedo activo: iniciar pinch-to-zoom y cancelar arrastres de un dedo
      setPanning(null);
      setDragging(null);
      setDragWire(null);
      setDraggingWaypoint(null);
      const pts = Array.from(activePointersRef.current.values());
      pinchRef.current = {
        dist: Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY),
        midX: (pts[0].clientX + pts[1].clientX) / 2,
        midY: (pts[0].clientY + pts[1].clientY) / 2,
      };
    }
  };

  const handlePointerDownNode = (e: React.PointerEvent, dev: NetworkDevice) => {
    e.stopPropagation();
    if (activePointersRef.current.size >= 2) return;

    // Botón central, derecho o barra Espaciadora permiten mover el mapa incluso sobre equipos
    if (e.button === 1 || e.button === 2 || (e.button === 0 && spacePressed)) {
      startPanning(e, false);
      return;
    }

    if (e.button !== 0) return;

    if (activeTool === 'quick-ping') {
      onQuickPingStep(dev.id);
      return;
    }

    if (isWiringTool) {
      if (!wirePending) {
        const w = toWorld(e.clientX, e.clientY);
        setPortPicker(null);
        setDragWire({
          fromDeviceId: dev.id,
          startX: w.x,
          startY: w.y,
          curX: w.x,
          curY: w.y,
          hoverDeviceId: null,
          didDrag: false,
        });
      } else if (wirePending.deviceId === dev.id) {
        setWirePending(null);
        setPortPicker(null);
      } else {
        setPortPicker({ deviceId: dev.id, role: 'target' });
      }
      return;
    }

    onSelectLink(null);
    onSelectDevice(dev.id);

    if (dev.positionLocked) {
      return;
    }

    const w = toWorld(e.clientX, e.clientY);
    setDragging({
      id: dev.id,
      offsetX: w.x - dev.x,
      offsetY: w.y - dev.y,
    });
  };

  const handlePointerMoveCanvas = (e: React.PointerEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    }

    // Gesto multi-toque: zoom pellizco + paneo con dos dedos
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY);
      const midX = (pts[0].clientX + pts[1].clientX) / 2;
      const midY = (pts[0].clientY + pts[1].clientY) / 2;

      if (pinchRef.current && pinchRef.current.dist > 5) {
        const prev = viewRef.current;
        const nextScale = Math.max(
          0.3,
          Math.min(2.4, prev.scale * (dist / pinchRef.current.dist))
        );
        const worldAtPrevMidX = (pinchRef.current.midX - rect.left - prev.x) / prev.scale;
        const worldAtPrevMidY = (pinchRef.current.midY - rect.top - prev.y) / prev.scale;
        setView({
          x: midX - rect.left - worldAtPrevMidX * nextScale,
          y: midY - rect.top - worldAtPrevMidY * nextScale,
          scale: nextScale,
        });
      }
      pinchRef.current = { dist, midX, midY };
      return;
    }

    if (panning) {
      const dx = e.clientX - panning.startClientX;
      const dy = e.clientY - panning.startClientY;
      const moved = panning.moved || Math.hypot(dx, dy) > 4;
      setPanning((prev) => (prev ? { ...prev, moved } : null));
      setView((prev) => ({
        ...prev,
        x: panning.startViewX + dx,
        y: panning.startViewY + dy,
      }));
      return;
    }

    // Paneo automático suave cerca de los bordes al arrastrar cables o equipos
    if (dragging || dragWire?.didDrag || draggingWaypoint) {
      const edgePad = 32;
      let edgeDx = 0;
      let edgeDy = 0;
      if (e.clientX - rect.left < edgePad) edgeDx = 8;
      else if (rect.right - e.clientX < edgePad) edgeDx = -8;
      if (e.clientY - rect.top < edgePad) edgeDy = 8;
      else if (rect.bottom - e.clientY < edgePad) edgeDy = -8;
      if (edgeDx !== 0 || edgeDy !== 0) {
        setView((prev) => ({ ...prev, x: prev.x + edgeDx, y: prev.y + edgeDy }));
      }
    }

    const w = toWorld(e.clientX, e.clientY);

    if (dragWire) {
      const movedDist = Math.hypot(w.x - dragWire.startX, w.y - dragWire.startY);
      const didDrag = dragWire.didDrag || movedDist * viewRef.current.scale > 6;
      const hovered = topology.devices.find(
        (d) =>
          d.id !== dragWire.fromDeviceId &&
          w.x >= d.x - 10 &&
          w.x <= d.x + NODE_WIDTH + 10 &&
          w.y >= d.y - 10 &&
          w.y <= d.y + NODE_HEIGHT + 10
      );
      setDragWire({
        ...dragWire,
        curX: w.x,
        curY: w.y,
        hoverDeviceId: hovered ? hovered.id : null,
        didDrag,
      });
      return;
    }

    if (draggingWaypoint && onUpdateLinkWaypoints) {
      const link = topology.links.find((l) => l.id === draggingWaypoint.linkId);
      if (!link) return;
      const snappedX = snapToGrid ? Math.round(w.x / 16) * 16 : Math.round(w.x);
      const snappedY = snapToGrid ? Math.round(w.y / 16) * 16 : Math.round(w.y);
      const clampedX = Math.max(-800, Math.min(2800, snappedX));
      const clampedY = Math.max(-800, Math.min(2000, snappedY));
      const nextWaypoints = [...(link.waypoints || [])];
      nextWaypoints[draggingWaypoint.index] = { x: clampedX, y: clampedY };
      onUpdateLinkWaypoints(link.id, nextWaypoints);
      return;
    }

    if (!dragging) return;
    const rawX = w.x - dragging.offsetX;
    const rawY = w.y - dragging.offsetY;
    const snappedX = snapToGrid ? Math.round(rawX / 16) * 16 : Math.round(rawX);
    const snappedY = snapToGrid ? Math.round(rawY / 16) * 16 : Math.round(rawY);
    const clampedX = Math.max(-800, Math.min(2800, snappedX));
    const clampedY = Math.max(-800, Math.min(2000, snappedY));
    onMoveDevice(dragging.id, clampedX, clampedY);
  };

  const handlePointerUpCanvas = (e?: React.PointerEvent) => {
    if (e) {
      activePointersRef.current.delete(e.pointerId);
    } else {
      activePointersRef.current.clear();
    }
    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    if (panning) {
      if (!panning.moved && panning.deselectOnClick && !isWiringTool && activeTool === 'select') {
        onSelectDevice(null);
        onSelectLink(null);
      }
      if (!panning.moved && panning.deselectOnClick) {
        setPortPicker(null);
      }
      setPanning(null);
    }

    if (dragWire) {
      const activeDrag = dragWire;
      setDragWire(null);
      if (!activeDrag.didDrag) {
        setPortPicker({ deviceId: activeDrag.fromDeviceId, role: 'source' });
      } else if (activeDrag.hoverDeviceId) {
        const fromIface = findFirstFreeIface(activeDrag.fromDeviceId);
        const toIface = findFirstFreeIface(activeDrag.hoverDeviceId);
        if (fromIface && toIface) {
          onCreateLink(
            activeDrag.fromDeviceId,
            fromIface,
            activeDrag.hoverDeviceId,
            toIface,
            wireMedia
          );
          setWirePending(null);
          setPortPicker(null);
        } else {
          setWireNotice(
            !fromIface
              ? 'El equipo origen no tiene puertos libres'
              : 'El equipo destino no tiene puertos libres'
          );
        }
      }
    }

    setDragging(null);
    setDraggingWaypoint(null);
  };

  const handlePickPort = (deviceId: string, ifaceName: string, role: 'source' | 'target') => {
    if (role === 'source') {
      setWirePending({ deviceId, interfaceName: ifaceName });
      setPortPicker(null);
    } else if (wirePending) {
      onCreateLink(
        wirePending.deviceId,
        wirePending.interfaceName,
        deviceId,
        ifaceName,
        wireMedia
      );
      setWirePending(null);
      setPortPicker(null);
    }
  };

  const selectedLink: NetworkLink | undefined = topology.links.find(
    (l) => l.id === selectedLinkId
  );
  const selectedLinkPhys =
    selectedLink && floorplan ? evaluateLinkPhysicalStatus(selectedLink, topology) : null;

  const handleAddWaypointOnSelected = () => {
    if (!selectedLink || !onUpdateLinkWaypoints) return;
    const pts = getLinkPolylinePoints(selectedLink, topology);
    if (pts.length < 2) return;
    let bestIdx = 0;
    let bestLen = -1;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      if (len > bestLen) {
        bestLen = len;
        bestIdx = i;
      }
    }
    const midPt = {
      x: Math.round((pts[bestIdx].x + pts[bestIdx + 1].x) / 2),
      y: Math.round((pts[bestIdx].y + pts[bestIdx + 1].y) / 2),
    };
    const nextWaypoints = [...(selectedLink.waypoints || [])];
    nextWaypoints.splice(bestIdx, 0, midPt);
    onUpdateLinkWaypoints(selectedLink.id, nextWaypoints);
  };

  let animatedDot: {
    x: number;
    y: number;
    label: string;
    status: PacketHopStep['status'];
  } | null = null;

  if (activeStep) {
    const activeLink = topology.links.find((l) => l.id === activeStep.linkId);
    if (activeLink) {
      const pts = getLinkPolylinePoints(activeLink, topology);
      const isForward = activeLink.fromDeviceId === activeStep.fromDeviceId;
      const t = activeStep.status === 'DROP' ? 0.52 : 0.65;
      const sample = samplePolylineAt(pts, isForward ? t : 1 - t);
      animatedDot = {
        x: sample.x,
        y: sample.y,
        label: activeStep.status === 'DROP' ? 'DROP' : activeStep.protocol,
        status: activeStep.status,
      };
    }
  }

  // Datos de cable elástico en vivo durante arrastre
  const dragWirePreview = (() => {
    if (!dragWire?.didDrag) return null;
    const srcDev = topology.devices.find((d) => d.id === dragWire.fromDeviceId);
    if (!srcDev) return null;
    const x1 = srcDev.x + NODE_WIDTH / 2;
    const y1 = srcDev.y + NODE_HEIGHT / 2;
    const tgtDev = dragWire.hoverDeviceId
      ? topology.devices.find((d) => d.id === dragWire.hoverDeviceId)
      : null;
    const x2 = tgtDev ? tgtDev.x + NODE_WIDTH / 2 : dragWire.curX;
    const y2 = tgtDev ? tgtDev.y + NODE_HEIGHT / 2 : dragWire.curY;
    const distPx = Math.hypot(x2 - x1, y2 - y1);
    const meters = floorplan ? Number((distPx * floorplan.metersPerPixel).toFixed(1)) : null;
    const overCat6 = Boolean(meters !== null && wireMedia === 'cat6' && meters > 100);
    return { x1, y1, x2, y2, meters, overCat6, snapped: Boolean(tgtDev) };
  })();

  const gridSizePx = 28 * view.scale;

  return (
    <div
      ref={containerRef}
      onPointerDownCapture={handlePointerDownCaptureCanvas}
      onPointerMove={handlePointerMoveCanvas}
      onPointerUp={handlePointerUpCanvas}
      onPointerCancel={handlePointerUpCanvas}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') handlePointerUpCanvas(e);
      }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (activePointersRef.current.size >= 2) return;
        if (e.button === 1 || e.button === 2) {
          e.preventDefault();
          startPanning(e, false);
          return;
        }
        if (e.button === 0 && (e.target === e.currentTarget || spacePressed)) {
          startPanning(e, e.target === e.currentTarget && !spacePressed);
        }
      }}
      style={{
        backgroundPosition: `${view.x}px ${view.y}px`,
        backgroundSize: `${gridSizePx}px ${gridSizePx}px`,
      }}
      className={`relative flex-1 noc-canvas-grid overflow-hidden select-none touch-none ${
        panning || spacePressed ? 'cursor-grabbing' : isWiringTool ? 'cursor-crosshair' : 'cursor-grab'
      }`}
    >
      {/* Indicador discreto de modo de herramienta activo */}
      {(isWiringTool || activeTool === 'quick-ping' || wireNotice) && (
        <div
          data-canvas-hud="true"
          className="absolute top-12 left-2 right-2 sm:top-3 sm:left-3 sm:right-auto sm:max-w-md z-20 px-2.5 sm:px-3 py-1.5 rounded-md bg-noc-surface/95 border border-noc-border text-[11px] sm:text-xs text-slate-200 flex items-center justify-between gap-2.5"
        >
          {wireNotice ? (
            <span className="text-amber-300 font-medium">{wireNotice}</span>
          ) : isWiringTool ? (
            <span>
              {wirePending
                ? `Cable ${wireMedia.toUpperCase()}: toca equipo destino (${wirePending.interfaceName})`
                : `Cableado (${wireMedia.toUpperCase()}): arrastra de equipo a equipo o toca para puerto`}
            </span>
          ) : (
            <span>
              {pingSourceId
                ? 'Ping rápido: toca el equipo destino'
                : 'Ping rápido: toca el equipo origen'}
            </span>
          )}
          {(wirePending || portPicker) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setWirePending(null);
                setPortPicker(null);
              }}
              className="text-noc-accent hover:text-noc-accent-hover font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
          )}
        </div>
      )}

      {/* Controles compactos de movilidad 2D en esquina superior derecha */}
      <div
        data-canvas-hud="true"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute top-2 right-2 sm:top-3 sm:right-3 z-20 flex items-center gap-0.5 sm:gap-1 p-1 rounded-md bg-noc-surface/95 border border-noc-border shadow-lg"
      >
        <button
          type="button"
          title="Alejar vista (-)"
          onClick={() => zoomAtPoint(view.scale * 0.85)}
          className="p-1.5 text-slate-300 hover:text-white rounded cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          title="Restablecer zoom 100%"
          onClick={() => zoomAtPoint(1)}
          className="px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-mono tabular-nums text-slate-200 hover:text-noc-accent rounded cursor-pointer"
        >
          {Math.round(view.scale * 100)}%
        </button>
        <button
          type="button"
          title="Acercar vista (+)"
          onClick={() => zoomAtPoint(view.scale * 1.18)}
          className="p-1.5 text-slate-300 hover:text-white rounded cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <span className="w-px h-4 bg-noc-border mx-0.5" />
        <button
          type="button"
          title="Encuadrar toda la topología (0)"
          onClick={fitView}
          className="px-1.5 sm:px-2 py-1 text-[11px] font-medium text-slate-200 hover:text-noc-accent rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Maximize2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
          <span className="hidden sm:inline">Encuadrar</span>
        </button>
        {selectedDeviceId && (
          <button
            type="button"
            title="Centrar vista en equipo seleccionado"
            onClick={() => centerOnDevice(selectedDeviceId)}
            className="px-1.5 sm:px-2 py-1 text-[11px] font-medium text-sky-300 hover:text-sky-200 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Crosshair className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
            <span className="hidden sm:inline">Centrar</span>
          </button>
        )}
        <button
          type="button"
          title="Alinear equipos a cuadrícula de 16px"
          onClick={() => setSnapToGrid((prev) => !prev)}
          className={`px-1.5 sm:px-2 py-1 text-[11px] font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
            snapToGrid
              ? 'bg-noc-accent text-noc-accent-text font-semibold'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Magnet className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
          <span className="hidden sm:inline">Imán</span>
        </button>
      </div>

      {/* Capa Mundo 2D con transformación Pan + Zoom */}
      <div
        style={{
          transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`,
          transformOrigin: '0 0',
        }}
        className="absolute inset-0 pointer-events-none"
      >
        {/* Capa SVG de Plano Arquitectónico, Enlaces y Paquetes */}
        <svg className="absolute inset-0 w-full h-full overflow-visible pointer-events-none">
        {/* Plano Arquitectónico 2D (Salas, Racks MDF/IDF, Muros y Ductos) */}
        {floorplan && (
          <g aria-label="Plano Arquitectónico">
            {/* Salas */}
            {floorplan.rooms.map((room) => {
              const fillMap: Record<string, string> = {
                mdf: 'rgba(14, 165, 233, 0.08)',
                idf: 'rgba(16, 185, 129, 0.08)',
                server_room: 'rgba(99, 102, 241, 0.08)',
                hallway: 'rgba(148, 163, 184, 0.05)',
                yard: 'rgba(245, 158, 11, 0.05)',
                warehouse: 'rgba(51, 65, 85, 0.14)',
                office: 'rgba(30, 41, 59, 0.22)',
              };
              return (
                <g key={room.id}>
                  <rect
                    x={room.x}
                    y={room.y}
                    width={room.width}
                    height={room.height}
                    rx={4}
                    fill={room.color || fillMap[room.roomType] || 'rgba(30,41,59,0.2)'}
                    stroke="#334155"
                    strokeWidth={1}
                    strokeDasharray={room.roomType === 'yard' ? '6 4' : undefined}
                  />
                  <text
                    x={room.x + 8}
                    y={room.y + 15}
                    className="fill-slate-400 text-[10px] font-mono uppercase tracking-wider"
                  >
                    {room.name}
                  </text>
                </g>
              );
            })}

            {/* Racks MDF / IDF */}
            {floorplan.racks.map((rack) => {
              const occupied = topology.devices.some((d) => isDeviceInsideRect(d, rack));
              const rackStroke =
                rack.rackType === 'MDF'
                  ? '#38BDF8'
                  : occupied
                  ? '#10B981'
                  : '#94A3B8';
              return (
                <g key={rack.id}>
                  <rect
                    x={rack.x}
                    y={rack.y}
                    width={rack.width}
                    height={rack.height}
                    rx={4}
                    fill="rgba(15, 23, 42, 0.55)"
                    stroke={rackStroke}
                    strokeWidth={1.5}
                    strokeDasharray="5 3"
                  />
                  <text
                    x={rack.x + 8}
                    y={rack.y + 14}
                    fill={rackStroke}
                    className="text-[10px] font-mono font-semibold"
                  >
                    {rack.name} ({rack.rackType})
                  </text>
                  <text
                    x={rack.x + rack.width - 8}
                    y={rack.y + 14}
                    textAnchor="end"
                    className="fill-slate-400 text-[9px] font-mono"
                  >
                    {rack.included
                      ? 'Base'
                      : occupied
                      ? `+$${rack.installCost} Activo`
                      : `+$${rack.installCost} si usas`}
                  </text>
                </g>
              );
            })}

            {/* Muros estructurales con aperturas de ducto */}
            {floorplan.walls.map((wall) => {
              const { solidSegments, conduitSegments } = splitWallSegments(wall);
              return (
                <g key={wall.id}>
                  {solidSegments.map((seg, i) => (
                    <line
                      key={`${wall.id}_s_${i}`}
                      x1={seg.x1}
                      y1={seg.y1}
                      x2={seg.x2}
                      y2={seg.y2}
                      stroke={wall.strictBlock ? '#E11D48' : '#F97316'}
                      strokeWidth={6}
                      strokeLinecap="round"
                      opacity={0.78}
                    />
                  ))}
                  {conduitSegments.map((cond, i) => {
                    const mx = (cond.x1 + cond.x2) / 2;
                    const my = (cond.y1 + cond.y2) / 2;
                    return (
                      <g key={`${wall.id}_c_${i}`}>
                        <line
                          x1={cond.x1}
                          y1={cond.y1}
                          x2={cond.x2}
                          y2={cond.y2}
                          stroke="#10B981"
                          strokeWidth={8}
                          strokeDasharray="3 3"
                          opacity={0.85}
                        />
                        {cond.label && (
                          <g transform={`translate(${mx}, ${my})`}>
                            <rect
                              x={-36}
                              y={-8}
                              width={72}
                              height={16}
                              rx={3}
                              fill="#064E3B"
                              stroke="#10B981"
                              strokeWidth={1}
                            />
                            <text
                              x={0}
                              y={3}
                              textAnchor="middle"
                              className="fill-emerald-200 text-[8px] font-mono font-semibold"
                            >
                              {cond.label}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </g>
        )}

        {/* Enlaces de Red (Polilínea con waypoints) */}
        {topology.links.map((link) => {
          const pts = getLinkPolylinePoints(link, topology);
          if (pts.length < 2) return null;
          const ptsStr = pts.map((p) => `${p.x},${p.y}`).join(' ');
          const midPt = samplePolylineAt(pts, 0.5);

          const devA = topology.devices.find((d) => d.id === link.fromDeviceId);
          const devB = topology.devices.find((d) => d.id === link.toDeviceId);
          const ifA = devA?.interfaces.find((i) => i.name === link.fromInterface);
          const ifB = devB?.interfaces.find((i) => i.name === link.toInterface);
          const isUp = Boolean(ifA?.adminUp && ifB?.adminUp);
          const isSelected = link.id === selectedLinkId;
          const isActiveStepLink = activeStep?.linkId === link.id;

          const phys = floorplan ? evaluateLinkPhysicalStatus(link, topology) : null;
          const hasPhysicalError = Boolean(
            phys && (phys.exceedsCat6Limit || phys.blockedByWall)
          );
          const hasWallPenalty = Boolean(
            phys && !phys.blockedByWall && phys.wallViolations.length > 0
          );

          const accentHex = activeTheme?.colors.accent || '#38BDF8';
          const strokeColor = isActiveStepLink
            ? activeStep?.status === 'DROP'
              ? '#EF4444'
              : accentHex
            : hasPhysicalError
            ? '#EF4444'
            : hasWallPenalty
            ? '#F97316'
            : isSelected
            ? accentHex
            : !isUp
            ? '#64748B'
            : link.media === 'fiber'
            ? '#F59E0B'
            : activeTheme?.colors.border || '#38BDF8';

          const labelText = phys
            ? `${link.media === 'fiber' ? 'FO' : 'C6'} ${phys.lengthMeters}m · $${phys.cableCost}${
                phys.exceedsCat6Limit
                  ? ' (>100m!)'
                  : phys.blockedByWall
                  ? ' (MURO!)'
                  : phys.civilPenaltyCost > 0
                  ? ` (+$${phys.civilPenaltyCost})`
                  : ''
              }`
            : `${link.fromInterface} ↔ ${link.toInterface}`;
          const labelW = Math.max(76, labelText.length * 5.8 + 14);

          return (
            <g key={link.id}>
              {/* Área invisible más ancha para facilitar clic */}
              <polyline
                points={ptsStr}
                fill="none"
                stroke="transparent"
                strokeWidth={16}
                className="pointer-events-auto cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectDevice(null);
                  onSelectLink(link.id);
                }}
              />
              <polyline
                points={ptsStr}
                fill="none"
                stroke={strokeColor}
                strokeWidth={isActiveStepLink || isSelected || hasPhysicalError ? 3 : 2}
                strokeLinejoin="round"
                strokeDasharray={!isUp ? '5 5' : link.media === 'fiber' ? '8 3' : undefined}
              />
              <rect
                x={midPt.x - labelW / 2}
                y={midPt.y - 9}
                width={labelW}
                height={18}
                rx={3}
                fill={
                  hasPhysicalError
                    ? '#450A0A'
                    : hasWallPenalty
                    ? '#431407'
                    : activeTheme?.colors.canvas || '#0B1120'
                }
                stroke={
                  hasPhysicalError
                    ? '#EF4444'
                    : hasWallPenalty
                    ? '#F97316'
                    : activeTheme?.colors.border || '#263349'
                }
                strokeWidth={1}
              />
              <text
                x={midPt.x}
                y={midPt.y + 3.5}
                textAnchor="middle"
                className={`text-[9px] font-mono tabular-nums ${
                  hasPhysicalError
                    ? 'fill-red-300 font-semibold'
                    : hasWallPenalty
                    ? 'fill-orange-300'
                    : 'fill-slate-300'
                }`}
              >
                {labelText}
              </text>

              {/* Puntos de cruce ilegales sobre muros */}
              {phys?.wallViolations.map((wv, idx) => (
                <g
                  key={`${link.id}_wv_${idx}`}
                  transform={`translate(${wv.crossingPoint.x}, ${wv.crossingPoint.y})`}
                >
                  <circle r={6} fill="#EF4444" stroke="#0B1120" strokeWidth={1.5} />
                  <text
                    y={3}
                    textAnchor="middle"
                    className="fill-white text-[8px] font-bold font-mono"
                  >
                    !
                  </text>
                </g>
              ))}

              {/* Handles arrastrables para waypoints cuando el enlace está seleccionado */}
              {isSelected &&
                (link.waypoints || []).map((wp, wpIdx) => (
                  <g
                    key={`${link.id}_wp_${wpIdx}`}
                    transform={`translate(${wp.x}, ${wp.y})`}
                    className="pointer-events-auto cursor-move"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDraggingWaypoint({ linkId: link.id, index: wpIdx });
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (!onUpdateLinkWaypoints) return;
                      const next = (link.waypoints || []).filter((_, i) => i !== wpIdx);
                      onUpdateLinkWaypoints(link.id, next);
                    }}
                  >
                    <circle
                      r={8}
                      fill="#F59E0B"
                      stroke="#0B1120"
                      strokeWidth={2}
                    />
                    <text
                      y={3}
                      textAnchor="middle"
                      className="fill-slate-950 text-[8px] font-bold font-mono"
                    >
                      {wpIdx + 1}
                    </text>
                  </g>
                ))}
            </g>
          );
        })}

        {/* Cable elástico en vivo al arrastrar entre equipos */}
        {dragWirePreview && (
          <g className="pointer-events-none">
            <line
              x1={dragWirePreview.x1}
              y1={dragWirePreview.y1}
              x2={dragWirePreview.x2}
              y2={dragWirePreview.y2}
              stroke={
                dragWirePreview.overCat6
                  ? '#EF4444'
                  : dragWirePreview.snapped
                  ? '#10B981'
                  : wireMedia === 'fiber'
                  ? '#F59E0B'
                  : '#38BDF8'
              }
              strokeWidth={3}
              strokeDasharray={dragWirePreview.snapped ? undefined : '6 4'}
              strokeLinecap="round"
            />
            <circle
              cx={dragWirePreview.x2}
              cy={dragWirePreview.y2}
              r={5}
              fill={dragWirePreview.snapped ? '#10B981' : '#38BDF8'}
            />
            {dragWirePreview.meters !== null && (
              <g
                transform={`translate(${(dragWirePreview.x1 + dragWirePreview.x2) / 2}, ${
                  (dragWirePreview.y1 + dragWirePreview.y2) / 2 - 14
                })`}
              >
                <rect
                  x={-28}
                  y={-9}
                  width={56}
                  height={18}
                  rx={4}
                  fill={dragWirePreview.overCat6 ? '#450A0A' : '#0B1120'}
                  stroke={dragWirePreview.overCat6 ? '#EF4444' : '#38BDF8'}
                  strokeWidth={1}
                />
                <text
                  x={0}
                  y={3.5}
                  textAnchor="middle"
                  className={`text-[9px] font-mono font-semibold tabular-nums ${
                    dragWirePreview.overCat6 ? 'fill-red-300' : 'fill-sky-300'
                  }`}
                >
                  {dragWirePreview.meters}m
                </text>
              </g>
            )}
          </g>
        )}

        {/* Paquete animado sobre el enlace activo */}
        {animatedDot && (
          <g transform={`translate(${animatedDot.x}, ${animatedDot.y})`}>
            <rect
              x={-24}
              y={-11}
              width={48}
              height={22}
              rx={4}
              fill={
                animatedDot.status === 'DROP'
                  ? '#EF4444'
                  : animatedDot.status === 'BROADCAST'
                  ? '#F59E0B'
                  : '#0EA5E9'
              }
            />
            <text
              x={0}
              y={3.5}
              textAnchor="middle"
              className="fill-slate-950 font-mono text-[10px] font-bold"
            >
              {animatedDot.label}
            </text>
          </g>
        )}

        {/* Pulsos de tráfico HTTP/HTTPS en tiempo real */}
        {livePulses.map((pulse) => {
          if (liveNow < pulse.startTime || liveNow > pulse.startTime + pulse.durationMs) {
            return null;
          }
          const link = topology.links.find((l) => l.id === pulse.linkId);
          if (!link) return null;
          const pts = getLinkPolylinePoints(link, topology);
          if (pts.length < 2) return null;
          const rawProgress = Math.min(1, Math.max(0, (liveNow - pulse.startTime) / pulse.durationMs));
          const progress = pulse.status === 'DROP' ? Math.min(rawProgress, 0.52) : rawProgress;
          const isForward = link.fromDeviceId === pulse.fromDeviceId;
          const pt = samplePolylineAt(pts, isForward ? progress : 1 - progress);
          const color =
            pulse.status === 'DROP'
              ? '#EF4444'
              : pulse.protocol === 'HTTPS'
              ? '#10B981'
              : '#F59E0B';
          const badge = pulse.status === 'DROP' ? 'DROP' : pulse.protocol;
          return (
            <g
              key={pulse.id}
              transform={`translate(${pt.x}, ${pt.y})`}
              className="pointer-events-none"
            >
              <circle r={10} fill={color} opacity={0.28} />
              <rect
                x={-18}
                y={-8}
                width={36}
                height={16}
                rx={8}
                fill={color}
                stroke="#0B1120"
                strokeWidth={1.2}
              />
              <text
                x={0}
                y={3}
                textAnchor="middle"
                className="fill-slate-950 font-mono text-[8px] font-bold"
              >
                {badge}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Nodos del Lienzo dentro de la capa Mundo transformada */}
      {topology.devices.map((dev) => {
        const isSelected = dev.id === selectedDeviceId;
        const isWireSource =
          wirePending?.deviceId === dev.id ||
          (dragWire?.didDrag && dragWire.fromDeviceId === dev.id);
        const isWireTarget = dragWire?.didDrag && dragWire.hoverDeviceId === dev.id;
        const isPingSrc = pingSourceId === dev.id;
        const rack = findDeviceRack(dev, floorplan);
        const primaryIp =
          dev.interfaces.find((i) => i.ip)?.ip ||
          dev.interfaces.flatMap((i) => i.subinterfaces).find((s) => s.ip)?.ip;

        return (
          <div
            key={dev.id}
            data-tour-device={dev.name}
            style={{ left: dev.x, top: dev.y, width: NODE_WIDTH, minHeight: NODE_HEIGHT }}
            onPointerDown={(e) => handlePointerDownNode(e, dev)}
            onClick={(e) => e.stopPropagation()}
            className={`pointer-events-auto absolute rounded-md border bg-noc-surface px-3 py-2.5 transition-colors ${
              isWiringTool
                ? 'cursor-crosshair'
                : spacePressed
                ? 'cursor-grab'
                : dev.positionLocked
                ? 'cursor-pointer'
                : 'cursor-grab active:cursor-grabbing'
            } ${
              isWireTarget
                ? 'border-emerald-400 bg-noc-elevated ring-2 ring-emerald-400/40'
                : isSelected
                ? 'border-noc-accent bg-noc-elevated'
                : isWireSource || isPingSrc
                ? 'border-amber-400 bg-noc-elevated'
                : 'border-noc-border hover:border-slate-500'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <DeviceIcon type={dev.type} physicalRole={dev.physicalRole} />
                <span className="text-xs font-semibold text-slate-100 truncate">
                  {dev.name}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {dev.positionLocked && (
                  <span title="Equipo fijo en el plano físico (no desplazable)">
                    <Lock className="w-3 h-3 text-amber-400" />
                  </span>
                )}
                {isSelected && !dev.locked && (
                  <button
                    type="button"
                    title="Eliminar equipo"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteDevice(dev.id);
                    }}
                    className="text-slate-500 hover:text-red-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="mt-1.5 font-mono text-[10px] text-slate-400 tabular-nums truncate">
              {dev.type === 'switch'
                ? `${dev.interfaces.length} puertos L2`
                : primaryIp || 'Sin IP asignada'}
            </div>
            {(dev.vendorBrand || rack || dev.physicalRole === 'ap') && (
              <div className="mt-0.5 font-mono text-[9px] text-noc-accent truncate">
                {rack
                  ? `[${rack.rackType}] ${rack.name}`
                  : dev.physicalRole === 'ap'
                  ? 'AP Techo PoE'
                  : `${dev.vendorBrand} · TTL ${dev.defaultTtl ?? 64}`}
              </div>
            )}

            {/* Selector de puerto al cablear */}
            {portPicker?.deviceId === dev.id && (
              <div
                data-canvas-hud="true"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="absolute left-0 top-full mt-1.5 z-30 w-44 rounded-md border border-noc-border bg-noc-elevated p-2 space-y-1 shadow-xl"
              >
                <div className="text-[10px] font-semibold text-slate-300 pb-1 border-b border-noc-border">
                  {portPicker.role === 'source' ? 'Puerto origen:' : 'Puerto destino:'}
                </div>
                {dev.interfaces.map((iface) => {
                  const busy = Boolean(findLinkOnInterface(topology, dev.id, iface.name));
                  return (
                    <button
                      key={iface.id}
                      type="button"
                      disabled={busy}
                      onClick={() => handlePickPort(dev.id, iface.name, portPicker.role)}
                      className={`w-full px-2 py-1 text-left font-mono text-[11px] rounded flex items-center justify-between ${
                        busy
                          ? 'text-slate-500 cursor-not-allowed'
                          : 'text-slate-100 hover:bg-noc-accent hover:text-noc-accent-text cursor-pointer'
                      }`}
                    >
                      <span>{iface.name}</span>
                      <span className="text-[9px]">{busy ? 'OCUPADO' : 'LIBRE'}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      </div>

      {/* Guía discreta de navegación 2D */}
      <div className="absolute bottom-3 left-3 z-10 px-2.5 py-1 rounded bg-noc-surface/90 border border-noc-border text-[10px] text-slate-400 pointer-events-none hidden md:block">
        Arrastrar fondo / Clic der.: mover vista · Rueda: zoom · Flechas: desplazar · 0: encuadrar
      </div>

      {/* Leyenda de escala métrica cuando hay plano físico */}
      {floorplan && !selectedLink && (
        <div className="absolute bottom-3 right-3 z-10 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded bg-noc-surface/90 border border-noc-border flex items-center gap-2 sm:gap-3 text-[10px] font-mono text-slate-300 tabular-nums pointer-events-none">
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-[42px] sm:w-[60px] h-1.5 border-x border-b border-noc-accent" />
            <span>{((floorplan ? 60 : 60) * floorplan.metersPerPixel).toFixed(1)} m</span>
          </div>
          <span className="text-slate-500 hidden sm:inline">·</span>
          <span className="text-emerald-400 hidden sm:inline">Ductos</span>
          <span className="text-rose-400 hidden sm:inline">Muros</span>
        </div>
      )}

      {/* Mensaje cuando el lienzo está vacío */}
      {topology.devices.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none p-4">
          <div className="max-w-sm text-center p-5 sm:p-6 rounded-lg border border-noc-border bg-noc-surface/90 space-y-2">
            <p className="font-display text-sm font-semibold text-slate-200">
              Lienzo de Topología Vacío
            </p>
            <p className="text-xs text-slate-400">
              Añade PCs, Switches, Routers o Servidores y conéctalos arrastrando cables Cat6 o Fibra.
            </p>
          </div>
        </div>
      )}

      {/* Popover de enlace seleccionado con métricas físicas, selector de puertos y waypoints */}
      {selectedLink && (() => {
        const fromDev = topology.devices.find((d) => d.id === selectedLink.fromDeviceId);
        const toDev = topology.devices.find((d) => d.id === selectedLink.toDeviceId);
        const fromOptions = fromDev
          ? fromDev.interfaces.filter(
              (i) =>
                i.name === selectedLink.fromInterface ||
                !findLinkOnInterface(topology, fromDev.id, i.name)
            )
          : [];
        const toOptions = toDev
          ? toDev.interfaces.filter(
              (i) =>
                i.name === selectedLink.toInterface ||
                !findLinkOnInterface(topology, toDev.id, i.name)
            )
          : [];

        return (
          <div
            data-canvas-hud="true"
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-2 left-2 right-2 sm:bottom-auto sm:top-12 sm:left-1/2 sm:-translate-x-1/2 sm:right-auto z-30 p-2 sm:p-2.5 rounded-md border border-noc-border bg-noc-surface flex flex-wrap items-center gap-2 text-xs shadow-xl sm:max-w-[92%]"
          >
            <div className="font-mono text-slate-200 tabular-nums flex items-center gap-1.5">
              <span>{selectedLink.media.toUpperCase()} ·</span>
              {onChangeLinkInterfaces && fromOptions.length > 0 ? (
                <select
                  aria-label="Puerto origen"
                  value={selectedLink.fromInterface}
                  onChange={(e) => onChangeLinkInterfaces(selectedLink.id, 'from', e.target.value)}
                  className="bg-noc-elevated border border-noc-border rounded px-1.5 py-0.5 text-[11px] text-slate-100 cursor-pointer"
                >
                  {fromOptions.map((i) => (
                    <option key={i.id} value={i.name}>
                      {fromDev?.name}:{i.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span>{selectedLink.fromInterface}</span>
              )}
              <span className="text-slate-400">↔</span>
              {onChangeLinkInterfaces && toOptions.length > 0 ? (
                <select
                  aria-label="Puerto destino"
                  value={selectedLink.toInterface}
                  onChange={(e) => onChangeLinkInterfaces(selectedLink.id, 'to', e.target.value)}
                  className="bg-noc-elevated border border-noc-border rounded px-1.5 py-0.5 text-[11px] text-slate-100 cursor-pointer"
                >
                  {toOptions.map((i) => (
                    <option key={i.id} value={i.name}>
                      {toDev?.name}:{i.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span>{selectedLink.toInterface}</span>
              )}
              {selectedLinkPhys && (
                <span className="ml-1 text-sky-300">
                  ({selectedLinkPhys.lengthMeters} m · ${selectedLinkPhys.cableCost})
                </span>
              )}
            </div>

            {selectedLinkPhys?.reason && (
              <div className="inline-flex items-center gap-1 text-[11px] font-medium text-red-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{selectedLinkPhys.reason}</span>
              </div>
            )}

            {floorplan && onUpdateLinkWaypoints && (
              <>
                <button
                  type="button"
                  onClick={handleAddWaypointOnSelected}
                  title="Agrega un nodo intermedio para doblar el cable por un ducto (doble clic para borrar un nodo)"
                  className="px-2.5 py-1 text-xs font-medium text-amber-300 hover:text-amber-200 border border-amber-500/40 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  Punto de ruta
                </button>
                {(selectedLink.waypoints?.length || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdateLinkWaypoints(selectedLink.id, [])}
                    className="px-2 py-1 text-xs font-medium text-slate-300 hover:text-white border border-noc-border rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Recto
                  </button>
                )}
              </>
            )}

            {floorplan && onToggleLinkMedia && (
              <button
                type="button"
                onClick={() => onToggleLinkMedia(selectedLink.id)}
                className="px-2.5 py-1 text-xs font-medium text-sky-300 hover:text-sky-200 border border-sky-500/40 rounded cursor-pointer whitespace-nowrap"
              >
                Cambiar a {selectedLink.media === 'cat6' ? 'Fibra' : 'Cat6'}
              </button>
            )}

            <button
              type="button"
              onClick={() => onDeleteLink(selectedLink.id)}
              className="px-2.5 py-1 text-xs font-medium text-red-300 hover:text-red-200 border border-red-500/40 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Unlink className="w-3 h-3" />
              Desconectar
            </button>
          </div>
        );
      })()}
    </div>
  );
};

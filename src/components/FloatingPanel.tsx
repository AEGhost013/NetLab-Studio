/**
 * @file FloatingPanel.tsx
 * @description Contenedor de ventana flotante arrastrable y redimensionable desde sus 8 bordes/esquinas.
 * Soporta apilamiento por foco (z-index), límites seguros dentro del área de trabajo y
 * aislamiento de eventos de puntero para no interferir con el lienzo 3D/2D subyacente.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, GripHorizontal, Maximize2, X } from 'lucide-react';

export interface PanelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
type MobileSnap = 'compact' | 'half' | 'full';

interface FloatingPanelProps {
  title: string;
  rect: PanelRect;
  zIndex: number;
  minWidth?: number;
  minHeight?: number;
  boundsWidth: number;
  boundsHeight: number;
  mobileVariant?: 'sheet' | 'compact-sheet' | 'full';
  onFocus: () => void;
  onChangeRect: (next: PanelRect) => void;
  onClose: () => void;
  onMobileHeightChange?: () => void;
  children: React.ReactNode;
}

const EDGE_MARGIN = 6;

export const FloatingPanel: React.FC<FloatingPanelProps> = ({
  title,
  rect,
  zIndex,
  minWidth = 260,
  minHeight = 200,
  boundsWidth,
  boundsHeight,
  mobileVariant = 'sheet',
  onFocus,
  onChangeRect,
  onClose,
  onMobileHeightChange,
  children,
}) => {
  const [mobileSnap, setMobileSnap] = useState<MobileSnap>(() =>
    mobileVariant === 'full'
      ? 'full'
      : mobileVariant === 'compact-sheet'
      ? 'compact'
      : 'half'
  );
  const [mobileDragHeight, setMobileDragHeight] = useState<number | null>(null);
  const isCompactViewport = boundsWidth > 0 && boundsWidth < 768;

  useEffect(() => {
    if (mobileVariant === 'full') {
      setMobileSnap('full');
    } else if (mobileVariant === 'compact-sheet') {
      setMobileSnap('compact');
    } else {
      setMobileSnap('half');
    }
    setMobileDragHeight(null);
  }, [mobileVariant]);

  const dragStateRef = useRef<{
    kind: 'move' | 'resize';
    dir?: ResizeDirection;
    startX: number;
    startY: number;
    orig: PanelRect;
  } | null>(null);

  const mobileSheetDragRef = useRef<{
    startY: number;
    startHeight: number;
    startSnap: MobileSnap;
    moved: boolean;
  } | null>(null);

  const clampRect = (candidate: PanelRect): PanelRect => {
    const safeW = Math.max(minWidth + EDGE_MARGIN * 2, boundsWidth || 1200);
    const safeH = Math.max(minHeight + EDGE_MARGIN * 2, boundsHeight || 700);

    const maxW = Math.max(minWidth, safeW - EDGE_MARGIN * 2);
    const maxH = Math.max(minHeight, safeH - EDGE_MARGIN * 2);

    const width = Math.max(minWidth, Math.min(maxW, Math.round(candidate.width)));
    const height = Math.max(minHeight, Math.min(maxH, Math.round(candidate.height)));

    const x = Math.max(EDGE_MARGIN, Math.min(safeW - width - EDGE_MARGIN, Math.round(candidate.x)));
    const y = Math.max(EDGE_MARGIN, Math.min(safeH - height - EDGE_MARGIN, Math.round(candidate.y)));

    return { x, y, width, height };
  };

  const beginPointerInteraction = (
    e: React.PointerEvent,
    kind: 'move' | 'resize',
    dir?: ResizeDirection
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onFocus();

    dragStateRef.current = {
      kind,
      dir,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...rect },
    };

    const handleMove = (moveEv: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st) return;

      const dx = moveEv.clientX - st.startX;
      const dy = moveEv.clientY - st.startY;
      const safeW = Math.max(minWidth + EDGE_MARGIN * 2, boundsWidth || 1200);
      const safeH = Math.max(minHeight + EDGE_MARGIN * 2, boundsHeight || 700);

      if (st.kind === 'move') {
        onChangeRect(
          clampRect({
            ...st.orig,
            x: st.orig.x + dx,
            y: st.orig.y + dy,
          })
        );
        return;
      }

      const d = st.dir!;
      let nextX = st.orig.x;
      let nextY = st.orig.y;
      let nextW = st.orig.width;
      let nextH = st.orig.height;

      if (d.includes('e')) {
        const maxAllowedW = safeW - st.orig.x - EDGE_MARGIN;
        nextW = Math.max(minWidth, Math.min(maxAllowedW, st.orig.width + dx));
      }
      if (d.includes('s')) {
        const maxAllowedH = safeH - st.orig.y - EDGE_MARGIN;
        nextH = Math.max(minHeight, Math.min(maxAllowedH, st.orig.height + dy));
      }
      if (d.includes('w')) {
        const maxDelta = st.orig.width - minWidth;
        const minDelta = EDGE_MARGIN - st.orig.x;
        const clampedDx = Math.max(minDelta, Math.min(maxDelta, dx));
        nextX = st.orig.x + clampedDx;
        nextW = st.orig.width - clampedDx;
      }
      if (d.includes('n')) {
        const maxDelta = st.orig.height - minHeight;
        const minDelta = EDGE_MARGIN - st.orig.y;
        const clampedDy = Math.max(minDelta, Math.min(maxDelta, dy));
        nextY = st.orig.y + clampedDy;
        nextH = st.orig.height - clampedDy;
      }

      onChangeRect({
        x: Math.round(nextX),
        y: Math.round(nextY),
        width: Math.round(nextW),
        height: Math.round(nextH),
      });
    };

    const handleUp = () => {
      dragStateRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const getMobileSnapHeight = (snap: MobileSnap): number => {
    const safeBoundsH = Math.max(320, boundsHeight || 640);
    if (snap === 'full') return Math.max(240, safeBoundsH - 12);
    if (snap === 'compact') {
      return Math.max(166, Math.min(232, Math.round(safeBoundsH * 0.28)));
    }
    return Math.max(220, Math.min(420, Math.round(safeBoundsH * 0.56)));
  };

  const beginMobileSheetSwipe = (e: React.PointerEvent) => {
    if (mobileVariant === 'full') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    onFocus();

    const compactH = getMobileSnapHeight('compact');
    const halfH = getMobileSnapHeight('half');
    const fullH = getMobileSnapHeight('full');
    const currentH = mobileDragHeight ?? getMobileSnapHeight(mobileSnap);

    mobileSheetDragRef.current = {
      startY: e.clientY,
      startHeight: currentH,
      startSnap: mobileSnap,
      moved: false,
    };

    const handleMove = (moveEv: PointerEvent) => {
      const st = mobileSheetDragRef.current;
      if (!st) return;
      const dy = moveEv.clientY - st.startY;
      if (Math.abs(dy) > 4) {
        st.moved = true;
      }
      const minDragH = Math.max(96, compactH - 72);
      const nextH = Math.max(minDragH, Math.min(fullH, Math.round(st.startHeight - dy)));
      setMobileDragHeight(nextH);
      onMobileHeightChange?.();
    };

    const handleUp = (upEv: PointerEvent) => {
      const st = mobileSheetDragRef.current;
      mobileSheetDragRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);

      if (!st || !st.moved) {
        setMobileDragHeight(null);
        return;
      }

      const dy = upEv.clientY - st.startY;
      const finalH = st.startHeight - dy;
      setMobileDragHeight(null);

      // Deslizar hacia abajo desde el modo compacto cierra la hoja
      if (st.startSnap === 'compact' && dy > 56) {
        onClose();
        return;
      }
      if (mobileVariant === 'sheet' && st.startSnap === 'half' && dy > 78) {
        onClose();
        return;
      }

      let targetSnap: MobileSnap = st.startSnap;
      if (dy < -24) {
        // Deslizar hacia arriba para expandir
        if (st.startSnap === 'compact') {
          targetSnap = finalH > (halfH + fullH) / 2 ? 'full' : 'half';
        } else if (st.startSnap === 'half') {
          targetSnap = 'full';
        }
      } else if (dy > 24) {
        // Deslizar hacia abajo para reducir
        if (st.startSnap === 'full') {
          targetSnap =
            mobileVariant === 'compact-sheet' && finalH < (compactH + halfH) / 2
              ? 'compact'
              : 'half';
        } else if (st.startSnap === 'half') {
          targetSnap = mobileVariant === 'compact-sheet' ? 'compact' : 'compact';
        }
      } else {
        const distances: Array<{ snap: MobileSnap; dist: number }> = [
          { snap: 'compact', dist: Math.abs(finalH - compactH) },
          { snap: 'half', dist: Math.abs(finalH - halfH) },
          { snap: 'full', dist: Math.abs(finalH - fullH) },
        ];
        distances.sort((a, b) => a.dist - b.dist);
        targetSnap = distances[0].snap;
      }

      setMobileSnap(targetSnap);
      window.setTimeout(() => onMobileHeightChange?.(), 220);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const clamped = clampRect(rect);

  if (isCompactViewport) {
    const resolvedSnap: MobileSnap = mobileVariant === 'full' ? 'full' : mobileSnap;
    const sheetHeight = mobileDragHeight ?? getMobileSnapHeight(resolvedSnap);
    const isFullSheet =
      mobileVariant === 'full' ||
      (mobileDragHeight === null && resolvedSnap === 'full') ||
      (mobileDragHeight !== null && mobileDragHeight >= getMobileSnapHeight('full') - 8);

    const cycleMobileSnap = () => {
      setMobileSnap((prev) => {
        if (prev === 'compact') return 'half';
        if (prev === 'half') return 'full';
        return mobileVariant === 'compact-sheet' ? 'compact' : 'half';
      });
      window.setTimeout(() => onMobileHeightChange?.(), 220);
    };

    return (
      <section
        style={{
          zIndex,
          height: sheetHeight,
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onFocus();
        }}
        onMouseDown={(e) => e.stopPropagation()}
        className={`absolute left-1.5 right-1.5 ${
          isFullSheet ? 'top-1.5 bottom-1.5' : 'bottom-1.5'
        } ${
          mobileDragHeight === null ? 'transition-[height] duration-200 ease-out' : ''
        } flex flex-col rounded-xl border border-noc-border bg-noc-surface shadow-2xl overflow-hidden`}
      >
        {/* Cabecera táctil deslizable hacia arriba/abajo para expandir o reducir */}
        <div
          onPointerDown={beginMobileSheetSwipe}
          className={`border-b border-noc-border bg-noc-titlebar flex flex-col shrink-0 select-none ${
            mobileVariant !== 'full' ? 'touch-none cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          {mobileVariant !== 'full' && (
            <div className="pt-1.5 pb-0.5 flex justify-center">
              <span className="w-9 h-1 rounded-full bg-slate-500/75" />
            </div>
          )}
          <div className="h-8 px-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-xs font-semibold text-slate-200 truncate">
                {title}
              </span>
              {mobileVariant !== 'full' && resolvedSnap === 'compact' && (
                <span className="text-[10px] font-mono text-noc-accent/90 shrink-0">
                  Desliza ↑
                </span>
              )}
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              {mobileVariant !== 'full' && (
                <button
                  type="button"
                  title={
                    resolvedSnap === 'full'
                      ? 'Reducir panel'
                      : resolvedSnap === 'compact'
                      ? 'Expandir panel'
                      : 'Expandir a pantalla completa'
                  }
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    cycleMobileSnap();
                  }}
                  className="p-1.5 text-slate-400 hover:text-slate-100 rounded cursor-pointer"
                >
                  {resolvedSnap === 'full' ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : resolvedSnap === 'compact' ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                title="Cerrar panel"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                className="p-1.5 text-slate-400 hover:text-slate-100 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden">{children}</div>
      </section>
    );
  }

  return (
    <section
      style={{
        left: clamped.x,
        top: clamped.y,
        width: clamped.width,
        height: clamped.height,
        zIndex,
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        onFocus();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute flex flex-col rounded-lg border border-noc-border bg-noc-surface shadow-2xl overflow-hidden"
    >
      {/* Barra de título arrastrable */}
      <div
        onPointerDown={(e) => beginPointerInteraction(e, 'move')}
        className="h-8 px-3 border-b border-noc-border bg-noc-titlebar flex items-center justify-between gap-2 shrink-0 cursor-grab active:cursor-grabbing select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span className="font-display text-xs font-semibold text-slate-200 truncate">
            {title}
          </span>
        </div>
        <button
          type="button"
          title="Ocultar panel"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="p-1 text-slate-400 hover:text-slate-100 rounded cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Contenido interno del panel */}
      <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden">{children}</div>

      {/* Tiradores de redimensionamiento en los 4 bordes y 4 esquinas */}
      <div
        onPointerDown={(e) => beginPointerInteraction(e, 'resize', 'n')}
        className="absolute top-0 left-2 right-2 h-1.5 cursor-ns-resize z-20"
      />
      <div
        onPointerDown={(e) => beginPointerInteraction(e, 'resize', 's')}
        className="absolute bottom-0 left-2 right-2 h-1.5 cursor-ns-resize z-20"
      />
      <div
        onPointerDown={(e) => beginPointerInteraction(e, 'resize', 'w')}
        className="absolute top-2 bottom-2 left-0 w-1.5 cursor-ew-resize z-20"
      />
      <div
        onPointerDown={(e) => beginPointerInteraction(e, 'resize', 'e')}
        className="absolute top-2 bottom-2 right-0 w-1.5 cursor-ew-resize z-20"
      />
      <div
        onPointerDown={(e) => beginPointerInteraction(e, 'resize', 'nw')}
        className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize z-30"
      />
      <div
        onPointerDown={(e) => beginPointerInteraction(e, 'resize', 'ne')}
        className="absolute top-0 right-0 w-3 h-3 cursor-nesw-resize z-30"
      />
      <div
        onPointerDown={(e) => beginPointerInteraction(e, 'resize', 'sw')}
        className="absolute bottom-0 left-0 w-3 h-3 cursor-nesw-resize z-30"
      />
      <div
        onPointerDown={(e) => beginPointerInteraction(e, 'resize', 'se')}
        title="Arrastra para redimensionar"
        className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-30 flex items-end justify-end p-0.5 text-slate-500 hover:text-noc-accent"
      >
        <svg viewBox="0 0 10 10" className="w-2.5 h-2.5 fill-current">
          <path d="M9 1v8H1L9 1z" opacity="0.45" />
        </svg>
      </div>
    </section>
  );
};

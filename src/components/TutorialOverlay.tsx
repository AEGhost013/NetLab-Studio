/**
 * @file TutorialOverlay.tsx
 * @description Motor visual de tutorial interactivo paso a paso: localiza elementos reales de la UI
 * mediante atributos data-tour, dibuja un anillo indicador no bloqueante ("Toca aquí") con posicionamiento
 * adaptativo para escritorio y móvil, y muestra una tarjeta guía con progreso y controles.
 */

import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Minimize2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  InteractiveTutorialStep,
  TutorialTargetId,
  UiLayoutMode,
} from '../types/network';

interface TutorialOverlayProps {
  missionTitle: string;
  steps: InteractiveTutorialStep[];
  currentStepIndex: number;
  isOpen: boolean;
  isMobileLayout: boolean;
  uiLayoutMode: UiLayoutMode;
  panelState: {
    showLeftPanel: boolean;
    showTaskPanel: boolean;
    showRightPanel: boolean;
    showBottomBar: boolean;
  };
  /** Señal numérica incremental para recalcular coordenadas ante cambios de topología/paneles */
  layoutTick: number;
  onPrevStep: () => void;
  onNextStep: () => void;
  onRestart: () => void;
  onMinimize: () => void;
  onReopen: () => void;
}

interface ResolvedTarget {
  element: HTMLElement | null;
  calloutOverride?: string;
}

function getTargetOwnerPanel(
  targetId: TutorialTargetId | undefined,
  uiLayoutMode: UiLayoutMode
): 'left' | 'task' | 'right' | 'bottom' | null {
  if (!targetId) return null;
  if (
    targetId === 'toolbox-panel' ||
    targetId === 'tool-select' ||
    targetId === 'tool-wire-cat6' ||
    targetId === 'tool-wire-fiber' ||
    targetId === 'tool-quick-ping' ||
    targetId === 'add-pc' ||
    targetId === 'add-switch' ||
    targetId === 'add-router' ||
    targetId === 'add-server' ||
    targetId === 'add-wan' ||
    targetId === 'add-custom-node'
  ) {
    return 'left';
  }
  if (targetId === 'task-panel' || targetId === 'verify-button') {
    return uiLayoutMode === 'studio' ? 'task' : 'left';
  }
  if (
    targetId === 'inspector-panel' ||
    targetId === 'inspector-tab-cli' ||
    targetId === 'inspector-tab-config' ||
    targetId === 'inspector-cli-input' ||
    targetId === 'inspector-ip-input'
  ) {
    return 'right';
  }
  if (targetId === 'packet-inspector') {
    return 'bottom';
  }
  return null;
}

function findVisibleElement(selector: string): HTMLElement | null {
  const candidates = Array.from(document.querySelectorAll<HTMLElement>(selector));
  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return el;
    }
  }
  return null;
}

function resolveTarget(
  step: InteractiveTutorialStep,
  uiLayoutMode: UiLayoutMode,
  panelState: TutorialOverlayProps['panelState']
): ResolvedTarget {
  const { targetId, targetDeviceName, targetCustomTypeId } = step;

  // 1. Si el paso apunta a un equipo específico en el lienzo, priorizar el nodo exacto
  if (targetId === 'canvas' && targetDeviceName) {
    const safeName = CSS.escape(targetDeviceName);
    const devEl = findVisibleElement(`[data-tour-device="${safeName}"]`);
    if (devEl) {
      return { element: devEl };
    }
  }

  if (!targetId) {
    return { element: null };
  }

  // 2. Comprobar si el elemento pertenece a un panel actualmente cerrado
  const owner = getTargetOwnerPanel(targetId, uiLayoutMode);
  const isOwnerOpen =
    owner === 'left'
      ? panelState.showLeftPanel
      : owner === 'task'
      ? panelState.showTaskPanel
      : owner === 'right'
      ? panelState.showRightPanel
      : owner === 'bottom'
      ? panelState.showBottomBar
      : true;

  if (!isOwnerOpen && owner) {
    const toggleKey =
      owner === 'left'
        ? 'toolbox-toggle'
        : owner === 'task'
        ? 'task-toggle'
        : owner === 'right'
        ? 'inspector-toggle'
        : 'packet-toggle';
    const toggleEl = findVisibleElement(`[data-tour="${toggleKey}"]`);
    if (toggleEl) {
      const panelLabel =
        owner === 'left'
          ? 'Caja de Herramientas'
          : owner === 'task'
          ? 'panel Tarea'
          : owner === 'right'
          ? 'Inspector CLI'
          : 'Paquetes';
      return {
        element: toggleEl,
        calloutOverride: `Abre ${panelLabel} aquí`,
      };
    }
  }

  // 3. Caso especial: nodo extendido específico de plugin
  if (targetId === 'add-custom-node' && targetCustomTypeId) {
    const customEl = findVisibleElement(
      `[data-tour="add-custom-node"][data-tour-custom="${CSS.escape(targetCustomTypeId)}"]`
    );
    if (customEl) return { element: customEl };
  }

  // 4. Buscar el elemento directo en el DOM visible
  const direct = findVisibleElement(`[data-tour="${targetId}"]`);
  if (direct) {
    return { element: direct };
  }

  // 5. Respaldo si el input CLI o IP está oculto porque el inspector está en otra pestaña
  if (targetId === 'inspector-cli-input') {
    const tabEl = findVisibleElement('[data-tour="inspector-tab-cli"]');
    if (tabEl) {
      return { element: tabEl, calloutOverride: 'Abre la pestaña Consola CLI' };
    }
  }
  if (targetId === 'inspector-ip-input') {
    const tabEl = findVisibleElement('[data-tour="inspector-tab-config"]');
    if (tabEl) {
      return { element: tabEl, calloutOverride: 'Abre la pestaña Configuración' };
    }
  }

  return { element: null };
}

export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({
  missionTitle,
  steps,
  currentStepIndex,
  isOpen,
  isMobileLayout,
  uiLayoutMode,
  panelState,
  layoutTick,
  onPrevStep,
  onNextStep,
  onRestart,
  onMinimize,
  onReopen,
}) => {
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [calloutOverride, setCalloutOverride] = useState<string | undefined>(undefined);
  const [viewportSize, setViewportSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  const safeIndex = Math.max(0, Math.min(steps.length - 1, currentStepIndex));
  const step = steps[safeIndex];

  useEffect(() => {
    if (!isOpen || !step) {
      setTargetRect(null);
      return;
    }

    let scrolledForStep = false;
    let rafId = 0;
    const measure = () => {
      setViewportSize({ w: window.innerWidth, h: window.innerHeight });
      const resolved = resolveTarget(step, uiLayoutMode, panelState);
      setCalloutOverride(resolved.calloutOverride);
      if (resolved.element) {
        if (!scrolledForStep && !resolved.calloutOverride) {
          scrolledForStep = true;
          resolved.element.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        }
        setTargetRect(resolved.element.getBoundingClientRect());
      } else {
        setTargetRect(null);
      }
    };

    measure();
    const interval = window.setInterval(measure, 220);
    const onResizeOrScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measure);
    };

    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);

    return () => {
      window.clearInterval(interval);
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
  }, [
    isOpen,
    step,
    uiLayoutMode,
    panelState.showLeftPanel,
    panelState.showTaskPanel,
    panelState.showRightPanel,
    panelState.showBottomBar,
    layoutTick,
  ]);

  if (!step) return null;

  if (!isOpen) {
    return (
      <div className="fixed bottom-16 md:bottom-4 left-1/2 -translate-x-1/2 z-[65]">
        <button
          type="button"
          onClick={onReopen}
          className="px-3.5 py-2 text-xs font-semibold bg-noc-surface/95 hover:bg-noc-elevated text-noc-accent border border-noc-accent/60 rounded-md shadow-xl inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>
            Guía Tutorial ({safeIndex + 1}/{steps.length})
          </span>
        </button>
      </div>
    );
  }

  const progressPct = Math.round(((safeIndex + 1) / steps.length) * 100);
  const calloutText = calloutOverride || step.calloutLabel || 'Toca aquí';

  // Posicionar la tarjeta guía arriba o abajo en móvil para no tapar el objetivo resaltado
  const targetNearTop = Boolean(targetRect && targetRect.top < 210);
  const dockBottomOnMobile = isMobileLayout && targetNearTop;

  // Coordenadas del indicador flotante junto al rectángulo objetivo (si no es el lienzo entero)
  const isFullCanvasTarget =
    step.targetId === 'canvas' && !step.targetDeviceName && Boolean(targetRect);
  const showSpotBox = Boolean(targetRect && !isFullCanvasTarget);

  const calloutTop = targetRect
    ? targetRect.top > 96
      ? targetRect.top - 34
      : Math.min(viewportSize.h - 40, targetRect.bottom + 8)
    : 0;
  const calloutLeft = targetRect
    ? Math.max(12, Math.min(viewportSize.w - 220, targetRect.left + targetRect.width / 2 - 90))
    : 0;

  return (
    <>
      {/* Anillo indicador no bloqueante sobre el control objetivo */}
      {showSpotBox && targetRect && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-[68]"
        >
          <div
            style={{
              left: Math.max(2, targetRect.left - 4),
              top: Math.max(2, targetRect.top - 4),
              width: targetRect.width + 8,
              height: targetRect.height + 8,
            }}
            className="fixed rounded-md border-2 border-amber-400 shadow-[0_0_0_4px_rgba(251,191,36,0.22)] animate-pulse"
          />

          <div
            style={{
              left: calloutLeft,
              top: calloutTop,
            }}
            className="fixed px-2.5 py-1 rounded bg-amber-400 text-slate-950 text-[11px] font-bold shadow-lg inline-flex items-center gap-1 whitespace-nowrap max-w-[240px] truncate"
          >
            <Crosshair className="w-3 h-3 shrink-0" />
            <span className="truncate">{calloutText}</span>
          </div>
        </div>
      )}

      {/* Marco sutil cuando el objetivo es todo el lienzo */}
      {isFullCanvasTarget && targetRect && (
        <div
          aria-hidden="true"
          style={{
            left: targetRect.left + 8,
            top: targetRect.top + 8,
            width: Math.max(40, targetRect.width - 16),
            height: Math.max(40, targetRect.height - 16),
          }}
          className="fixed pointer-events-none z-[62] rounded-lg border-2 border-dashed border-amber-400/60"
        />
      )}

      {/* Tarjeta flotante de pasos del Tutorial Interactivo */}
      <aside
        aria-label="Guía interactiva paso a paso"
        className={`fixed left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-0.75rem)] sm:w-[calc(100%-1rem)] max-w-[490px] rounded-lg border bg-noc-surface/95 backdrop-blur-md shadow-2xl p-2.5 sm:p-3.5 space-y-1.5 sm:space-y-2.5 ${
          step.isTheoryStep ? 'border-sky-400/75' : 'border-noc-accent/70'
        } ${dockBottomOnMobile ? 'bottom-[62px]' : 'top-[52px]'}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div
              className={`flex items-center gap-1.5 sm:gap-2 text-[10px] font-mono uppercase tracking-wide ${
                step.isTheoryStep ? 'text-sky-300' : 'text-amber-300'
              }`}
            >
              {step.isTheoryStep ? (
                <BookOpen className="w-3 h-3 shrink-0" />
              ) : (
                <Sparkles className="w-3 h-3 shrink-0" />
              )}
              <span className="truncate">
                {step.isTheoryStep ? 'Concepto Teórico' : 'Paso Práctico'} · {safeIndex + 1}/
                {steps.length}
              </span>
            </div>
            <h3 className="font-display text-xs sm:text-sm font-semibold text-slate-100 leading-snug">
              {step.title}
            </h3>
          </div>

          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            <button
              type="button"
              onClick={onRestart}
              title="Volver al paso 1 del tutorial"
              className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-noc-elevated cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onMinimize}
              title="Minimizar guía interactiva"
              className="hidden sm:inline-flex p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-noc-elevated cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onMinimize}
              aria-label="Ocultar guía"
              className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-noc-elevated cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <p className="text-[11px] sm:text-xs text-slate-200 leading-snug sm:leading-relaxed">
          {step.instruction}
        </p>

        {step.theory && (
          <div className="px-2.5 py-1.5 rounded-md border border-sky-500/30 bg-sky-950/35 text-[11px] text-sky-200/95 leading-snug">
            <span className="font-semibold text-sky-300">
              {step.isTheoryStep ? 'Idea clave: ' : '¿Por qué? '}
            </span>
            {step.theory}
          </div>
        )}

        {/* Barra de progreso */}
        <div className="h-1 w-full bg-noc-canvas rounded overflow-hidden">
          <div
            style={{ width: `${progressPct}%` }}
            className={`h-full transition-all duration-300 ${
              step.isTheoryStep ? 'bg-sky-400' : 'bg-amber-400'
            }`}
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span
            className="text-[10px] text-slate-400 truncate max-w-[165px] sm:max-w-[230px]"
            title={missionTitle}
          >
            {step.isTheoryStep ? (
              <>
                <span className="sm:hidden">Lee y continúa</span>
                <span className="hidden sm:inline">Explicación teórica · pulsa Entendido</span>
              </>
            ) : step.autoAdvanceOn ? (
              <>
                <span className="sm:hidden">Avance auto</span>
                <span className="hidden sm:inline">Avanza automáticamente al completar</span>
              </>
            ) : (
              <>
                <span className="sm:hidden">Paso manual</span>
                <span className="hidden sm:inline">Pulsa Siguiente o valida objetivos</span>
              </>
            )}
          </span>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={onPrevStep}
              className="px-2 sm:px-2.5 py-1 text-[11px] font-medium rounded border border-noc-border bg-noc-canvas text-slate-300 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <ChevronLeft className="w-3 h-3" />
              Ant.
            </button>
            <button
              type="button"
              disabled={safeIndex >= steps.length - 1}
              onClick={onNextStep}
              className={`px-2.5 sm:px-3 py-1 text-[11px] font-semibold rounded disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                step.isTheoryStep
                  ? 'bg-sky-400 hover:bg-sky-300 text-slate-950'
                  : 'bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text'
              }`}
            >
              {step.isTheoryStep && safeIndex < steps.length - 1 ? 'Entendido' : 'Sig.'}
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};

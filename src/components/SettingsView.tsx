/**
 * @file SettingsView.tsx
 * @description Módulo de configuraciones generales del simulador: selección entre la interfaz
 * moderna (Studio) y la interfaz clásica (Legacy Ribbon), prioridad de vista 2D/3D por dispositivo,
 * selector visual de tema y restablecimiento de paneles flotantes.
 */

import React from 'react';
import {
  ArrowLeft,
  Box,
  Check,
  Keyboard,
  LayoutGrid,
  LayoutPanelLeft,
  Monitor,
  Palette,
  RotateCcw,
  Sliders,
  Smartphone,
  Terminal,
} from 'lucide-react';
import {
  ThemeDefinition,
  UiLayoutMode,
  ViewportPreference,
} from '../types/network';

interface SettingsViewProps {
  uiLayoutMode: UiLayoutMode;
  viewportPreference: ViewportPreference;
  activeTheme: ThemeDefinition;
  availableThemes: ThemeDefinition[];
  canReturnToLab: boolean;
  onChangeUiLayoutMode: (mode: UiLayoutMode) => void;
  onChangeViewportPreference: (pref: ViewportPreference) => void;
  onSelectTheme: (themeId: string) => void;
  onResetLabPanels: () => void;
  onOpenShortcuts: () => void;
  onOpenCliRef?: () => void;
  onReturnToLab: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  uiLayoutMode,
  viewportPreference,
  activeTheme,
  availableThemes,
  canReturnToLab,
  onChangeUiLayoutMode,
  onChangeViewportPreference,
  onSelectTheme,
  onResetLabPanels,
  onOpenShortcuts,
  onOpenCliRef,
  onReturnToLab,
}) => {
  return (
    <main className="flex-1 overflow-y-auto bg-noc-canvas">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {/* Cabecera */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-noc-border pb-5">
          <div className="space-y-1">
            <div className="font-mono text-[11px] uppercase tracking-wider text-noc-accent">
              Preferencias del Entorno
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
              Configuración de NetLab Studio
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">
              Personaliza la interfaz del laboratorio, el comportamiento de vista en móvil/PC y el tema visual.
            </p>
          </div>

          {canReturnToLab && (
            <button
              type="button"
              onClick={onReturnToLab}
              className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded-md inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver al Laboratorio
            </button>
          )}
        </header>

        {/* Sección 1: Interfaz del Laboratorio (Studio vs Legacy) */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-noc-accent" />
            <h2 className="font-display text-base font-semibold text-slate-100">
              Estilo de Interfaz del Laboratorio
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Cambia al instante entre la nueva interfaz limpia con caja de herramientas lateral y panel de tarea independiente, o la interfaz clásica con barra Ribbon de dos filas.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => onChangeUiLayoutMode('studio')}
              className={`text-left p-5 rounded-lg border transition-colors cursor-pointer space-y-3 ${
                uiLayoutMode === 'studio'
                  ? 'border-noc-accent bg-noc-elevated'
                  : 'border-noc-border bg-noc-surface hover:border-slate-500'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-semibold text-slate-100">
                  Interfaz Moderna (Studio)
                </span>
                {uiLayoutMode === 'studio' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-noc-accent">
                    <Check className="w-3.5 h-3.5" />
                    Activa
                  </span>
                ) : (
                  <span className="text-[11px] font-mono text-slate-500">Por defecto</span>
                )}
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Barra superior única despejada, Caja de Herramientas lateral con cables/equipos y panel de Tarea desacoplado e independiente.
              </p>
              <div className="font-mono text-[11px] text-slate-500">
                Recomendada · Mayor área libre de lienzo
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChangeUiLayoutMode('legacy')}
              className={`text-left p-5 rounded-lg border transition-colors cursor-pointer space-y-3 ${
                uiLayoutMode === 'legacy'
                  ? 'border-noc-accent bg-noc-elevated'
                  : 'border-noc-border bg-noc-surface hover:border-slate-500'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-semibold text-slate-100">
                  Interfaz Legacy (Ribbon clásico)
                </span>
                {uiLayoutMode === 'legacy' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-noc-accent">
                    <Check className="w-3.5 h-3.5" />
                    Activa
                  </span>
                ) : (
                  <span className="text-[11px] font-mono text-slate-500">Clásica</span>
                )}
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Conserva la barra superior de dos filas con pestañas (Inicio, Topología, Vista, Herramientas, IA) y el panel lateral unificado original.
              </p>
              <div className="font-mono text-[11px] text-slate-500">
                Compatible con flujos anteriores · Alt+1..5
              </div>
            </button>
          </div>
        </section>

        {/* Sección 2: Prioridad de Vista 2D/3D por dispositivo */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-noc-accent" />
            <h2 className="font-display text-base font-semibold text-slate-100">
              Vista Inicial de Topología (2D / 3D)
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            El modo automático prioriza Vista 2D en teléfonos para mayor fluidez táctil y Vista 3D en pantallas de escritorio. Siempre puedes alternar dentro del laboratorio.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                {
                  id: 'auto',
                  title: 'Automática (Recomendada)',
                  desc: '2D en móvil · 3D en PC',
                  icon: <Monitor className="w-4 h-4 text-noc-accent" />,
                },
                {
                  id: '2d',
                  title: 'Siempre Vista 2D',
                  desc: 'Prioridad en planos 2D en cualquier pantalla',
                  icon: <LayoutGrid className="w-4 h-4 text-sky-400" />,
                },
                {
                  id: '3d',
                  title: 'Siempre Vista 3D',
                  desc: 'Escena WebGL 3D en cualquier pantalla',
                  icon: <Box className="w-4 h-4 text-emerald-400" />,
                },
              ] as const
            ).map((opt) => {
              const active = viewportPreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeViewportPreference(opt.id)}
                  className={`min-h-[44px] text-left p-4 rounded-lg border transition-colors cursor-pointer space-y-1.5 ${
                    active
                      ? 'border-noc-accent bg-noc-elevated'
                      : 'border-noc-border bg-noc-surface hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
                      {opt.icon}
                      {opt.title}
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-noc-accent shrink-0" />}
                  </div>
                  <div className="text-[11px] text-slate-400">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Sección 3: Temas Visuales */}
        {availableThemes.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-noc-accent" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                Tema Visual del Simulador
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {availableThemes.map((theme) => {
                const isSelected = theme.id === activeTheme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => onSelectTheme(theme.id)}
                    className={`min-h-[44px] text-left p-4 rounded-lg border transition-colors cursor-pointer space-y-2.5 ${
                      isSelected
                        ? 'border-noc-accent bg-noc-elevated'
                        : 'border-noc-border bg-noc-surface hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {theme.name}
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-noc-accent shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-400 line-clamp-2">{theme.description}</p>
                    <div className="flex items-center gap-1.5 pt-0.5">
                      {[
                        theme.colors.canvas,
                        theme.colors.surface,
                        theme.colors.accent,
                        theme.colors.sceneFloor,
                      ].map((hex, idx) => (
                        <span
                          key={idx}
                          style={{ backgroundColor: hex }}
                          className="w-5 h-3 rounded-sm border border-white/15"
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Sección 4: Ventanas y Atajos */}
        <section className="space-y-3 pb-6">
          <div className="flex items-center gap-2">
            <LayoutPanelLeft className="w-4 h-4 text-noc-accent" />
            <h2 className="font-display text-base font-semibold text-slate-100">
              Ventanas y Productividad
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3 p-4 rounded-lg border border-noc-border bg-noc-surface">
            <button
              type="button"
              onClick={onResetLabPanels}
              className="min-h-[44px] px-4 py-2 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-200 border border-noc-border rounded-md inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
              Restablecer tamaño y posición de paneles
            </button>

            <button
              type="button"
              onClick={onOpenShortcuts}
              className="min-h-[44px] px-4 py-2 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-200 border border-noc-border rounded-md inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Keyboard className="w-3.5 h-3.5 text-noc-accent" />
              Ver guía de atajos de teclado (?)
            </button>

            {onOpenCliRef && (
              <button
                type="button"
                onClick={onOpenCliRef}
                className="min-h-[44px] px-4 py-2 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-200 border border-noc-border rounded-md inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                Referencia de Consola CLI
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
};

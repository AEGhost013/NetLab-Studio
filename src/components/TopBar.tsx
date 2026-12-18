/**
 * @file TopBar.tsx
 * @description Barra superior adaptativa de 3 zonas (Marca / Navegación desktop + menú móvil / Acción primaria).
 */

import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { AppView } from '../types/network';

interface TopBarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  onPrimaryAction: () => void;
  primaryActionLabel: string;
}

export const TopBar: React.FC<TopBarProps> = ({
  currentView,
  onNavigate,
  onPrimaryAction,
  primaryActionLabel,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ view: AppView; label: string }> = [
    { view: 'hub', label: 'Inicio' },
    { view: 'missions', label: 'Misiones' },
    { view: 'saves', label: 'Partidas' },
    { view: 'packs', label: 'Complementos' },
    { view: 'settings', label: 'Configuración' },
    { view: 'cli-ref', label: 'Referencia CLI' },
  ];

  const isNavItemActive = (itemView: AppView): boolean => {
    if (itemView === 'packs') {
      return currentView === 'packs' || currentView === 'plugin-tool' || currentView === 'schema-ref';
    }
    return currentView === itemView;
  };

  const handleSelectView = (view: AppView) => {
    setMobileMenuOpen(false);
    onNavigate(view);
  };

  return (
    <header className="relative border-b border-noc-border bg-noc-canvas shrink-0 z-40">
      <div className="h-14 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
        {/* Zona 1: Botón menú móvil + Wordmark */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú de navegación'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden p-2 -ml-1 text-slate-300 hover:text-white rounded-md hover:bg-noc-elevated cursor-pointer shrink-0"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => handleSelectView('hub')}
            className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-100 hover:text-noc-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            NetLab Studio
          </button>
        </div>

        {/* Zona 2: Enlaces de navegación desktop */}
        <nav className="hidden md:flex items-center gap-4 lg:gap-6 text-xs lg:text-sm font-medium overflow-x-auto">
          {navItems.map((item) => {
            const isActive = isNavItemActive(item.view);
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => handleSelectView(item.view)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-noc-accent text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zona 3: Única acción primaria */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onPrimaryAction();
            }}
            className="px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-noc-accent-text bg-noc-accent hover:bg-noc-accent-hover rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer max-w-[165px] sm:max-w-none truncate"
          >
            {primaryActionLabel}
          </button>
        </div>
      </div>

      {/* Menú desplegable de navegación para teléfonos (< md) */}
      {mobileMenuOpen && (
        <nav
          aria-label="Navegación móvil"
          className="md:hidden border-t border-noc-border bg-noc-surface px-3 py-2 grid grid-cols-2 gap-1.5 shadow-2xl"
        >
          {navItems.map((item) => {
            const isActive = isNavItemActive(item.view);
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => handleSelectView(item.view)}
                className={`px-3 py-2.5 text-left text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  isActive
                    ? 'border-noc-accent bg-noc-elevated text-slate-100 font-semibold'
                    : 'border-noc-border bg-noc-canvas text-slate-300 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      )}
    </header>
  );
};

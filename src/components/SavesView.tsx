/**
 * @file SavesView.tsx
 * @description Gestor completo de partidas guardadas en todos los modos (Misiones, Libre y Desafío),
 * con filtrado por modo, exportación/importación JSON de respaldos y eliminación segura.
 */

import React, { useState } from 'react';
import { AlertTriangle, Download, FolderOpen, Trash2, Upload } from 'lucide-react';
import { LabMode, ResourcePack, SavedGameSession } from '../types/network';
import { evaluateSessionDependencies } from '../engine/packDependencies';

interface SavesViewProps {
  sessions: SavedGameSession[];
  resourcePacks: ResourcePack[];
  onLoadSession: (session: SavedGameSession) => void;
  onDeleteSession: (id: string) => void;
  onImportSessionJson: (rawJson: string) => string | null;
  onGoHome: () => void;
}

export const SavesView: React.FC<SavesViewProps> = ({
  sessions,
  resourcePacks,
  onLoadSession,
  onDeleteSession,
  onImportSessionJson,
  onGoHome,
}) => {
  const [filter, setFilter] = useState<'all' | LabMode>('all');
  const [importError, setImportError] = useState<string | null>(null);

  const filtered =
    filter === 'all' ? sessions : sessions.filter((s) => s.mode === filter);

  const handleExport = (session: SavedGameSession) => {
    const blob = new Blob([JSON.stringify(session, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${session.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.netlab.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const err = onImportSessionJson(String(reader.result || ''));
      setImportError(err);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="flex-1 overflow-y-auto bg-noc-canvas">
      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-noc-border pb-5">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-100">
              Partidas Guardadas
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Retoma cualquier topología guardada en Misiones Guiadas, Modo Libre o Modo Desafío.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-noc-elevated hover:bg-slate-700 text-slate-100 rounded-md border border-noc-border cursor-pointer whitespace-nowrap self-start">
            <Upload className="w-3.5 h-3.5 text-noc-accent" />
            Importar Respaldo (.json)
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
          </label>
        </div>

        {importError && (
          <div className="p-3 rounded-md border border-red-500/40 bg-red-950/30 text-xs text-red-300 font-mono">
            {importError}
          </div>
        )}

        {/* Filtro segmentado */}
        <div className="inline-flex flex-wrap items-center gap-1 p-1 max-w-full bg-noc-surface border border-noc-border rounded-md">
          {(
            [
              { id: 'all', label: 'Todas' },
              { id: 'mission', label: 'Misiones' },
              { id: 'free', label: 'Modo Libre' },
              { id: 'challenge', label: 'Desafíos' },
              { id: 'architect', label: 'Arquitectura Real' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-noc-elevated text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 rounded-lg border border-noc-border bg-noc-surface text-center space-y-3">
            <p className="text-sm text-slate-300">
              No hay partidas guardadas en esta categoría.
            </p>
            <p className="text-xs text-slate-500">
              Entra a un modo desde el Inicio y guarda tu progreso en cualquier momento con "Guardar Partida".
            </p>
            <button
              type="button"
              onClick={onGoHome}
              className="px-4 py-2 text-xs font-semibold bg-noc-accent text-noc-accent-text hover:bg-noc-accent-hover rounded-md cursor-pointer"
            >
              Ir al Selector de Modos
            </button>
          </div>
        ) : (
          <div className="border border-noc-border rounded-lg bg-noc-surface divide-y divide-noc-border">
            {filtered.map((s) => {
              const depCheck = evaluateSessionDependencies(s, resourcePacks);
              return (
                <div
                  key={s.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#162033]/50 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-slate-100">{s.name}</div>
                    <div className="text-xs text-slate-400 font-mono tabular-nums">
                      {s.mode === 'mission'
                        ? 'Misión Guiada'
                        : s.mode === 'challenge'
                        ? 'Modo Desafío'
                        : s.mode === 'architect'
                        ? 'Arquitectura Real'
                        : 'Modo Libre'}{' '}
                      · {s.scenarioTitle || 'Topología personalizada'} ·{' '}
                      {s.topology.devices.length} equipos · {s.topology.links.length} enlaces ·{' '}
                      {new Date(s.updatedAt).toLocaleString('es-ES')}
                    </div>
                    {depCheck.required.length > 0 && (
                      <div className="text-[11px] flex flex-wrap items-center gap-1.5 pt-0.5">
                        {!depCheck.ok ? (
                          <span className="inline-flex items-center gap-1 text-amber-400">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            Requiere complemento:{' '}
                            {depCheck.required.map((r) => r.packName).join(', ')} (
                            {depCheck.missingPacks.length > 0 ? 'no instalado' : 'desactivado'})
                          </span>
                        ) : (
                          <span className="text-slate-500">
                            Complementos: {depCheck.required.map((r) => r.packName).join(', ')}
                          </span>
                        )}
                      </div>
                    )}
                    {s.notes && (
                      <p className="text-xs text-slate-400 pt-0.5">{s.notes}</p>
                    )}
                  </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onLoadSession(s)}
                    className="px-3 py-1.5 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Cargar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport(s)}
                    title="Descargar archivo JSON"
                    className="px-2.5 py-1.5 text-xs font-medium bg-noc-elevated hover:bg-slate-700 text-slate-200 border border-noc-border rounded-md inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSession(s.id)}
                    title="Eliminar partida"
                    className="p-1.5 text-slate-400 hover:text-red-400 border border-noc-border rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

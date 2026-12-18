/**
 * @file Modals.tsx
 * @description Modales funcionales para guardar partidas con nombre, importar retos JSON,
 * importar misiones JSON y cargar complementos o packs de temas (Resource Packs) con prompts IA.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  HelpCircle,
  Keyboard,
  Map,
  Package,
  Upload,
  X,
} from 'lucide-react';
import { KEYBOARD_SHORTCUT_GROUPS } from '../engine/keyboardShortcuts';
import { CHALLENGE_GENERATOR_PROMPT, parseAndValidateChallengeJson } from '../engine/challengeSchema';
import { ARCHITECT_GENERATOR_PROMPT, parseAndValidateArchitectJson } from '../engine/architectSchema';
import {
  LEVEL_PACK_GENERATOR_PROMPT,
  MISSION_GENERATOR_PROMPT,
  PLUGIN_ZIP_GENERATOR_PROMPT,
  RESOURCE_PACK_GENERATOR_PROMPT,
  THEME_PACK_GENERATOR_PROMPT,
  parseAndValidateLevelPackJson,
  parseAndValidateMissionJson,
  parseAndValidateResourcePackJson,
} from '../engine/packSchema';
import {
  PluginMissionPromptKind,
  buildAiCliSyntaxPrompt,
  buildAiFullContextPrompt,
  buildAiJsonSchemasPrompt,
  buildPluginMissionMapPrompt,
  buildTopologyAiPrompt,
} from '../engine/aiContextPrompt';
import {
  buildExampleFirewallPluginZip,
  parseAndValidatePluginZip,
} from '../engine/pluginZip';
import { DependencyCheckResult } from '../engine/packDependencies';
import { EvaluationSummary } from '../engine/validator';
import {
  ArchitectChallengeDefinition,
  ChallengeDefinition,
  LabMode,
  LevelPack,
  MissionDefinition,
  NetworkTopology,
  PackDependency,
  ResourcePack,
  SavedGameSession,
} from '../types/network';

interface SaveSessionModalProps {
  isOpen: boolean;
  defaultName: string;
  modeLabel: string;
  requiredPacks?: PackDependency[];
  onClose: () => void;
  onConfirmSave: (name: string, notes: string) => void;
}

export const SaveSessionModal: React.FC<SaveSessionModalProps> = ({
  isOpen,
  defaultName,
  modeLabel,
  requiredPacks = [],
  onClose,
  onConfirmSave,
}) => {
  const [name, setName] = useState(defaultName);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (isOpen) {
      setName(defaultName);
      setNotes('');
    }
  }, [isOpen, defaultName]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onConfirmSave(name.trim(), notes.trim());
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-noc-surface border border-noc-border rounded-lg p-4 sm:p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-100">
              Guardar Partida
            </h2>
            <p className="text-xs text-slate-400">Modo actual: {modeLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Nombre de la partida
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Práctica VLANs Sede Norte"
              className="w-full px-3 py-2 text-sm bg-noc-canvas border border-noc-border rounded-md text-slate-100 focus:outline-none focus:border-noc-accent"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Notas técnicas (opcional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Pendiente configurar ruta estática en RTR-2..."
              className="w-full px-3 py-2 text-sm bg-noc-canvas border border-noc-border rounded-md text-slate-100 focus:outline-none focus:border-noc-accent resize-none"
            />
          </div>

          {requiredPacks.length > 0 && (
            <div className="p-3 rounded-md border border-noc-border bg-noc-canvas space-y-1">
              <div className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-noc-accent" />
                Complementos vinculados ({requiredPacks.length})
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {requiredPacks.map((p) => p.packName).join(', ')}. Al cargar esta partida se exigirá que estos complementos estén activos.
              </p>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white border border-noc-border rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-noc-accent-text bg-noc-accent hover:bg-noc-accent-hover rounded-md cursor-pointer"
            >
              Guardar Ahora
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface GenericJsonModalProps {
  isOpen: boolean;
  title: string;
  subtitle: string;
  placeholder: string;
  promptTabLabel: string;
  promptText: string;
  submitLabel: string;
  onClose: () => void;
  onValidateAndImport: (rawJson: string) => string[];
}

const GenericJsonImportModal: React.FC<GenericJsonModalProps> = ({
  isOpen,
  title,
  subtitle,
  placeholder,
  promptTabLabel,
  promptText,
  submitLabel,
  onClose,
  onValidateAndImport,
}) => {
  const [activeTab, setActiveTab] = useState<'import' | 'prompt'>('import');
  const [jsonInput, setJsonInput] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setJsonInput(String(reader.result || ''));
      setErrors([]);
    };
    reader.readAsText(file);
  };

  const handleConfirm = () => {
    const errs = onValidateAndImport(jsonInput);
    if (errs.length > 0) {
      setErrors(errs);
      return;
    }
    setErrors([]);
    setJsonInput('');
    onClose();
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      setCopiedPrompt(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-2xl bg-noc-surface border border-noc-border rounded-lg flex flex-col max-h-[92dvh]">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-noc-border flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-100">{title}</h2>
            <p className="text-xs text-slate-400">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 sm:px-6 pt-3 border-b border-noc-border flex items-center gap-2 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'import'
                ? 'border-noc-accent text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Subir o Pegar JSON
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('prompt')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'prompt'
                ? 'border-amber-400 text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {promptTabLabel}
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
          {activeTab === 'import' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-100 rounded-md border border-noc-border cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-noc-accent" />
                  Seleccionar archivo .json
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
                <span className="text-xs text-slate-400">
                  También puedes pegar el JSON directamente abajo.
                </span>
              </div>

              <textarea
                rows={11}
                value={jsonInput}
                onChange={(e) => {
                  setJsonInput(e.target.value);
                  if (errors.length > 0) setErrors([]);
                }}
                placeholder={placeholder}
                className="w-full p-3 font-mono text-xs bg-noc-canvas border border-noc-border rounded-md text-slate-200 focus:outline-none focus:border-noc-accent"
              />

              {errors.length > 0 && (
                <div className="p-3 rounded-md border border-red-500/40 bg-red-950/30 space-y-1">
                  <div className="text-xs font-semibold text-red-400">
                    Errores de validación encontrados:
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-xs text-red-300 font-mono">
                    {errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-300">
                  Copia este prompt y úsalo con una IA para generar archivos 100% compatibles:
                </p>
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="px-3 py-1.5 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-md inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedPrompt ? 'Prompt Copiado' : 'Copiar Prompt'}
                </button>
              </div>
              <pre className="p-4 rounded-md bg-noc-canvas border border-noc-border font-mono text-[11px] text-slate-300 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                {promptText}
              </pre>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-noc-border flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white border border-noc-border rounded-md cursor-pointer"
          >
            Cerrar
          </button>
          {activeTab === 'import' && (
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!jsonInput.trim()}
              className="px-4 py-2 text-xs font-semibold text-noc-accent-text bg-noc-accent hover:bg-noc-accent-hover disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer"
            >
              {submitLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const ImportChallengeModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: (challenge: ChallengeDefinition) => void;
}> = ({ isOpen, onClose, onImportSuccess }) => (
  <GenericJsonImportModal
    isOpen={isOpen}
    title="Cargar Nuevo Reto en Formato JSON"
    subtitle="Importa un archivo .json válido o copia el prompt maestro para generar nuevos desafíos."
    placeholder='{"title": "Red Corporativa...", "maxBudget": 1200, "devices": [...], "assertions": [...]}'
    promptTabLabel="Prompt para Generar Retos"
    promptText={CHALLENGE_GENERATOR_PROMPT}
    submitLabel="Validar e Importar Reto"
    onClose={onClose}
    onValidateAndImport={(raw) => {
      const res = parseAndValidateChallengeJson(raw);
      if (!res.ok || !res.challenge) return res.errors;
      onImportSuccess(res.challenge);
      return [];
    }}
  />
);

export const ImportArchitectModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: (challenge: ArchitectChallengeDefinition) => void;
}> = ({ isOpen, onClose, onImportSuccess }) => (
  <GenericJsonImportModal
    isOpen={isOpen}
    title="Importar Proyecto de Arquitectura Real (.json)"
    subtitle="Sube un plano arquitectónico con salas, racks MDF/IDF, muros con ductos y escala métrica."
    placeholder='{"title": "Campus Industrial...", "maxBudget": 3500, "floorplan": {...}, "devices": [...], "assertions": [...]}'
    promptTabLabel="Prompt para Generar Planos"
    promptText={ARCHITECT_GENERATOR_PROMPT}
    submitLabel="Validar e Importar Proyecto"
    onClose={onClose}
    onValidateAndImport={(raw) => {
      const res = parseAndValidateArchitectJson(raw);
      if (!res.ok || !res.challenge) return res.errors;
      onImportSuccess(res.challenge);
      return [];
    }}
  />
);

export const ImportMissionModal: React.FC<{
  isOpen: boolean;
  nextOrder: number;
  onClose: () => void;
  onImportSuccess: (mission: MissionDefinition) => void;
}> = ({ isOpen, nextOrder, onClose, onImportSuccess }) => (
  <GenericJsonImportModal
    isOpen={isOpen}
    title="Cargar Nueva Misión en Formato JSON"
    subtitle="Agrega misiones guiadas personalizadas para practicar conceptos específicos."
    placeholder='{"title": "Misión VLANs...", "level": "Intermedio", "devices": [...], "assertions": [...]}'
    promptTabLabel="Prompt para Generar Misiones"
    promptText={MISSION_GENERATOR_PROMPT}
    submitLabel="Validar e Importar Misión"
    onClose={onClose}
    onValidateAndImport={(raw) => {
      const res = parseAndValidateMissionJson(raw, nextOrder);
      if (!res.ok || !res.mission) return res.errors;
      onImportSuccess(res.mission);
      return [];
    }}
  />
);

export const ImportPackModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: (pack: ResourcePack) => void;
}> = ({ isOpen, onClose, onImportSuccess }) => {
  const [activeTab, setActiveTab] = useState<'import' | 'promptZip' | 'promptJson'>('import');
  const [jsonInput, setJsonInput] = useState('');
  const [zipPreview, setZipPreview] = useState<{
    fileName: string;
    pack: ResourcePack;
    fileList: string[];
  } | null>(null);
  const [isUnpacking, setIsUnpacking] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState<'zip' | 'json' | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab('import');
      setErrors([]);
      setZipPreview(null);
      setJsonInput('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrors([]);
    setZipPreview(null);

    if (file.name.toLowerCase().endsWith('.zip')) {
      setIsUnpacking(true);
      try {
        const buffer = await file.arrayBuffer();
        const res = await parseAndValidatePluginZip(buffer);
        if (!res.ok || !res.pack) {
          setErrors(res.errors);
        } else {
          setZipPreview({
            fileName: file.name,
            pack: res.pack,
            fileList: res.fileList,
          });
          setJsonInput('');
        }
      } catch (err) {
        setErrors([`Error procesando ZIP: ${(err as Error).message}`]);
      } finally {
        setIsUnpacking(false);
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setJsonInput(String(reader.result || ''));
      setErrors([]);
    };
    reader.readAsText(file);
  };

  const handleConfirm = () => {
    if (zipPreview) {
      onImportSuccess(zipPreview.pack);
      setZipPreview(null);
      onClose();
      return;
    }
    const res = parseAndValidateResourcePackJson(jsonInput);
    if (!res.ok || !res.pack) {
      setErrors(res.errors);
      return;
    }
    onImportSuccess(res.pack);
    setJsonInput('');
    onClose();
  };

  const handleCopyPrompt = async (kind: 'zip' | 'json', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setCopiedKey(null);
    }
  };

  const handleDownloadExample = async () => {
    const blob = await buildExampleFirewallPluginZip();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'netlab-secops-firewall-plugin.zip';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-2xl bg-noc-surface border border-noc-border rounded-lg flex flex-col max-h-[92dvh]">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-noc-border flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-100">
              Importar Plugin Modular (.ZIP o JSON)
            </h2>
            <p className="text-xs text-slate-400">
              Descomprime plugins multi-archivo en el navegador con scripts TypeScript en Web Worker sandboxed, atributos, NetPedia y contexto IA.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 sm:px-6 pt-3 border-b border-noc-border flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              activeTab === 'import'
                ? 'border-noc-accent text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Subir .ZIP o Pegar JSON
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('promptZip')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              activeTab === 'promptZip'
                ? 'border-amber-400 text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Prompt Plugin .ZIP (TypeScript)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('promptJson')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              activeTab === 'promptJson'
                ? 'border-amber-400 text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Prompt Pack JSON
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
          {activeTab === 'import' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 rounded-md border border-noc-border cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-noc-accent" />
                  {isUnpacking ? 'Descomprimiendo...' : 'Seleccionar .zip o .json'}
                  <input
                    type="file"
                    accept=".zip,.json,application/zip,application/json"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleDownloadExample}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-noc-canvas hover:bg-noc-elevated text-emerald-300 border border-noc-border rounded-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar ZIP Ejemplo (Firewall)
                </button>
              </div>

              {zipPreview ? (
                <div className="p-4 rounded-md border border-emerald-500/40 bg-noc-canvas space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-emerald-300">
                        Paquete ZIP verificado en navegador: {zipPreview.fileName}
                      </div>
                      <div className="text-sm font-display font-semibold text-slate-100 mt-0.5">
                        {zipPreview.pack.name} · v{zipPreview.pack.version}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setZipPreview(null)}
                      className="text-[11px] text-slate-400 hover:text-slate-200 underline cursor-pointer"
                    >
                      Cambiar archivo
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                    <div className="p-2 rounded bg-noc-surface border border-noc-border">
                      <span className="text-slate-400 block">Scripts TS/JS</span>
                      <span className="text-slate-100 font-semibold">
                        {zipPreview.pack.scripts?.length || 0} compilados
                      </span>
                    </div>
                    <div className="p-2 rounded bg-noc-surface border border-noc-border">
                      <span className="text-slate-400 block">Nodos Ext.</span>
                      <span className="text-slate-100 font-semibold">
                        {zipPreview.pack.customDeviceTypes?.length || 0} tipos
                      </span>
                    </div>
                    <div className="p-2 rounded bg-noc-surface border border-noc-border">
                      <span className="text-slate-400 block">Atributos</span>
                      <span className="text-slate-100 font-semibold">
                        {zipPreview.pack.attributeSchemas?.length || 0} esquemas
                      </span>
                    </div>
                    <div className="p-2 rounded bg-noc-surface border border-noc-border">
                      <span className="text-slate-400 block">NetPedia</span>
                      <span className="text-slate-100 font-semibold">
                        {zipPreview.pack.netpediaTopics?.length || 0} docs
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[11px] font-medium text-slate-400">
                      Archivos extraídos ({zipPreview.fileList.length}):
                    </div>
                    <div className="max-h-28 overflow-y-auto font-mono text-[10px] text-slate-300 bg-noc-surface p-2 rounded border border-noc-border space-y-0.5">
                      {zipPreview.fileList.map((f) => (
                        <div key={f}>· {f}</div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <textarea
                  rows={10}
                  value={jsonInput}
                  onChange={(e) => {
                    setJsonInput(e.target.value);
                    if (errors.length > 0) setErrors([]);
                  }}
                  placeholder='Sube un .zip modular arriba o pega aquí un JSON de ResourcePack {"name": "Pack...", "profiles": [...], "attributeSchemas": [...]}'
                  className="w-full p-3 font-mono text-xs bg-noc-canvas border border-noc-border rounded-md text-slate-200 focus:outline-none focus:border-noc-accent"
                />
              )}

              {errors.length > 0 && (
                <div className="p-3 rounded-md border border-red-500/40 bg-red-950/30 space-y-1">
                  <div className="text-xs font-semibold text-red-400">
                    Errores de validación encontrados:
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-xs text-red-300 font-mono">
                    {errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-300">
                  {activeTab === 'promptZip'
                    ? 'Copia este prompt para que una IA genere un plugin .ZIP completo con scripts TypeScript, nodos, atributos y docs:'
                    : 'Copia este prompt para generar un Resource Pack JSON de marcas, perfiles o temas:'}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyPrompt(
                      activeTab === 'promptZip' ? 'zip' : 'json',
                      activeTab === 'promptZip'
                        ? PLUGIN_ZIP_GENERATOR_PROMPT
                        : RESOURCE_PACK_GENERATOR_PROMPT
                    )
                  }
                  className="px-3 py-1.5 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-md inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {(activeTab === 'promptZip' ? copiedKey === 'zip' : copiedKey === 'json') ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {(activeTab === 'promptZip' ? copiedKey === 'zip' : copiedKey === 'json')
                    ? 'Prompt Copiado'
                    : 'Copiar Prompt'}
                </button>
              </div>
              <pre className="p-4 rounded-md bg-noc-canvas border border-noc-border font-mono text-[11px] text-slate-300 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                {activeTab === 'promptZip'
                  ? PLUGIN_ZIP_GENERATOR_PROMPT
                  : RESOURCE_PACK_GENERATOR_PROMPT}
              </pre>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-noc-border flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white border border-noc-border rounded-md cursor-pointer"
          >
            Cerrar
          </button>
          {activeTab === 'import' && (
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!zipPreview && !jsonInput.trim()}
              className="px-4 py-2 text-xs font-semibold text-noc-accent-text bg-noc-accent hover:bg-noc-accent-hover disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer"
            >
              {zipPreview ? 'Instalar Plugin .ZIP' : 'Instalar Complemento'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const ImportThemePackModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: (pack: ResourcePack) => void;
}> = ({ isOpen, onClose, onImportSuccess }) => (
  <GenericJsonImportModal
    isOpen={isOpen}
    title="Cargar Pack de Temas Visuales (JSON)"
    subtitle="Importa paletas personalizadas sincronizadas con la interfaz, lienzo 2D y escena 3D."
    placeholder='{"name": "Pack Cyberpunk NOC", "themes": [{"name": "Núcleo Violeta", "colors": {...}}]}'
    promptTabLabel="Prompt para Generar Temas"
    promptText={THEME_PACK_GENERATOR_PROMPT}
    submitLabel="Instalar Pack de Temas"
    onClose={onClose}
    onValidateAndImport={(raw) => {
      const res = parseAndValidateResourcePackJson(raw);
      if (!res.ok || !res.pack) return res.errors;
      onImportSuccess(res.pack);
      return [];
    }}
  />
);

export const ImportLevelPackModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: (levelPack: LevelPack) => void;
}> = ({ isOpen, onClose, onImportSuccess }) => (
  <GenericJsonImportModal
    isOpen={isOpen}
    title="Subir Pack de Niveles (JSON)"
    subtitle="Importa una campaña completa con múltiples misiones progresivas que quedará guardada en tu colección."
    placeholder='{"name": "Campaña Routing & VLANs", "description": "...", "missions": [...]}'
    promptTabLabel="Prompt para Generar Pack de Niveles"
    promptText={LEVEL_PACK_GENERATOR_PROMPT}
    submitLabel="Guardar Pack de Niveles"
    onClose={onClose}
    onValidateAndImport={(raw) => {
      const res = parseAndValidateLevelPackJson(raw);
      if (!res.ok || !res.levelPack) return res.errors;
      onImportSuccess(res.levelPack);
      return [];
    }}
  />
);

export const SavePackDependencyModal: React.FC<{
  session: SavedGameSession | null;
  check: DependencyCheckResult | null;
  onClose: () => void;
  onEnableAndLoad: (packIds: string[]) => void;
  onGoToPacks: () => void;
}> = ({ session, check, onClose, onEnableAndLoad, onGoToPacks }) => {
  if (!session || !check) return null;

  const hasMissing = check.missingPacks.length > 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-noc-surface border border-noc-border rounded-lg p-4 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-100">
                Complementos Requeridos
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                La partida "{session.name}" utiliza equipos o escenarios de complementos que no están activos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="divide-y divide-noc-border border border-noc-border rounded-md bg-noc-canvas">
          {check.required.map((dep) => {
            const isMissing = check.missingPacks.some((m) => m.packId === dep.packId);
            const isDisabled = check.disabledPacks.some((d) => d.packId === dep.packId);
            return (
              <div
                key={dep.packId}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-100 truncate">{dep.packName}</div>
                  <div className="font-mono text-[10px] text-slate-500">
                    {dep.packId}
                    {dep.version ? ` · v${dep.version}` : ''}
                  </div>
                </div>
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    isMissing
                      ? 'text-red-400'
                      : isDisabled
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {isMissing ? 'NO INSTALADO' : isDisabled ? 'DESACTIVADO' : 'ACTIVO'}
                </span>
              </div>
            );
          })}
        </div>

        {hasMissing ? (
          <p className="text-xs text-red-300 leading-relaxed">
            Faltan complementos no instalados en este navegador. Instala el archivo JSON correspondiente en la sección Complementos para poder cargar esta partida.
          </p>
        ) : (
          <p className="text-xs text-slate-300 leading-relaxed">
            Todos los complementos requeridos están instalados pero desactivados. Puedes activarlos automáticamente ahora para cargar la partida.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white border border-noc-border rounded-md cursor-pointer"
          >
            Cancelar
          </button>
          {hasMissing ? (
            <button
              type="button"
              onClick={onGoToPacks}
              className="px-4 py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded-md cursor-pointer"
            >
              Ir a Complementos
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                onEnableAndLoad(check.disabledPacks.map((d) => d.packId))
              }
              className="px-4 py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded-md cursor-pointer"
            >
              Activar Complementos y Cargar
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const MissionCompletionModal: React.FC<{
  isOpen: boolean;
  mission: MissionDefinition | undefined;
  evaluation: EvaluationSummary | null;
  hasNextMission: boolean;
  deviceCount: number;
  linkCount: number;
  onGoToMap: () => void;
  onStayInLevel: () => void;
  onAdvanceNext: () => void;
}> = ({
  isOpen,
  mission,
  evaluation,
  hasNextMission,
  deviceCount,
  linkCount,
  onGoToMap,
  onStayInLevel,
  onAdvanceNext,
}) => {
  if (!isOpen || !mission) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-xl max-h-[92dvh] overflow-y-auto bg-noc-surface border border-emerald-500/50 rounded-lg p-4 sm:p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="font-mono text-xs text-emerald-400 tabular-nums">
                Misión {String(mission.order).padStart(2, '0')} · {mission.level} · Completada
              </div>
              <h2 className="font-display text-xl font-semibold text-slate-100">
                {mission.title}
              </h2>
              <p className="text-xs text-slate-400">{mission.concept}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onStayInLevel}
            title="Quedarse en el nivel"
            className="text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Resumen de métricas y objetivos verificados */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-md border border-noc-border bg-noc-canvas text-xs font-mono tabular-nums">
            <span className="text-emerald-400 font-semibold">
              Objetivos aprobados: {evaluation?.passedCount ?? mission.assertions.length}/
              {evaluation?.totalCount ?? mission.assertions.length}
            </span>
            <span className="text-slate-400">
              {deviceCount} equipos · {linkCount} enlaces
            </span>
          </div>

          {evaluation && evaluation.results.length > 0 && (
            <div className="max-h-44 overflow-y-auto divide-y divide-noc-border border border-noc-border rounded-md bg-noc-canvas">
              {evaluation.results.map((r) => (
                <div key={r.assertionId} className="px-3.5 py-2 flex items-start gap-2 text-xs">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-slate-200 font-medium">{r.description}</div>
                    <div className="text-[11px] font-mono text-slate-400">{r.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Tres opciones solicitadas: Ir al Mapa, Quedarse en el Nivel o Avanzar */}
        <div className="pt-2 border-t border-noc-border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onGoToMap}
            className="px-4 py-2 text-xs font-medium text-slate-200 hover:text-white bg-noc-elevated hover:bg-noc-border border border-noc-border rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Map className="w-3.5 h-3.5 text-noc-accent" />
            Ir al Mapa
          </button>

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onStayInLevel}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white border border-noc-border rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" />
              Quedarse en el Nivel
            </button>

            {hasNextMission && (
              <button
                type="button"
                onClick={onAdvanceNext}
                className="px-4 py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                Avanzar al Siguiente
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export type AiPromptTab = 'topology' | 'full' | 'cli' | 'schemas';

/**
 * Modal de ayuda y exportación que entrega:
 * - El esquema completo de la red activa junto con un prompt explicativo para que cualquier IA la entienda.
 * - El prompt maestro con sintaxis CLI, reglas del motor L1/L2/L3 y esquemas JSON oficiales.
 */
export const AiContextHelpModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  topology?: NetworkTopology;
  scenarioMode?: LabMode;
  scenarioTitle?: string;
  scenarioObjective?: string;
  initialTab?: AiPromptTab;
  activePacks?: ResourcePack[];
}> = ({
  isOpen,
  onClose,
  topology,
  scenarioMode = 'free',
  scenarioTitle,
  scenarioObjective,
  initialTab,
  activePacks = [],
}) => {
  const defaultTab: AiPromptTab =
    initialTab && (initialTab !== 'topology' || topology)
      ? initialTab
      : topology
      ? 'topology'
      : 'full';

  const [activeTab, setActiveTab] = useState<AiPromptTab>(defaultTab);
  const [includeCliSpec, setIncludeCliSpec] = useState(true);
  const [includeJsonSchema, setIncludeJsonSchema] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(defaultTab);
      setCopied(false);
    }
  }, [isOpen, defaultTab]);

  if (!isOpen) return null;

  const topologyPromptContent = topology
    ? buildTopologyAiPrompt(topology, {
        mode: scenarioMode,
        scenarioTitle,
        scenarioObjective,
        includeCliAndEngineSpec: includeCliSpec,
        includeCompactJson: includeJsonSchema,
        activePacks,
      })
    : '';

  const tabs: Array<{ id: AiPromptTab; label: string; desc: string; content: string }> = [
    ...(topology
      ? [
          {
            id: 'topology' as const,
            label: 'Mi Red + Prompt IA',
            desc: 'Exporta equipos, IPs, enlaces, VLANs, rutas, servicios, atributos y plugins activos listos para cualquier IA.',
            content: topologyPromptContent,
          },
        ]
      : []),
    {
      id: 'full',
      label: 'Contexto Completo',
      desc: 'Incluye motor L1/L2/L3, sintaxis CLI, plugins activos, costos BOM, esquemas JSON y guía de Plugins .ZIP.',
      content: buildAiFullContextPrompt(activePacks),
    },
    {
      id: 'cli',
      label: 'Sintaxis CLI y Motor',
      desc: 'Ideal para pedir ayuda sobre comandos, VLANs, atributos, firewalls, routing, NAT o diagnóstico de fallos.',
      content: buildAiCliSyntaxPrompt(activePacks),
    },
    {
      id: 'schemas',
      label: 'Esquemas JSON y .ZIP',
      desc: 'Ideal para generar Misiones, Packs de Niveles, Retos BOM, Complementos y Plugins .ZIP con TypeScript.',
      content: buildAiJsonSchemasPrompt(activePacks),
    },
  ];

  const currentTab = tabs.find((t) => t.id === activeTab) || tabs[0];
  const lineCount = currentTab.content.split('\n').length;

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(currentTab.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadPrompt = () => {
    const prefix =
      currentTab.id === 'topology' ? 'netlab-esquema-red-ia' : `netlab-prompt-${currentTab.id}`;
    const blob = new Blob([currentTab.content], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${prefix}-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col bg-noc-surface border border-noc-border rounded-lg p-4 sm:p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-md bg-noc-accent/15 border border-noc-accent/40 text-noc-accent shrink-0">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-100">
                {currentTab.id === 'topology'
                  ? 'Exportar Esquema de Red para IA'
                  : 'Ayuda · Prompt de Contexto para IA'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {currentTab.id === 'topology'
                  ? 'Copia o descarga el esquema completo de tu red actual junto con las instrucciones y sintaxis de NetLab Studio.'
                  : 'Copia este prompt y pégalo en tu IA favorita para que entienda la sintaxis exacta, las reglas de red y los formatos JSON de NetLab Studio.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selector de alcance del prompt */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-noc-border pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setCopied(false);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded border cursor-pointer transition-colors ${
                  activeTab === tab.id
                    ? 'bg-noc-accent text-noc-accent-text border-noc-accent font-semibold'
                    : 'bg-noc-canvas border-noc-border text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPrompt}
              className="px-3 py-1.5 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Descargar .txt
            </button>
            <button
              type="button"
              onClick={handleCopyPrompt}
              className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copiado' : 'Copiar Prompt'}
            </button>
          </div>
        </div>

        {currentTab.id === 'topology' && (
          <div className="flex flex-wrap items-center gap-4 px-3 py-2 rounded-md border border-noc-border bg-noc-canvas text-xs text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeJsonSchema}
                onChange={(e) => setIncludeJsonSchema(e.target.checked)}
                className="accent-sky-400 cursor-pointer"
              />
              <span>Incluir esquema JSON de la red</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCliSpec}
                onChange={(e) => setIncludeCliSpec(e.target.checked)}
                className="accent-sky-400 cursor-pointer"
              />
              <span>Incluir sintaxis CLI y reglas del motor</span>
            </label>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>{currentTab.desc}</span>
          <span className="font-mono tabular-nums shrink-0">
            {lineCount} líneas · {currentTab.content.length} caracteres
          </span>
        </div>

        <pre className="flex-1 min-h-0 overflow-y-auto p-4 rounded-md border border-noc-border bg-noc-canvas font-mono text-[11px] text-slate-200 whitespace-pre-wrap leading-relaxed select-all">
          {currentTab.content}
        </pre>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs text-slate-300 hover:text-white border border-noc-border rounded-md cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Modal interactivo que se abre al seleccionar un plugin en la lista de Complementos,
 * generando prompts listos para copiar con todas las capacidades de ese plugin
 * (nodos extendidos, atributos, perfiles, scripts TS y comandos CLI) para crear
 * mapas de misiones (Packs de Niveles), misiones individuales o desafíos BOM.
 */
export const PluginMissionPromptsModal: React.FC<{
  pack: ResourcePack | null;
  onClose: () => void;
  onOpenImportLevelPack?: () => void;
  onOpenImportMission?: () => void;
  onOpenImportChallenge?: () => void;
}> = ({
  pack,
  onClose,
  onOpenImportLevelPack,
  onOpenImportMission,
  onOpenImportChallenge,
}) => {
  const [activeKind, setActiveKind] = useState<PluginMissionPromptKind>('levelpack');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (pack) {
      setActiveKind('levelpack');
      setCopied(false);
    }
  }, [pack]);

  if (!pack) return null;

  const promptContent = buildPluginMissionMapPrompt(pack, activeKind);
  const lineCount = promptContent.split('\n').length;

  const kindTabs: Array<{ id: PluginMissionPromptKind; label: string; desc: string }> = [
    {
      id: 'levelpack',
      label: 'Mapa de Misiones (Pack de Niveles)',
      desc: 'Genera una campaña completa de 3 a 5 misiones progresivas aprovechando los nodos, atributos y scripts de este plugin.',
    },
    {
      id: 'mission',
      label: 'Misión Individual',
      desc: 'Genera una sola misión guiada lista para importar con escenario roto inicial y pasos de diagnóstico CLI.',
    },
    {
      id: 'challenge',
      label: 'Desafío BOM',
      desc: 'Genera un reto abierto con presupuesto máximo y restricciones usando las capacidades del plugin.',
    },
  ];

  const currentMeta = kindTabs.find((t) => t.id === activeKind) || kindTabs[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(promptContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadTxt = () => {
    const safeId = pack.id.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase();
    const blob = new Blob([promptContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prompt-${activeKind}-${safeId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleQuickImport = () => {
    onClose();
    if (activeKind === 'levelpack') {
      onOpenImportLevelPack?.();
    } else if (activeKind === 'mission') {
      onOpenImportMission?.();
    } else {
      onOpenImportChallenge?.();
    }
  };

  const canQuickImport =
    (activeKind === 'levelpack' && Boolean(onOpenImportLevelPack)) ||
    (activeKind === 'mission' && Boolean(onOpenImportMission)) ||
    (activeKind === 'challenge' && Boolean(onOpenImportChallenge));

  const customNodesCount = pack.customDeviceTypes?.length || 0;
  const attrsCount = pack.attributeSchemas?.length || 0;
  const profilesCount = pack.profiles.length;
  const scriptsCount = pack.scripts?.length || 0;
  const docsCount = pack.netpediaTopics?.length || 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col bg-noc-surface border border-noc-border rounded-lg p-4 sm:p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-2 rounded-md bg-noc-accent/15 border border-noc-accent/40 text-noc-accent shrink-0">
              <Map className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-slate-100 truncate">
                Prompts de Mapas y Misiones · {pack.name}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                v{pack.version} · {customNodesCount} nodos ext. · {attrsCount} atributos ·{' '}
                {profilesCount} perfiles · {scriptsCount} scripts TS · {docsCount} docs NetPedia
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-noc-border pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {kindTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveKind(tab.id);
                  setCopied(false);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  activeKind === tab.id
                    ? 'bg-noc-accent text-noc-accent-text border-noc-accent font-semibold'
                    : 'bg-noc-canvas border-noc-border text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadTxt}
              className="px-3 py-1.5 text-xs font-medium bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Descargar .txt
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copiado' : 'Copiar Prompt'}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>{currentMeta.desc}</span>
          <span className="font-mono tabular-nums shrink-0">
            {lineCount} líneas · {promptContent.length} caracteres
          </span>
        </div>

        <pre className="flex-1 min-h-0 overflow-y-auto p-4 rounded-md border border-noc-border bg-noc-canvas font-mono text-[11px] text-slate-200 whitespace-pre-wrap leading-relaxed select-all">
          {promptContent}
        </pre>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {canQuickImport ? (
            <button
              type="button"
              onClick={handleQuickImport}
              className="px-3.5 py-2 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-noc-accent" />
              {activeKind === 'levelpack'
                ? 'Importar Pack de Niveles Generado'
                : activeKind === 'mission'
                ? 'Importar Misión Generada'
                : 'Importar Desafío Generado'}
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs text-slate-300 hover:text-white border border-noc-border rounded-md cursor-pointer whitespace-nowrap shrink-0"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Modal de referencia rápida con todos los atajos de teclado del laboratorio y del simulador.
 * Accesible presionando '?' o desde el botón de Atajos en la barra superior del laboratorio.
 */
export const KeyboardShortcutsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92dvh] flex flex-col bg-noc-surface border border-noc-border rounded-lg p-4 sm:p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-noc-border pb-3">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-md bg-noc-accent/15 border border-noc-accent/40 text-noc-accent shrink-0">
              <Keyboard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-100">
                Atajos de Teclado
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Acelera la edición de topologías, navegación entre vistas, consola CLI e inspección de paquetes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar guía de atajos"
            className="text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 pr-1">
          {KEYBOARD_SHORTCUT_GROUPS.map((group) => (
            <section
              key={group.id}
              className="rounded-md border border-noc-border bg-noc-canvas flex flex-col"
            >
              <div className="px-3.5 py-2.5 border-b border-noc-border bg-noc-surface/60">
                <h3 className="font-display text-xs font-semibold text-slate-100">
                  {group.title}
                </h3>
              </div>
              <div className="divide-y divide-noc-border">
                {group.items.map((item, idx) => (
                  <div
                    key={`${group.id}-${idx}`}
                    className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-slate-300 leading-snug">{item.description}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((keyLabel, kIdx) => (
                        <React.Fragment key={`${keyLabel}-${kIdx}`}>
                          {kIdx > 0 && <span className="text-slate-500 text-[10px]">+</span>}
                          <kbd className="px-1.5 py-0.5 font-mono text-[11px] bg-noc-surface border border-noc-border rounded text-slate-100 whitespace-nowrap tabular-nums">
                            {keyLabel}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-noc-border text-[11px] text-slate-400">
          <span>
            Los atajos de una sola tecla se pausan automáticamente cuando escribes en la Consola CLI o en formularios.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-slate-200 hover:text-white border border-noc-border rounded-md cursor-pointer whitespace-nowrap shrink-0"
          >
            Cerrar (Esc)
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Cuadro de diálogo de confirmación al intentar abandonar la página o salir del laboratorio con la flecha atrás.
 */
export const ExitConfirmationModal: React.FC<{
  kind: 'exit-app' | 'leave-lab' | null;
  onStay: () => void;
  onConfirmExit: () => void;
}> = ({ kind, onStay, onConfirmExit }) => {
  if (!kind) return null;

  const isExitApp = kind === 'exit-app';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exit-confirm-title"
      className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onStay}
    >
      <div
        className="w-full max-w-md bg-noc-surface border border-amber-500/45 rounded-lg p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-400 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2
                id="exit-confirm-title"
                className="font-display text-base sm:text-lg font-semibold text-slate-100"
              >
                {isExitApp
                  ? '¿Deseas salir de NetLab Studio?'
                  : '¿Salir del laboratorio actual?'}
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                {isExitApp
                  ? 'Detectamos que intentaste retroceder para salir de la página. Confirma si deseas abandonar la aplicación o continuar trabajando.'
                  : 'Presionaste retroceder mientras trabajabas en la topología. Tu avance reciente se conserva en autoguardado local.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onStay}
            aria-label="Cerrar diálogo"
            className="text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 pt-2 border-t border-noc-border">
          <button
            type="button"
            onClick={onStay}
            className="w-full sm:w-auto px-4 py-2 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded-md cursor-pointer"
          >
            {isExitApp ? 'Quedarse en la página' : 'Seguir en el laboratorio'}
          </button>
          <button
            type="button"
            onClick={onConfirmExit}
            className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-red-300 hover:text-white bg-red-950/40 hover:bg-red-600/80 border border-red-500/40 rounded-md cursor-pointer"
          >
            {isExitApp ? 'Salir de la página' : 'Salir del laboratorio'}
          </button>
        </div>
      </div>
    </div>
  );
};





/**
 * @file PacketInspectorBar.tsx
 * @description Panel inferior de trazas de paquetes: permite reproducir, pausar, avanzar paso a paso,
 * copiar los logs de red al portapapeles e inspeccionar las cabeceras encapsuladas en cada salto.
 */

import React, { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  ChevronRight,
  Copy,
  Lock,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Trash2,
  Unlock,
} from 'lucide-react';
import { PacketHopStep, PacketTrace } from '../types/network';

interface PacketInspectorBarProps {
  traces: PacketTrace[];
  activeTraceId: string | null;
  activeStepIndex: number;
  isPlaying: boolean;
  onSelectTrace: (traceId: string) => void;
  onSelectStep: (stepIndex: number) => void;
  onTogglePlay: () => void;
  onStepForward: () => void;
  onResetPlayback: () => void;
  onClearTraces: () => void;
  hasLiveTraffic?: boolean;
  liveTrafficPaused?: boolean;
  onToggleLiveTraffic?: () => void;
  autoFollowLive?: boolean;
  onToggleAutoFollowLive?: () => void;
}

type ProtocolFilter = 'ALL' | 'HTTP' | 'HTTPS' | 'OTHER';

function formatTraceAsLog(trace: PacketTrace): string {
  const timestamp = new Date(trace.createdAt).toLocaleTimeString('es-ES');
  const liveTag = trace.isLiveTraffic ? ' [EN VIVO]' : '';
  const lines: string[] = [
    `[${timestamp}]${liveTag} ${trace.success ? 'PASS' : 'FAIL'} · ${trace.title} (${trace.protocol})`,
    `Resumen: ${trace.summary}`,
  ];

  if (trace.steps.length === 0) {
    lines.push('Saltos: 0 (sin pasos registrados)');
    return lines.join('\n');
  }

  lines.push(`Saltos (${trace.steps.length}):`);
  trace.steps.forEach((step, idx) => {
    const vlanLabel =
      step.headers.vlanTag !== undefined ? `VLAN ${step.headers.vlanTag}` : 'Untagged';
    lines.push(
      `  #${idx + 1} ${step.fromDeviceName}:${step.fromInterface} -> ${step.toDeviceName}:${step.toInterface} [${step.protocol} · ${step.status}]`
    );
    lines.push(
      `     L2 MAC: ${step.headers.srcMac} -> ${step.headers.dstMac} | 802.1Q: ${vlanLabel}`
    );
    lines.push(
      `     L3 IPv4: ${step.headers.srcIp} -> ${step.headers.dstIp} | TTL: ${step.headers.ttl}`
    );
    if (step.headers.srcPort !== undefined && step.headers.dstPort !== undefined) {
      const encLabel = step.headers.encrypted
        ? `Cifrado (${step.headers.tlsVersion || 'TLS'})`
        : 'Texto plano (Sin cifrar)';
      lines.push(
        `     L4 TCP: :${step.headers.srcPort} -> :${step.headers.dstPort} | ${encLabel}`
      );
    }
    if (step.headers.httpMethod || step.headers.httpHost || step.headers.httpPath) {
      lines.push(
        `     L7 HTTP: ${step.headers.httpMethod || 'GET'} ${step.headers.httpHost || ''}${
          step.headers.httpPath || '/'
        }`
      );
    }
    if (step.headers.natTranslatedSrc) {
      lines.push(`     SNAT: ${step.headers.natTranslatedSrc}`);
    }
    if (step.headers.natTranslatedDst) {
      lines.push(`     DNAT: ${step.headers.natTranslatedDst}`);
    }
    if (step.headers.customFlags && Object.keys(step.headers.customFlags).length > 0) {
      lines.push(`     Flags Plugin: ${JSON.stringify(step.headers.customFlags)}`);
    }
    lines.push(`     Payload: ${step.headers.payloadSummary}`);
    if (step.note) {
      lines.push(`     Nota: ${step.note}`);
    }
    if (step.pluginAnnotations && step.pluginAnnotations.length > 0) {
      step.pluginAnnotations.forEach((ann) => {
        lines.push(`     [${ann.action} · ${ann.pluginName}] ${ann.message}`);
      });
    }
    if (step.dropReason) {
      lines.push(`     Motivo DROP: ${step.dropReason}`);
    }
  });

  return lines.join('\n');
}

export const PacketInspectorBar: React.FC<PacketInspectorBarProps> = ({
  traces,
  activeTraceId,
  activeStepIndex,
  isPlaying,
  onSelectTrace,
  onSelectStep,
  onTogglePlay,
  onStepForward,
  onResetPlayback,
  onClearTraces,
  hasLiveTraffic = false,
  liveTrafficPaused = false,
  onToggleLiveTraffic,
  autoFollowLive = true,
  onToggleAutoFollowLive,
}) => {
  const [copiedKind, setCopiedKind] = useState<'single' | 'all' | null>(null);
  const [mobilePane, setMobilePane] = useState<'traces' | 'hops' | 'headers'>('hops');
  const [protocolFilter, setProtocolFilter] = useState<ProtocolFilter>('ALL');

  const filteredTraces = useMemo(() => {
    if (protocolFilter === 'ALL') return traces;
    if (protocolFilter === 'HTTP') return traces.filter((t) => t.protocol === 'HTTP');
    if (protocolFilter === 'HTTPS') return traces.filter((t) => t.protocol === 'HTTPS');
    return traces.filter((t) => t.protocol !== 'HTTP' && t.protocol !== 'HTTPS');
  }, [traces, protocolFilter]);

  const activeTrace =
    filteredTraces.find((t) => t.id === activeTraceId) ||
    traces.find((t) => t.id === activeTraceId) ||
    filteredTraces[0] ||
    traces[0];
  const currentStep: PacketHopStep | undefined = activeTrace?.steps[activeStepIndex];

  const handleCopy = async (kind: 'single' | 'all') => {
    const text =
      kind === 'single'
        ? activeTrace
          ? formatTraceAsLog(activeTrace)
          : ''
        : filteredTraces
            .map((t) => formatTraceAsLog(t))
            .join('\n\n----------------------------------------\n\n');

    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKind(kind);
      setTimeout(() => {
        setCopiedKind((prev) => (prev === kind ? null : prev));
      }, 2000);
    } catch {
      setCopiedKind(null);
    }
  };

  return (
    <div className="h-full w-full flex-1 bg-noc-surface flex flex-col min-h-0">
      {/* Cabecera de controles de simulación */}
      <div className="h-10 px-3 border-b border-noc-border flex items-center justify-between gap-3 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2.5 min-w-0">
          {hasLiveTraffic && (
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0 border ${
                liveTrafficPaused
                  ? 'border-slate-600 text-slate-400 bg-noc-canvas'
                  : 'border-emerald-500/40 text-emerald-300 bg-emerald-500/10'
              }`}
            >
              <Radio className={`w-2.5 h-2.5 ${liveTrafficPaused ? '' : 'animate-pulse'}`} />
              {liveTrafficPaused ? 'LIVE PAUSA' : 'EN VIVO'}
            </span>
          )}
          {activeTrace ? (
            <span
              className={`font-mono text-[11px] truncate ${
                activeTrace.success ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {activeTrace.success ? 'PASS' : 'FAIL'} · {activeTrace.summary}
            </span>
          ) : (
            <span className="text-xs text-slate-400 whitespace-nowrap">
              Sin trazas capturadas
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasLiveTraffic && onToggleLiveTraffic && (
            <button
              type="button"
              onClick={onToggleLiveTraffic}
              title={
                liveTrafficPaused
                  ? 'Reanudar generación de tráfico en tiempo real'
                  : 'Pausar tráfico en tiempo real para inspeccionar'
              }
              className={`px-2 py-1 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap border ${
                liveTrafficPaused
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-200 hover:bg-amber-500/25'
              }`}
            >
              {liveTrafficPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
              {liveTrafficPaused ? 'Reanudar Vivo' : 'Pausar Vivo'}
            </button>
          )}

          {hasLiveTraffic && onToggleAutoFollowLive && (
            <button
              type="button"
              onClick={onToggleAutoFollowLive}
              title="Seleccionar automáticamente los paquetes más recientes en vivo"
              className={`px-2 py-1 text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap border ${
                autoFollowLive
                  ? 'bg-noc-accent/20 border-noc-accent/50 text-sky-200'
                  : 'bg-noc-elevated border-noc-border text-slate-400 hover:text-slate-200'
              }`}
            >
              <Activity className="w-3 h-3" />
              Auto-seguir
            </button>
          )}

          <button
            type="button"
            disabled={!activeTrace}
            onClick={() => handleCopy('single')}
            title="Copiar log de la traza seleccionada"
            className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:opacity-90 disabled:opacity-40 text-slate-100 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            {copiedKind === 'single' ? (
              <Check className="w-3 h-3 text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3 text-noc-accent" />
            )}
            {copiedKind === 'single' ? 'Copiado' : 'Copiar Log'}
          </button>

          {filteredTraces.length > 1 && (
            <button
              type="button"
              onClick={() => handleCopy('all')}
              title="Copiar todas las trazas capturadas"
              className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:opacity-90 text-slate-100 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {copiedKind === 'all' ? (
                <Check className="w-3 h-3 text-emerald-400" />
              ) : (
                <Copy className="w-3 h-3 text-noc-accent" />
              )}
              {copiedKind === 'all' ? 'Todo Copiado' : 'Copiar Todo'}
            </button>
          )}

          <button
            type="button"
            disabled={!activeTrace || activeTrace.steps.length === 0}
            onClick={onTogglePlay}
            className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:opacity-90 disabled:opacity-40 text-slate-100 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            {isPlaying ? 'Pausar' : 'Reproducir'}
          </button>
          <button
            type="button"
            disabled={!activeTrace || activeTrace.steps.length === 0}
            onClick={onStepForward}
            className="px-2.5 py-1 text-xs font-medium bg-noc-elevated hover:opacity-90 disabled:opacity-40 text-slate-100 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <ChevronRight className="w-3 h-3" />
            Paso
          </button>
          <button
            type="button"
            disabled={!activeTrace}
            onClick={onResetPlayback}
            title="Reiniciar al salto 1"
            className="p-1.5 text-slate-400 hover:text-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={traces.length === 0}
            onClick={onClearTraces}
            title="Limpiar trazas"
            className="p-1.5 text-slate-400 hover:text-red-400 disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Cuerpo dividido: Lista de trazas / Saltos / Cabeceras (con sub-pestañas en móvil) */}
      {traces.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-xs text-slate-500 px-4 text-center">
          Ejecuta un &quot;ping&quot;, &quot;curl&quot;, &quot;dhclient&quot; desde la consola CLI o observa el tráfico web en vivo para inspeccionar tramas Ethernet, puertos HTTP/HTTPS (80/443), VLAN 802.1Q y NAT salto por salto.
        </div>
      ) : (
        <div className="flex-1 flex flex-col md:grid md:grid-cols-12 min-h-0">
          {/* Sub-pestañas exclusivas para móvil (< md) */}
          <div className="md:hidden grid grid-cols-3 border-b border-noc-border bg-noc-canvas shrink-0">
            {(
              [
                { id: 'traces', label: `Trazas (${filteredTraces.length})` },
                { id: 'hops', label: `Saltos (${activeTrace?.steps.length || 0})` },
                { id: 'headers', label: 'Cabeceras' },
              ] as const
            ).map((pane) => (
              <button
                key={pane.id}
                type="button"
                onClick={() => setMobilePane(pane.id)}
                className={`py-2 px-2 text-[11px] font-medium border-b-2 transition-colors cursor-pointer truncate ${
                  mobilePane === pane.id
                    ? 'border-noc-accent text-slate-100 bg-noc-elevated/50'
                    : 'border-transparent text-slate-400'
                }`}
              >
                {pane.label}
              </button>
            ))}
          </div>

          {/* Columna 1: Historial de trazas con filtro por protocolo */}
          <div
            className={`${
              mobilePane === 'traces' ? 'flex flex-col flex-1 min-h-0' : 'hidden'
            } md:flex md:flex-col md:col-span-3 md:border-r border-noc-border min-h-0`}
          >
            <div className="px-2 py-1.5 border-b border-noc-border/80 bg-noc-canvas flex items-center gap-1 shrink-0 overflow-x-auto">
              {(
                [
                  { id: 'ALL', label: 'Todos' },
                  { id: 'HTTP', label: 'HTTP' },
                  { id: 'HTTPS', label: 'HTTPS' },
                  { id: 'OTHER', label: 'Otros' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setProtocolFilter(f.id)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono cursor-pointer transition-colors ${
                    protocolFilter === f.id
                      ? 'bg-noc-accent/25 text-sky-200 border border-noc-accent/50'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-noc-border/60">
              {filteredTraces.length === 0 ? (
                <div className="p-3 text-[11px] text-slate-500">
                  Sin trazas para el filtro {protocolFilter}.
                </div>
              ) : (
                filteredTraces.map((tr) => {
                  const selected = tr.id === activeTrace?.id;
                  const protoColor =
                    tr.protocol === 'HTTPS'
                      ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/40'
                      : tr.protocol === 'HTTP'
                      ? 'text-amber-300 bg-amber-500/15 border-amber-500/40'
                      : 'text-slate-300 bg-noc-canvas border-noc-border';
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => {
                        onSelectTrace(tr.id);
                        setMobilePane('hops');
                      }}
                      className={`w-full px-3 py-2 text-left transition-colors cursor-pointer ${
                        selected ? 'bg-noc-elevated' : 'hover:bg-noc-elevated/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-slate-200 truncate">{tr.title}</span>
                        <span className={tr.success ? 'text-emerald-400 shrink-0' : 'text-red-400 shrink-0'}>
                          {tr.success ? 'OK' : 'ERR'}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-1.5 text-[10px] text-slate-500 font-mono tabular-nums">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className={`px-1 py-0 rounded border text-[9px] ${protoColor}`}>
                            {tr.protocol}
                          </span>
                          {tr.isLiveTraffic && (
                            <span className="px-1 py-0 rounded bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[9px]">
                              EN VIVO
                            </span>
                          )}
                        </div>
                        <span className="shrink-0">{tr.steps.length} salto(s)</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Columna 2: Saltos de la traza activa */}
          <div
            className={`${
              mobilePane === 'hops' ? 'flex-1 min-h-0' : 'hidden'
            } md:block md:col-span-5 md:border-r border-noc-border overflow-y-auto divide-y divide-noc-border/60`}
          >
            {activeTrace?.steps.length === 0 ? (
              <div className="p-3 text-xs text-slate-400">{activeTrace.summary}</div>
            ) : (
              activeTrace?.steps.map((step, idx) => {
                const isActive = idx === activeStepIndex;
                return (
                  <button
                    key={`${step.packetId}_${idx}`}
                    type="button"
                    onClick={() => {
                      onSelectStep(idx);
                      setMobilePane('headers');
                    }}
                    className={`w-full px-3 py-2 md:py-1.5 text-left text-[11px] transition-colors cursor-pointer ${
                      isActive ? 'bg-noc-accent/15' : 'hover:bg-noc-elevated/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono">
                      <span className="text-slate-200 truncate">
                        #{idx + 1} {step.fromDeviceName}:{step.fromInterface} →{' '}
                        {step.toDeviceName}:{step.toInterface}
                      </span>
                      <span
                        className={`shrink-0 ${
                          step.status === 'DROP'
                            ? 'text-red-400'
                            : step.status === 'BROADCAST'
                            ? 'text-amber-400'
                            : step.protocol === 'HTTPS'
                            ? 'text-emerald-400'
                            : step.protocol === 'HTTP'
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                        }`}
                      >
                        {step.protocol} · {step.status}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">{step.note}</div>
                  </button>
                );
              })
            )}
          </div>

          {/* Columna 3: Cabeceras del salto seleccionado */}
          <div
            className={`${
              mobilePane === 'headers' ? 'flex-1 min-h-0' : 'hidden'
            } md:block md:col-span-4 overflow-y-auto p-3 font-mono text-[11px] space-y-1.5`}
          >
            {currentStep ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-slate-300 font-semibold">
                    Cabeceras Salto #{activeStepIndex + 1}
                  </div>
                  {currentStep.headers.encrypted !== undefined && (
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] border ${
                        currentStep.headers.encrypted
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {currentStep.headers.encrypted ? (
                        <>
                          <Lock className="w-2.5 h-2.5" />
                          {currentStep.headers.tlsVersion || 'TLS'} CIFRADO
                        </>
                      ) : (
                        <>
                          <Unlock className="w-2.5 h-2.5" />
                          TEXTO PLANO
                        </>
                      )}
                    </span>
                  )}
                </div>
                <div className="text-slate-400">
                  L2 MAC: <span className="text-slate-200">{currentStep.headers.srcMac}</span> →{' '}
                  <span className="text-slate-200">{currentStep.headers.dstMac}</span>
                </div>
                <div className="text-slate-400">
                  802.1Q VLAN:{' '}
                  <span className="text-noc-accent">
                    {currentStep.headers.vlanTag !== undefined
                      ? `VLAN ${currentStep.headers.vlanTag}`
                      : 'Sin etiqueta (Untagged)'}
                  </span>
                </div>
                <div className="text-slate-400">
                  L3 IPv4: <span className="text-slate-200">{currentStep.headers.srcIp}</span> →{' '}
                  <span className="text-slate-200">{currentStep.headers.dstIp}</span> · TTL{' '}
                  {currentStep.headers.ttl}
                </div>
                {currentStep.headers.srcPort !== undefined &&
                  currentStep.headers.dstPort !== undefined && (
                    <div className="text-slate-400">
                      L4 TCP:{' '}
                      <span className="text-slate-200">
                        :{currentStep.headers.srcPort} → :{currentStep.headers.dstPort}
                      </span>{' '}
                      <span className="text-slate-500">
                        ({currentStep.headers.dstPort === 443 ? 'HTTPS/TLS' : currentStep.headers.dstPort === 80 ? 'HTTP' : 'TCP'})
                      </span>
                    </div>
                  )}
                {(currentStep.headers.httpMethod || currentStep.headers.httpHost) && (
                  <div className="text-slate-400">
                    L7 HTTP:{' '}
                    <span className="text-sky-300">
                      {currentStep.headers.httpMethod || 'GET'}{' '}
                      {currentStep.headers.httpHost || ''}
                      {currentStep.headers.httpPath || '/'}
                    </span>
                  </div>
                )}
                {currentStep.headers.natTranslatedSrc && (
                  <div className="text-amber-400">
                    SNAT: {currentStep.headers.natTranslatedSrc}
                  </div>
                )}
                {currentStep.headers.natTranslatedDst && (
                  <div className="text-amber-400">
                    DNAT: {currentStep.headers.natTranslatedDst}
                  </div>
                )}
                <div className="text-slate-400">
                  Payload:{' '}
                  <span
                    className={
                      currentStep.headers.encrypted ? 'text-emerald-300' : 'text-slate-200'
                    }
                  >
                    {currentStep.headers.payloadSummary}
                  </span>
                </div>
                {currentStep.headers.customFlags &&
                  Object.keys(currentStep.headers.customFlags).length > 0 && (
                    <div className="text-cyan-300">
                      Flags Plugin:{' '}
                      {Object.entries(currentStep.headers.customFlags)
                        .map(([k, v]) => `${k}=${String(v)}`)
                        .join(' · ')}
                    </div>
                  )}
                {currentStep.pluginAnnotations &&
                  currentStep.pluginAnnotations.map((ann, idx) => (
                    <div
                      key={idx}
                      className={
                        ann.action === 'DROP'
                          ? 'text-red-400'
                          : ann.action === 'ALERT'
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                      }
                    >
                      [{ann.action}] {ann.message}
                    </div>
                  ))}
                {currentStep.dropReason && (
                  <div className="text-red-400 font-semibold">
                    Motivo DROP: {currentStep.dropReason}
                  </div>
                )}
              </>
            ) : (
              <div className="text-slate-500">Selecciona un salto para ver su encapsulación.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};


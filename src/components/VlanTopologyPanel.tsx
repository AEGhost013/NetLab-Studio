/**
 * @file VlanTopologyPanel.tsx
 * @description Vista interactiva de conectividad VLAN (IEEE 802.1Q) dentro del laboratorio.
 * Muestra un diagrama topológico filtrado/coloreado por VLAN, desglose de puertos Access/Trunk,
 * subinterfaces de router, hosts conectados y detección automática de desajustes (mismatches).
 */

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Layers,
  Monitor,
  Network,
  Router,
  Server,
} from 'lucide-react';
import { DeviceType, NetworkTopology } from '../types/network';
import { analyzeVlanTopology, getVlanColor, VlanGroupSummary } from '../engine/vlanAnalyzer';

interface VlanTopologyPanelProps {
  topology: NetworkTopology;
  onSelectDevice?: (deviceId: string) => void;
}

function deviceBadgeLabel(type: DeviceType): string {
  switch (type) {
    case 'pc':
      return 'PC';
    case 'switch':
      return 'SW';
    case 'router':
      return 'RTR';
    case 'server':
      return 'SRV';
    case 'wan':
      return 'WAN';
  }
}

export const VlanTopologyPanel: React.FC<VlanTopologyPanelProps> = ({
  topology,
  onSelectDevice,
}) => {
  const analysis = useMemo(() => analyzeVlanTopology(topology), [topology]);
  const [selectedVlanId, setSelectedVlanId] = useState<number | 'all'>('all');

  // Asegurar que la VLAN seleccionada siga existiendo tras ediciones en el laboratorio
  const effectiveVlanId =
    selectedVlanId === 'all' || analysis.vlans.some((v) => v.vlanId === selectedVlanId)
      ? selectedVlanId
      : 'all';

  const activeVlanSummary: VlanGroupSummary | undefined =
    effectiveVlanId === 'all'
      ? undefined
      : analysis.vlans.find((v) => v.vlanId === effectiveVlanId);

  // Calcular bounding box del diagrama SVG adaptándolo a la posición de los nodos
  const svgBounds = useMemo(() => {
    if (topology.devices.length === 0) {
      return { minX: 0, minY: 0, width: 640, height: 320 };
    }
    const xs = topology.devices.map((d) => d.x);
    const ys = topology.devices.map((d) => d.y);
    const padX = 95;
    const padY = 68;
    const minX = Math.min(...xs) - padX;
    const maxX = Math.max(...xs) + padX;
    const minY = Math.min(...ys) - padY;
    const maxY = Math.max(...ys) + padY;
    return {
      minX,
      minY,
      width: Math.max(480, maxX - minX),
      height: Math.max(260, maxY - minY),
    };
  }, [topology.devices]);

  const visibleGroups = activeVlanSummary ? [activeVlanSummary] : analysis.vlans;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-noc-canvas text-slate-200 overflow-hidden">
      {/* Barra superior de selección de VLANs */}
      <div className="px-4 py-2.5 border-b border-noc-border bg-noc-surface flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedVlanId('all')}
            className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer transition-colors ${
              effectiveVlanId === 'all'
                ? 'bg-noc-accent text-noc-accent-text border-noc-accent font-semibold'
                : 'bg-noc-canvas border-noc-border text-slate-300 hover:text-white'
            }`}
          >
            Todas ({analysis.vlans.length})
          </button>

          {analysis.vlans.map((vlan) => {
            const isActive = effectiveVlanId === vlan.vlanId;
            return (
              <button
                key={vlan.vlanId}
                type="button"
                onClick={() => setSelectedVlanId(vlan.vlanId)}
                className={`px-2.5 py-1 text-xs font-mono rounded border inline-flex items-center gap-1.5 cursor-pointer transition-colors tabular-nums ${
                  isActive
                    ? 'bg-noc-elevated text-white border-noc-accent font-semibold'
                    : 'bg-noc-canvas border-noc-border text-slate-300 hover:text-white'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: vlan.color.stroke }}
                />
                <span>VLAN {vlan.vlanId}</span>
                <span className="text-[10px] text-slate-400">
                  ({vlan.deviceIds.length})
                </span>
                {vlan.warnings.length > 0 && (
                  <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        <div className="text-[11px] font-mono text-slate-400 tabular-nums">
          {topology.devices.length} equipos · {topology.links.length} enlaces
        </div>
      </div>

      {/* Cuerpo desplazable con mapa visual + desglose técnico */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {topology.devices.length === 0 ? (
          <div className="p-6 rounded-lg border border-noc-border bg-noc-surface text-center space-y-2">
            <Network className="w-8 h-8 text-slate-500 mx-auto" />
            <div className="text-sm font-medium text-slate-200">
              No hay dispositivos en la topología actual
            </div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Agrega switches, routers y equipos en el lienzo para inspeccionar cómo se propagan las VLANs 802.1Q.
            </p>
          </div>
        ) : (
          <>
            {/* Alertas globales de desajuste 802.1Q */}
            {analysis.globalWarnings.length > 0 ? (
              <div className="p-3 rounded-md border border-amber-500/40 bg-amber-950/25 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Advertencias de conectividad VLAN ({analysis.globalWarnings.length})
                  </span>
                </div>
                <ul className="space-y-1 pl-6 text-xs text-amber-100/90 list-disc">
                  {analysis.globalWarnings.map((warn, idx) => (
                    <li key={idx}>{warn}</li>
                  ))}
                </ul>
              </div>
            ) : (
              analysis.vlans.length > 0 && (
                <div className="px-3 py-2 rounded-md border border-emerald-500/30 bg-emerald-950/20 flex items-center gap-2 text-xs text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {analysis.hasExplicitVlanConfig
                      ? 'Sin desajustes detectados entre puertos Access, Trunk y Subinterfaces 802.1Q.'
                      : 'Todos los switches operan en VLAN 1 predeterminada sin conflictos de enlace.'}
                  </span>
                </div>
              )
            )}

            {/* Diagrama interactivo de conexiones por VLAN */}
            <div className="rounded-lg border border-noc-border bg-noc-surface overflow-hidden">
              <div className="px-3.5 py-2 border-b border-noc-border flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-semibold text-slate-200">
                  <GitBranch className="w-3.5 h-3.5 text-noc-accent" />
                  <span>
                    {effectiveVlanId === 'all'
                      ? 'Mapa completo de enlaces VLAN (Access & Trunk)'
                      : `Rutas activas de VLAN ${effectiveVlanId}`}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-4 h-0.5 bg-sky-400 inline-block" />
                    Access
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-4 h-0.5 border-t-2 border-dashed border-emerald-400 inline-block" />
                    Trunk 802.1Q
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-4 h-0.5 bg-amber-400 inline-block" />
                    Conflicto
                  </span>
                </div>
              </div>

              <div className="bg-noc-canvas p-2">
                <svg
                  viewBox={`${svgBounds.minX} ${svgBounds.minY} ${svgBounds.width} ${svgBounds.height}`}
                  className="w-full h-[260px] select-none"
                >
                  {/* Enlaces anotados con su estado y VLANs transportadas */}
                  {analysis.linkDiagnostics.map((diag) => {
                    const carriesSelected =
                      effectiveVlanId === 'all' ||
                      diag.carriedVlans.includes(effectiveVlanId);
                    const hasWarn = diag.warnings.length > 0;
                    const primaryVlan =
                      effectiveVlanId !== 'all'
                        ? effectiveVlanId
                        : diag.carriedVlans[0];

                    const strokeColor = hasWarn
                      ? '#F59E0B'
                      : primaryVlan !== undefined
                      ? getVlanColor(primaryVlan).stroke
                      : '#475569';

                    const x1 = diag.fromDevice.x;
                    const y1 = diag.fromDevice.y;
                    const x2 = diag.toDevice.x;
                    const y2 = diag.toDevice.y;
                    const midX = (x1 + x2) / 2;
                    const midY = (y1 + y2) / 2;
                    const opacity = carriesSelected ? (diag.isUp ? 0.95 : 0.45) : 0.14;

                    return (
                      <g key={diag.linkId} opacity={opacity}>
                        <line
                          x1={x1}
                          y1={y1}
                          x2={x2}
                          y2={y2}
                          stroke={strokeColor}
                          strokeWidth={diag.isTrunk ? 3.2 : 2.2}
                          strokeDasharray={diag.isTrunk ? '7 4' : undefined}
                        />
                        {carriesSelected && (
                          <g transform={`translate(${midX}, ${midY})`}>
                            <rect
                              x={-48}
                              y={-10}
                              width={96}
                              height={20}
                              rx={4}
                              fill="#0F172A"
                              stroke={strokeColor}
                              strokeWidth={1}
                            />
                            <text
                              x={0}
                              y={3.5}
                              textAnchor="middle"
                              fontSize={9}
                              fontFamily="monospace"
                              fill={hasWarn ? '#FCD34D' : '#E2E8F0'}
                            >
                              {diag.roleLabel.length > 15
                                ? `${diag.roleLabel.slice(0, 14)}…`
                                : diag.roleLabel}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}

                  {/* Nodos de dispositivos */}
                  {topology.devices.map((dev) => {
                    const participates =
                      effectiveVlanId === 'all' ||
                      Boolean(activeVlanSummary?.deviceIds.includes(dev.id));
                    const nodeColor =
                      effectiveVlanId !== 'all' && participates && activeVlanSummary
                        ? activeVlanSummary.color.stroke
                        : dev.type === 'switch'
                        ? '#38BDF8'
                        : dev.type === 'router'
                        ? '#A78BFA'
                        : '#94A3B8';

                    return (
                      <g
                        key={dev.id}
                        transform={`translate(${dev.x}, ${dev.y})`}
                        opacity={participates ? 1 : 0.25}
                        onClick={() => onSelectDevice?.(dev.id)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={-36}
                          y={-22}
                          width={72}
                          height={44}
                          rx={6}
                          fill="#111827"
                          stroke={nodeColor}
                          strokeWidth={participates ? 2 : 1}
                        />
                        <text
                          x={0}
                          y={-4}
                          textAnchor="middle"
                          fontSize={9}
                          fontFamily="monospace"
                          fill={nodeColor}
                          fontWeight="bold"
                        >
                          {deviceBadgeLabel(dev.type)}
                        </text>
                        <text
                          x={0}
                          y={11}
                          textAnchor="middle"
                          fontSize={10}
                          fontFamily="sans-serif"
                          fill="#F1F5F9"
                          fontWeight="600"
                        >
                          {dev.name}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Desglose estructurado por VLAN */}
            {visibleGroups.length === 0 ? (
              <div className="p-4 rounded-md border border-noc-border bg-noc-surface text-xs text-slate-400">
                No se detectaron puertos de switch ni subinterfaces 802.1Q en esta topología. Agrega un Switch y configura{' '}
                <code className="font-mono text-noc-accent">vlan access &lt;puerto&gt; &lt;vlanId&gt;</code> o{' '}
                <code className="font-mono text-noc-accent">vlan trunk &lt;puerto&gt; &lt;v1,v2&gt;</code>.
              </div>
            ) : (
              <div className="space-y-3">
                {visibleGroups.map((group) => (
                  <div
                    key={group.vlanId}
                    className="rounded-lg border border-noc-border bg-noc-surface overflow-hidden"
                  >
                    <div className="px-4 py-2.5 border-b border-noc-border flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: group.color.stroke }}
                        />
                        <span className="font-mono text-xs font-semibold text-slate-100 tabular-nums">
                          VLAN {group.vlanId}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                          · {group.switchPorts.length} puertos · {group.connectedHosts.length} hosts ·{' '}
                          {group.routerSubinterfaces.length} subinterfaces
                        </span>
                      </div>
                      {group.warnings.length > 0 && (
                        <span className="text-[11px] font-mono text-amber-300 inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {group.warnings.length} alerta(s)
                        </span>
                      )}
                    </div>

                    <div className="p-3.5 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      {/* Puertos de Switch */}
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                          <Layers className="w-3.5 h-3.5 text-sky-400" />
                          <span>Puertos en Switches</span>
                        </div>
                        {group.switchPorts.length === 0 ? (
                          <div className="text-[11px] text-slate-500">Sin puertos asignados</div>
                        ) : (
                          <div className="space-y-1">
                            {group.switchPorts.map((sp, idx) => (
                              <button
                                key={`${sp.deviceId}-${sp.interfaceName}-${idx}`}
                                type="button"
                                onClick={() => onSelectDevice?.(sp.deviceId)}
                                className="w-full text-left px-2.5 py-1.5 rounded border border-noc-border bg-noc-canvas hover:border-noc-accent/60 transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                                  <span className="text-slate-100 font-medium">
                                    {sp.deviceName}:{sp.interfaceName}
                                  </span>
                                  <span
                                    className={
                                      sp.mode === 'trunk'
                                        ? 'text-emerald-400'
                                        : 'text-sky-400'
                                    }
                                  >
                                    {sp.mode.toUpperCase()}
                                  </span>
                                </div>
                                <div className="text-[10px] font-mono text-slate-400 truncate">
                                  {sp.peerLabel
                                    ? `Conectado a ${sp.peerLabel}`
                                    : 'Puerto libre'}
                                  {!sp.adminUp ? ' · DOWN' : ''}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Subinterfaces 802.1Q en Routers */}
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                          <Router className="w-3.5 h-3.5 text-violet-400" />
                          <span>Gateways / Subinterfaces 802.1Q</span>
                        </div>
                        {group.routerSubinterfaces.length === 0 ? (
                          <div className="text-[11px] text-slate-500">
                            Sin subinterfaz L3 en esta VLAN
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {group.routerSubinterfaces.map((sub, idx) => (
                              <button
                                key={`${sub.deviceId}-${sub.interfaceName}-${idx}`}
                                type="button"
                                onClick={() => onSelectDevice?.(sub.deviceId)}
                                className="w-full text-left px-2.5 py-1.5 rounded border border-noc-border bg-noc-canvas hover:border-noc-accent/60 transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                                  <span className="text-slate-100 font-medium">
                                    {sub.deviceName} · {sub.interfaceName}
                                  </span>
                                  <span className={sub.adminUp ? 'text-emerald-400' : 'text-red-400'}>
                                    {sub.adminUp ? 'UP' : 'DOWN'}
                                  </span>
                                </div>
                                <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                                  {sub.ip ? `${sub.ip}/${sub.cidr}` : 'Sin IP configurada'}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Equipos finales conectados */}
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                          <Monitor className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Hosts y Servidores en VLAN</span>
                        </div>
                        {group.connectedHosts.length === 0 ? (
                          <div className="text-[11px] text-slate-500">
                            Sin hosts conectados directamente
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {group.connectedHosts.map((host, idx) => (
                              <button
                                key={`${host.deviceId}-${host.interfaceName}-${idx}`}
                                type="button"
                                onClick={() => onSelectDevice?.(host.deviceId)}
                                className="w-full text-left px-2.5 py-1.5 rounded border border-noc-border bg-noc-canvas hover:border-noc-accent/60 transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                                  <span className="text-slate-100 font-medium inline-flex items-center gap-1">
                                    {host.deviceType === 'server' ? (
                                      <Server className="w-3 h-3 text-slate-400" />
                                    ) : (
                                      <Monitor className="w-3 h-3 text-slate-400" />
                                    )}
                                    {host.deviceName} ({host.interfaceName})
                                  </span>
                                  <span className="text-slate-400 tabular-nums">
                                    {host.ip ? `${host.ip}/${host.cidr}` : 'Sin IP'}
                                  </span>
                                </div>
                                <div className="text-[10px] font-mono text-slate-400">
                                  Vía {host.viaSwitchName}:{host.viaSwitchPort}
                                  {!host.adminUp ? ' · DOWN' : ''}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

/**
 * @file DeviceInspector.tsx
 * @description Panel lateral derecho de inspección y configuración de equipo seleccionado.
 * Sincroniza edición gráfica (Interfaces, VLANs 802.1Q, Subinterfaces, Rutas, NAT, DHCP/DNS/HTTP)
 * con la Consola CLI interactiva y tablas de estado (MAC, ARP, Traducciones NAT).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, CornerDownLeft, Lightbulb, Lock, Plus, Sliders, Terminal, Trash2, X } from 'lucide-react';
import {
  NetworkDevice,
  PluginAttributeSchema,
  PluginAttributeValue,
  VendorProfile,
} from '../types/network';
import { createId, isValidIpv4, parseIpCidr } from '../engine/ipUtils';
import { formatCliPrompt, getCliWordCompletion, parseAttributeLiteral } from '../engine/cliParser';
import { resolveDeviceAttributeSchemas } from '../engine/pluginRegistry';

interface DeviceInspectorProps {
  device: NetworkDevice | null;
  recommendedCommands?: string[];
  activeProfiles?: VendorProfile[];
  attributeSchemas?: PluginAttributeSchema[];
  onUpdateDevice: (updated: NetworkDevice) => void;
  onExecuteCli: (deviceId: string, command: string) => void | Promise<void>;
  onDeleteDevice?: (deviceId: string) => void;
  onClosePanel?: () => void;
  focusCliSignal?: number;
}

type InspectorTab = 'cli' | 'config' | 'tables';

export const DeviceInspector: React.FC<DeviceInspectorProps> = ({
  device,
  recommendedCommands = [],
  activeProfiles = [],
  attributeSchemas = [],
  onUpdateDevice,
  onExecuteCli,
  onDeleteDevice,
  onClosePanel,
  focusCliSignal = 0,
}) => {
  const [tab, setTab] = useState<InspectorTab>('cli');
  const [cliInput, setCliInput] = useState('');
  const [historyCursor, setHistoryCursor] = useState<number>(-1);
  const [configError, setConfigError] = useState<string | null>(null);
  const [copiedCliKind, setCopiedCliKind] = useState<'logs' | 'commands' | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Estados de formularios rápidos
  const [subIfaceParent, setSubIfaceParent] = useState('eth0');
  const [subVlanId, setSubVlanId] = useState('10');
  const [subIpCidr, setSubIpCidr] = useState('10.10.10.1/24');

  const [rtDest, setRtDest] = useState('192.168.20.0/24');
  const [rtHop, setRtHop] = useState('172.16.0.2');

  const [natSrc, setNatSrc] = useState('10.0.10.0/24');
  const [natOutIface, setNatOutIface] = useState('eth1');

  const [dnsHost, setDnsHost] = useState('');
  const [dnsIp, setDnsIp] = useState('');

  const [customAttrKey, setCustomAttrKey] = useState('');
  const [customAttrVal, setCustomAttrVal] = useState('');

  const cliScrollRef = useRef<HTMLDivElement>(null);
  const cliInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cliScrollRef.current) {
      cliScrollRef.current.scrollTop = cliScrollRef.current.scrollHeight;
    }
  }, [device?.cliHistory.length, tab]);

  useEffect(() => {
    if (!focusCliSignal || !device) return;
    setTab('cli');
    const timer = window.setTimeout(() => {
      cliInputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [focusCliSignal, device]);

  const completionSuffix = useMemo(() => {
    if (!device) return '';
    return getCliWordCompletion(cliInput, device, activeProfiles);
  }, [cliInput, device, activeProfiles]);

  if (!device) {
    return (
      <div className="w-full h-full flex-1 bg-noc-surface p-6 flex flex-col justify-center text-center space-y-2">
        <Terminal className="w-6 h-6 text-slate-500 mx-auto" />
        <p className="font-display text-sm font-semibold text-slate-200">
          Ningún Equipo Seleccionado
        </p>
        <p className="text-xs text-slate-400">
          Haz clic sobre una PC, Switch, Router o Servidor en el lienzo para abrir su consola CLI, asignar IPs, VLANs o rutas estáticas.
        </p>
      </div>
    );
  }

  const cloneDev = (): NetworkDevice => JSON.parse(JSON.stringify(device)) as NetworkDevice;

  const handleCliSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cliInput.trim()) return;
    onExecuteCli(device.id, cliInput);
    setCliInput('');
    setHistoryCursor(-1);
  };

  const handleCliKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.blur();
      return;
    }

    if (
      completionSuffix &&
      (e.key === 'Tab' ||
        (e.key === 'ArrowRight' &&
          e.currentTarget.selectionStart === cliInput.length &&
          e.currentTarget.selectionEnd === cliInput.length))
    ) {
      e.preventDefault();
      setCliInput((prev) => prev + completionSuffix);
      return;
    }

    const log = device.commandLog;
    if (log.length === 0) return;
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const nextIdx = historyCursor < 0 ? log.length - 1 : Math.max(0, historyCursor - 1);
      setHistoryCursor(nextIdx);
      setCliInput(log[nextIdx]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyCursor < 0) return;
      const nextIdx = historyCursor + 1;
      if (nextIdx >= log.length) {
        setHistoryCursor(-1);
        setCliInput('');
      } else {
        setHistoryCursor(nextIdx);
        setCliInput(log[nextIdx]);
      }
    }
  };

  const handleIpChange = (ifaceId: string, val: string) => {
    setConfigError(null);
    const next = cloneDev();
    const iface = next.interfaces.find((i) => i.id === ifaceId);
    if (!iface) return;
    if (!val.trim()) {
      iface.ip = undefined;
      iface.cidr = undefined;
      onUpdateDevice(next);
      return;
    }
    const parsed = parseIpCidr(val);
    if (!parsed) {
      setConfigError('Formato IP/CIDR inválido (usa ej. 192.168.1.10/24).');
      return;
    }
    iface.ip = parsed.ip;
    iface.cidr = parsed.cidr;
    onUpdateDevice(next);
  };

  const handleAddSubinterface = () => {
    setConfigError(null);
    const vlan = Number(subVlanId);
    const parsed = parseIpCidr(subIpCidr);
    if (!Number.isInteger(vlan) || vlan < 1 || vlan > 4094 || !parsed) {
      setConfigError('Subinterfaz inválida. Verifica VLAN (1-4094) e IP/CIDR.');
      return;
    }
    const next = cloneDev();
    const parent = next.interfaces.find((i) => i.name === subIfaceParent) || next.interfaces[0];
    if (!parent) return;
    const existing = parent.subinterfaces.find((s) => s.vlanId === vlan);
    if (existing) {
      existing.ip = parsed.ip;
      existing.cidr = parsed.cidr;
      existing.adminUp = true;
    } else {
      parent.subinterfaces.push({
        id: createId('sub'),
        vlanId: vlan,
        ip: parsed.ip,
        cidr: parsed.cidr,
        adminUp: true,
      });
    }
    onUpdateDevice(next);
  };

  const handleAddRoute = () => {
    setConfigError(null);
    const parsed = parseIpCidr(rtDest);
    if (!parsed || !isValidIpv4(rtHop)) {
      setConfigError('Ruta inválida. Usa formato red/cidr y next-hop IPv4 válido.');
      return;
    }
    const next = cloneDev();
    next.routes.push({
      id: createId('rt'),
      destination: parsed.ip,
      cidr: parsed.cidr,
      nextHop: rtHop.trim(),
    });
    onUpdateDevice(next);
  };

  const handleAddSnat = () => {
    setConfigError(null);
    if (!parseIpCidr(natSrc)) {
      setConfigError('Red origen SNAT inválida (ej. 10.0.10.0/24).');
      return;
    }
    const next = cloneDev();
    next.natRules.push({
      id: createId('natr'),
      type: 'snat',
      sourceCidr: natSrc.trim(),
      outInterface: natOutIface,
    });
    onUpdateDevice(next);
  };

  return (
    <div className="w-full h-full flex-1 bg-noc-surface flex flex-col min-h-0">
      {/* Cabecera del equipo seleccionado */}
      <div className="px-4 py-3 border-b border-noc-border flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="font-display text-sm font-semibold text-slate-100 truncate">
            {device.name}
          </div>
          <div className="font-mono text-[11px] text-slate-400 truncate flex items-center gap-1.5">
            <span>
              {device.vendorLabel || device.type.toUpperCase()} · TTL {device.defaultTtl ?? 64}
            </span>
            {device.positionLocked && (
              <span className="inline-flex items-center gap-0.5 text-amber-400">
                <Lock className="w-3 h-3" />
                Fijo
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onDeleteDevice && !device.locked && (
            <button
              type="button"
              title="Eliminar equipo de la topología"
              onClick={() => onDeleteDevice(device.id)}
              className="p-1 text-slate-400 hover:text-red-400 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          {onClosePanel && (
            <button
              type="button"
              title="Ocultar panel derecho"
              onClick={onClosePanel}
              className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Pestañas */}
      <div className="px-3 pt-2 border-b border-noc-border flex items-center gap-1 shrink-0">
        {(
          [
            { id: 'cli', label: 'Consola CLI' },
            { id: 'config', label: 'Interfaces & Servicios' },
            { id: 'tables', label: 'Tablas L2/L3' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            data-tour={
              t.id === 'cli'
                ? 'inspector-tab-cli'
                : t.id === 'config'
                ? 'inspector-tab-config'
                : undefined
            }
            onClick={() => setTab(t.id)}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              tab === t.id
                ? 'border-noc-accent text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {configError && (
        <div className="mx-3 mt-2 px-3 py-1.5 rounded border border-red-500/40 bg-red-950/40 text-[11px] text-red-300 font-mono">
          {configError}
        </div>
      )}

      {/* Contenido de pestaña */}
      {tab === 'cli' && (
        <div className="flex-1 flex flex-col min-h-0 bg-noc-canvas">
          <div className="px-3 py-1.5 border-b border-noc-border bg-noc-surface flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span className="font-mono text-[10px] text-slate-400 tabular-nums truncate">
              {device.cliHistory.length} línea(s) · {device.commandLog.length} cmd
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {recommendedCommands.length > 0 && (
                <button
                  type="button"
                  title="Mostrar u ocultar sugerencias de comandos"
                  onClick={() => setShowSuggestions((v) => !v)}
                  className={`px-2 py-0.5 text-[10px] font-medium rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                    showSuggestions
                      ? 'bg-noc-accent text-noc-accent-text font-semibold'
                      : 'bg-noc-elevated hover:bg-noc-border text-slate-300'
                  }`}
                >
                  <Lightbulb className="w-3 h-3" />
                  Sugerencias ({recommendedCommands.length})
                </button>
              )}
              {device.commandLog.length > 0 && (
                <button
                  type="button"
                  title="Copiar historial de comandos ejecutados"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(device.commandLog.join('\n'));
                      setCopiedCliKind('commands');
                      setTimeout(() => {
                        setCopiedCliKind((prev) => (prev === 'commands' ? null : prev));
                      }, 2000);
                    } catch {
                      setCopiedCliKind(null);
                    }
                  }}
                  className="px-2 py-0.5 text-[10px] font-medium bg-noc-elevated hover:bg-noc-border text-slate-200 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  {copiedCliKind === 'commands' ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3 text-noc-accent" />
                  )}
                  {copiedCliKind === 'commands' ? 'Comandos Copiados' : 'Comandos'}
                </button>
              )}
              <button
                type="button"
                disabled={device.cliHistory.length === 0}
                title="Copiar todos los logs de la consola CLI"
                onClick={async () => {
                  const text = [
                    `=== Logs CLI: ${device.name} (${device.vendorLabel || device.type.toUpperCase()}) ===`,
                    ...device.cliHistory.map((l) => l.text),
                  ].join('\n');
                  try {
                    await navigator.clipboard.writeText(text);
                    setCopiedCliKind('logs');
                    setTimeout(() => {
                      setCopiedCliKind((prev) => (prev === 'logs' ? null : prev));
                    }, 2000);
                  } catch {
                    setCopiedCliKind(null);
                  }
                }}
                className="px-2 py-0.5 text-[10px] font-medium bg-noc-elevated hover:bg-noc-border disabled:opacity-40 text-slate-200 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {copiedCliKind === 'logs' ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3 text-noc-accent" />
                )}
                {copiedCliKind === 'logs' ? 'Logs Copiados' : 'Copiar Logs'}
              </button>
            </div>
          </div>

          {showSuggestions && recommendedCommands.length > 0 && (
            <div className="px-3 py-2 border-b border-noc-border bg-noc-surface flex flex-wrap gap-1.5 shrink-0">
              {recommendedCommands.map((rc) => (
                <button
                  key={rc}
                  type="button"
                  onClick={() => setCliInput(rc)}
                  className="px-2 py-0.5 text-[10px] font-mono text-noc-accent bg-noc-elevated hover:bg-noc-border rounded cursor-pointer"
                >
                  {rc}
                </button>
              ))}
            </div>
          )}

          <div
            ref={cliScrollRef}
            className="flex-1 overflow-y-auto p-3 font-mono text-xs space-y-1.5"
          >
            {device.cliHistory.map((line) => (
              <pre
                key={line.id}
                className={`whitespace-pre-wrap break-words leading-relaxed ${
                  line.kind === 'command'
                    ? 'text-noc-accent font-semibold'
                    : line.kind === 'error'
                    ? 'text-red-400'
                    : line.kind === 'success'
                    ? 'text-emerald-400'
                    : line.kind === 'info'
                    ? 'text-slate-400'
                    : 'text-slate-200'
                }`}
              >
                {line.text}
              </pre>
            ))}
          </div>

          <form
            onSubmit={handleCliSubmit}
            className="p-2 sm:p-2.5 border-t border-noc-border bg-noc-surface flex items-center gap-1.5 sm:gap-2"
          >
            <span className="font-mono text-xs text-noc-accent shrink-0 max-w-[92px] sm:max-w-[145px] truncate">
              {formatCliPrompt(device, activeProfiles)}
            </span>
            <div className="relative flex-1 min-w-0 flex items-center">
              {completionSuffix && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center font-mono text-xs leading-normal whitespace-pre overflow-hidden"
                >
                  <span className="invisible">{cliInput}</span>
                  <span className="text-slate-500">{completionSuffix}</span>
                </div>
              )}
              <input
                ref={cliInputRef}
                data-cli-input="true"
                data-tour="inspector-cli-input"
                type="text"
                value={cliInput}
                onChange={(e) => setCliInput(e.target.value)}
                onKeyDown={handleCliKeyDown}
                placeholder='Escribe "help" o comando...'
                className="relative z-10 w-full bg-transparent font-mono text-xs leading-normal text-slate-100 focus:outline-none placeholder:text-slate-600"
              />
            </div>
            {completionSuffix && (
              <button
                type="button"
                onClick={() => setCliInput((prev) => prev + completionSuffix)}
                title="Completar palabra (Tab o →)"
                className="px-1.5 py-0.5 text-[10px] font-mono text-slate-400 hover:text-slate-200 border border-noc-border rounded shrink-0 cursor-pointer"
              >
                Tab
              </button>
            )}
            <button
              type="submit"
              disabled={!cliInput.trim()}
              title="Ejecutar comando"
              className="px-2 py-1 text-[11px] font-medium bg-noc-accent disabled:bg-noc-elevated text-noc-accent-text disabled:text-slate-500 rounded inline-flex items-center justify-center shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {tab === 'config' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Nombre del equipo */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-400">
              Nombre del Equipo (Hostname)
            </label>
            <input
              type="text"
              value={device.name}
              onChange={(e) => {
                const next = cloneDev();
                next.name = e.target.value;
                onUpdateDevice(next);
              }}
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100 focus:outline-none focus:border-noc-accent"
            />
          </div>

          {/* Perfil de fabricante / SO si hay complementos activos para este tipo */}
          {activeProfiles.some((p) => p.deviceType === device.type) && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-400">
                Marca / Sistema Operativo (Complemento)
              </label>
              <select
                value={device.vendorProfileId || ''}
                onChange={(e) => {
                  const prof = activeProfiles.find((p) => p.id === e.target.value);
                  const next = cloneDev();
                  if (prof) {
                    next.vendorProfileId = prof.id;
                    next.vendorBrand = prof.brand;
                    next.vendorLabel = prof.name;
                    next.vendorColor = prof.accentColor;
                    next.defaultTtl = prof.defaultTtl;
                  } else {
                    next.vendorProfileId = undefined;
                    next.vendorBrand = undefined;
                    next.vendorLabel = undefined;
                    next.vendorColor = undefined;
                    next.defaultTtl = 64;
                  }
                  onUpdateDevice(next);
                }}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100 focus:outline-none focus:border-noc-accent"
              >
                <option value="">Genérico Estándar (Vanilla)</option>
                {activeProfiles
                  .filter((p) => p.deviceType === device.type)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (TTL {p.defaultTtl})
                    </option>
                  ))}
              </select>
            </div>
          )}

          {/* Gateway & DNS para hosts/servidores */}
          {device.type !== 'switch' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-400">Gateway IPv4</label>
                <input
                  type="text"
                  defaultValue={device.defaultGateway || ''}
                  key={`${device.id}_gw_${device.defaultGateway || ''}`}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    const next = cloneDev();
                    if (!v) {
                      next.defaultGateway = undefined;
                      onUpdateDevice(next);
                    } else if (isValidIpv4(v)) {
                      next.defaultGateway = v;
                      onUpdateDevice(next);
                    } else {
                      setConfigError('Gateway IPv4 inválido.');
                    }
                  }}
                  placeholder="192.168.1.1"
                  className="w-full px-2 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-400">DNS IPv4</label>
                <input
                  type="text"
                  defaultValue={device.dnsServer || ''}
                  key={`${device.id}_dns_${device.dnsServer || ''}`}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    const next = cloneDev();
                    if (!v) {
                      next.dnsServer = undefined;
                      onUpdateDevice(next);
                    } else if (isValidIpv4(v)) {
                      next.dnsServer = v;
                      onUpdateDevice(next);
                    } else {
                      setConfigError('DNS IPv4 inválido.');
                    }
                  }}
                  placeholder="192.168.50.2"
                  className="w-full px-2 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                />
              </div>
            </div>
          )}

          {/* Lista de interfaces */}
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-200">Interfaces</div>
            {device.interfaces.map((iface, ifaceIdx) => (
              <div
                key={iface.id}
                className="p-3 rounded-md border border-noc-border bg-noc-canvas space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-noc-accent">
                    {iface.name}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-slate-500">{iface.mac}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = cloneDev();
                        const target = next.interfaces.find((i) => i.id === iface.id);
                        if (target) target.adminUp = !target.adminUp;
                        onUpdateDevice(next);
                      }}
                      className={`px-2 py-0.5 text-[10px] font-mono rounded cursor-pointer ${
                        iface.adminUp
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-red-500/20 text-red-400'
                      }`}
                    >
                      {iface.adminUp ? 'UP' : 'DOWN'}
                    </button>
                  </div>
                </div>

                {device.type !== 'switch' ? (
                  <div className="space-y-1">
                    <label className="block text-[10px] text-slate-400">IPv4 / CIDR</label>
                    <input
                      type="text"
                      data-tour={ifaceIdx === 0 ? 'inspector-ip-input' : undefined}
                      key={`${iface.id}_${iface.ip}_${iface.cidr}`}
                      defaultValue={iface.ip ? `${iface.ip}/${iface.cidr}` : ''}
                      onBlur={(e) => handleIpChange(iface.id, e.target.value)}
                      placeholder="192.168.1.10/24"
                      className="w-full px-2 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Modo Puerto</label>
                      <select
                        value={iface.switchMode}
                        onChange={(e) => {
                          const next = cloneDev();
                          const t = next.interfaces.find((i) => i.id === iface.id);
                          if (t) t.switchMode = e.target.value as 'access' | 'trunk';
                          onUpdateDevice(next);
                        }}
                        className="w-full px-2 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                      >
                        <option value="access">Access</option>
                        <option value="trunk">Trunk 802.1Q</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">
                        {iface.switchMode === 'access' ? 'VLAN ID' : 'VLANs Permitidas'}
                      </label>
                      {iface.switchMode === 'access' ? (
                        <input
                          type="number"
                          min={1}
                          max={4094}
                          value={iface.accessVlan}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (!Number.isInteger(v) || v < 1 || v > 4094) return;
                            const next = cloneDev();
                            const t = next.interfaces.find((i) => i.id === iface.id);
                            if (t) {
                              t.accessVlan = v;
                              t.allowedVlans = [v];
                            }
                            onUpdateDevice(next);
                          }}
                          className="w-full px-2 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                        />
                      ) : (
                        <input
                          type="text"
                          key={`${iface.id}_trunk_${iface.allowedVlans.join(',')}`}
                          defaultValue={iface.allowedVlans.join(',')}
                          onBlur={(e) => {
                            const vlans = e.target.value
                              .split(',')
                              .map((x) => Number(x.trim()))
                              .filter((x) => Number.isInteger(x) && x >= 1 && x <= 4094);
                            if (vlans.length === 0) return;
                            const next = cloneDev();
                            const t = next.interfaces.find((i) => i.id === iface.id);
                            if (t) t.allowedVlans = Array.from(new Set(vlans)).sort((a, b) => a - b);
                            onUpdateDevice(next);
                          }}
                          placeholder="10,20"
                          className="w-full px-2 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                        />
                      )}
                    </div>
                  </div>
                )}

                {/* Subinterfaces activas en Router */}
                {iface.subinterfaces.length > 0 && (
                  <div className="pt-2 border-t border-noc-border space-y-1">
                    {iface.subinterfaces.map((sub) => (
                      <div
                        key={sub.id}
                        className="flex items-center justify-between text-[11px] font-mono text-slate-300"
                      >
                        <span>
                          {iface.name}.{sub.vlanId} (VLAN {sub.vlanId}) → {sub.ip}/{sub.cidr}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = cloneDev();
                            const p = next.interfaces.find((i) => i.id === iface.id);
                            if (p) {
                              p.subinterfaces = p.subinterfaces.filter((s) => s.id !== sub.id);
                            }
                            onUpdateDevice(next);
                          }}
                          className="text-slate-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Creador rápido de Subinterfaz 802.1Q en Routers */}
          {device.type === 'router' && (
            <div className="p-3 rounded-md border border-noc-border bg-noc-canvas space-y-2.5">
              <div className="text-xs font-semibold text-slate-200">
                Subinterfaz 802.1Q (Router-on-a-Stick)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={subIfaceParent}
                  onChange={(e) => setSubIfaceParent(e.target.value)}
                  className="px-2 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                >
                  {device.interfaces.map((i) => (
                    <option key={i.id} value={i.name}>
                      {i.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={subVlanId}
                  onChange={(e) => setSubVlanId(e.target.value)}
                  placeholder="VLAN"
                  className="px-2 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                />
                <input
                  type="text"
                  value={subIpCidr}
                  onChange={(e) => setSubIpCidr(e.target.value)}
                  placeholder="10.10.10.1/24"
                  className="px-2 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                />
              </div>
              <button
                type="button"
                onClick={handleAddSubinterface}
                className="w-full py-1.5 text-xs font-semibold bg-noc-elevated hover:bg-sky-500 hover:text-slate-950 text-slate-100 rounded inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar Subinterfaz
              </button>
            </div>
          )}

          {/* Servicios en Servidor (DHCP / DNS / HTTP / HTTPS) */}
          {device.type === 'server' && (
            <div className="space-y-3 pt-2 border-t border-noc-border">
              <div className="text-xs font-semibold text-slate-200">Servicios del Servidor</div>

              {/* HTTP */}
              <div className="p-3 rounded-md border border-noc-border bg-noc-canvas space-y-2">
                <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                  <span>
                    Servicio Web HTTP (Puerto 80)
                    <span className="ml-1.5 text-[10px] text-amber-400 font-mono">Texto plano</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(device.services.httpEnabled)}
                    onChange={(e) => {
                      const next = cloneDev();
                      next.services.httpEnabled = e.target.checked;
                      onUpdateDevice(next);
                    }}
                  />
                </label>
                {device.services.httpEnabled && (
                  <input
                    type="text"
                    value={device.services.httpTitle || ''}
                    onChange={(e) => {
                      const next = cloneDev();
                      next.services.httpTitle = e.target.value;
                      onUpdateDevice(next);
                    }}
                    placeholder="Título de respuesta HTTP"
                    className="w-full px-2 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                  />
                )}
              </div>

              {/* HTTPS / TLS */}
              <div className="p-3 rounded-md border border-emerald-500/30 bg-noc-canvas space-y-2">
                <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                  <span>
                    Servicio Web HTTPS / TLS (Puerto 443)
                    <span className="ml-1.5 text-[10px] text-emerald-400 font-mono">Cifrado</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(device.services.httpsEnabled)}
                    onChange={(e) => {
                      const next = cloneDev();
                      next.services.httpsEnabled = e.target.checked;
                      if (e.target.checked && !next.services.httpsTitle) {
                        next.services.httpsTitle = next.services.httpTitle || `${device.name} (HTTPS Seguro)`;
                      }
                      if (e.target.checked && !next.services.tlsCertDomain) {
                        next.services.tlsCertDomain = `${device.name.toLowerCase()}.local`;
                      }
                      onUpdateDevice(next);
                    }}
                  />
                </label>
                {device.services.httpsEnabled && (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      value={device.services.httpsTitle || ''}
                      onChange={(e) => {
                        const next = cloneDev();
                        next.services.httpsTitle = e.target.value;
                        onUpdateDevice(next);
                      }}
                      placeholder="Título de respuesta HTTPS"
                      className="w-full px-2 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                    />
                    <input
                      type="text"
                      value={device.services.tlsCertDomain || ''}
                      onChange={(e) => {
                        const next = cloneDev();
                        next.services.tlsCertDomain = e.target.value;
                        onUpdateDevice(next);
                      }}
                      placeholder="Dominio Certificado TLS (ej. portal.local)"
                      className="w-full px-2 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                    />
                  </div>
                )}
              </div>

              {/* DHCP */}
              <div className="p-3 rounded-md border border-noc-border bg-noc-canvas space-y-2">
                <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                  <span>Servidor DHCP</span>
                  <input
                    type="checkbox"
                    checked={Boolean(device.services.dhcp?.enabled)}
                    onChange={(e) => {
                      const next = cloneDev();
                      if (!next.services.dhcp) {
                        next.services.dhcp = {
                          enabled: e.target.checked,
                          poolStart: '192.168.1.100',
                          poolEnd: '192.168.1.150',
                          cidr: 24,
                          gateway: next.interfaces[0]?.ip || '192.168.1.1',
                          dnsServer: next.interfaces[0]?.ip,
                          leases: {},
                        };
                      } else {
                        next.services.dhcp.enabled = e.target.checked;
                      }
                      onUpdateDevice(next);
                    }}
                  />
                </label>
                {device.services.dhcp?.enabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                    <input
                      type="text"
                      value={device.services.dhcp.poolStart}
                      onChange={(e) => {
                        const next = cloneDev();
                        if (next.services.dhcp) next.services.dhcp.poolStart = e.target.value;
                        onUpdateDevice(next);
                      }}
                      placeholder="Inicio pool"
                      className="px-2 py-1 bg-noc-surface border border-noc-border rounded text-slate-100"
                    />
                    <input
                      type="text"
                      value={device.services.dhcp.poolEnd}
                      onChange={(e) => {
                        const next = cloneDev();
                        if (next.services.dhcp) next.services.dhcp.poolEnd = e.target.value;
                        onUpdateDevice(next);
                      }}
                      placeholder="Fin pool"
                      className="px-2 py-1 bg-noc-surface border border-noc-border rounded text-slate-100"
                    />
                    <input
                      type="text"
                      value={device.services.dhcp.gateway}
                      onChange={(e) => {
                        const next = cloneDev();
                        if (next.services.dhcp) next.services.dhcp.gateway = e.target.value;
                        onUpdateDevice(next);
                      }}
                      placeholder="Gateway"
                      className="px-2 py-1 bg-noc-surface border border-noc-border rounded text-slate-100"
                    />
                    <input
                      type="text"
                      value={device.services.dhcp.dnsServer || ''}
                      onChange={(e) => {
                        const next = cloneDev();
                        if (next.services.dhcp) next.services.dhcp.dnsServer = e.target.value;
                        onUpdateDevice(next);
                      }}
                      placeholder="DNS"
                      className="px-2 py-1 bg-noc-surface border border-noc-border rounded text-slate-100"
                    />
                  </div>
                )}
              </div>

              {/* DNS */}
              <div className="p-3 rounded-md border border-noc-border bg-noc-canvas space-y-2">
                <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                  <span>Servidor DNS</span>
                  <input
                    type="checkbox"
                    checked={Boolean(device.services.dnsEnabled)}
                    onChange={(e) => {
                      const next = cloneDev();
                      next.services.dnsEnabled = e.target.checked;
                      next.services.dnsRecords = next.services.dnsRecords || [];
                      onUpdateDevice(next);
                    }}
                  />
                </label>
                {device.services.dnsEnabled && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap sm:flex-nowrap gap-1.5">
                      <input
                        type="text"
                        value={dnsHost}
                        onChange={(e) => setDnsHost(e.target.value)}
                        placeholder="app.local"
                        className="flex-1 min-w-0 px-2 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                      />
                      <input
                        type="text"
                        value={dnsIp}
                        onChange={(e) => setDnsIp(e.target.value)}
                        placeholder="IP"
                        className="w-24 sm:w-28 min-w-0 px-2 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!dnsHost.trim() || !isValidIpv4(dnsIp)) return;
                          const next = cloneDev();
                          next.services.dnsRecords = next.services.dnsRecords || [];
                          next.services.dnsRecords.push({
                            hostname: dnsHost.trim(),
                            ip: dnsIp.trim(),
                          });
                          onUpdateDevice(next);
                          setDnsHost('');
                          setDnsIp('');
                        }}
                        className="px-2 py-1 text-xs bg-noc-accent text-noc-accent-text font-semibold rounded cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                    {(device.services.dnsRecords || []).map((rec, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between text-[11px] font-mono text-slate-300"
                      >
                        <span>
                          {rec.hostname} → {rec.ip}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = cloneDev();
                            next.services.dnsRecords = (next.services.dnsRecords || []).filter(
                              (_, idx) => idx !== i
                            );
                            onUpdateDevice(next);
                          }}
                          className="text-slate-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Atributos Personalizados y Estado de Plugins */}
          {(() => {
            const applicableSchemas = resolveDeviceAttributeSchemas(device, attributeSchemas);
            const schemaKeys = new Set(applicableSchemas.map((s) => s.key));
            const extraEntries = Object.entries(device.customAttributes || {}).filter(
              ([k]) => !schemaKeys.has(k)
            );
            const pluginDataEntries = Object.entries(device.pluginData || {});

            const setAttributeValue = (key: string, val: PluginAttributeValue) => {
              const next = cloneDev();
              next.customAttributes = { ...(next.customAttributes || {}), [key]: val };
              onUpdateDevice(next);
            };

            const removeAttributeKey = (key: string) => {
              const next = cloneDev();
              if (next.customAttributes) {
                delete next.customAttributes[key];
              }
              onUpdateDevice(next);
            };

            return (
              <div className="space-y-3 pt-2 border-t border-noc-border">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Sliders className="w-3.5 h-3.5 text-noc-accent" />
                  Atributos Personalizados y Plugins
                </div>

                {applicableSchemas.length > 0 && (
                  <div className="space-y-2">
                    {applicableSchemas.map((schema) => {
                      const currentVal =
                        device.customAttributes?.[schema.key] !== undefined
                          ? device.customAttributes[schema.key]
                          : schema.defaultValue;

                      return (
                        <div
                          key={schema.key}
                          className="p-2.5 rounded-md border border-noc-border bg-noc-canvas space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium text-slate-200 truncate">
                                {schema.label}
                              </div>
                              <div className="font-mono text-[10px] text-slate-500">
                                {schema.key}
                              </div>
                            </div>

                            {schema.valueType === 'boolean' ? (
                              <button
                                type="button"
                                onClick={() => setAttributeValue(schema.key, !Boolean(currentVal))}
                                className={`px-2.5 py-0.5 text-[10px] font-mono font-semibold rounded cursor-pointer shrink-0 ${
                                  Boolean(currentVal)
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                    : 'bg-noc-elevated text-slate-400 border border-noc-border'
                                }`}
                              >
                                {Boolean(currentVal) ? 'TRUE' : 'FALSE'}
                              </button>
                            ) : schema.valueType === 'select' && schema.options ? (
                              <select
                                value={String(currentVal)}
                                onChange={(e) => setAttributeValue(schema.key, e.target.value)}
                                className="px-2 py-1 text-[11px] font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                              >
                                {schema.options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={schema.valueType === 'number' ? 'number' : 'text'}
                                value={String(currentVal ?? '')}
                                onChange={(e) =>
                                  setAttributeValue(
                                    schema.key,
                                    schema.valueType === 'number'
                                      ? Number(e.target.value)
                                      : e.target.value
                                  )
                                }
                                className="w-24 sm:w-32 px-2 py-1 text-[11px] font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
                              />
                            )}
                          </div>
                          {schema.description && (
                            <p className="text-[10px] text-slate-400 leading-snug">
                              {schema.description}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {extraEntries.length > 0 && (
                  <div className="rounded-md border border-noc-border bg-noc-canvas divide-y divide-noc-border/60">
                    {extraEntries.map(([k, v]) => (
                      <div
                        key={k}
                        className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono"
                      >
                        <span className="text-noc-accent truncate">{k}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-slate-200">{String(v)}</span>
                          <button
                            type="button"
                            onClick={() => removeAttributeKey(k)}
                            title="Eliminar atributo"
                            className="text-slate-500 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap sm:flex-nowrap gap-1.5">
                  <input
                    type="text"
                    value={customAttrKey}
                    onChange={(e) => setCustomAttrKey(e.target.value)}
                    placeholder="clave (ej. hasInternet)"
                    className="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                  />
                  <input
                    type="text"
                    value={customAttrVal}
                    onChange={(e) => setCustomAttrVal(e.target.value)}
                    placeholder="valor (true/texto)"
                    className="w-24 sm:w-28 min-w-0 px-2 py-1 text-[11px] font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const k = customAttrKey.trim();
                      if (!k || !customAttrVal.trim()) return;
                      setAttributeValue(k, parseAttributeLiteral(customAttrVal));
                      setCustomAttrKey('');
                      setCustomAttrVal('');
                    }}
                    title="Agregar o actualizar atributo"
                    className="px-2.5 py-1 text-xs font-semibold bg-noc-accent text-noc-accent-text rounded cursor-pointer shrink-0"
                  >
                    +
                  </button>
                </div>

                {pluginDataEntries.length > 0 && (
                  <div className="p-2.5 rounded-md border border-noc-border bg-noc-canvas space-y-1">
                    <div className="text-[10px] font-semibold text-slate-400">
                      Estado runtime de scripts (pluginData)
                    </div>
                    {pluginDataEntries.map(([k, v]) => (
                      <div key={k} className="font-mono text-[10px] text-amber-300 break-all">
                        {k}: {JSON.stringify(v)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {tab === 'tables' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-5 font-mono text-xs">
          {/* Tabla MAC (solo Switch) */}
          {device.type === 'switch' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between font-sans">
                <span className="font-semibold text-slate-200">Tabla MAC (CAM)</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = cloneDev();
                    next.macTable = [];
                    onUpdateDevice(next);
                  }}
                  className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Limpiar
                </button>
              </div>
              {device.macTable.length === 0 ? (
                <div className="text-[11px] text-slate-500">Tabla MAC vacía.</div>
              ) : (
                <div className="border border-noc-border rounded bg-noc-canvas divide-y divide-noc-border/60">
                  {device.macTable.map((m, i) => (
                    <div key={i} className="px-2.5 py-1.5 flex justify-between text-[11px]">
                      <span className="text-slate-200">{m.mac}</span>
                      <span className="text-noc-accent">
                        VLAN {m.vlanId} · {m.interfaceName}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Rutas Estáticas y NAT (Router) */}
          {device.type === 'router' && (
            <>
              <div className="space-y-2">
                <div className="font-sans font-semibold text-slate-200">
                  Rutas Estáticas IPv4
                </div>
                <div className="flex flex-wrap sm:flex-nowrap gap-1.5">
                  <input
                    type="text"
                    value={rtDest}
                    onChange={(e) => setRtDest(e.target.value)}
                    placeholder="Red/CIDR"
                    className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-noc-canvas border border-noc-border rounded text-slate-100"
                  />
                  <input
                    type="text"
                    value={rtHop}
                    onChange={(e) => setRtHop(e.target.value)}
                    placeholder="Next-Hop"
                    className="w-24 sm:w-28 min-w-0 px-2 py-1 text-[11px] bg-noc-canvas border border-noc-border rounded text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleAddRoute}
                    className="px-2.5 py-1 text-[11px] bg-noc-accent text-noc-accent-text font-semibold rounded cursor-pointer"
                  >
                    +
                  </button>
                </div>
                <div className="border border-noc-border rounded bg-noc-canvas divide-y divide-noc-border/60">
                  {device.routes.length === 0 ? (
                    <div className="p-2 text-[11px] text-slate-500">Sin rutas estáticas.</div>
                  ) : (
                    device.routes.map((r) => (
                      <div key={r.id} className="px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                        <span>
                          {r.destination}/{r.cidr} → {r.nextHop}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = cloneDev();
                            next.routes = next.routes.filter((x) => x.id !== r.id);
                            onUpdateDevice(next);
                          }}
                          className="text-slate-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Reglas NAT */}
              <div className="space-y-2">
                <div className="font-sans font-semibold text-slate-200">
                  Reglas NAT (SNAT / Masquerade)
                </div>
                <div className="flex flex-wrap sm:flex-nowrap gap-1.5">
                  <input
                    type="text"
                    value={natSrc}
                    onChange={(e) => setNatSrc(e.target.value)}
                    placeholder="Red origen"
                    className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-noc-canvas border border-noc-border rounded text-slate-100"
                  />
                  <select
                    value={natOutIface}
                    onChange={(e) => setNatOutIface(e.target.value)}
                    className="px-2 py-1 text-[11px] bg-noc-canvas border border-noc-border rounded text-slate-100"
                  >
                    {device.interfaces.map((i) => (
                      <option key={i.id} value={i.name}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddSnat}
                    className="px-2.5 py-1 text-[11px] bg-amber-400 text-slate-950 font-semibold rounded cursor-pointer"
                  >
                    +
                  </button>
                </div>
                <div className="border border-noc-border rounded bg-noc-canvas divide-y divide-noc-border/60">
                  {device.natRules.length === 0 ? (
                    <div className="p-2 text-[11px] text-slate-500">Sin reglas NAT.</div>
                  ) : (
                    device.natRules.map((nr) => (
                      <div key={nr.id} className="px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                        <span>
                          {nr.type.toUpperCase()} {nr.sourceCidr || nr.publicIp} → {nr.outInterface}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = cloneDev();
                            next.natRules = next.natRules.filter((x) => x.id !== nr.id);
                            onUpdateDevice(next);
                          }}
                          className="text-slate-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                {device.natTranslations.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="font-sans text-[11px] text-slate-400">
                      Traducciones recientes
                    </div>
                    <div className="border border-noc-border rounded bg-noc-canvas divide-y divide-noc-border/60">
                      {device.natTranslations.slice(0, 6).map((t) => (
                        <div key={t.id} className="px-2.5 py-1 text-[10px] text-amber-300">
                          {t.insideLocalIp} ⇒ {t.insideGlobalIp} (dst {t.outsideIp})
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Caché ARP */}
          {device.type !== 'switch' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between font-sans">
                <span className="font-semibold text-slate-200">Caché ARP</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = cloneDev();
                    next.arpTable = [];
                    onUpdateDevice(next);
                  }}
                  className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Vaciar
                </button>
              </div>
              {device.arpTable.length === 0 ? (
                <div className="text-[11px] text-slate-500">Caché ARP vacía.</div>
              ) : (
                <div className="border border-noc-border rounded bg-noc-canvas divide-y divide-noc-border/60">
                  {device.arpTable.map((a, i) => (
                    <div key={i} className="px-2.5 py-1.5 flex justify-between text-[11px]">
                      <span className="text-slate-200">{a.ip}</span>
                      <span className="text-slate-400">{a.mac}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

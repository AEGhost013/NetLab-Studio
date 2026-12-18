/**
 * @file NetPediaDemos.tsx
 * @description Simuladores interactivos integrados dentro de NetPedia para experimentar
 * en vivo con encapsulación OSI, subredes CIDR, ARP, tabla MAC, VLAN 802.1Q, enrutamiento + TTL,
 * traducción NAT (SNAT/DNAT) y servicios DHCP (DORA) + DNS.
 */

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Play,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { NetPediaDemoId } from '../data/netpediaTopics';
import {
  cidrToMaskInt,
  cidrToNetmask,
  getNetworkAddress,
  intToIp,
  ipToInt,
  isSameSubnet,
  isValidIpv4,
} from '../engine/ipUtils';

interface NetPediaDemoProps {
  demoId: NetPediaDemoId;
}

export const NetPediaDemoRenderer: React.FC<NetPediaDemoProps> = ({ demoId }) => {
  switch (demoId) {
    case 'osi-encapsulation':
      return <OsiEncapsulationDemo />;
    case 'cidr-subnet':
      return <CidrInteractiveDemo />;
    case 'arp-resolution':
      return <ArpInteractiveDemo />;
    case 'switch-mac-table':
      return <SwitchMacInteractiveDemo />;
    case 'vlan-8021q':
      return <VlanInteractiveDemo />;
    case 'routing-ttl':
      return <RoutingTtlInteractiveDemo />;
    case 'nat-translation':
      return <NatInteractiveDemo />;
    case 'dhcp-dns':
      return <DhcpDnsInteractiveDemo />;
  }
};

/* -------------------------------------------------------------------------- */
/* 1. Encapsulación y Modelo OSI / TCP-IP                                     */
/* -------------------------------------------------------------------------- */
const OsiEncapsulationDemo: React.FC = () => {
  const [selectedLayer, setSelectedLayer] = useState<'L7' | 'L4' | 'L3' | 'L2' | 'L1'>('L3');
  const [includeVlanTag, setIncludeVlanTag] = useState(true);

  const layers = [
    {
      id: 'L7' as const,
      name: 'Capa 7 · Aplicación',
      pdu: 'Datos HTTP / ICMP',
      header: 'GET /index.html Host: web.local',
      inspectors: 'Solo PC Origen y Servidor Destino',
      detail: 'Contiene el mensaje real de la aplicación o los bytes de prueba del comando ping.',
    },
    {
      id: 'L4' as const,
      name: 'Capa 4 · Transporte',
      pdu: 'Segmento TCP / UDP',
      header: 'SrcPort: 51420 -> DstPort: 80',
      inspectors: 'Hosts finales y reglas Port Forwarding (DNAT)',
      detail: 'Identifica a qué servicio o puerto va dirigido el tráfico dentro del sistema operativo.',
    },
    {
      id: 'L3' as const,
      name: 'Capa 3 · Red (IPv4)',
      pdu: 'Paquete IP',
      header: 'SrcIP: 192.168.10.10 -> DstIP: 10.20.0.50 | TTL: 64',
      inspectors: 'Routers L3 (consultan DstIP y decrementan TTL)',
      detail: 'Permite el enrutamiento extremo a extremo entre distintas redes IP mediante tablas de rutas.',
    },
    {
      id: 'L2' as const,
      name: 'Capa 2 · Enlace Ethernet',
      pdu: includeVlanTag ? 'Trama 802.3 + Tag 802.1Q' : 'Trama Ethernet 802.3',
      header: includeVlanTag
        ? 'SrcMAC: 02:4E:4C:00:01 -> DstMAC: 02:4E:4C:FF:10 | VLAN ID: 10'
        : 'SrcMAC: 02:4E:4C:00:01 -> DstMAC: 02:4E:4C:FF:10',
      inspectors: 'Switches L2 (aprenden SrcMAC y filtran por VLAN)',
      detail: 'Entrega la trama dentro del enlace local. Las MACs cambian en cada salto de Router.',
    },
    {
      id: 'L1' as const,
      name: 'Capa 1 · Física',
      pdu: 'Señales eléctricas / pulsos ópticos',
      header: 'Medio: Cable Cat6 (1 Gbps) o Fibra Óptica (10 Gbps)',
      inspectors: 'Tarjetas NIC, puertos físicos y enlaces',
      detail: 'Si el cable está desconectado o el puerto en admin DOWN, ninguna capa superior funciona.',
    },
  ];

  const active = layers.find((l) => l.id === selectedLayer) || layers[2];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {layers.map((layer) => (
            <button
              key={layer.id}
              type="button"
              onClick={() => setSelectedLayer(layer.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded cursor-pointer transition-colors ${
                selectedLayer === layer.id
                  ? 'bg-noc-accent text-noc-accent-text font-semibold'
                  : 'bg-noc-elevated text-slate-300 hover:text-white'
              }`}
            >
              {layer.id}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={includeVlanTag}
            onChange={(e) => setIncludeVlanTag(e.target.checked)}
            className="accent-noc-accent"
          />
          Incluir etiqueta 802.1Q (Trunk)
        </label>
      </div>

      {/* Representación visual de cabeceras encapsuladas */}
      <div className="p-3 rounded-md border border-noc-border bg-noc-canvas space-y-2">
        <div className="text-[11px] text-slate-400">
          Estructura de la trama viajando por el cable (haz clic en cada bloque):
        </div>
        <div className="flex flex-wrap items-stretch gap-1 font-mono text-[11px]">
          <button
            type="button"
            onClick={() => setSelectedLayer('L2')}
            className={`px-2.5 py-2 rounded border text-left cursor-pointer ${
              selectedLayer === 'L2'
                ? 'border-noc-accent bg-noc-accent/20 text-slate-100'
                : 'border-noc-border bg-noc-surface text-slate-300'
            }`}
          >
            <div>L2 Ethernet</div>
            <div className="text-[10px] text-slate-400">
              {includeVlanTag ? 'MAC + 802.1Q' : 'MACs'}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setSelectedLayer('L3')}
            className={`px-2.5 py-2 rounded border text-left cursor-pointer ${
              selectedLayer === 'L3'
                ? 'border-noc-accent bg-noc-accent/20 text-slate-100'
                : 'border-noc-border bg-noc-surface text-slate-300'
            }`}
          >
            <div>L3 IPv4</div>
            <div className="text-[10px] text-slate-400">IPs + TTL</div>
          </button>
          <button
            type="button"
            onClick={() => setSelectedLayer('L4')}
            className={`px-2.5 py-2 rounded border text-left cursor-pointer ${
              selectedLayer === 'L4'
                ? 'border-noc-accent bg-noc-accent/20 text-slate-100'
                : 'border-noc-border bg-noc-surface text-slate-300'
            }`}
          >
            <div>L4 TCP</div>
            <div className="text-[10px] text-slate-400">Puertos</div>
          </button>
          <button
            type="button"
            onClick={() => setSelectedLayer('L7')}
            className={`px-3 py-2 rounded border text-left flex-1 min-w-[110px] cursor-pointer ${
              selectedLayer === 'L7'
                ? 'border-noc-accent bg-noc-accent/20 text-slate-100'
                : 'border-noc-border bg-noc-surface text-slate-300'
            }`}
          >
            <div>L7 Payload</div>
            <div className="text-[10px] text-slate-400">Datos HTTP / Ping</div>
          </button>
        </div>
      </div>

      <div className="p-3 rounded-md border border-noc-border bg-noc-canvas space-y-1.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-slate-100">{active.name}</span>
          <span className="font-mono text-[11px] text-noc-accent">{active.pdu}</span>
        </div>
        <div className="font-mono text-[11px] text-slate-200 bg-noc-surface border border-noc-border rounded px-2.5 py-1.5">
          {active.header}
        </div>
        <p className="text-slate-300 leading-relaxed">{active.detail}</p>
        <div className="text-[11px] text-slate-400">
          Equipos que leen esta capa: <span className="text-slate-200">{active.inspectors}</span>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Calculadora y Comprobador Interactivo CIDR                              */
/* -------------------------------------------------------------------------- */
const CidrInteractiveDemo: React.FC = () => {
  const [ipA, setIpA] = useState('192.168.10.25');
  const [ipB, setIpB] = useState('192.168.10.70');
  const [cidr, setCidr] = useState(26);

  const stats = useMemo(() => {
    const validA = isValidIpv4(ipA);
    const validB = isValidIpv4(ipB);
    const safeIp = validA ? ipA.trim() : '192.168.10.25';
    const maskInt = cidrToMaskInt(cidr);
    const netInt = (ipToInt(safeIp) & maskInt) >>> 0;
    const bcastInt = (netInt | (~maskInt >>> 0)) >>> 0;
    const hostBits = 32 - cidr;
    const totalAddresses = Math.pow(2, hostBits);
    const usableHosts = cidr >= 31 ? totalAddresses : Math.max(0, totalAddresses - 2);
    const firstHost = cidr >= 31 ? intToIp(netInt) : intToIp(netInt + 1);
    const lastHost = cidr >= 31 ? intToIp(bcastInt) : intToIp(bcastInt - 1);

    const sameNet = validA && validB ? isSameSubnet(ipA.trim(), cidr, ipB.trim()) : false;

    return {
      validA,
      validB,
      netmask: cidrToNetmask(cidr),
      network: getNetworkAddress(safeIp, cidr),
      broadcast: intToIp(bcastInt),
      firstHost,
      lastHost,
      usableHosts,
      sameNet,
      binaryMask: maskInt.toString(2).padStart(32, '0'),
    };
  }, [ipA, ipB, cidr]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <label className="block text-[11px] text-slate-400">IP Equipo A</label>
          <input
            type="text"
            value={ipA}
            onChange={(e) => setIpA(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100 focus:outline-none focus:border-noc-accent"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-[11px] text-slate-400">IP Equipo B (Destino)</label>
          <input
            type="text"
            value={ipB}
            onChange={(e) => setIpB(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100 focus:outline-none focus:border-noc-accent"
          />
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Prefijo CIDR</span>
            <span className="font-mono font-semibold text-noc-accent tabular-nums">/{cidr}</span>
          </div>
          <input
            type="range"
            min={8}
            max={30}
            value={cidr}
            onChange={(e) => setCidr(Number(e.target.value))}
            className="w-full accent-noc-accent cursor-pointer"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {[24, 25, 26, 28, 30].map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => setCidr(preset)}
            className={`px-2 py-1 text-[11px] font-mono rounded cursor-pointer ${
              cidr === preset
                ? 'bg-noc-accent text-noc-accent-text font-semibold'
                : 'bg-noc-elevated text-slate-300 hover:text-white'
            }`}
          >
            /{preset}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {[
          { label: 'Máscara Decimal', value: stats.netmask },
          { label: 'Dirección de Red', value: `${stats.network}/${cidr}` },
          { label: 'Broadcast', value: stats.broadcast },
          { label: 'Hosts Útiles', value: stats.usableHosts.toLocaleString('es-ES') },
        ].map((item) => (
          <div key={item.label} className="p-2.5 rounded border border-noc-border bg-noc-canvas">
            <div className="text-[10px] text-slate-400">{item.label}</div>
            <div className="font-mono text-xs font-semibold text-slate-100 tabular-nums mt-0.5">
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Visualizador de 32 bits de máscara */}
      <div className="p-2.5 rounded border border-noc-border bg-noc-canvas space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-400">
            Rango utilizable: <span className="font-mono text-slate-200">{stats.firstHost} — {stats.lastHost}</span>
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            {cidr} bits Red · {32 - cidr} bits Host
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5 font-mono text-[10px]">
          {[0, 8, 16, 24].map((start) => (
            <div key={start} className="flex gap-px bg-noc-surface p-1 rounded border border-noc-border justify-center">
              {stats.binaryMask
                .slice(start, start + 8)
                .split('')
                .map((bit, i) => (
                  <span
                    key={i}
                    className={bit === '1' ? 'text-noc-accent font-bold' : 'text-slate-500'}
                  >
                    {bit}
                  </span>
                ))}
            </div>
          ))}
        </div>
      </div>

      <div
        className={`p-2.5 rounded border text-xs flex items-center gap-2 ${
          !stats.validA || !stats.validB
            ? 'border-red-500/40 bg-red-950/30 text-red-300'
            : stats.sameNet
            ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
            : 'border-amber-500/40 bg-amber-950/30 text-amber-200'
        }`}
      >
        {!stats.validA || !stats.validB ? (
          <>
            <XCircle className="w-4 h-4 shrink-0" />
            <span>Introduce direcciones IPv4 válidas (ej. 192.168.10.25) para evaluar conectividad.</span>
          </>
        ) : stats.sameNet ? (
          <>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Misma subred ({stats.network}/{cidr}): Equipo A envía directamente por Capa 2 (ARP) sin usar Gateway.
            </span>
          </>
        ) : (
          <>
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              Subredes distintas: Equipo A enviará el paquete a su Default Gateway para que un Router lo enrute hacia {ipB}.
            </span>
          </>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Simulador Paso a Paso de ARP                                            */
/* -------------------------------------------------------------------------- */
const ArpInteractiveDemo: React.FC = () => {
  const [step, setStep] = useState<number>(0);
  const [targetMode, setTargetMode] = useState<'exists' | 'missing'>('exists');

  const steps =
    targetMode === 'exists'
      ? [
          {
            title: '1. Caché ARP vacía en PC-A',
            desc: 'PC-A (192.168.1.10) quiere hacer Ping a 192.168.1.20, pero no conoce su MAC.',
            highlight: 'PC-A',
            arpCache: ['(Caché ARP vacía)'],
          },
          {
            title: '2. ARP Request (Broadcast FF:FF:FF:FF:FF:FF)',
            desc: 'PC-A pregunta a toda la LAN: "¿Quién tiene 192.168.1.20? Responde a 02:00:00:00:00:01". El Switch lo envía a todos los puertos.',
            highlight: 'ALL',
            arpCache: ['(Esperando respuesta ARP...)'],
          },
          {
            title: '3. ARP Reply (Unicast desde PC-B)',
            desc: 'PC-C ignora la petición porque su IP es .30. PC-B reconoce su IP y responde directamente a PC-A con su MAC 02:00:00:00:00:02.',
            highlight: 'PC-B',
            arpCache: ['192.168.1.20 -> 02:00:00:00:00:02'],
          },
          {
            title: '4. Tráfico ICMP Unicast directo',
            desc: 'Con la MAC guardada en caché, PC-A arma la trama ICMP Echo directamente para PC-B sin volver a molestar a PC-C.',
            highlight: 'UNICAST',
            arpCache: ['192.168.1.20 -> 02:00:00:00:00:02'],
          },
        ]
      : [
          {
            title: '1. Caché ARP vacía en PC-A',
            desc: 'PC-A busca la IP inexistente 192.168.1.99 dentro de su subred local.',
            highlight: 'PC-A',
            arpCache: ['(Caché ARP vacía)'],
          },
          {
            title: '2. ARP Request (Broadcast)',
            desc: 'El Switch replica la pregunta ARP a PC-B (.20) y PC-C (.30).',
            highlight: 'ALL',
            arpCache: ['(Sin respuesta todavía)'],
          },
          {
            title: '3. Tiempo agotado (ARP Timeout)',
            desc: 'Ningún dispositivo tiene la IP .99. No hay ARP Reply y el Ping falla antes de enviar ICMP.',
            highlight: 'NONE',
            arpCache: ['(Caché ARP sigue sin entrada para .99)'],
          },
        ];

  const current = steps[Math.min(step, steps.length - 1)];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setTargetMode('exists');
              setStep(0);
            }}
            className={`px-2.5 py-1.5 text-xs font-medium rounded cursor-pointer ${
              targetMode === 'exists'
                ? 'bg-noc-accent text-noc-accent-text font-semibold'
                : 'bg-noc-elevated text-slate-300'
            }`}
          >
            Destino real (.20)
          </button>
          <button
            type="button"
            onClick={() => {
              setTargetMode('missing');
              setStep(0);
            }}
            className={`px-2.5 py-1.5 text-xs font-medium rounded cursor-pointer ${
              targetMode === 'missing'
                ? 'bg-noc-accent text-noc-accent-text font-semibold'
                : 'bg-noc-elevated text-slate-300'
            }`}
          >
            IP inexistente (.99)
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))}
            disabled={step >= steps.length - 1}
            className="px-3 py-1.5 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 rounded inline-flex items-center gap-1 cursor-pointer"
          >
            <Play className="w-3 h-3" />
            Siguiente Paso
          </button>
          <button
            type="button"
            onClick={() => setStep(0)}
            className="px-2.5 py-1.5 text-xs border border-noc-border text-slate-300 hover:text-white rounded inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Limpiar ARP
          </button>
        </div>
      </div>

      {/* Topología simplificada L2 */}
      <div className="p-3 rounded-md border border-noc-border bg-noc-canvas grid grid-cols-1 sm:grid-cols-3 gap-2 text-center font-mono text-[11px]">
        <div
          className={`p-2 rounded border ${
            current.highlight === 'PC-A' || current.highlight === 'ALL' || current.highlight === 'UNICAST'
              ? 'border-noc-accent bg-noc-accent/15 text-slate-100'
              : 'border-noc-border bg-noc-surface text-slate-400'
          }`}
        >
          <div className="font-semibold">PC-A (Origen)</div>
          <div>192.168.1.10</div>
          <div className="text-[10px] text-slate-400">MAC ..:01</div>
        </div>
        <div
          className={`p-2 rounded border ${
            current.highlight === 'PC-B' || current.highlight === 'ALL' || current.highlight === 'UNICAST'
              ? 'border-emerald-400 bg-emerald-500/15 text-slate-100'
              : 'border-noc-border bg-noc-surface text-slate-400'
          }`}
        >
          <div className="font-semibold">PC-B</div>
          <div>192.168.1.20</div>
          <div className="text-[10px] text-slate-400">MAC ..:02</div>
        </div>
        <div
          className={`p-2 rounded border ${
            current.highlight === 'ALL'
              ? 'border-amber-400 bg-amber-500/15 text-slate-100'
              : 'border-noc-border bg-noc-surface text-slate-400'
          }`}
        >
          <div className="font-semibold">PC-C</div>
          <div>192.168.1.30</div>
          <div className="text-[10px] text-slate-400">
            {current.highlight === 'ALL' ? 'Recibe Broadcast y descarta' : 'MAC ..:03'}
          </div>
        </div>
      </div>

      <div className="p-3 rounded-md border border-noc-border bg-noc-canvas space-y-1.5 text-xs">
        <div className="font-semibold text-slate-100">{current.title}</div>
        <p className="text-slate-300 leading-relaxed">{current.desc}</p>
        <div className="pt-1 font-mono text-[11px] text-noc-accent">
          arp -a (PC-A): {current.arpCache.join(' | ')}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. Laboratorio Interactivo Tabla MAC de Switch                             */
/* -------------------------------------------------------------------------- */
const SwitchMacInteractiveDemo: React.FC = () => {
  const hosts = [
    { id: 'PC-1', port: 'eth1', mac: '02:4E:4C:00:00:01' },
    { id: 'PC-2', port: 'eth2', mac: '02:4E:4C:00:00:02' },
    { id: 'PC-3', port: 'eth3', mac: '02:4E:4C:00:00:03' },
    { id: 'PC-4', port: 'eth4', mac: '02:4E:4C:00:00:04' },
  ];

  const [srcId, setSrcId] = useState('PC-1');
  const [dstId, setDstId] = useState('PC-3');
  const [macTable, setMacTable] = useState<Record<string, string>>({});
  const [lastAction, setLastAction] = useState<string>(
    'La tabla MAC del Switch está vacía. Envía una trama para observar qué ocurre.'
  );

  const handleSendFrame = () => {
    const src = hosts.find((h) => h.id === srcId)!;
    const dst = hosts.find((h) => h.id === dstId)!;
    if (src.id === dst.id) {
      setLastAction('Origen y destino son el mismo equipo. Elige un destino diferente.');
      return;
    }

    const learnedDstPort = macTable[dst.mac];
    const nextTable = { ...macTable, [src.mac]: src.port };
    setMacTable(nextTable);

    if (learnedDstPort) {
      setLastAction(
        `UNICAST SELECTIVO: El Switch ya conocía ${dst.mac} en ${learnedDstPort}. Reenvía solo por ${learnedDstPort} y registra ${src.id} en ${src.port}.`
      );
    } else {
      const otherPorts = hosts
        .filter((h) => h.port !== src.port)
        .map((h) => h.port)
        .join(', ');
      setLastAction(
        `FLOODING: El Switch aprende ${src.id} (${src.port}), pero desconoce la MAC de ${dst.id}. Inunda los puertos ${otherPorts}.`
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2.5">
        <div className="space-y-1">
          <label className="block text-[11px] text-slate-400">Origen</label>
          <select
            value={srcId}
            onChange={(e) => setSrcId(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
          >
            {hosts.map((h) => (
              <option key={h.id} value={h.id}>
                {h.id} ({h.port})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] text-slate-400">Destino</label>
          <select
            value={dstId}
            onChange={(e) => setDstId(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono bg-noc-canvas border border-noc-border rounded text-slate-100"
          >
            {hosts.map((h) => (
              <option key={h.id} value={h.id}>
                {h.id} ({h.port})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleSendFrame}
          className="px-3 py-1.5 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text rounded inline-flex items-center gap-1 cursor-pointer"
        >
          <Play className="w-3 h-3" />
          Enviar Trama Ethernet
        </button>

        <button
          type="button"
          onClick={() => {
            setMacTable({});
            setLastAction('Tabla MAC borrada. La próxima trama volverá a causar Flooding.');
          }}
          className="px-2.5 py-1.5 text-xs border border-noc-border text-slate-300 hover:text-white rounded inline-flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Vaciar Tabla MAC
        </button>
      </div>

      <div className="p-2.5 rounded border border-noc-border bg-noc-canvas text-xs text-slate-200">
        {lastAction}
      </div>

      <div className="rounded border border-noc-border bg-noc-canvas overflow-hidden">
        <div className="px-3 py-1.5 border-b border-noc-border bg-noc-surface text-[11px] font-semibold text-slate-200">
          show mac-address-table ({Object.keys(macTable).length} entradas aprendidas)
        </div>
        {Object.keys(macTable).length === 0 ? (
          <div className="p-3 text-xs text-slate-500 font-mono">Tabla vacía</div>
        ) : (
          <div className="divide-y divide-noc-border font-mono text-[11px]">
            {Object.entries(macTable).map(([mac, port]) => (
              <div key={mac} className="px-3 py-1.5 flex items-center justify-between text-slate-300">
                <span>{mac}</span>
                <span className="text-noc-accent">Puerto {port} · Dinámica</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. Simulador Interactivo VLANs y Trunk 802.1Q                              */
/* -------------------------------------------------------------------------- */
const VlanInteractiveDemo: React.FC = () => {
  const [srcVlan, setSrcVlan] = useState<10 | 20>(10);
  const [dstVlan, setDstVlan] = useState<10 | 20>(10);
  const [trunkAllows10, setTrunkAllows10] = useState(true);
  const [trunkAllows20, setTrunkAllows20] = useState(true);

  const evaluation = useMemo(() => {
    const trunkAllowed = srcVlan === 10 ? trunkAllows10 : trunkAllows20;
    if (!trunkAllowed) {
      return {
        ok: false,
        title: `BLOQUEADO en puerto Trunk`,
        detail: `Switch-1 etiquetó la trama con Tag 802.1Q VID=${srcVlan}, pero el enlace Trunk no permite la VLAN ${srcVlan}.`,
      };
    }
    if (srcVlan !== dstVlan) {
      return {
        ok: false,
        title: `AISLADO por segmentación L2 (VLAN ${srcVlan} != VLAN ${dstVlan})`,
        detail: `La trama cruzó el Trunk con Tag VID=${srcVlan}, pero el puerto destino está en VLAN ${dstVlan}. Requiere Router-on-a-Stick para comunicar ambas VLANs.`,
      };
    }
    return {
      ok: true,
      title: `ENTREGADO en VLAN ${dstVlan}`,
      detail: `Switch-1 agregó Tag 802.1Q VID=${srcVlan} en el Trunk y Switch-2 lo retiró antes de entregar al puerto Access VLAN ${dstVlan}.`,
    };
  }, [srcVlan, dstVlan, trunkAllows10, trunkAllows20]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-2.5 rounded border border-noc-border bg-noc-canvas space-y-1.5">
          <div className="font-semibold text-slate-200">PC Origen (Switch-1)</div>
          <div className="flex gap-1.5">
            {([10, 20] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setSrcVlan(v)}
                className={`flex-1 py-1 font-mono text-[11px] rounded cursor-pointer ${
                  srcVlan === v
                    ? 'bg-noc-accent text-noc-accent-text font-semibold'
                    : 'bg-noc-elevated text-slate-300'
                }`}
              >
                VLAN {v}
              </button>
            ))}
          </div>
        </div>

        <div className="p-2.5 rounded border border-noc-border bg-noc-canvas space-y-1.5">
          <div className="font-semibold text-slate-200">Trunk 802.1Q (Permitidas)</div>
          <div className="flex items-center gap-3 font-mono text-[11px]">
            <label className="flex items-center gap-1 cursor-pointer text-slate-300">
              <input
                type="checkbox"
                checked={trunkAllows10}
                onChange={(e) => setTrunkAllows10(e.target.checked)}
                className="accent-noc-accent"
              />
              VID 10
            </label>
            <label className="flex items-center gap-1 cursor-pointer text-slate-300">
              <input
                type="checkbox"
                checked={trunkAllows20}
                onChange={(e) => setTrunkAllows20(e.target.checked)}
                className="accent-noc-accent"
              />
              VID 20
            </label>
          </div>
        </div>

        <div className="p-2.5 rounded border border-noc-border bg-noc-canvas space-y-1.5">
          <div className="font-semibold text-slate-200">PC Destino (Switch-2)</div>
          <div className="flex gap-1.5">
            {([10, 20] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setDstVlan(v)}
                className={`flex-1 py-1 font-mono text-[11px] rounded cursor-pointer ${
                  dstVlan === v
                    ? 'bg-noc-accent text-noc-accent-text font-semibold'
                    : 'bg-noc-elevated text-slate-300'
                }`}
              >
                VLAN {v}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        className={`p-3 rounded border text-xs space-y-1 ${
          evaluation.ok
            ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
            : 'border-amber-500/40 bg-amber-950/30 text-amber-200'
        }`}
      >
        <div className="font-semibold flex items-center gap-1.5">
          {evaluation.ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
          {evaluation.title}
        </div>
        <p className="leading-relaxed opacity-90">{evaluation.detail}</p>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. Simulador de Rutas Estáticas y TTL                                      */
/* -------------------------------------------------------------------------- */
const RoutingTtlInteractiveDemo: React.FC = () => {
  const [hasStaticRoute, setHasStaticRoute] = useState(true);
  const [initialTtl, setInitialTtl] = useState(64);

  const hops = useMemo(() => {
    const list: Array<{ node: string; ttl: number; macs: string; status: string }> = [
      {
        node: 'PC-1 (192.168.1.10)',
        ttl: initialTtl,
        macs: 'MAC: PC1 -> RTR1',
        status: 'Envía hacia Default Gateway 192.168.1.1',
      },
    ];

    if (!hasStaticRoute) {
      list.push({
        node: 'Router-1',
        ttl: initialTtl,
        macs: 'Desencapsula L2',
        status: 'DROP: Sin ruta para 10.20.0.0/24 en tabla de enrutamiento',
      });
      return list;
    }

    const ttlAfterR1 = initialTtl - 1;
    if (ttlAfterR1 <= 0) {
      list.push({
        node: 'Router-1',
        ttl: 0,
        macs: 'TTL=0',
        status: 'DROP: TTL expirado al cruzar Router-1',
      });
      return list;
    }

    list.push({
      node: 'Router-1',
      ttl: ttlAfterR1,
      macs: 'MAC: RTR1 -> RTR2',
      status: 'Coincide ruta estática -> Next-Hop 172.16.0.2',
    });

    const ttlAfterR2 = ttlAfterR1 - 1;
    if (ttlAfterR2 <= 0) {
      list.push({
        node: 'Router-2',
        ttl: 0,
        macs: 'TTL=0',
        status: 'DROP: TTL expirado al cruzar Router-2',
      });
      return list;
    }

    list.push({
      node: 'Router-2 -> Server (10.20.0.50)',
      ttl: ttlAfterR2,
      macs: 'MAC: RTR2 -> SRV',
      status: 'ENTREGADO: IP origen/destino intactas durante todo el viaje',
    });

    return list;
  }, [hasStaticRoute, initialTtl]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={hasStaticRoute}
            onChange={(e) => setHasStaticRoute(e.target.checked)}
            className="accent-noc-accent"
          />
          Ruta estática activa en Router-1 (<span className="font-mono text-noc-accent">10.20.0.0/24 via 172.16.0.2</span>)
        </label>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-400">TTL Inicial:</span>
          {[1, 2, 3, 64, 128].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setInitialTtl(t)}
              className={`px-2 py-1 font-mono text-[11px] rounded cursor-pointer ${
                initialTtl === t
                  ? 'bg-noc-accent text-noc-accent-text font-semibold'
                  : 'bg-noc-elevated text-slate-300'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        {hops.map((hop, idx) => {
          const isDrop = hop.status.startsWith('DROP');
          const isOk = hop.status.startsWith('ENTREGADO');
          return (
            <div
              key={idx}
              className={`p-2.5 rounded border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                isDrop
                  ? 'border-red-500/40 bg-red-950/30 text-red-200'
                  : isOk
                  ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                  : 'border-noc-border bg-noc-canvas text-slate-200'
              }`}
            >
              <div className="space-y-0.5">
                <div className="font-semibold">{hop.node}</div>
                <div className="text-[11px] opacity-90">{hop.status}</div>
              </div>
              <div className="font-mono text-[11px] tabular-nums text-right shrink-0">
                <div>TTL: {hop.ttl}</div>
                <div className="text-slate-400">{hop.macs}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 7. Inspector Interactivo NAT (SNAT y DNAT)                                 */
/* -------------------------------------------------------------------------- */
const NatInteractiveDemo: React.FC = () => {
  const [natMode, setNatMode] = useState<'snat' | 'dnat'>('snat');

  const isSnat = natMode === 'snat';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setNatMode('snat')}
          className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
            isSnat
              ? 'bg-noc-accent text-noc-accent-text font-semibold'
              : 'bg-noc-elevated text-slate-300'
          }`}
        >
          SNAT (Salida LAN hacia WAN)
        </button>
        <button
          type="button"
          onClick={() => setNatMode('dnat')}
          className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
            !isSnat
              ? 'bg-noc-accent text-noc-accent-text font-semibold'
              : 'bg-noc-elevated text-slate-300'
          }`}
        >
          DNAT (Port Forwarding entrante)
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 items-center font-mono text-[11px]">
        <div className="p-3 rounded border border-noc-border bg-noc-canvas space-y-1">
          <div className="text-slate-400">
            {isSnat ? 'Paquete antes del Router (LAN)' : 'Paquete desde Internet (WAN)'}
          </div>
          <div className="text-slate-100">
            SrcIP: <span className={isSnat ? 'text-amber-300' : 'text-slate-200'}>{isSnat ? '192.168.1.10' : '198.51.100.40'}</span>
          </div>
          <div className="text-slate-100">
            DstIP: <span className={!isSnat ? 'text-amber-300' : 'text-slate-200'}>{isSnat ? '8.8.8.8' : '203.0.113.5'}</span>
          </div>
        </div>

        <div className="p-3 rounded border border-noc-accent/50 bg-noc-surface text-center space-y-1">
          <div className="font-display font-semibold text-noc-accent">
            Router de Borde ({isSnat ? 'SNAT' : 'DNAT'})
          </div>
          <div className="text-[10px] text-slate-300">
            {isSnat
              ? 'Reemplaza SrcIP privada por IP pública eth1'
              : 'Redirige DstIP pública hacia servidor interno'}
          </div>
          <div className="flex justify-center pt-1 text-noc-accent">
            <ArrowRight className="w-4 h-4" />
          </div>
        </div>

        <div className="p-3 rounded border border-noc-border bg-noc-canvas space-y-1">
          <div className="text-slate-400">
            {isSnat ? 'Paquete traducido en WAN' : 'Paquete entregado en LAN'}
          </div>
          <div className="text-slate-100">
            SrcIP: <span className={isSnat ? 'text-emerald-300 font-semibold' : 'text-slate-200'}>{isSnat ? '203.0.113.5' : '198.51.100.40'}</span>
          </div>
          <div className="text-slate-100">
            DstIP: <span className={!isSnat ? 'text-emerald-300 font-semibold' : 'text-slate-200'}>{isSnat ? '8.8.8.8' : '192.168.1.50'}</span>
          </div>
        </div>
      </div>

      <div className="p-2.5 rounded border border-noc-border bg-noc-canvas font-mono text-[11px] text-slate-300">
        {isSnat
          ? 'Comando equivalente en laboratorio: nat snat 192.168.1.0/24 eth1'
          : 'Comando equivalente en laboratorio: nat dnat 203.0.113.5 192.168.1.50 eth1'}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. Simulador DHCP (DORA) + Resolución DNS                                  */
/* -------------------------------------------------------------------------- */
const DhcpDnsInteractiveDemo: React.FC = () => {
  const [doraStep, setDoraStep] = useState(0);
  const [selectedHost, setSelectedHost] = useState('web.empresa.local');

  const doraMessages = [
    { code: 'DISCOVER', dir: 'PC -> Broadcast', text: 'PC sin IP envía DHCP Discover buscando un servidor DHCP.' },
    { code: 'OFFER', dir: 'Servidor -> PC', text: 'Servidor ofrece 192.168.10.100/24, Gateway 192.168.10.1 y DNS 192.168.10.2.' },
    { code: 'REQUEST', dir: 'PC -> Broadcast', text: 'PC acepta formalmente la oferta de la IP 192.168.10.100.' },
    { code: 'ACK', dir: 'Servidor -> PC', text: 'Servidor confirma la concesión (Lease) y el PC queda configurado.' },
  ];

  const dnsRecords: Record<string, string> = {
    'web.empresa.local': '192.168.10.50',
    'intranet.local': '192.168.10.60',
    'api.empresa.local': '10.20.0.15',
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-200">
          Fase 1 · Proceso DHCP DORA ({doraStep}/4)
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDoraStep((s) => (s < 4 ? s + 1 : 4))}
            disabled={doraStep >= 4}
            className="px-3 py-1.5 text-xs font-semibold bg-noc-accent hover:bg-noc-accent-hover disabled:opacity-40 text-noc-accent-text rounded cursor-pointer"
          >
            {doraStep === 0 ? 'Iniciar DORA' : 'Siguiente mensaje DORA'}
          </button>
          <button
            type="button"
            onClick={() => setDoraStep(0)}
            className="px-2.5 py-1.5 text-xs border border-noc-border text-slate-300 hover:text-white rounded cursor-pointer"
          >
            Reiniciar
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {doraMessages.map((m, idx) => {
          const active = idx < doraStep;
          return (
            <div
              key={m.code}
              className={`p-2 rounded border text-[11px] space-y-1 ${
                active
                  ? 'border-emerald-500/40 bg-emerald-950/25 text-slate-100'
                  : 'border-noc-border bg-noc-canvas text-slate-500'
              }`}
            >
              <div className="font-mono font-semibold text-noc-accent">{m.code}</div>
              <div className="font-mono text-[10px]">{m.dir}</div>
              <p className="leading-snug">{m.text}</p>
            </div>
          );
        })}
      </div>

      <div className="p-3 rounded border border-noc-border bg-noc-canvas space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-200">
            Fase 2 · Consulta DNS tras obtener IP
          </span>
          <select
            value={selectedHost}
            onChange={(e) => setSelectedHost(e.target.value)}
            className="px-2.5 py-1 text-xs font-mono bg-noc-surface border border-noc-border rounded text-slate-100"
          >
            {Object.keys(dnsRecords).map((host) => (
              <option key={host} value={host}>
                {host}
              </option>
            ))}
          </select>
        </div>

        <div className="font-mono text-[11px] text-slate-300">
          {doraStep < 4 ? (
            <span className="text-amber-300">
              Completa los 4 pasos DORA para que el PC reciba la IP del servidor DNS (192.168.10.2).
            </span>
          ) : (
            <span className="text-emerald-300">
              DNS Query "{selectedHost}" -&gt; DNS Respuesta (Registro A): {dnsRecords[selectedHost]} -&gt; Listo para HTTP GET / Ping.
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

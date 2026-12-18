/**
 * @file ReferenceViews.tsx
 * @description Vistas de documentación integrada: Referencia de Comandos CLI (con filtro rápido)
 * y componente reutilizable de Esquema JSON + Catálogo BOM para Retos y Desafíos.
 */

import React, { useMemo, useState } from 'react';
import { Check, Copy, HelpCircle, Search, Upload } from 'lucide-react';
import { CHALLENGE_GENERATOR_PROMPT } from '../engine/challengeSchema';
import { BOM_DEVICE_COSTS, BOM_LINK_COSTS } from '../engine/ipUtils';
import { ResourcePack } from '../types/network';
import { AiContextHelpModal } from './Modals';

export const CliReferenceView: React.FC<{ activePacks?: ResourcePack[] }> = ({
  activePacks = [],
}) => {
  const [isAiHelpOpen, setIsAiHelpOpen] = useState(false);
  const [query, setQuery] = useState('');

  const commandGroups = useMemo(
    () => [
      {
        title: 'Inspección y Diagnóstico',
        commands: [
          { cmd: 'ip addr', desc: 'Muestra interfaces físicas, subinterfaces 802.1Q, MACs e IPs asignadas.' },
          { cmd: 'ping <ip | dominio>', desc: 'Ejecuta resolución ARP/DNS si es necesaria y anima paquetes ICMP.' },
          { cmd: 'traceroute <ip | dominio>', desc: 'Lista cada salto L3 atravesado hasta el destino.' },
          { cmd: 'curl <ip | dominio>', desc: 'Realiza una petición HTTP GET verificando servicio Web y DNS.' },
          { cmd: 'arp -a', desc: 'Imprime la tabla caché ARP local (IP -> MAC).' },
          { cmd: 'show mac-address-table', desc: 'Muestra las MAC aprendidas dinámicamente por puerto y VLAN (Switch).' },
          { cmd: 'show vlan', desc: 'Lista el modo (access/trunk) y VLANs permitidas por puerto (Switch).' },
          { cmd: 'show nat', desc: 'Muestra reglas SNAT/DNAT configuradas y traducciones activas (Router).' },
          { cmd: 'show attrs', desc: 'Muestra atributos personalizados (customAttributes) y datos de plugins del nodo.' },
        ],
      },
      {
        title: 'Configuración L2 / L3, Servicios y Atributos',
        commands: [
          { cmd: 'set ip <iface> <ip/cidr>', desc: 'Asigna dirección IPv4 y máscara CIDR (ej. set ip eth0 192.168.1.10/24).' },
          { cmd: 'set gw <ipv4>', desc: 'Configura el Gateway predeterminado del host o servidor.' },
          { cmd: 'set dns <ipv4>', desc: 'Configura la dirección IP del servidor DNS del equipo.' },
          { cmd: 'set attr <clave> <valor>', desc: 'Define o modifica un atributo personalizado tipado (ej. set attr hasInternet true).' },
          { cmd: 'del attr <clave>', desc: 'Elimina un atributo personalizado del equipo.' },
          { cmd: 'ifup <iface> / ifdown <iface>', desc: 'Habilita o deshabilita administrativamente un puerto.' },
          { cmd: 'vlan access <puerto> <vlanId>', desc: 'Asigna un puerto de Switch en modo Access a una VLAN.' },
          { cmd: 'vlan trunk <puerto> <v1,v2,...>', desc: 'Configura puerto Trunk 802.1Q permitiendo múltiples VLANs.' },
          { cmd: 'subif <iface.vlan> <ip/cidr>', desc: 'Crea subinterfaz Router-on-a-Stick (ej. subif eth0.10 10.10.10.1/24).' },
          { cmd: 'route add <red/cidr> <nextHop>', desc: 'Añade una ruta estática IPv4 en un Router.' },
          { cmd: 'nat snat <red/cidr> <outIface>', desc: 'Activa Masquerade/SNAT para tráfico saliente por la interfaz pública.' },
          { cmd: 'nat dnat <pubIp> <intIp> [iface]', desc: 'Configura Port Forwarding DNAT hacia un servidor interno.' },
          { cmd: 'dhclient [iface]', desc: 'Solicita dirección IP, máscara, gateway y DNS a un servidor DHCP.' },
          { cmd: 'dns add <hostname> <ipv4>', desc: 'Registra una entrada DNS tipo A en un servidor.' },
        ],
      },
    ],
    []
  );

  const normalizedQuery = query.trim().toLowerCase();
  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return commandGroups;
    return commandGroups
      .map((g) => ({
        ...g,
        commands: g.commands.filter(
          (c) =>
            c.cmd.toLowerCase().includes(normalizedQuery) ||
            c.desc.toLowerCase().includes(normalizedQuery)
        ),
      }))
      .filter((g) => g.commands.length > 0);
  }, [commandGroups, normalizedQuery]);

  return (
    <div className="flex-1 overflow-y-auto bg-noc-canvas">
      <div className="max-w-[1050px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-noc-border pb-5">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-100">
              Referencia de Consola CLI
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Todos los comandos funcionan directamente en la consola de cada equipo y se sincronizan al instante con el inspector visual.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsAiHelpOpen(true)}
            className="px-4 py-2 text-xs font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded-md inline-flex items-center gap-1.5 cursor-pointer shrink-0 self-start"
          >
            <HelpCircle className="w-3.5 h-3.5 text-noc-accent" />
            Ayuda · Prompt para IA
          </button>
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar comando o función (ej. ping, vlan, nat, route)..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-noc-surface border border-noc-border rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-noc-accent"
          />
        </div>

        {filteredGroups.length === 0 ? (
          <div className="p-8 rounded-lg border border-noc-border bg-noc-surface text-center text-xs text-slate-400">
            No hay comandos que coincidan con "{query}".
          </div>
        ) : (
          filteredGroups.map((group) => (
            <section key={group.title} className="space-y-3">
              <h2 className="font-display text-lg font-semibold text-slate-100">
                {group.title}
              </h2>
              <div className="border border-noc-border rounded-lg bg-noc-surface divide-y divide-noc-border">
                {group.commands.map((item) => (
                  <div
                    key={item.cmd}
                    className="px-4 py-3 grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
                  >
                    <code className="md:col-span-5 font-mono text-xs text-noc-accent">
                      {item.cmd}
                    </code>
                    <span className="md:col-span-7 text-xs text-slate-300">
                      {item.desc}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </div>

      <AiContextHelpModal
        isOpen={isAiHelpOpen}
        onClose={() => setIsAiHelpOpen(false)}
        activePacks={activePacks}
      />
    </div>
  );
};

interface SchemaReferenceContentProps {
  onOpenImportModal?: () => void;
  compactHeader?: boolean;
}

/**
 * Contenido reutilizable con el catálogo de costos BOM y el Prompt/Esquema JSON de Retos,
 * integrado dentro de Complementos y Plugin Tool.
 */
export const SchemaReferenceContent: React.FC<SchemaReferenceContentProps> = ({
  onOpenImportModal,
  compactHeader = false,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(CHALLENGE_GENERATOR_PROMPT);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-noc-border pb-4">
        <div>
          <h2
            className={`font-display font-semibold text-slate-100 ${
              compactHeader ? 'text-lg' : 'text-xl sm:text-2xl'
            }`}
          >
            Esquema JSON y Prompt para Retos (BOM)
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Genera nuevos desafíos externos usando el catálogo oficial de costos BOM e impórtalos en el Modo Desafío.
          </p>
        </div>
        {onOpenImportModal && (
          <button
            type="button"
            onClick={onOpenImportModal}
            className="px-4 py-2 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-md inline-flex items-center gap-1.5 cursor-pointer shrink-0 self-start"
          >
            <Upload className="w-3.5 h-3.5" />
            Subir Reto JSON
          </button>
        )}
      </div>

      {/* Tabla de costos BOM */}
      <section className="space-y-3">
        <h3 className="font-display text-sm sm:text-base font-semibold text-slate-100">
          Catálogo Oficial de Costos BOM
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {[
            { label: 'PC', cost: BOM_DEVICE_COSTS.pc },
            { label: 'Switch L2', cost: BOM_DEVICE_COSTS.switch },
            { label: 'Router L3', cost: BOM_DEVICE_COSTS.router },
            { label: 'Servidor', cost: BOM_DEVICE_COSTS.server },
            { label: 'Red WAN', cost: BOM_DEVICE_COSTS.wan },
            { label: 'Cable Cat6', cost: BOM_LINK_COSTS.cat6 },
            { label: 'Enlace Fibra', cost: BOM_LINK_COSTS.fiber },
          ].map((item) => (
            <div
              key={item.label}
              className="p-3 rounded-md border border-noc-border bg-noc-surface space-y-1"
            >
              <div className="text-[11px] text-slate-400">{item.label}</div>
              <div className="font-mono text-sm sm:text-base font-semibold text-slate-100 tabular-nums">
                ${item.cost}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Prompt maestro */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm sm:text-base font-semibold text-slate-100">
            Prompt Maestro de Retos (Listo para Copiar)
          </h3>
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 text-xs font-semibold bg-noc-elevated hover:bg-slate-700 text-slate-100 border border-noc-border rounded-md inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copiado' : 'Copiar Prompt'}
          </button>
        </div>
        <pre className="p-4 sm:p-5 rounded-lg border border-noc-border bg-noc-surface font-mono text-[11px] sm:text-xs text-slate-300 max-h-80 overflow-y-auto overflow-x-auto whitespace-pre-wrap leading-relaxed">
          {CHALLENGE_GENERATOR_PROMPT}
        </pre>
      </section>
    </div>
  );
};

interface SchemaReferenceViewProps {
  onOpenImportModal: () => void;
}

export const SchemaReferenceView: React.FC<SchemaReferenceViewProps> = ({
  onOpenImportModal,
}) => {
  return (
    <div className="flex-1 overflow-y-auto bg-noc-canvas">
      <div className="max-w-[1050px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <SchemaReferenceContent onOpenImportModal={onOpenImportModal} />
      </div>
    </div>
  );
};

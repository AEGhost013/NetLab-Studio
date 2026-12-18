/**
 * @file vlanAnalyzer.ts
 * @description Analizador determinista de conectividad VLAN (IEEE 802.1Q) sobre una topología.
 * Calcula pertenencia de puertos Access/Trunk, subinterfaces de router, hosts conectados,
 * enlaces que transportan cada VLAN y desajustes de configuración (mismatches) L2.
 */

import {
  DeviceType,
  NetworkDevice,
  NetworkInterface,
  NetworkLink,
  NetworkTopology,
} from '../types/network';

export interface VlanColorTheme {
  stroke: string;
  fill: string;
  text: string;
  badgeBg: string;
}

const VLAN_PALETTE: VlanColorTheme[] = [
  { stroke: '#38BDF8', fill: 'rgba(56, 189, 248, 0.16)', text: '#7DD3FC', badgeBg: '#0C4A6E' },
  { stroke: '#34D399', fill: 'rgba(52, 211, 153, 0.16)', text: '#6EE7B7', badgeBg: '#064E3B' },
  { stroke: '#FBBF24', fill: 'rgba(251, 191, 36, 0.16)', text: '#FCD34D', badgeBg: '#78350F' },
  { stroke: '#A78BFA', fill: 'rgba(167, 139, 250, 0.16)', text: '#C4B5FD', badgeBg: '#4C1D95' },
  { stroke: '#FB7185', fill: 'rgba(251, 113, 133, 0.16)', text: '#FDA4AF', badgeBg: '#881337' },
  { stroke: '#2DD4BF', fill: 'rgba(45, 212, 191, 0.16)', text: '#5EEAD4', badgeBg: '#134E4A' },
  { stroke: '#F97316', fill: 'rgba(249, 115, 22, 0.16)', text: '#FDBA74', badgeBg: '#7C2D12' },
];

const DEFAULT_VLAN_1_COLOR: VlanColorTheme = {
  stroke: '#94A3B8',
  fill: 'rgba(148, 163, 184, 0.14)',
  text: '#CBD5E1',
  badgeBg: '#1E293B',
};

/** Devuelve un color consistente y determinista para cada ID de VLAN */
export function getVlanColor(vlanId: number): VlanColorTheme {
  if (vlanId === 1) return DEFAULT_VLAN_1_COLOR;
  const idx = Math.abs(vlanId) % VLAN_PALETTE.length;
  return VLAN_PALETTE[idx];
}

export interface VlanLinkDiagnostic {
  linkId: string;
  link: NetworkLink;
  fromDevice: NetworkDevice;
  fromInterface: NetworkInterface;
  toDevice: NetworkDevice;
  toInterface: NetworkInterface;
  carriedVlans: number[];
  roleLabel: string;
  isTrunk: boolean;
  isUp: boolean;
  warnings: string[];
}

export interface VlanSwitchPortInfo {
  deviceId: string;
  deviceName: string;
  interfaceName: string;
  mode: 'access' | 'trunk';
  adminUp: boolean;
  allowedVlans: number[];
  peerLabel?: string;
}

export interface VlanRouterSubifInfo {
  deviceId: string;
  deviceName: string;
  interfaceName: string;
  vlanId: number;
  ip?: string;
  cidr?: number;
  adminUp: boolean;
}

export interface VlanConnectedHostInfo {
  deviceId: string;
  deviceName: string;
  deviceType: DeviceType;
  interfaceName: string;
  ip?: string;
  cidr?: number;
  adminUp: boolean;
  viaSwitchName: string;
  viaSwitchPort: string;
}

export interface VlanGroupSummary {
  vlanId: number;
  color: VlanColorTheme;
  switchPorts: VlanSwitchPortInfo[];
  routerSubinterfaces: VlanRouterSubifInfo[];
  connectedHosts: VlanConnectedHostInfo[];
  linkIds: string[];
  deviceIds: string[];
  warnings: string[];
}

export interface VlanTopologyAnalysis {
  vlans: VlanGroupSummary[];
  linkDiagnostics: VlanLinkDiagnostic[];
  globalWarnings: string[];
  hasExplicitVlanConfig: boolean;
}

interface PortClassification {
  kind: 'switch-access' | 'switch-trunk' | 'router-subif' | 'untagged-l3';
  vlans: number[];
}

function classifyPort(device: NetworkDevice, iface: NetworkInterface): PortClassification {
  if (device.type === 'switch') {
    if (iface.switchMode === 'trunk') {
      return {
        kind: 'switch-trunk',
        vlans: Array.from(new Set(iface.allowedVlans)).sort((a, b) => a - b),
      };
    }
    return {
      kind: 'switch-access',
      vlans: [iface.accessVlan],
    };
  }

  const activeSubs = iface.subinterfaces.filter((s) => s.adminUp);
  if (activeSubs.length > 0) {
    return {
      kind: 'router-subif',
      vlans: Array.from(new Set(activeSubs.map((s) => s.vlanId))).sort((a, b) => a - b),
    };
  }

  return { kind: 'untagged-l3', vlans: [] };
}

/**
 * Analiza la topología completa y construye el mapa de conectividad 802.1Q por VLAN,
 * incluyendo enlaces, puertos switch, subinterfaces de router, hosts conectados y advertencias.
 */
export function analyzeVlanTopology(topology: NetworkTopology): VlanTopologyAnalysis {
  const deviceMap = new Map(topology.devices.map((d) => [d.id, d]));
  const linkDiagnostics: VlanLinkDiagnostic[] = [];
  const globalWarnings: string[] = [];
  const vlanIdsSet = new Set<number>();
  let hasExplicitVlanConfig = false;

  // 1. Recolectar VLANs explícitas en switches y subinterfaces de routers
  for (const dev of topology.devices) {
    if (dev.type === 'switch') {
      for (const iface of dev.interfaces) {
        vlanIdsSet.add(iface.accessVlan);
        if (iface.accessVlan !== 1 || iface.switchMode === 'trunk') {
          hasExplicitVlanConfig = true;
        }
        if (iface.switchMode === 'trunk') {
          for (const v of iface.allowedVlans) vlanIdsSet.add(v);
        }
      }
      for (const mac of dev.macTable) {
        vlanIdsSet.add(mac.vlanId);
      }
    } else {
      for (const iface of dev.interfaces) {
        for (const sub of iface.subinterfaces) {
          vlanIdsSet.add(sub.vlanId);
          hasExplicitVlanConfig = true;
        }
      }
    }
  }

  // 2. Evaluar cada enlace físico para determinar qué VLANs transporta y detectar desajustes
  for (const link of topology.links) {
    const fromDevice = deviceMap.get(link.fromDeviceId);
    const toDevice = deviceMap.get(link.toDeviceId);
    const fromInterface = fromDevice?.interfaces.find((i) => i.name === link.fromInterface);
    const toInterface = toDevice?.interfaces.find((i) => i.name === link.toInterface);
    if (!fromDevice || !toDevice || !fromInterface || !toInterface) continue;

    const a = classifyPort(fromDevice, fromInterface);
    const b = classifyPort(toDevice, toInterface);
    const isUp = fromInterface.adminUp && toInterface.adminUp;
    const warnings: string[] = [];
    let carriedVlans: number[] = [];
    let roleLabel = 'Enlace L3 directo';
    let isTrunk = false;

    if (!isUp) {
      warnings.push(
        `Enlace administrativamente caído (${!fromInterface.adminUp ? `${fromDevice.name}:${fromInterface.name}` : ''}${!fromInterface.adminUp && !toInterface.adminUp ? ' y ' : ''}${!toInterface.adminUp ? `${toDevice.name}:${toInterface.name}` : ''}).`
      );
    }

    if (a.kind === 'switch-trunk' && b.kind === 'switch-trunk') {
      isTrunk = true;
      carriedVlans = a.vlans.filter((v) => b.vlans.includes(v));
      roleLabel = carriedVlans.length > 0 ? `TRUNK ${carriedVlans.join(',')}` : 'TRUNK sin común';

      const onlyA = a.vlans.filter((v) => !b.vlans.includes(v));
      const onlyB = b.vlans.filter((v) => !a.vlans.includes(v));
      if (onlyA.length > 0) {
        warnings.push(
          `Desajuste Trunk: ${fromDevice.name}:${fromInterface.name} permite VLAN ${onlyA.join(', ')} pero ${toDevice.name}:${toInterface.name} no.`
        );
      }
      if (onlyB.length > 0) {
        warnings.push(
          `Desajuste Trunk: ${toDevice.name}:${toInterface.name} permite VLAN ${onlyB.join(', ')} pero ${fromDevice.name}:${fromInterface.name} no.`
        );
      }
    } else if (
      (a.kind === 'switch-trunk' && b.kind === 'router-subif') ||
      (b.kind === 'switch-trunk' && a.kind === 'router-subif')
    ) {
      isTrunk = true;
      const swSide = a.kind === 'switch-trunk' ? { d: fromDevice, i: fromInterface, c: a } : { d: toDevice, i: toInterface, c: b };
      const rSide = a.kind === 'router-subif' ? { d: fromDevice, i: fromInterface, c: a } : { d: toDevice, i: toInterface, c: b };
      carriedVlans = swSide.c.vlans.filter((v) => rSide.c.vlans.includes(v));
      roleLabel =
        carriedVlans.length > 0
          ? `802.1Q ${carriedVlans.join(',')}`
          : `TRUNK ${swSide.c.vlans.join(',')}`;

      const missingOnSwitch = rSide.c.vlans.filter((v) => !swSide.c.vlans.includes(v));
      if (missingOnSwitch.length > 0) {
        warnings.push(
          `${rSide.d.name}:${rSide.i.name} tiene subinterfaz VLAN ${missingOnSwitch.join(', ')}, pero ${swSide.d.name}:${swSide.i.name} no la permite en el Trunk.`
        );
      }
    } else if (a.kind === 'switch-access' && b.kind === 'switch-access') {
      const vA = a.vlans[0];
      const vB = b.vlans[0];
      if (vA === vB) {
        carriedVlans = [vA];
        roleLabel = `ACCESS VLAN ${vA}`;
      } else {
        carriedVlans = [vA, vB];
        roleLabel = `VLAN ${vA} ≠ ${vB}`;
        warnings.push(
          `Desajuste Access: ${fromDevice.name}:${fromInterface.name} (VLAN ${vA}) conectado a ${toDevice.name}:${toInterface.name} (VLAN ${vB}).`
        );
      }
    } else if (
      (a.kind === 'switch-access' && b.kind === 'switch-trunk') ||
      (b.kind === 'switch-access' && a.kind === 'switch-trunk')
    ) {
      const acc = a.kind === 'switch-access' ? { d: fromDevice, i: fromInterface, c: a } : { d: toDevice, i: toInterface, c: b };
      const trk = a.kind === 'switch-trunk' ? { d: fromDevice, i: fromInterface, c: a } : { d: toDevice, i: toInterface, c: b };
      isTrunk = true;
      carriedVlans = trk.c.vlans.includes(acc.c.vlans[0]) ? [acc.c.vlans[0]] : [];
      roleLabel = `ACCESS ${acc.c.vlans[0]} ↔ TRUNK`;
      warnings.push(
        `Incompatibilidad de modo: ${acc.d.name}:${acc.i.name} está en modo ACCESS (VLAN ${acc.c.vlans[0]}) frente a ${trk.d.name}:${trk.i.name} en modo TRUNK.`
      );
    } else if (a.kind === 'switch-access' || b.kind === 'switch-access') {
      const sw = a.kind === 'switch-access' ? a : b;
      carriedVlans = [...sw.vlans];
      roleLabel = `ACCESS VLAN ${sw.vlans[0]}`;
    } else if (a.kind === 'switch-trunk' || b.kind === 'switch-trunk') {
      const trk = a.kind === 'switch-trunk' ? { d: fromDevice, i: fromInterface, c: a } : { d: toDevice, i: toInterface, c: b };
      const peer = a.kind === 'switch-trunk' ? { d: toDevice, i: toInterface } : { d: fromDevice, i: fromInterface };
      isTrunk = true;
      carriedVlans = [...trk.c.vlans];
      roleLabel = `TRUNK ${trk.c.vlans.join(',')}`;
      warnings.push(
        `${peer.d.name}:${peer.i.name} está conectado al puerto TRUNK ${trk.d.name}:${trk.i.name} sin subinterfaces 802.1Q activas.`
      );
    }

    for (const v of carriedVlans) vlanIdsSet.add(v);
    for (const w of warnings) {
      if (!globalWarnings.includes(w)) globalWarnings.push(w);
    }

    linkDiagnostics.push({
      linkId: link.id,
      link,
      fromDevice,
      fromInterface,
      toDevice,
      toInterface,
      carriedVlans,
      roleLabel,
      isTrunk,
      isUp,
      warnings,
    });
  }

  // 3. Construir resumen detallado por cada VLAN descubierta
  const sortedVlans = Array.from(vlanIdsSet).sort((a, b) => a - b);
  const vlans: VlanGroupSummary[] = sortedVlans.map((vlanId) => {
    const switchPorts: VlanSwitchPortInfo[] = [];
    const routerSubinterfaces: VlanRouterSubifInfo[] = [];
    const connectedHosts: VlanConnectedHostInfo[] = [];
    const linkIdSet = new Set<string>();
    const deviceIdSet = new Set<string>();
    const warnings: string[] = [];

    // Puertos en switches y subinterfaces en routers
    for (const dev of topology.devices) {
      if (dev.type === 'switch') {
        for (const iface of dev.interfaces) {
          const matchesAccess = iface.switchMode === 'access' && iface.accessVlan === vlanId;
          const matchesTrunk =
            iface.switchMode === 'trunk' && iface.allowedVlans.includes(vlanId);
          if (!matchesAccess && !matchesTrunk) continue;

          // Buscar dispositivo par conectado a este puerto
          const connectedDiag = linkDiagnostics.find(
            (ld) =>
              (ld.fromDevice.id === dev.id && ld.fromInterface.name === iface.name) ||
              (ld.toDevice.id === dev.id && ld.toInterface.name === iface.name)
          );
          let peerLabel: string | undefined;
          if (connectedDiag) {
            const peerIsTo = connectedDiag.fromDevice.id === dev.id;
            const peerDev = peerIsTo ? connectedDiag.toDevice : connectedDiag.fromDevice;
            const peerIf = peerIsTo ? connectedDiag.toInterface : connectedDiag.fromInterface;
            peerLabel = `${peerDev.name}:${peerIf.name}`;

            // Registrar host conectado en puerto access si no es otro switch
            if (iface.switchMode === 'access' && peerDev.type !== 'switch') {
              connectedHosts.push({
                deviceId: peerDev.id,
                deviceName: peerDev.name,
                deviceType: peerDev.type,
                interfaceName: peerIf.name,
                ip: peerIf.ip,
                cidr: peerIf.cidr,
                adminUp: peerIf.adminUp && iface.adminUp,
                viaSwitchName: dev.name,
                viaSwitchPort: iface.name,
              });
              deviceIdSet.add(peerDev.id);
            }
          }

          switchPorts.push({
            deviceId: dev.id,
            deviceName: dev.name,
            interfaceName: iface.name,
            mode: iface.switchMode,
            adminUp: iface.adminUp,
            allowedVlans:
              iface.switchMode === 'trunk' ? iface.allowedVlans : [iface.accessVlan],
            peerLabel,
          });
          deviceIdSet.add(dev.id);
        }
      } else {
        for (const iface of dev.interfaces) {
          for (const sub of iface.subinterfaces) {
            if (sub.vlanId !== vlanId) continue;
            routerSubinterfaces.push({
              deviceId: dev.id,
              deviceName: dev.name,
              interfaceName: `${iface.name}.${sub.vlanId}`,
              vlanId: sub.vlanId,
              ip: sub.ip,
              cidr: sub.cidr,
              adminUp: iface.adminUp && sub.adminUp,
            });
            deviceIdSet.add(dev.id);
          }
        }
      }
    }

    for (const ld of linkDiagnostics) {
      if (ld.carriedVlans.includes(vlanId)) {
        linkIdSet.add(ld.linkId);
        deviceIdSet.add(ld.fromDevice.id);
        deviceIdSet.add(ld.toDevice.id);
        for (const w of ld.warnings) {
          if (!warnings.includes(w)) warnings.push(w);
        }
      }
    }

    return {
      vlanId,
      color: getVlanColor(vlanId),
      switchPorts,
      routerSubinterfaces,
      connectedHosts,
      linkIds: Array.from(linkIdSet),
      deviceIds: Array.from(deviceIdSet),
      warnings,
    };
  });

  return {
    vlans,
    linkDiagnostics,
    globalWarnings,
    hasExplicitVlanConfig,
  };
}

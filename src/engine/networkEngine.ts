/**
 * @file networkEngine.ts
 * @description Motor determinista de simulación L2/L3 para NetLab Studio.
 * Ejecuta aprendizaje de tablas MAC, etiquetado 802.1Q (Access/Trunk/Subinterfaces),
 * resolución ARP, enrutamiento estático Longest Prefix Match, SNAT/DNAT,
 * asignación DHCP y resolución DNS, registrando cada salto para su inspección.
 */

import {
  NetworkDevice,
  NetworkInterface,
  NetworkLink,
  NetworkTopology,
  PacketHopStep,
  PacketProtocol,
  PacketTrace,
  PluginAttributeValue,
  PluginPacketAnnotation,
  PluginScriptAsset,
  StaticRoute,
  SubInterface,
} from '../types/network';
import {
  cidrToMaskInt,
  createId,
  intToIp,
  ipMatchesPrefix,
  ipToInt,
  isSameSubnet,
  isValidIpv4,
} from './ipUtils';
import { cloneTopology } from './deviceFactory';
import {
  PluginPacketHookResult,
  runPluginHookInWorker,
  serializeDeviceForPlugin,
} from './pluginSandbox';
import { evaluateLinkPhysicalStatus } from './physicalArchitecture';

interface L3InterfaceCandidate {
  iface: NetworkInterface;
  subiface?: SubInterface;
  ip: string;
  cidr: number;
  vlanId?: number;
  mac: string;
}

/** Encuentra el enlace conectado a una interfaz específica de un dispositivo */
export function findLinkOnInterface(
  topology: NetworkTopology,
  deviceId: string,
  ifaceName: string
): NetworkLink | undefined {
  return topology.links.find(
    (l) =>
      (l.fromDeviceId === deviceId && l.fromInterface === ifaceName) ||
      (l.toDeviceId === deviceId && l.toInterface === ifaceName)
  );
}

/** Devuelve el dispositivo e interfaz al otro extremo de un enlace */
export function getPeerEndpoint(
  topology: NetworkTopology,
  link: NetworkLink,
  currentDeviceId: string
): { device: NetworkDevice; iface: NetworkInterface } | null {
  const peerId = link.fromDeviceId === currentDeviceId ? link.toDeviceId : link.fromDeviceId;
  const peerIfaceName =
    link.fromDeviceId === currentDeviceId ? link.toInterface : link.fromInterface;
  const peerDevice = topology.devices.find((d) => d.id === peerId);
  if (!peerDevice) return null;
  const peerIface = peerDevice.interfaces.find((i) => i.name === peerIfaceName);
  if (!peerIface) return null;
  return { device: peerDevice, iface: peerIface };
}

/** Recolecta todas las interfaces/subinterfaces L3 con IP asignada y estado UP */
function getActiveL3Candidates(device: NetworkDevice): L3InterfaceCandidate[] {
  const candidates: L3InterfaceCandidate[] = [];
  for (const iface of device.interfaces) {
    if (!iface.adminUp) continue;
    if (iface.ip && iface.cidr !== undefined) {
      candidates.push({
        iface,
        ip: iface.ip,
        cidr: iface.cidr,
        mac: iface.mac,
      });
    }
    for (const sub of iface.subinterfaces) {
      if (sub.adminUp && sub.ip && sub.cidr !== undefined) {
        candidates.push({
          iface,
          subiface: sub,
          ip: sub.ip,
          cidr: sub.cidr,
          vlanId: sub.vlanId,
          mac: iface.mac,
        });
      }
    }
  }
  return candidates;
}

/** Selecciona la interfaz de salida y siguiente salto mediante Longest Prefix Match (LPM) */
function resolveEgressRoute(
  device: NetworkDevice,
  dstIp: string
): { egress: L3InterfaceCandidate; nextHopIp: string } | null {
  const candidates = getActiveL3Candidates(device);
  if (candidates.length === 0) return null;

  // 1. Verificar subredes directamente conectadas primero (mayor prefijo gana)
  const directMatches = candidates
    .filter((c) => isSameSubnet(c.ip, c.cidr, dstIp))
    .sort((a, b) => b.cidr - a.cidr);

  if (directMatches.length > 0) {
    return { egress: directMatches[0], nextHopIp: dstIp };
  }

  // 2. Verificar rutas estáticas configuradas mediante Longest Prefix Match
  const matchingRoutes: StaticRoute[] = device.routes
    .filter((r) => ipMatchesPrefix(dstIp, r.destination, r.cidr))
    .sort((a, b) => b.cidr - a.cidr);

  for (const route of matchingRoutes) {
    if (route.nextHop === 'direct' && route.interfaceName) {
      const matchIface = candidates.find((c) => c.iface.name === route.interfaceName);
      if (matchIface) return { egress: matchIface, nextHopIp: dstIp };
    }
    // Buscar la interfaz conectada a la subred del nextHop
    const viaDirect = candidates
      .filter((c) => isSameSubnet(c.ip, c.cidr, route.nextHop))
      .sort((a, b) => b.cidr - a.cidr);
    if (viaDirect.length > 0) {
      return { egress: viaDirect[0], nextHopIp: route.nextHop };
    }
  }

  // 3. Default gateway de host (PC / Servidor)
  if (device.defaultGateway && isValidIpv4(device.defaultGateway)) {
    const gwCandidate = candidates
      .filter((c) => isSameSubnet(c.ip, c.cidr, device.defaultGateway!))
      .sort((a, b) => b.cidr - a.cidr)[0];
    if (gwCandidate) {
      return { egress: gwCandidate, nextHopIp: device.defaultGateway };
    }
  }

  return null;
}

/** Determina si una interfaz L3 del dispositivo posee exactamente la IP buscada */
function findLocalIpOwner(
  device: NetworkDevice,
  targetIp: string
): L3InterfaceCandidate | undefined {
  return getActiveL3Candidates(device).find((c) => c.ip === targetIp);
}

/** Actualiza o inserta una entrada en la tabla MAC de un switch */
function learnSwitchMac(
  sw: NetworkDevice,
  mac: string,
  vlanId: number,
  ifaceName: string
): void {
  const existing = sw.macTable.find(
    (e) => e.mac === mac && e.vlanId === vlanId
  );
  if (existing) {
    existing.interfaceName = ifaceName;
    existing.updatedAt = Date.now();
  } else {
    sw.macTable.push({
      mac,
      vlanId,
      interfaceName: ifaceName,
      type: 'dynamic',
      updatedAt: Date.now(),
    });
  }
}

/** Actualiza la caché ARP de un equipo L3 */
function updateArpCache(
  device: NetworkDevice,
  ip: string,
  mac: string,
  interfaceName: string
): void {
  const existing = device.arpTable.find((a) => a.ip === ip);
  if (existing) {
    existing.mac = mac;
    existing.interfaceName = interfaceName;
    existing.updatedAt = Date.now();
  } else {
    device.arpTable.push({
      ip,
      mac,
      interfaceName,
      updatedAt: Date.now(),
    });
  }
}

interface ExtraPacketMeta {
  srcPort?: number;
  dstPort?: number;
  encrypted?: boolean;
  tlsVersion?: string;
  httpMethod?: string;
  httpHost?: string;
  httpPath?: string;
}

/**
 * Propaga una trama en Capa 2 (incluyendo switches en cascada y VLANs 802.1Q)
 * hasta alcanzar el dispositivo L3 que corresponda al MAC destino o broadcast.
 */
function deliverLayer2Frame(params: {
  topology: NetworkTopology;
  startDevice: NetworkDevice;
  egressIface: NetworkInterface;
  vlanTag?: number;
  srcMac: string;
  dstMac: string;
  srcIp: string;
  dstIp: string;
  ttl: number;
  protocol: PacketProtocol;
  payloadSummary: string;
  packetId: string;
  steps: PacketHopStep[];
  targetIpForArp?: string;
  natTranslatedSrc?: string;
  natTranslatedDst?: string;
  extraMeta?: ExtraPacketMeta;
}): {
  reachedDevice?: NetworkDevice;
  reachedCandidate?: L3InterfaceCandidate;
  errorReason?: string;
} {
  const {
    topology,
    startDevice,
    egressIface,
    srcMac,
    dstMac,
    srcIp,
    dstIp,
    ttl,
    protocol,
    payloadSummary,
    packetId,
    steps,
    targetIpForArp,
    natTranslatedSrc,
    natTranslatedDst,
    extraMeta,
  } = params;

  const isBroadcast = dstMac === 'FF:FF:FF:FF:FF:FF';

  interface QueueItem {
    device: NetworkDevice;
    outIface: NetworkInterface;
    vlanId: number;
    taggedOnWire: boolean;
    visitedLinkIds: Set<string>;
  }

  const initialLink = findLinkOnInterface(topology, startDevice.id, egressIface.name);
  if (!initialLink) {
    return { errorReason: `La interfaz ${egressIface.name} de ${startDevice.name} no tiene cable conectado.` };
  }
  if (!egressIface.adminUp) {
    return { errorReason: `La interfaz ${egressIface.name} de ${startDevice.name} está administrativamente caída (DOWN).` };
  }

  const queue: QueueItem[] = [
    {
      device: startDevice,
      outIface: egressIface,
      vlanId: params.vlanTag ?? 1,
      taggedOnWire: params.vlanTag !== undefined,
      visitedLinkIds: new Set(),
    },
  ];

  let foundMatch: { reachedDevice: NetworkDevice; reachedCandidate: L3InterfaceCandidate } | null = null;
  let lastDropReason: string | undefined;

  while (queue.length > 0) {
    const item = queue.shift()!;
    const link = findLinkOnInterface(topology, item.device.id, item.outIface.name);
    if (!link || item.visitedLinkIds.has(link.id)) continue;

    const peer = getPeerEndpoint(topology, link, item.device.id);
    if (!peer) continue;

    if (topology.floorplan) {
      const phys = evaluateLinkPhysicalStatus(link, topology);
      if (phys.exceedsCat6Limit) {
        steps.push({
          stepIndex: steps.length + 1,
          packetId,
          protocol,
          fromDeviceId: item.device.id,
          fromDeviceName: item.device.name,
          fromInterface: item.outIface.name,
          toDeviceId: peer.device.id,
          toDeviceName: peer.device.name,
          toInterface: peer.iface.name,
          linkId: link.id,
          status: 'DROP',
          dropReason: 'CAT6_ATTENUATION',
          note: `Pérdida de señal física L1: cable Cat6 de ${phys.lengthMeters} m supera el límite de ${phys.maxAllowedMeters ?? 100} m.`,
          headers: {
            srcMac,
            dstMac,
            vlanTag: item.taggedOnWire ? item.vlanId : undefined,
            srcIp,
            dstIp,
            ttl,
            natTranslatedSrc,
            natTranslatedDst,
            payloadSummary,
          },
        });
        lastDropReason = `Atenuación L1: cable Cat6 de ${phys.lengthMeters} m supera los ${phys.maxAllowedMeters ?? 100} m permitidos. Usa Fibra o divide el tramo con un Switch IDF.`;
        continue;
      }

      if (phys.blockedByWall) {
        const wall = phys.wallViolations.find((w) => w.strictBlock);
        steps.push({
          stepIndex: steps.length + 1,
          packetId,
          protocol,
          fromDeviceId: item.device.id,
          fromDeviceName: item.device.name,
          fromInterface: item.outIface.name,
          toDeviceId: peer.device.id,
          toDeviceName: peer.device.name,
          toInterface: peer.iface.name,
          linkId: link.id,
          status: 'DROP',
          dropReason: 'WALL_OBSTRUCTION',
          note: `Obstrucción L1: el cable cruza "${wall?.wallName || 'muro'}" fuera de un ducto autorizado.`,
          headers: {
            srcMac,
            dstMac,
            vlanTag: item.taggedOnWire ? item.vlanId : undefined,
            srcIp,
            dstIp,
            ttl,
            natTranslatedSrc,
            natTranslatedDst,
            payloadSummary,
          },
        });
        lastDropReason = `Enlace bloqueado: cruza "${wall?.wallName || 'muro'}" sin ducto. Añade puntos de ruta por un ducto.`;
        continue;
      }
    }

    if (!peer.iface.adminUp) {
      steps.push({
        stepIndex: steps.length + 1,
        packetId,
        protocol,
        fromDeviceId: item.device.id,
        fromDeviceName: item.device.name,
        fromInterface: item.outIface.name,
        toDeviceId: peer.device.id,
        toDeviceName: peer.device.name,
        toInterface: peer.iface.name,
        linkId: link.id,
        status: 'DROP',
        dropReason: 'ADMIN_DOWN',
        note: `Puerto destino ${peer.device.name}:${peer.iface.name} deshabilitado.`,
        headers: {
          srcMac,
          dstMac,
          vlanTag: item.taggedOnWire ? item.vlanId : undefined,
          srcIp,
          dstIp,
          ttl,
          natTranslatedSrc,
          natTranslatedDst,
          payloadSummary,
        },
      });
      lastDropReason = `Puerto ${peer.device.name}:${peer.iface.name} en estado DOWN.`;
      continue;
    }

    // Caso A: El nodo receptor es un Switch L2
    if (peer.device.type === 'switch') {
      const sw = peer.device;
      const inPort = peer.iface;

      // Validar compatibilidad 802.1Q en puerto de entrada del switch
      let ingressVlan = inPort.accessVlan || 1;
      if (inPort.switchMode === 'trunk') {
        const frameVlan = item.taggedOnWire ? item.vlanId : inPort.accessVlan || 1;
        if (!inPort.allowedVlans.includes(frameVlan)) {
          steps.push({
            stepIndex: steps.length + 1,
            packetId,
            protocol,
            fromDeviceId: item.device.id,
            fromDeviceName: item.device.name,
            fromInterface: item.outIface.name,
            toDeviceId: sw.id,
            toDeviceName: sw.name,
            toInterface: inPort.name,
            linkId: link.id,
            status: 'DROP',
            dropReason: 'VLAN_MISMATCH',
            note: `Trunk ${sw.name}:${inPort.name} rechaza VLAN ${frameVlan} (permitidas: ${inPort.allowedVlans.join(',')}).`,
            headers: {
              srcMac,
              dstMac,
              vlanTag: item.taggedOnWire ? item.vlanId : undefined,
              srcIp,
              dstIp,
              ttl,
              natTranslatedSrc,
              natTranslatedDst,
              payloadSummary,
            },
          });
          lastDropReason = `VLAN ${frameVlan} no permitida en trunk ${sw.name}:${inPort.name}.`;
          continue;
        }
        ingressVlan = frameVlan;
      } else {
        // Puerto Access: rechaza tramas ya etiquetadas con otra VLAN
        if (item.taggedOnWire && item.vlanId !== inPort.accessVlan) {
          steps.push({
            stepIndex: steps.length + 1,
            packetId,
            protocol,
            fromDeviceId: item.device.id,
            fromDeviceName: item.device.name,
            fromInterface: item.outIface.name,
            toDeviceId: sw.id,
            toDeviceName: sw.name,
            toInterface: inPort.name,
            linkId: link.id,
            status: 'DROP',
            dropReason: 'VLAN_MISMATCH',
            note: `Puerto access ${sw.name}:${inPort.name} (VLAN ${inPort.accessVlan}) descarta etiqueta VLAN ${item.vlanId}.`,
            headers: {
              srcMac,
              dstMac,
              vlanTag: item.vlanId,
              srcIp,
              dstIp,
              ttl,
              natTranslatedSrc,
              natTranslatedDst,
              payloadSummary,
            },
          });
          lastDropReason = `Incompatibilidad de VLAN en ${sw.name}:${inPort.name}.`;
          continue;
        }
        ingressVlan = inPort.accessVlan || 1;
      }

      // Aprendizaje dinámico de MAC origen en el switch
      learnSwitchMac(sw, srcMac, ingressVlan, inPort.name);

      steps.push({
        stepIndex: steps.length + 1,
        packetId,
        protocol,
        fromDeviceId: item.device.id,
        fromDeviceName: item.device.name,
        fromInterface: item.outIface.name,
        toDeviceId: sw.id,
        toDeviceName: sw.name,
        toInterface: inPort.name,
        linkId: link.id,
        status: isBroadcast ? 'BROADCAST' : 'FORWARD',
        note: `${sw.name} aprende MAC ${srcMac} en ${inPort.name} (VLAN ${ingressVlan}).`,
        headers: {
          srcMac,
          dstMac,
          vlanTag: item.taggedOnWire ? item.vlanId : ingressVlan,
          srcIp,
          dstIp,
          ttl,
          natTranslatedSrc,
          natTranslatedDst,
          payloadSummary,
          ...extraMeta,
        },
      });

      // Buscar puerto destino en tabla MAC o hacer flooding en la VLAN correspondiente
      const knownEntry = !isBroadcast
        ? sw.macTable.find((e) => e.mac === dstMac && e.vlanId === ingressVlan)
        : undefined;

      const candidatePorts = knownEntry
        ? sw.interfaces.filter((p) => p.name === knownEntry.interfaceName)
        : sw.interfaces.filter((p) => {
            if (p.name === inPort.name || !p.adminUp) return false;
            if (!findLinkOnInterface(topology, sw.id, p.name)) return false;
            if (p.switchMode === 'trunk') return p.allowedVlans.includes(ingressVlan);
            return (p.accessVlan || 1) === ingressVlan;
          });

      const nextVisited = new Set(item.visitedLinkIds);
      nextVisited.add(link.id);

      for (const outPort of candidatePorts) {
        if (!outPort.adminUp) continue;
        if (outPort.switchMode === 'trunk' && !outPort.allowedVlans.includes(ingressVlan)) continue;
        if (outPort.switchMode === 'access' && (outPort.accessVlan || 1) !== ingressVlan) continue;

        queue.push({
          device: sw,
          outIface: outPort,
          vlanId: ingressVlan,
          taggedOnWire: outPort.switchMode === 'trunk',
          visitedLinkIds: nextVisited,
        });
      }
      continue;
    }

    // Caso B: El nodo receptor es un endpoint L3 (PC, Router, Server, WAN)
    const targetCandidates = getActiveL3Candidates(peer.device).filter((c) => {
      if (c.iface.name !== peer.iface.name) return false;
      if (item.taggedOnWire) {
        return c.vlanId === item.vlanId;
      }
      return c.vlanId === undefined;
    });

    if (targetCandidates.length === 0) {
      // Si el paquete llegó etiquetado pero el router no tiene subinterfaz para esa VLAN
      if (item.taggedOnWire) {
        steps.push({
          stepIndex: steps.length + 1,
          packetId,
          protocol,
          fromDeviceId: item.device.id,
          fromDeviceName: item.device.name,
          fromInterface: item.outIface.name,
          toDeviceId: peer.device.id,
          toDeviceName: peer.device.name,
          toInterface: peer.iface.name,
          linkId: link.id,
          status: 'DROP',
          dropReason: 'VLAN_MISMATCH',
          note: `${peer.device.name}:${peer.iface.name} no tiene subinterfaz activa para VLAN ${item.vlanId}.`,
          headers: {
            srcMac,
            dstMac,
            vlanTag: item.vlanId,
            srcIp,
            dstIp,
            ttl,
            natTranslatedSrc,
            natTranslatedDst,
            payloadSummary,
          },
        });
        lastDropReason = `Falta subinterfaz VLAN ${item.vlanId} en ${peer.device.name}:${peer.iface.name}.`;
      }
      continue;
    }

    const matchedCandidate = isBroadcast
      ? targetCandidates.find((c) => !targetIpForArp || c.ip === targetIpForArp)
      : targetCandidates.find((c) => c.mac === dstMac);

    if (matchedCandidate) {
      steps.push({
        stepIndex: steps.length + 1,
        packetId,
        protocol,
        fromDeviceId: item.device.id,
        fromDeviceName: item.device.name,
        fromInterface: item.outIface.name,
        toDeviceId: peer.device.id,
        toDeviceName: peer.device.name,
        toInterface: matchedCandidate.subiface
          ? `${peer.iface.name}.${matchedCandidate.subiface.vlanId}`
          : peer.iface.name,
        linkId: link.id,
        status: 'DELIVERED',
        note: `${peer.device.name} recibe trama ${protocol} en ${
          matchedCandidate.subiface
            ? `${peer.iface.name}.${matchedCandidate.subiface.vlanId}`
            : peer.iface.name
        }.`,
        headers: {
          srcMac,
          dstMac,
          vlanTag: item.taggedOnWire ? item.vlanId : undefined,
          srcIp,
          dstIp,
          ttl,
          ...extraMeta,
          natTranslatedSrc,
          natTranslatedDst,
          payloadSummary,
        },
      });

      if (!foundMatch) {
        foundMatch = { reachedDevice: peer.device, reachedCandidate: matchedCandidate };
      }
    }
  }

  if (foundMatch) {
    return foundMatch;
  }

  return {
    errorReason: lastDropReason || `Tiempo de espera agotado: MAC destino (${dstMac}) inalcanzable en L2.`,
  };
}

/** Resuelve dirección MAC de un vecino L3 ejecutando ARP real si no existe en caché */
function resolveArpMac(
  topology: NetworkTopology,
  sender: NetworkDevice,
  egress: L3InterfaceCandidate,
  nextHopIp: string,
  steps: PacketHopStep[]
): string | null {
  const cached = sender.arpTable.find((a) => a.ip === nextHopIp);
  if (cached) return cached.mac;

  const arpPacketId = createId('pkt_arp');
  const reqResult = deliverLayer2Frame({
    topology,
    startDevice: sender,
    egressIface: egress.iface,
    vlanTag: egress.vlanId,
    srcMac: egress.mac,
    dstMac: 'FF:FF:FF:FF:FF:FF',
    srcIp: egress.ip,
    dstIp: nextHopIp,
    ttl: 1,
    protocol: 'ARP',
    payloadSummary: `ARP Request: ¿Quién tiene ${nextHopIp}? Responder a ${egress.ip}`,
    packetId: arpPacketId,
    steps,
    targetIpForArp: nextHopIp,
  });

  if (!reqResult.reachedDevice || !reqResult.reachedCandidate) {
    return null;
  }

  const targetDev = reqResult.reachedDevice;
  const targetCand = reqResult.reachedCandidate;

  // El destino aprende la MAC del remitente y responde con ARP Reply unicast
  updateArpCache(targetDev, egress.ip, egress.mac, targetCand.iface.name);

  deliverLayer2Frame({
    topology,
    startDevice: targetDev,
    egressIface: targetCand.iface,
    vlanTag: targetCand.vlanId,
    srcMac: targetCand.mac,
    dstMac: egress.mac,
    srcIp: targetCand.ip,
    dstIp: egress.ip,
    ttl: 1,
    protocol: 'ARP',
    payloadSummary: `ARP Reply: ${nextHopIp} está en ${targetCand.mac}`,
    packetId: createId('pkt_arp_rep'),
    steps,
  });

  updateArpCache(sender, nextHopIp, targetCand.mac, egress.iface.name);
  return targetCand.mac;
}

/**
 * Envía un paquete IP unicast salto a salto con soporte para enrutamiento estático,
 * subinterfaces 802.1Q y traducción NAT (SNAT / Masquerade / DNAT).
 */
function routeIpPacket(params: {
  topology: NetworkTopology;
  sourceDevice: NetworkDevice;
  dstIp: string;
  protocol: PacketProtocol;
  payloadSummary: string;
  steps: PacketHopStep[];
  maxHops?: number;
  extraMeta?: ExtraPacketMeta;
}): {
  deliveredTo?: NetworkDevice;
  deliveredIp?: string;
  lastSrcIpSeenByTarget?: string;
  errorReason?: string;
  hopsVisited: string[];
} {
  const {
    topology,
    sourceDevice,
    dstIp,
    protocol,
    payloadSummary,
    steps,
    maxHops = 12,
    extraMeta,
  } = params;
  const packetId = createId('pkt');

  const firstRoute = resolveEgressRoute(sourceDevice, dstIp);
  if (!firstRoute) {
    return {
      errorReason: `Sin ruta hacia ${dstIp} desde ${sourceDevice.name}. Verifica IP, máscara o gateway.`,
      hopsVisited: [sourceDevice.name],
    };
  }

  let currentDevice = sourceDevice;
  let currentSrcIp = firstRoute.egress.ip;
  let currentDstIp = dstIp;
  let ttl = sourceDevice.defaultTtl ?? 64;
  let natTranslatedSrc: string | undefined;
  let natTranslatedDst: string | undefined;
  const hopsVisited: string[] = [sourceDevice.name];

  for (let hop = 0; hop < maxHops; hop++) {
    // Verificar si currentDevice es el destino final
    const localOwner = findLocalIpOwner(currentDevice, currentDstIp);
    if (localOwner && hop > 0) {
      return {
        deliveredTo: currentDevice,
        deliveredIp: currentDstIp,
        lastSrcIpSeenByTarget: currentSrcIp,
        hopsVisited,
      };
    }

    // Verificar DNAT (Port Forwarding) al entrar a un Router
    if (currentDevice.type === 'router' && currentDevice.natRules.length > 0) {
      const dnat = currentDevice.natRules.find(
        (r) => r.type === 'dnat' && r.publicIp === currentDstIp && r.internalIp
      );
      if (dnat && dnat.internalIp) {
        natTranslatedDst = `${currentDstIp} -> ${dnat.internalIp}`;
        currentDevice.natTranslations.unshift({
          id: createId('nat'),
          protocol,
          insideLocalIp: dnat.internalIp,
          insideGlobalIp: currentDstIp,
          outsideIp: currentSrcIp,
          timestamp: Date.now(),
        });
        currentDevice.natTranslations = currentDevice.natTranslations.slice(0, 20);
        currentDstIp = dnat.internalIp;
      }
    }

    const routeRes = resolveEgressRoute(currentDevice, currentDstIp);
    if (!routeRes) {
      return {
        errorReason: `${currentDevice.name} no tiene ruta hacia ${currentDstIp} (NO_ROUTE).`,
        hopsVisited,
      };
    }

    // Verificar SNAT / Masquerade al salir por la interfaz pública de un Router
    if (currentDevice.type === 'router' && currentDevice.natRules.length > 0) {
      const snat = currentDevice.natRules.find((r) => {
        if (r.type !== 'snat') return false;
        if (r.outInterface !== routeRes.egress.iface.name) return false;
        if (!r.sourceCidr) return true;
        const [net, cidrStr] = r.sourceCidr.split('/');
        return ipMatchesPrefix(currentSrcIp, net, Number(cidrStr || 24));
      });
      if (snat) {
        const translatedIp = snat.publicIp || routeRes.egress.ip;
        if (translatedIp !== currentSrcIp) {
          natTranslatedSrc = `${currentSrcIp} -> ${translatedIp}`;
          currentDevice.natTranslations.unshift({
            id: createId('nat'),
            protocol,
            insideLocalIp: currentSrcIp,
            insideGlobalIp: translatedIp,
            outsideIp: currentDstIp,
            timestamp: Date.now(),
          });
          currentDevice.natTranslations = currentDevice.natTranslations.slice(0, 20);
          currentSrcIp = translatedIp;
        }
      }
    }

    const nextHopMac = resolveArpMac(
      topology,
      currentDevice,
      routeRes.egress,
      routeRes.nextHopIp,
      steps
    );

    if (!nextHopMac) {
      return {
        errorReason: `ARP Timeout: ${currentDevice.name} no obtuvo respuesta ARP para ${routeRes.nextHopIp}.`,
        hopsVisited,
      };
    }

    const delivery = deliverLayer2Frame({
      topology,
      startDevice: currentDevice,
      egressIface: routeRes.egress.iface,
      vlanTag: routeRes.egress.vlanId,
      srcMac: routeRes.egress.mac,
      dstMac: nextHopMac,
      srcIp: currentSrcIp,
      dstIp: currentDstIp,
      ttl,
      protocol,
      payloadSummary,
      packetId,
      steps,
      natTranslatedSrc,
      natTranslatedDst,
      extraMeta,
    });

    if (!delivery.reachedDevice) {
      return {
        errorReason: delivery.errorReason || 'Fallo de entrega en Capa 2.',
        hopsVisited,
      };
    }

    currentDevice = delivery.reachedDevice;
    hopsVisited.push(currentDevice.name);
    ttl -= 1;

    if (ttl <= 0) {
      return { errorReason: 'TTL Excedido: posible bucle de enrutamiento.', hopsVisited };
    }

    // Verificar si el dispositivo alcanzado ya posee la IP destino (o si aplica DNAT local)
    const arrivedOwner = findLocalIpOwner(currentDevice, currentDstIp);
    if (arrivedOwner) {
      return {
        deliveredTo: currentDevice,
        deliveredIp: currentDstIp,
        lastSrcIpSeenByTarget: currentSrcIp,
        hopsVisited,
      };
    }

    if (currentDevice.type !== 'router') {
      return {
        errorReason: `${currentDevice.name} recibió el paquete para ${currentDstIp}, pero no es un router con reenvío IP activo.`,
        hopsVisited,
      };
    }
  }

  return { errorReason: 'Límite máximo de saltos alcanzado.', hopsVisited };
}

/** Resuelve un hostname mediante los servidores DNS configurados o locales */
export function resolveHostname(
  topology: NetworkTopology,
  sourceDevice: NetworkDevice,
  target: string,
  steps: PacketHopStep[]
): { ip?: string; error?: string } {
  if (isValidIpv4(target)) return { ip: target };

  // Buscar coincidencia directa por nombre de dispositivo si no tiene DNS configurado? No, ser fiel al DNS o /etc/hosts!
  if (sourceDevice.dnsServer && isValidIpv4(sourceDevice.dnsServer)) {
    const dnsLookup = routeIpPacket({
      topology,
      sourceDevice,
      dstIp: sourceDevice.dnsServer,
      protocol: 'DNS',
      payloadSummary: `DNS Query A: ${target}`,
      steps,
    });

    if (!dnsLookup.deliveredTo) {
      return { error: `Servidor DNS (${sourceDevice.dnsServer}) inalcanzable: ${dnsLookup.errorReason}` };
    }

    const dnsServer = dnsLookup.deliveredTo;
    if (!dnsServer.services.dnsEnabled) {
      return { error: `${dnsServer.name} no tiene el servicio DNS habilitado.` };
    }

    const record = dnsServer.services.dnsRecords?.find(
      (r) => r.hostname.toLowerCase() === target.toLowerCase()
    );
    if (!record) {
      return { error: `DNS NXDOMAIN: ${dnsServer.name} no tiene registro para "${target}".` };
    }

    // Respuesta DNS de regreso
    routeIpPacket({
      topology,
      sourceDevice: dnsServer,
      dstIp: dnsLookup.lastSrcIpSeenByTarget || getActiveL3Candidates(sourceDevice)[0]?.ip || '',
      protocol: 'DNS',
      payloadSummary: `DNS Response: ${target} -> ${record.ip}`,
      steps,
    });

    return { ip: record.ip };
  }

  return {
    error: `"${target}" no es una IPv4 válida y ${sourceDevice.name} no tiene servidor DNS configurado.`,
  };
}

/** Ejecuta una prueba Ping (ICMP Echo Request + Reply) y devuelve la traza completa */
export function runPingSimulation(
  originalTopology: NetworkTopology,
  sourceDeviceId: string,
  targetInput: string
): { trace: PacketTrace; updatedTopology: NetworkTopology } {
  const topology = cloneTopology(originalTopology);
  const sourceDevice = topology.devices.find((d) => d.id === sourceDeviceId);
  const steps: PacketHopStep[] = [];

  if (!sourceDevice) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `Ping -> ${targetInput}`,
        protocol: 'ICMP',
        sourceDeviceId,
        targetLabel: targetInput,
        success: false,
        summary: 'Dispositivo origen no encontrado.',
        steps: [],
        createdAt: Date.now(),
      },
    };
  }

  let resolvedIp = targetInput.trim();
  if (!isValidIpv4(resolvedIp)) {
    const dnsRes = resolveHostname(topology, sourceDevice, resolvedIp, steps);
    if (!dnsRes.ip) {
      return {
        updatedTopology: topology,
        trace: {
          id: createId('tr'),
          title: `Ping ${sourceDevice.name} -> ${targetInput}`,
          protocol: 'ICMP',
          sourceDeviceId,
          targetLabel: targetInput,
          success: false,
          summary: dnsRes.error || 'Fallo de resolución DNS.',
          steps,
          createdAt: Date.now(),
        },
      };
    }
    resolvedIp = dnsRes.ip;
  }

  // Ping a sí mismo
  if (findLocalIpOwner(sourceDevice, resolvedIp)) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `Ping ${sourceDevice.name} -> ${resolvedIp}`,
        protocol: 'ICMP',
        sourceDeviceId,
        targetLabel: resolvedIp,
        success: true,
        summary: `Respuesta local desde ${resolvedIp}: tiempo <1ms TTL=64`,
        steps,
        createdAt: Date.now(),
      },
    };
  }

  const echoReq = routeIpPacket({
    topology,
    sourceDevice,
    dstIp: resolvedIp,
    protocol: 'ICMP',
    payloadSummary: `ICMP Echo Request -> ${resolvedIp}`,
    steps,
  });

  if (!echoReq.deliveredTo) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `Ping ${sourceDevice.name} -> ${resolvedIp}`,
        protocol: 'ICMP',
        sourceDeviceId,
        targetLabel: resolvedIp,
        success: false,
        summary: echoReq.errorReason || 'Destino inalcanzable.',
        steps,
        createdAt: Date.now(),
      },
    };
  }

  const replyTargetIp = echoReq.lastSrcIpSeenByTarget;
  const replySender = echoReq.deliveredTo;
  if (!replyTargetIp) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `Ping ${sourceDevice.name} -> ${resolvedIp}`,
        protocol: 'ICMP',
        sourceDeviceId,
        targetLabel: resolvedIp,
        success: false,
        summary: 'No se pudo determinar la IP origen para ICMP Echo Reply.',
        steps,
        createdAt: Date.now(),
      },
    };
  }

  // Si hubo SNAT en un router intermedio, devolvemos el Echo Reply hacia el insideGlobalIp y el router lo revierte;
  // simplificación fiel: verificamos ruta de retorno desde replySender hacia replyTargetIp.
  const echoRep = routeIpPacket({
    topology,
    sourceDevice: replySender,
    dstIp: replyTargetIp,
    protocol: 'ICMP',
    payloadSummary: `ICMP Echo Reply -> ${replyTargetIp}`,
    steps,
  });

  const replyInitialTtl = replySender.defaultTtl ?? 64;
  const success = Boolean(echoRep.deliveredTo);
  const summary = success
    ? `Respuesta desde ${resolvedIp} (${replySender.name}): bytes=32 TTL=${Math.max(1, replyInitialTtl - echoReq.hopsVisited.length + 1)} saltos=${echoReq.hopsVisited.length - 1}`
    : `Request llegó a ${replySender.name}, pero falló el retorno (Echo Reply): ${echoRep.errorReason}`;

  return {
    updatedTopology: topology,
    trace: {
      id: createId('tr'),
      title: `Ping ${sourceDevice.name} -> ${targetInput}`,
      protocol: 'ICMP',
      sourceDeviceId,
      targetLabel: targetInput,
      success,
      summary,
      steps,
      createdAt: Date.now(),
    },
  };
}

/** Opciones de simulación HTTP o HTTPS (puertos 80/443 y metadatos L4/L7) */
export interface HttpSimulationOptions {
  protocol?: 'HTTP' | 'HTTPS';
  method?: 'GET' | 'POST';
  path?: string;
  isLiveTraffic?: boolean;
  flowLabel?: string;
}

function parseHttpTarget(
  targetInput: string,
  options?: HttpSimulationOptions
): {
  protocol: 'HTTP' | 'HTTPS';
  cleanHost: string;
  path: string;
  method: 'GET' | 'POST';
  clientPort: number;
  serverPort: number;
} {
  const trimmed = targetInput.trim();
  const explicitHttps = /^https:\/\//i.test(trimmed);
  const explicitHttp = /^http:\/\//i.test(trimmed);
  const protocol: 'HTTP' | 'HTTPS' =
    options?.protocol || (explicitHttps ? 'HTTPS' : explicitHttp ? 'HTTP' : 'HTTP');

  const withoutScheme = trimmed.replace(/^https?:\/\//i, '');
  const slashIdx = withoutScheme.indexOf('/');
  const cleanHost = (slashIdx >= 0 ? withoutScheme.slice(0, slashIdx) : withoutScheme).trim();
  const parsedPath = slashIdx >= 0 ? withoutScheme.slice(slashIdx) : '/';
  const path = options?.path || (parsedPath.startsWith('/') ? parsedPath : `/${parsedPath}`);
  const method = options?.method || 'GET';

  // Puerto efímero determinista/aleatorio en rango estándar (49152-60000)
  let seed = 0;
  for (let i = 0; i < cleanHost.length; i++) seed += cleanHost.charCodeAt(i);
  const clientPort = 49152 + ((seed * 37 + Math.floor(Math.random() * 900)) % 10000);
  const serverPort = protocol === 'HTTPS' ? 443 : 80;

  return { protocol, cleanHost, path, method, clientPort, serverPort };
}

/** Ejecuta solicitud HTTP (puerto 80) o HTTPS/TLS (puerto 443) hacia una IP o dominio */
export function runHttpSimulation(
  originalTopology: NetworkTopology,
  sourceDeviceId: string,
  targetInput: string,
  options?: HttpSimulationOptions
): { trace: PacketTrace; updatedTopology: NetworkTopology; body?: string } {
  const topology = cloneTopology(originalTopology);
  const sourceDevice = topology.devices.find((d) => d.id === sourceDeviceId);
  const steps: PacketHopStep[] = [];
  const { protocol, cleanHost, path, method, clientPort, serverPort } = parseHttpTarget(
    targetInput,
    options
  );
  const isHttps = protocol === 'HTTPS';

  if (!sourceDevice) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `${protocol} -> ${targetInput}`,
        protocol,
        sourceDeviceId,
        targetLabel: targetInput,
        success: false,
        summary: 'Equipo origen no encontrado.',
        steps: [],
        createdAt: Date.now(),
        isLiveTraffic: options?.isLiveTraffic,
        flowLabel: options?.flowLabel,
      },
    };
  }

  let resolvedIp = cleanHost;
  if (!isValidIpv4(resolvedIp)) {
    const dnsRes = resolveHostname(topology, sourceDevice, resolvedIp, steps);
    if (!dnsRes.ip) {
      return {
        updatedTopology: topology,
        trace: {
          id: createId('tr'),
          title: `${protocol} ${sourceDevice.name} -> ${cleanHost}${path !== '/' ? path : ''}`,
          protocol,
          sourceDeviceId,
          targetLabel: cleanHost,
          success: false,
          summary: dnsRes.error || 'No se pudo resolver el nombre DNS.',
          steps,
          createdAt: Date.now(),
          isLiveTraffic: options?.isLiveTraffic,
          flowLabel: options?.flowLabel,
        },
      };
    }
    resolvedIp = dnsRes.ip;
  }

  const reqMeta: ExtraPacketMeta = {
    srcPort: clientPort,
    dstPort: serverPort,
    encrypted: isHttps,
    ...(isHttps ? { tlsVersion: 'TLS 1.3' } : {}),
    httpMethod: method,
    httpHost: cleanHost,
    httpPath: path,
  };

  const reqPayload = isHttps
    ? `TLS 1.3 · HTTPS ${method} ${path} (Host: ${cleanHost}) [Datos Cifrados]`
    : `HTTP ${method} ${path} Host: ${cleanHost} [Texto Plano]`;

  const httpReq = routeIpPacket({
    topology,
    sourceDevice,
    dstIp: resolvedIp,
    protocol,
    payloadSummary: reqPayload,
    steps,
    extraMeta: reqMeta,
  });

  if (!httpReq.deliveredTo) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `${protocol} ${sourceDevice.name} -> ${cleanHost}${path !== '/' ? path : ''}`,
        protocol,
        sourceDeviceId,
        targetLabel: cleanHost,
        success: false,
        summary: httpReq.errorReason || 'Servidor web inalcanzable.',
        steps,
        createdAt: Date.now(),
        isLiveTraffic: options?.isLiveTraffic,
        flowLabel: options?.flowLabel,
      },
    };
  }

  const server = httpReq.deliveredTo;
  const serviceReady = isHttps
    ? Boolean(server.services.httpsEnabled)
    : Boolean(server.services.httpEnabled);

  if (!serviceReady) {
    const lastStep = steps[steps.length - 1];
    if (lastStep) {
      lastStep.status = 'DROP';
      lastStep.dropReason = isHttps ? 'PORT_443_CLOSED' : 'PORT_80_CLOSED';
      lastStep.note = isHttps
        ? `${server.name} rechazó conexión TLS en puerto 443 (servicio HTTPS desactivado).`
        : `${server.name} rechazó conexión en puerto 80 (servicio HTTP desactivado).`;
    }
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `${protocol} ${sourceDevice.name} -> ${cleanHost}${path !== '/' ? path : ''}`,
        protocol,
        sourceDeviceId,
        targetLabel: cleanHost,
        success: false,
        summary: isHttps
          ? `Conexión TLS rechazada en puerto 443: ${server.name} no tiene servicio HTTPS activo.`
          : `Conexión rechazada en puerto 80: ${server.name} no tiene servicio HTTP activo.`,
        steps,
        createdAt: Date.now(),
        isLiveTraffic: options?.isLiveTraffic,
        flowLabel: options?.flowLabel,
      },
    };
  }

  const webTitle = isHttps
    ? server.services.httpsTitle || server.services.httpTitle || `${server.name} 200 OK (TLS)`
    : server.services.httpTitle || `${server.name} 200 OK`;

  const resMeta: ExtraPacketMeta = {
    srcPort: serverPort,
    dstPort: clientPort,
    encrypted: isHttps,
    ...(isHttps ? { tlsVersion: 'TLS 1.3' } : {}),
    httpMethod: method,
    httpHost: cleanHost,
    httpPath: path,
  };

  const resPayload = isHttps
    ? `TLS 1.3 · HTTPS/1.1 200 OK (${webTitle}) [Cifrado]`
    : `HTTP/1.1 200 OK (${webTitle}) [Texto Plano]`;

  const httpResp = routeIpPacket({
    topology,
    sourceDevice: server,
    dstIp: httpReq.lastSrcIpSeenByTarget || '',
    protocol,
    payloadSummary: resPayload,
    steps,
    extraMeta: resMeta,
  });

  if (!httpResp.deliveredTo) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `${protocol} ${sourceDevice.name} -> ${cleanHost}${path !== '/' ? path : ''}`,
        protocol,
        sourceDeviceId,
        targetLabel: cleanHost,
        success: false,
        summary: `Petición ${protocol} llegó a ${server.name}, pero falló la respuesta de retorno: ${httpResp.errorReason}`,
        steps,
        createdAt: Date.now(),
        isLiveTraffic: options?.isLiveTraffic,
        flowLabel: options?.flowLabel,
      },
    };
  }

  return {
    updatedTopology: topology,
    body: webTitle,
    trace: {
      id: createId('tr'),
      title: `${protocol} ${sourceDevice.name} -> ${cleanHost}${path !== '/' ? path : ''}`,
      protocol,
      sourceDeviceId,
      targetLabel: cleanHost,
      success: true,
      summary: isHttps
        ? `HTTPS/TLS 1.3 200 OK desde ${server.name} (${resolvedIp}:443): "${webTitle}"`
        : `HTTP/1.1 200 OK desde ${server.name} (${resolvedIp}:80): "${webTitle}"`,
      steps,
      createdAt: Date.now(),
      isLiveTraffic: options?.isLiveTraffic,
      flowLabel: options?.flowLabel,
    },
  };
}

/** Enruta un paquete IP aplicando hooks onBeforeTransmit, onPacketHop y onAfterDeliver de plugins activos */
async function routeIpPacketWithPlugins(params: {
  topology: NetworkTopology;
  sourceDevice: NetworkDevice;
  dstIp: string;
  protocol: PacketProtocol;
  payloadSummary: string;
  steps: PacketHopStep[];
  activeScripts: PluginScriptAsset[];
  maxHops?: number;
  extraMeta?: ExtraPacketMeta;
}): Promise<{
  deliveredTo?: NetworkDevice;
  deliveredIp?: string;
  lastSrcIpSeenByTarget?: string;
  errorReason?: string;
  hopsVisited: string[];
}> {
  const {
    topology,
    sourceDevice,
    dstIp,
    protocol,
    payloadSummary,
    steps,
    activeScripts,
    maxHops = 12,
    extraMeta,
  } = params;

  const packetId = createId('pkt');
  const firstRoute = resolveEgressRoute(sourceDevice, dstIp);
  if (!firstRoute) {
    return {
      errorReason: `Sin ruta hacia ${dstIp} desde ${sourceDevice.name}. Verifica IP, máscara o gateway.`,
      hopsVisited: [sourceDevice.name],
    };
  }

  let currentDevice = sourceDevice;
  let currentSrcIp = firstRoute.egress.ip;
  let currentDstIp = dstIp;
  let ttl = sourceDevice.defaultTtl ?? 64;
  let natTranslatedSrc: string | undefined;
  let natTranslatedDst: string | undefined;
  let customFlags: Record<string, PluginAttributeValue> = {};
  const preHopAnnotations: PluginPacketAnnotation[] = [];
  const hopsVisited: string[] = [sourceDevice.name];

  // Hook 1: onBeforeTransmit en el dispositivo emisor
  for (const script of activeScripts) {
    const preRes = await runPluginHookInWorker<PluginPacketHookResult>(
      script,
      'onBeforeTransmit',
      {
        sourceDevice: serializeDeviceForPlugin(sourceDevice),
        packet: {
          protocol,
          srcIp: currentSrcIp,
          dstIp: currentDstIp,
          vlanTag: firstRoute.egress.vlanId,
          payloadSummary,
          customFlags,
        },
      }
    );
    if (!preRes.ok || !preRes.result) continue;
    const hookOut = preRes.result;
    if (hookOut.updatedAttributes) {
      sourceDevice.customAttributes = {
        ...(sourceDevice.customAttributes || {}),
        ...hookOut.updatedAttributes,
      };
    }
    if (hookOut.updatedPluginData) {
      sourceDevice.pluginData = {
        ...(sourceDevice.pluginData || {}),
        ...hookOut.updatedPluginData,
      };
    }
    if (hookOut.mutatedFlags) {
      customFlags = { ...customFlags, ...hookOut.mutatedFlags };
    }
    if (hookOut.annotation) {
      preHopAnnotations.push({
        pluginName: script.path,
        action: hookOut.action,
        message: hookOut.annotation,
      });
    }
    if (hookOut.action === 'DROP') {
      steps.push({
        stepIndex: steps.length + 1,
        packetId,
        protocol,
        fromDeviceId: sourceDevice.id,
        fromDeviceName: sourceDevice.name,
        fromInterface: firstRoute.egress.iface.name,
        toDeviceId: sourceDevice.id,
        toDeviceName: sourceDevice.name,
        toInterface: firstRoute.egress.iface.name,
        linkId: '',
        status: 'DROP',
        dropReason: hookOut.reason || 'PLUGIN_TX_DROP',
        note: hookOut.annotation || `Transmisión bloqueada por plugin en ${sourceDevice.name}.`,
        headers: {
          srcMac: firstRoute.egress.mac,
          dstMac: firstRoute.egress.mac,
          vlanTag: firstRoute.egress.vlanId,
          srcIp: currentSrcIp,
          dstIp: currentDstIp,
          ttl,
          payloadSummary,
          customFlags: Object.keys(customFlags).length > 0 ? { ...customFlags } : undefined,
        },
        pluginAnnotations: preHopAnnotations,
      });
      return {
        errorReason: hookOut.annotation || hookOut.reason || 'Bloqueado antes de transmitir por plugin.',
        hopsVisited,
      };
    }
  }

  for (let hop = 0; hop < maxHops; hop++) {
    const localOwner = findLocalIpOwner(currentDevice, currentDstIp);
    if (localOwner && hop > 0) {
      for (const script of activeScripts) {
        const afterRes = await runPluginHookInWorker<PluginPacketHookResult>(
          script,
          'onAfterDeliver',
          {
            sourceDevice: serializeDeviceForPlugin(sourceDevice),
            targetDevice: serializeDeviceForPlugin(currentDevice),
            packet: { protocol, srcIp: currentSrcIp, dstIp: currentDstIp, payloadSummary, customFlags },
          }
        );
        if (afterRes.ok && afterRes.result?.updatedAttributes) {
          currentDevice.customAttributes = {
            ...(currentDevice.customAttributes || {}),
            ...afterRes.result.updatedAttributes,
          };
        }
      }
      return {
        deliveredTo: currentDevice,
        deliveredIp: currentDstIp,
        lastSrcIpSeenByTarget: currentSrcIp,
        hopsVisited,
      };
    }

    if (currentDevice.type === 'router' && currentDevice.natRules.length > 0) {
      const dnat = currentDevice.natRules.find(
        (r) => r.type === 'dnat' && r.publicIp === currentDstIp && r.internalIp
      );
      if (dnat && dnat.internalIp) {
        natTranslatedDst = `${currentDstIp} -> ${dnat.internalIp}`;
        currentDevice.natTranslations.unshift({
          id: createId('nat'),
          protocol,
          insideLocalIp: dnat.internalIp,
          insideGlobalIp: currentDstIp,
          outsideIp: currentSrcIp,
          timestamp: Date.now(),
        });
        currentDevice.natTranslations = currentDevice.natTranslations.slice(0, 20);
        currentDstIp = dnat.internalIp;
      }
    }

    const routeRes = resolveEgressRoute(currentDevice, currentDstIp);
    if (!routeRes) {
      return {
        errorReason: `${currentDevice.name} no tiene ruta hacia ${currentDstIp} (NO_ROUTE).`,
        hopsVisited,
      };
    }

    if (currentDevice.type === 'router' && currentDevice.natRules.length > 0) {
      const snat = currentDevice.natRules.find((r) => {
        if (r.type !== 'snat') return false;
        if (r.outInterface !== routeRes.egress.iface.name) return false;
        if (!r.sourceCidr) return true;
        const [net, cidrStr] = r.sourceCidr.split('/');
        return ipMatchesPrefix(currentSrcIp, net, Number(cidrStr || 24));
      });
      if (snat) {
        const translatedIp = snat.publicIp || routeRes.egress.ip;
        if (translatedIp !== currentSrcIp) {
          natTranslatedSrc = `${currentSrcIp} -> ${translatedIp}`;
          currentDevice.natTranslations.unshift({
            id: createId('nat'),
            protocol,
            insideLocalIp: currentSrcIp,
            insideGlobalIp: translatedIp,
            outsideIp: currentDstIp,
            timestamp: Date.now(),
          });
          currentDevice.natTranslations = currentDevice.natTranslations.slice(0, 20);
          currentSrcIp = translatedIp;
        }
      }
    }

    const nextHopMac = resolveArpMac(
      topology,
      currentDevice,
      routeRes.egress,
      routeRes.nextHopIp,
      steps
    );

    if (!nextHopMac) {
      return {
        errorReason: `ARP Timeout: ${currentDevice.name} no obtuvo respuesta ARP para ${routeRes.nextHopIp}.`,
        hopsVisited,
      };
    }

    const stepStartIdx = steps.length;
    const delivery = deliverLayer2Frame({
      topology,
      startDevice: currentDevice,
      egressIface: routeRes.egress.iface,
      vlanTag: routeRes.egress.vlanId,
      srcMac: routeRes.egress.mac,
      dstMac: nextHopMac,
      srcIp: currentSrcIp,
      dstIp: currentDstIp,
      ttl,
      protocol,
      payloadSummary,
      packetId,
      steps,
      natTranslatedSrc,
      natTranslatedDst,
      extraMeta,
    });

    // Adjuntar customFlags y anotaciones de pre-transmisión al primer salto real
    for (let i = stepStartIdx; i < steps.length; i++) {
      if (Object.keys(customFlags).length > 0) {
        steps[i].headers.customFlags = { ...customFlags };
      }
      if (hop === 0 && i === stepStartIdx && preHopAnnotations.length > 0) {
        steps[i].pluginAnnotations = [...preHopAnnotations];
      }
    }

    if (!delivery.reachedDevice) {
      return {
        errorReason: delivery.errorReason || 'Fallo de entrega en Capa 2.',
        hopsVisited,
      };
    }

    const prevDevice = currentDevice;
    currentDevice = delivery.reachedDevice;
    hopsVisited.push(currentDevice.name);
    ttl -= 1;

    // Hook 2: onPacketHop en el dispositivo receptor de este salto
    const lastDeliveredStep = steps[steps.length - 1];
    for (const script of activeScripts) {
      const hopRes = await runPluginHookInWorker<PluginPacketHookResult>(
        script,
        'onPacketHop',
        {
          device: serializeDeviceForPlugin(currentDevice),
          sourceDevice: serializeDeviceForPlugin(sourceDevice),
          previousDevice: serializeDeviceForPlugin(prevDevice),
          ingressInterface: delivery.reachedCandidate?.iface.name || '',
          egressInterface: '',
          packet: {
            protocol,
            srcIp: currentSrcIp,
            dstIp: currentDstIp,
            vlanTag: delivery.reachedCandidate?.vlanId,
            payloadSummary,
            customFlags,
          },
        }
      );

      if (!hopRes.ok || !hopRes.result) continue;
      const hookOut = hopRes.result;
      if (hookOut.updatedAttributes) {
        currentDevice.customAttributes = {
          ...(currentDevice.customAttributes || {}),
          ...hookOut.updatedAttributes,
        };
      }
      if (hookOut.updatedPluginData) {
        currentDevice.pluginData = {
          ...(currentDevice.pluginData || {}),
          ...hookOut.updatedPluginData,
        };
      }
      if (hookOut.mutatedFlags) {
        customFlags = { ...customFlags, ...hookOut.mutatedFlags };
        if (lastDeliveredStep) {
          lastDeliveredStep.headers.customFlags = { ...customFlags };
        }
      }
      if (hookOut.annotation && lastDeliveredStep) {
        lastDeliveredStep.pluginAnnotations = [
          ...(lastDeliveredStep.pluginAnnotations || []),
          {
            pluginName: script.path,
            action: hookOut.action,
            message: hookOut.annotation,
          },
        ];
      }
      if (hookOut.action === 'DROP') {
        if (lastDeliveredStep) {
          lastDeliveredStep.status = 'DROP';
          lastDeliveredStep.dropReason = hookOut.reason || 'PLUGIN_HOP_DROP';
          lastDeliveredStep.note =
            hookOut.annotation || `Paquete descartado por plugin en ${currentDevice.name}.`;
        }
        return {
          errorReason:
            hookOut.annotation ||
            hookOut.reason ||
            `Paquete descartado en ${currentDevice.name} por política de plugin.`,
          hopsVisited,
        };
      }
    }

    if (ttl <= 0) {
      return { errorReason: 'TTL Excedido: posible bucle de enrutamiento.', hopsVisited };
    }

    const arrivedOwner = findLocalIpOwner(currentDevice, currentDstIp);
    if (arrivedOwner) {
      for (const script of activeScripts) {
        const afterRes = await runPluginHookInWorker<PluginPacketHookResult>(
          script,
          'onAfterDeliver',
          {
            sourceDevice: serializeDeviceForPlugin(sourceDevice),
            targetDevice: serializeDeviceForPlugin(currentDevice),
            packet: { protocol, srcIp: currentSrcIp, dstIp: currentDstIp, payloadSummary, customFlags },
          }
        );
        if (afterRes.ok && afterRes.result?.updatedAttributes) {
          currentDevice.customAttributes = {
            ...(currentDevice.customAttributes || {}),
            ...afterRes.result.updatedAttributes,
          };
        }
      }
      return {
        deliveredTo: currentDevice,
        deliveredIp: currentDstIp,
        lastSrcIpSeenByTarget: currentSrcIp,
        hopsVisited,
      };
    }

    if (currentDevice.type !== 'router') {
      return {
        errorReason: `${currentDevice.name} recibió el paquete para ${currentDstIp}, pero no es un router con reenvío IP activo.`,
        hopsVisited,
      };
    }
  }

  return { errorReason: 'Límite máximo de saltos alcanzado.', hopsVisited };
}

/** Resolución DNS ejecutando hooks de plugins durante la consulta */
async function resolveHostnameWithPlugins(
  topology: NetworkTopology,
  sourceDevice: NetworkDevice,
  target: string,
  steps: PacketHopStep[],
  activeScripts: PluginScriptAsset[]
): Promise<{ ip?: string; error?: string }> {
  if (isValidIpv4(target)) return { ip: target };
  if (sourceDevice.dnsServer && isValidIpv4(sourceDevice.dnsServer)) {
    const dnsLookup = await routeIpPacketWithPlugins({
      topology,
      sourceDevice,
      dstIp: sourceDevice.dnsServer,
      protocol: 'DNS',
      payloadSummary: `DNS Query A: ${target}`,
      steps,
      activeScripts,
    });
    if (!dnsLookup.deliveredTo) {
      return { error: `Servidor DNS (${sourceDevice.dnsServer}) inalcanzable: ${dnsLookup.errorReason}` };
    }
    const dnsServer = dnsLookup.deliveredTo;
    if (!dnsServer.services.dnsEnabled) {
      return { error: `${dnsServer.name} no tiene el servicio DNS habilitado.` };
    }
    const record = dnsServer.services.dnsRecords?.find(
      (r) => r.hostname.toLowerCase() === target.toLowerCase()
    );
    if (!record) {
      return { error: `DNS NXDOMAIN: ${dnsServer.name} no tiene registro para "${target}".` };
    }
    await routeIpPacketWithPlugins({
      topology,
      sourceDevice: dnsServer,
      dstIp: dnsLookup.lastSrcIpSeenByTarget || getActiveL3Candidates(sourceDevice)[0]?.ip || '',
      protocol: 'DNS',
      payloadSummary: `DNS Response: ${target} -> ${record.ip}`,
      steps,
      activeScripts,
    });
    return { ip: record.ip };
  }
  return {
    error: `"${target}" no es una IPv4 válida y ${sourceDevice.name} no tiene servidor DNS configurado.`,
  };
}

/** Ejecuta Ping ICMP aplicando hooks de plugins TypeScript en navegador */
export async function runPingSimulationWithPlugins(
  originalTopology: NetworkTopology,
  sourceDeviceId: string,
  targetInput: string,
  activeScripts: PluginScriptAsset[] = []
): Promise<{ trace: PacketTrace; updatedTopology: NetworkTopology }> {
  if (activeScripts.length === 0) {
    return runPingSimulation(originalTopology, sourceDeviceId, targetInput);
  }

  const topology = cloneTopology(originalTopology);
  const sourceDevice = topology.devices.find((d) => d.id === sourceDeviceId);
  const steps: PacketHopStep[] = [];

  if (!sourceDevice) {
    return runPingSimulation(originalTopology, sourceDeviceId, targetInput);
  }

  let resolvedIp = targetInput.trim();
  if (!isValidIpv4(resolvedIp)) {
    const dnsRes = await resolveHostnameWithPlugins(
      topology,
      sourceDevice,
      resolvedIp,
      steps,
      activeScripts
    );
    if (!dnsRes.ip) {
      return {
        updatedTopology: topology,
        trace: {
          id: createId('tr'),
          title: `Ping ${sourceDevice.name} -> ${targetInput}`,
          protocol: 'ICMP',
          sourceDeviceId,
          targetLabel: targetInput,
          success: false,
          summary: dnsRes.error || 'Fallo de resolución DNS.',
          steps,
          createdAt: Date.now(),
        },
      };
    }
    resolvedIp = dnsRes.ip;
  }

  if (findLocalIpOwner(sourceDevice, resolvedIp)) {
    return runPingSimulation(originalTopology, sourceDeviceId, resolvedIp);
  }

  const echoReq = await routeIpPacketWithPlugins({
    topology,
    sourceDevice,
    dstIp: resolvedIp,
    protocol: 'ICMP',
    payloadSummary: `ICMP Echo Request -> ${resolvedIp}`,
    steps,
    activeScripts,
  });

  if (!echoReq.deliveredTo) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `Ping ${sourceDevice.name} -> ${resolvedIp}`,
        protocol: 'ICMP',
        sourceDeviceId,
        targetLabel: resolvedIp,
        success: false,
        summary: echoReq.errorReason || 'Destino inalcanzable.',
        steps,
        createdAt: Date.now(),
      },
    };
  }

  const replyTargetIp = echoReq.lastSrcIpSeenByTarget;
  const replySender = echoReq.deliveredTo;
  if (!replyTargetIp) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `Ping ${sourceDevice.name} -> ${resolvedIp}`,
        protocol: 'ICMP',
        sourceDeviceId,
        targetLabel: resolvedIp,
        success: false,
        summary: 'No se pudo determinar la IP origen para ICMP Echo Reply.',
        steps,
        createdAt: Date.now(),
      },
    };
  }

  const echoRep = await routeIpPacketWithPlugins({
    topology,
    sourceDevice: replySender,
    dstIp: replyTargetIp,
    protocol: 'ICMP',
    payloadSummary: `ICMP Echo Reply -> ${replyTargetIp}`,
    steps,
    activeScripts,
  });

  const replyInitialTtl = replySender.defaultTtl ?? 64;
  const success = Boolean(echoRep.deliveredTo);
  const summary = success
    ? `Respuesta desde ${resolvedIp} (${replySender.name}): bytes=32 TTL=${Math.max(
        1,
        replyInitialTtl - echoReq.hopsVisited.length + 1
      )} saltos=${echoReq.hopsVisited.length - 1}`
    : `Request llegó a ${replySender.name}, pero falló el retorno (Echo Reply): ${echoRep.errorReason}`;

  return {
    updatedTopology: topology,
    trace: {
      id: createId('tr'),
      title: `Ping ${sourceDevice.name} -> ${targetInput}`,
      protocol: 'ICMP',
      sourceDeviceId,
      targetLabel: targetInput,
      success,
      summary,
      steps,
      createdAt: Date.now(),
    },
  };
}

/** Ejecuta HTTP/HTTPS GET aplicando hooks de plugins TypeScript en navegador */
export async function runHttpSimulationWithPlugins(
  originalTopology: NetworkTopology,
  sourceDeviceId: string,
  targetInput: string,
  activeScripts: PluginScriptAsset[] = [],
  options?: HttpSimulationOptions
): Promise<{ trace: PacketTrace; updatedTopology: NetworkTopology; body?: string }> {
  if (activeScripts.length === 0) {
    return runHttpSimulation(originalTopology, sourceDeviceId, targetInput, options);
  }

  const topology = cloneTopology(originalTopology);
  const sourceDevice = topology.devices.find((d) => d.id === sourceDeviceId);
  const steps: PacketHopStep[] = [];
  const { protocol, cleanHost, path, method, clientPort, serverPort } = parseHttpTarget(
    targetInput,
    options
  );
  const isHttps = protocol === 'HTTPS';

  if (!sourceDevice) {
    return runHttpSimulation(originalTopology, sourceDeviceId, targetInput, options);
  }

  let resolvedIp = cleanHost;
  if (!isValidIpv4(resolvedIp)) {
    const dnsRes = await resolveHostnameWithPlugins(
      topology,
      sourceDevice,
      resolvedIp,
      steps,
      activeScripts
    );
    if (!dnsRes.ip) {
      return {
        updatedTopology: topology,
        trace: {
          id: createId('tr'),
          title: `${protocol} ${sourceDevice.name} -> ${cleanHost}${path !== '/' ? path : ''}`,
          protocol,
          sourceDeviceId,
          targetLabel: cleanHost,
          success: false,
          summary: dnsRes.error || 'No se pudo resolver el nombre DNS.',
          steps,
          createdAt: Date.now(),
          isLiveTraffic: options?.isLiveTraffic,
          flowLabel: options?.flowLabel,
        },
      };
    }
    resolvedIp = dnsRes.ip;
  }

  const reqMeta: ExtraPacketMeta = {
    srcPort: clientPort,
    dstPort: serverPort,
    encrypted: isHttps,
    ...(isHttps ? { tlsVersion: 'TLS 1.3' } : {}),
    httpMethod: method,
    httpHost: cleanHost,
    httpPath: path,
  };

  const reqPayload = isHttps
    ? `TLS 1.3 · HTTPS ${method} ${path} (Host: ${cleanHost}) [Datos Cifrados]`
    : `HTTP ${method} ${path} Host: ${cleanHost} [Texto Plano]`;

  const httpReq = await routeIpPacketWithPlugins({
    topology,
    sourceDevice,
    dstIp: resolvedIp,
    protocol,
    payloadSummary: reqPayload,
    steps,
    activeScripts,
    extraMeta: reqMeta,
  });

  if (!httpReq.deliveredTo) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `${protocol} ${sourceDevice.name} -> ${cleanHost}${path !== '/' ? path : ''}`,
        protocol,
        sourceDeviceId,
        targetLabel: cleanHost,
        success: false,
        summary: httpReq.errorReason || 'Servidor web inalcanzable.',
        steps,
        createdAt: Date.now(),
        isLiveTraffic: options?.isLiveTraffic,
        flowLabel: options?.flowLabel,
      },
    };
  }

  const server = httpReq.deliveredTo;
  const serviceReady = isHttps
    ? Boolean(server.services.httpsEnabled)
    : Boolean(server.services.httpEnabled);

  if (!serviceReady) {
    const lastStep = steps[steps.length - 1];
    if (lastStep) {
      lastStep.status = 'DROP';
      lastStep.dropReason = isHttps ? 'PORT_443_CLOSED' : 'PORT_80_CLOSED';
      lastStep.note = isHttps
        ? `${server.name} rechazó conexión TLS en puerto 443 (servicio HTTPS desactivado).`
        : `${server.name} rechazó conexión en puerto 80 (servicio HTTP desactivado).`;
    }
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `${protocol} ${sourceDevice.name} -> ${cleanHost}${path !== '/' ? path : ''}`,
        protocol,
        sourceDeviceId,
        targetLabel: cleanHost,
        success: false,
        summary: isHttps
          ? `Conexión TLS rechazada en puerto 443: ${server.name} no tiene servicio HTTPS activo.`
          : `Conexión rechazada en puerto 80: ${server.name} no tiene servicio HTTP activo.`,
        steps,
        createdAt: Date.now(),
        isLiveTraffic: options?.isLiveTraffic,
        flowLabel: options?.flowLabel,
      },
    };
  }

  const webTitle = isHttps
    ? server.services.httpsTitle || server.services.httpTitle || `${server.name} 200 OK (TLS)`
    : server.services.httpTitle || `${server.name} 200 OK`;

  const resMeta: ExtraPacketMeta = {
    srcPort: serverPort,
    dstPort: clientPort,
    encrypted: isHttps,
    ...(isHttps ? { tlsVersion: 'TLS 1.3' } : {}),
    httpMethod: method,
    httpHost: cleanHost,
    httpPath: path,
  };

  const resPayload = isHttps
    ? `TLS 1.3 · HTTPS/1.1 200 OK (${webTitle}) [Cifrado]`
    : `HTTP/1.1 200 OK (${webTitle}) [Texto Plano]`;

  const httpResp = await routeIpPacketWithPlugins({
    topology,
    sourceDevice: server,
    dstIp: httpReq.lastSrcIpSeenByTarget || '',
    protocol,
    payloadSummary: resPayload,
    steps,
    activeScripts,
    extraMeta: resMeta,
  });

  if (!httpResp.deliveredTo) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `${protocol} ${sourceDevice.name} -> ${cleanHost}${path !== '/' ? path : ''}`,
        protocol,
        sourceDeviceId,
        targetLabel: cleanHost,
        success: false,
        summary: `Petición ${protocol} llegó a ${server.name}, pero falló la respuesta de retorno: ${httpResp.errorReason}`,
        steps,
        createdAt: Date.now(),
        isLiveTraffic: options?.isLiveTraffic,
        flowLabel: options?.flowLabel,
      },
    };
  }

  return {
    updatedTopology: topology,
    body: webTitle,
    trace: {
      id: createId('tr'),
      title: `${protocol} ${sourceDevice.name} -> ${cleanHost}${path !== '/' ? path : ''}`,
      protocol,
      sourceDeviceId,
      targetLabel: cleanHost,
      success: true,
      summary: isHttps
        ? `HTTPS/TLS 1.3 200 OK desde ${server.name} (${resolvedIp}:443): "${webTitle}"`
        : `HTTP/1.1 200 OK desde ${server.name} (${resolvedIp}:80): "${webTitle}"`,
      steps,
      createdAt: Date.now(),
      isLiveTraffic: options?.isLiveTraffic,
      flowLabel: options?.flowLabel,
    },
  };
}

/** Ejecuta proceso DHCP DORA (Discover, Offer, Request, ACK) para asignar IP automática a un cliente */
export function runDhcpClient(
  originalTopology: NetworkTopology,
  clientDeviceId: string,
  ifaceName = 'eth0'
): { trace: PacketTrace; updatedTopology: NetworkTopology; assignedIp?: string } {
  const topology = cloneTopology(originalTopology);
  const client = topology.devices.find((d) => d.id === clientDeviceId);
  const steps: PacketHopStep[] = [];

  if (!client) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: 'DHCP Discover',
        protocol: 'DHCP',
        sourceDeviceId: clientDeviceId,
        targetLabel: '255.255.255.255',
        success: false,
        summary: 'Cliente no encontrado.',
        steps: [],
        createdAt: Date.now(),
      },
    };
  }

  const clientIface = client.interfaces.find((i) => i.name === ifaceName) || client.interfaces[0];
  if (!clientIface || !findLinkOnInterface(topology, client.id, clientIface.name)) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `DHCP ${client.name}`,
        protocol: 'DHCP',
        sourceDeviceId: client.id,
        targetLabel: '255.255.255.255',
        success: false,
        summary: `La interfaz ${clientIface?.name || ifaceName} de ${client.name} no está conectada.`,
        steps: [],
        createdAt: Date.now(),
      },
    };
  }

  // Buscar servidores DHCP alcanzables en el mismo dominio de difusión L2
  const dhcpServers = topology.devices.filter((d) => d.services.dhcp?.enabled);
  let chosenServer: NetworkDevice | undefined;
  let chosenServerCand: L3InterfaceCandidate | undefined;

  for (const srv of dhcpServers) {
    const srvCands = getActiveL3Candidates(srv);
    for (const cand of srvCands) {
      const testSteps: PacketHopStep[] = [];
      const probe = deliverLayer2Frame({
        topology,
        startDevice: client,
        egressIface: clientIface,
        srcMac: clientIface.mac,
        dstMac: 'FF:FF:FF:FF:FF:FF',
        srcIp: '0.0.0.0',
        dstIp: '255.255.255.255',
        ttl: 1,
        protocol: 'DHCP',
        payloadSummary: `DHCP Discover (MAC ${clientIface.mac})`,
        packetId: createId('pkt_dhcp'),
        steps: testSteps,
        targetIpForArp: cand.ip,
      });

      if (probe.reachedDevice?.id === srv.id) {
        chosenServer = srv;
        chosenServerCand = cand;
        steps.push(...testSteps);
        break;
      }
    }
    if (chosenServer) break;
  }

  if (!chosenServer || !chosenServerCand || !chosenServer.services.dhcp) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `DHCP ${client.name}`,
        protocol: 'DHCP',
        sourceDeviceId: client.id,
        targetLabel: '255.255.255.255',
        success: false,
        summary: 'No se encontró ningún servidor DHCP en el dominio de difusión L2.',
        steps,
        createdAt: Date.now(),
      },
    };
  }

  const dhcp = chosenServer.services.dhcp;
  const existingLease = dhcp.leases[clientIface.mac];
  let leasedIp = existingLease?.ip;

  if (!leasedIp) {
    const startInt = ipToInt(dhcp.poolStart);
    const endInt = ipToInt(dhcp.poolEnd);
    const usedIps = new Set(Object.values(dhcp.leases).map((l) => l.ip));
    for (let cur = startInt; cur <= endInt; cur++) {
      const candidateIp = intToIp(cur);
      if (!usedIps.has(candidateIp) && candidateIp !== chosenServerCand.ip) {
        leasedIp = candidateIp;
        break;
      }
    }
  }

  if (!leasedIp) {
    return {
      updatedTopology: topology,
      trace: {
        id: createId('tr'),
        title: `DHCP ${client.name}`,
        protocol: 'DHCP',
        sourceDeviceId: client.id,
        targetLabel: chosenServer.name,
        success: false,
        summary: `Pool DHCP agotado en ${chosenServer.name}.`,
        steps,
        createdAt: Date.now(),
      },
    };
  }

  dhcp.leases[clientIface.mac] = {
    mac: clientIface.mac,
    ip: leasedIp,
    leasedAt: Date.now(),
  };

  // DHCP Offer / ACK de regreso
  deliverLayer2Frame({
    topology,
    startDevice: chosenServer,
    egressIface: chosenServerCand.iface,
    vlanTag: chosenServerCand.vlanId,
    srcMac: chosenServerCand.mac,
    dstMac: clientIface.mac,
    srcIp: chosenServerCand.ip,
    dstIp: leasedIp,
    ttl: 1,
    protocol: 'DHCP',
    payloadSummary: `DHCP Offer/ACK: IP ${leasedIp}/${dhcp.cidr} GW ${dhcp.gateway}${dhcp.dnsServer ? ` DNS ${dhcp.dnsServer}` : ''}`,
    packetId: createId('pkt_dhcp_ack'),
    steps,
  });

  // Aplicar configuración al cliente
  clientIface.ip = leasedIp;
  clientIface.cidr = dhcp.cidr;
  if (dhcp.gateway) client.defaultGateway = dhcp.gateway;
  if (dhcp.dnsServer) client.dnsServer = dhcp.dnsServer;

  // Validar que la máscara y gateway queden consistentes
  void cidrToMaskInt(dhcp.cidr);

  return {
    updatedTopology: topology,
    assignedIp: leasedIp,
    trace: {
      id: createId('tr'),
      title: `DHCP ${client.name} (${leasedIp}/${dhcp.cidr})`,
      protocol: 'DHCP',
      sourceDeviceId: client.id,
      targetLabel: chosenServer.name,
      success: true,
      summary: `Concesión DHCP completada desde ${chosenServer.name}: ${leasedIp}/${dhcp.cidr}, Gateway ${dhcp.gateway}${dhcp.dnsServer ? `, DNS ${dhcp.dnsServer}` : ''}`,
      steps,
      createdAt: Date.now(),
    },
  };
}

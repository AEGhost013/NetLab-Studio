/**
 * @file architectChallenges.ts
 * @description Proyectos realistas para el modo Arquitectura Real.
 * Cada escenario define un plano físico con salas, racks MDF/IDF, muros cortafuegos/estructurales
 * con ductos autorizados, escala métrica real y tarifas por metro de Cat6/Fibra e instalación.
 */

import {
  ArchitectChallengeDefinition,
  FloorplanSpec,
  NetworkTopology,
} from '../types/network';
import { createDevice } from '../engine/deviceFactory';
import { DEFAULT_PHYSICAL_PRICING } from '../engine/physicalArchitecture';

const FLOORPLAN_01_OFICINA: FloorplanSpec = {
  width: 820,
  height: 480,
  metersPerPixel: 0.15,
  pricing: { ...DEFAULT_PHYSICAL_PRICING },
  rooms: [
    {
      id: 'room-mdf-1',
      name: 'Cuarto MDF',
      roomType: 'mdf',
      x: 30,
      y: 30,
      width: 225,
      height: 195,
    },
    {
      id: 'room-srv-1',
      name: 'Sala de Servidores',
      roomType: 'server_room',
      x: 30,
      y: 245,
      width: 225,
      height: 205,
    },
    {
      id: 'room-hall-1',
      name: 'Pasillo Técnico',
      roomType: 'hallway',
      x: 255,
      y: 30,
      width: 105,
      height: 420,
    },
    {
      id: 'room-ops-1',
      name: 'Oficina Operaciones',
      roomType: 'office',
      x: 360,
      y: 30,
      width: 430,
      height: 205,
    },
    {
      id: 'room-meet-1',
      name: 'Sala Reuniones & Wi-Fi',
      roomType: 'office',
      x: 360,
      y: 245,
      width: 430,
      height: 205,
    },
  ],
  racks: [
    {
      id: 'rack-mdf-1',
      name: 'RACK-MDF-01',
      rackType: 'MDF',
      x: 52,
      y: 55,
      width: 175,
      height: 135,
      installCost: 0,
      included: true,
    },
  ],
  walls: [
    {
      id: 'wall-mdf-firewall',
      name: 'Muro Cortafuegos MDF',
      x1: 255,
      y1: 30,
      x2: 255,
      y2: 450,
      strictBlock: true,
      drillingPenaltyCost: 0,
      conduitOpenings: [
        { id: 'cond-1a', startRatio: 0.16, endRatio: 0.30, label: 'Ducto Norte' },
        { id: 'cond-1b', startRatio: 0.72, endRatio: 0.86, label: 'Ducto Sur' },
      ],
    },
    {
      id: 'wall-office-split',
      name: 'Muro Divisorio Oficinas',
      x1: 360,
      y1: 240,
      x2: 790,
      y2: 240,
      strictBlock: false,
      drillingPenaltyCost: 140,
      conduitOpenings: [
        { id: 'cond-1c', startRatio: 0.12, endRatio: 0.28, label: 'Bandeja Techo' },
      ],
    },
  ],
};

function buildArch01Topology(): NetworkTopology {
  const swMdf = createDevice('switch', 74, 88, [], 'SW-MDF');
  const srvErp = createDevice('server', 74, 312, [swMdf], 'SRV-ERP');
  const pcOps = createDevice('pc', 590, 82, [swMdf, srvErp], 'PC-Ops');
  const apReuniones = createDevice('pc', 590, 315, [swMdf, srvErp, pcOps], 'AP-Reuniones');

  apReuniones.physicalRole = 'ap';

  // Equipos fijos de planta anclados al edificio (no se pueden mover para ahorrar cableado)
  srvErp.locked = true;
  srvErp.positionLocked = true;
  pcOps.locked = true;
  pcOps.positionLocked = true;
  apReuniones.locked = true;
  apReuniones.positionLocked = true;

  srvErp.interfaces[0].ip = '192.168.10.50';
  srvErp.interfaces[0].cidr = 24;
  srvErp.services.httpEnabled = true;
  srvErp.services.httpTitle = 'ERP Corporativo Interno';

  pcOps.interfaces[0].ip = '192.168.10.15';
  pcOps.interfaces[0].cidr = 24;

  apReuniones.interfaces[0].ip = '192.168.20.15';
  apReuniones.interfaces[0].cidr = 24;

  return {
    devices: [swMdf, srvErp, pcOps, apReuniones],
    links: [],
    floorplan: FLOORPLAN_01_OFICINA,
  };
}

const FLOORPLAN_02_CAMPUS: FloorplanSpec = {
  width: 820,
  height: 480,
  metersPerPixel: 0.35,
  pricing: { ...DEFAULT_PHYSICAL_PRICING },
  rooms: [
    {
      id: 'room-nave-a',
      name: 'Nave A · Administración',
      roomType: 'office',
      x: 25,
      y: 35,
      width: 250,
      height: 410,
    },
    {
      id: 'room-patio',
      name: 'Patio Exterior / Trinchera',
      roomType: 'yard',
      x: 275,
      y: 35,
      width: 265,
      height: 410,
    },
    {
      id: 'room-nave-b',
      name: 'Nave B · Logística',
      roomType: 'warehouse',
      x: 540,
      y: 35,
      width: 255,
      height: 410,
    },
  ],
  racks: [
    {
      id: 'rack-mdf-a',
      name: 'RACK-MDF-A',
      rackType: 'MDF',
      x: 138,
      y: 60,
      width: 130,
      height: 125,
      installCost: 0,
      included: true,
    },
    {
      id: 'rack-idf-b',
      name: 'RACK-IDF-B',
      rackType: 'IDF',
      x: 550,
      y: 60,
      width: 135,
      height: 125,
      installCost: 260,
      included: false,
    },
  ],
  walls: [
    {
      id: 'wall-nave-a-ext',
      name: 'Muro Exterior Nave A',
      x1: 275,
      y1: 35,
      x2: 275,
      y2: 445,
      strictBlock: true,
      drillingPenaltyCost: 0,
      conduitOpenings: [
        { id: 'cond-2a', startRatio: 0.14, endRatio: 0.28, label: 'Trinchera Oeste' },
      ],
    },
    {
      id: 'wall-nave-b-ext',
      name: 'Muro Exterior Nave B',
      x1: 540,
      y1: 35,
      x2: 540,
      y2: 445,
      strictBlock: true,
      drillingPenaltyCost: 0,
      conduitOpenings: [
        { id: 'cond-2b', startRatio: 0.14, endRatio: 0.28, label: 'Trinchera Este' },
      ],
    },
  ],
};

function buildArch02Topology(): NetworkTopology {
  const swMdf = createDevice('switch', 137, 84, [], 'SW-MDF-A');
  const srvCentral = createDevice('server', 35, 290, [swMdf], 'SRV-Central');
  const pc1 = createDevice('pc', 645, 210, [swMdf, srvCentral], 'PC-Almacen-1');
  const pc2 = createDevice('pc', 645, 315, [swMdf, srvCentral, pc1], 'PC-Almacen-2');

  // Equipos anclados a cada nave industrial para preservar distancias reales del campus
  swMdf.locked = true;
  swMdf.positionLocked = true;
  srvCentral.locked = true;
  srvCentral.positionLocked = true;
  pc1.locked = true;
  pc1.positionLocked = true;
  pc2.locked = true;
  pc2.positionLocked = true;

  srvCentral.interfaces[0].ip = '10.50.0.10';
  srvCentral.interfaces[0].cidr = 24;
  srvCentral.services.httpEnabled = true;
  srvCentral.services.httpTitle = 'Sistema WMS Logística';

  pc1.interfaces[0].ip = '10.50.0.21';
  pc1.interfaces[0].cidr = 24;

  pc2.interfaces[0].ip = '10.50.0.22';
  pc2.interfaces[0].cidr = 24;

  return {
    devices: [swMdf, srvCentral, pc1, pc2],
    links: [],
    floorplan: FLOORPLAN_02_CAMPUS,
  };
}

const FLOORPLAN_03_DATACENTER: FloorplanSpec = {
  width: 820,
  height: 480,
  metersPerPixel: 0.34,
  pricing: { ...DEFAULT_PHYSICAL_PRICING },
  rooms: [
    {
      id: 'room-dc-core',
      name: 'Datacenter / Sala Core',
      roomType: 'server_room',
      x: 20,
      y: 25,
      width: 220,
      height: 430,
    },
    {
      id: 'room-gal-central',
      name: 'Galería Técnica',
      roomType: 'hallway',
      x: 240,
      y: 25,
      width: 120,
      height: 430,
    },
    {
      id: 'room-ala-norte',
      name: 'Ala Norte · Ingeniería',
      roomType: 'office',
      x: 360,
      y: 25,
      width: 435,
      height: 205,
    },
    {
      id: 'room-ala-sur',
      name: 'Ala Sur · Finanzas',
      roomType: 'office',
      x: 360,
      y: 250,
      width: 435,
      height: 205,
    },
  ],
  racks: [
    {
      id: 'rack-mdf-core',
      name: 'RACK-MDF-CORE',
      rackType: 'MDF',
      x: 42,
      y: 45,
      width: 175,
      height: 145,
      installCost: 0,
      included: true,
    },
    {
      id: 'rack-idf-norte',
      name: 'RACK-IDF-NORTE',
      rackType: 'IDF',
      x: 380,
      y: 48,
      width: 145,
      height: 125,
      installCost: 240,
      included: false,
    },
    {
      id: 'rack-idf-sur',
      name: 'RACK-IDF-SUR',
      rackType: 'IDF',
      x: 380,
      y: 280,
      width: 145,
      height: 125,
      installCost: 240,
      included: false,
    },
  ],
  walls: [
    {
      id: 'wall-dc-shield',
      name: 'Blindaje Datacenter',
      x1: 240,
      y1: 25,
      x2: 240,
      y2: 455,
      strictBlock: true,
      drillingPenaltyCost: 0,
      conduitOpenings: [
        { id: 'cond-3a', startRatio: 0.12, endRatio: 0.25, label: 'Ducto Troncal Norte' },
        { id: 'cond-3b', startRatio: 0.68, endRatio: 0.82, label: 'Ducto Troncal Sur' },
      ],
    },
    {
      id: 'wall-wing-divider',
      name: 'Muro Cortafuegos Alas',
      x1: 360,
      y1: 238,
      x2: 795,
      y2: 238,
      strictBlock: false,
      drillingPenaltyCost: 180,
      conduitOpenings: [
        { id: 'cond-3c', startRatio: 0.08, endRatio: 0.24, label: 'Ducto Inter-Alas' },
      ],
    },
  ],
};

function buildArch03Topology(): NetworkTopology {
  const rtrCore = createDevice('router', 64, 70, [], 'RTR-Core');
  const srvDb = createDevice('server', 64, 295, [rtrCore], 'SRV-DB');
  const pcIng = createDevice('pc', 620, 45, [rtrCore, srvDb], 'PC-Ing');
  const apNorte = createDevice('pc', 620, 140, [rtrCore, srvDb, pcIng], 'AP-Norte');
  const pcFinanzas = createDevice('pc', 620, 315, [rtrCore, srvDb, pcIng, apNorte], 'PC-Finanzas');

  apNorte.physicalRole = 'ap';

  // Infraestructura core y terminales fijos del edificio
  rtrCore.locked = true;
  rtrCore.positionLocked = true;
  srvDb.locked = true;
  srvDb.positionLocked = true;
  pcIng.locked = true;
  pcIng.positionLocked = true;
  apNorte.locked = true;
  apNorte.positionLocked = true;
  pcFinanzas.locked = true;
  pcFinanzas.positionLocked = true;

  rtrCore.interfaces[0].ip = '10.100.1.1';
  rtrCore.interfaces[0].cidr = 24;
  rtrCore.interfaces[1].ip = '10.100.2.1';
  rtrCore.interfaces[1].cidr = 24;
  rtrCore.interfaces[2].ip = '10.100.3.1';
  rtrCore.interfaces[2].cidr = 24;

  srvDb.interfaces[0].ip = '10.100.1.50';
  srvDb.interfaces[0].cidr = 24;
  srvDb.defaultGateway = '10.100.1.1';
  srvDb.services.httpEnabled = true;
  srvDb.services.httpTitle = 'Core Banking API';

  pcIng.interfaces[0].ip = '10.100.2.20';
  pcIng.interfaces[0].cidr = 24;
  pcIng.defaultGateway = '10.100.2.1';

  apNorte.interfaces[0].ip = '10.100.2.25';
  apNorte.interfaces[0].cidr = 24;
  apNorte.defaultGateway = '10.100.2.1';

  pcFinanzas.interfaces[0].ip = '10.100.3.30';
  pcFinanzas.interfaces[0].cidr = 24;
  pcFinanzas.defaultGateway = '10.100.3.1';

  return {
    devices: [rtrCore, srvDb, pcIng, apNorte, pcFinanzas],
    links: [],
    floorplan: FLOORPLAN_03_DATACENTER,
  };
}

export const BUILTIN_ARCHITECT_CHALLENGES: ArchitectChallengeDefinition[] = [
  {
    id: 'arch-01-oficina-canalizada',
    title: 'Oficina Corporativa Canalizada',
    difficulty: 'Estándar',
    category: 'Canalización, Ductos & VLAN',
    description:
      'Conecta las estaciones de la oficina con el cuarto MDF y la sala de servidores respetando el muro cortafuegos y la bandeja divisoria. Configura VLAN 10 para Operaciones/ERP y aísla el Punto de Acceso en VLAN 20 sin pagar perforaciones ni exceder 100 m por tramo.',
    maxBudget: 1750,
    enableAccessPoints: true,
    floorplan: FLOORPLAN_01_OFICINA,
    constraints: [
      'Presupuesto máximo total (equipos + instalación AP + cableado por metro): $1,750 USD.',
      'Todos los cables Cat6 deben medir <= 100 m y cruzar muros únicamente por los ductos verdes.',
      'PC-Ops (192.168.10.15) debe acceder vía HTTP a SRV-ERP (192.168.10.50) en VLAN 10.',
      'AP-Reuniones (VLAN 20) debe permanecer aislado de SRV-ERP.',
    ],
    hints: [
      'Haz clic en el cable hacia AP-Reuniones en Vista 2D y usa "Agregar punto de ruta" para doblar el cable pasando por el Ducto Norte y la Bandeja Techo.',
      'Configura los puertos de SW-MDF en VLAN 10 (acceso para PC-Ops y SRV-ERP) y VLAN 20 para AP-Reuniones.',
    ],
    initialTopology: buildArch01Topology(),
    assertions: [
      {
        id: 'a1_b',
        description: 'Presupuesto físico total <= $1,750 USD',
        type: 'budget_limit',
        maxBudget: 1750,
      },
      {
        id: 'a1_p',
        description: 'Cero cruces de muro sin ducto y tramos Cat6 <= 100 m',
        type: 'physical_integrity',
        allowPenalizedWalls: false,
      },
      {
        id: 'a1_r',
        description: 'SW-MDF alojado dentro de RACK-MDF-01',
        type: 'rack_placement',
        rackId: 'rack-mdf-1',
        deviceType: 'switch',
        minDevices: 1,
      },
      {
        id: 'a1_v',
        description: 'VLAN 10 configurada en SW-MDF (mín. 2 puertos)',
        type: 'vlan_configured',
        vlanId: 10,
        minPorts: 2,
      },
      {
        id: 'a1_c1',
        description: 'PC-Ops accede vía HTTP a SRV-ERP',
        type: 'reachability',
        fromDeviceName: 'PC-Ops',
        toTarget: 'SRV-ERP',
        protocol: 'HTTP',
        expected: true,
      },
      {
        id: 'a1_c2',
        description: 'AP-Reuniones aislado de SRV-ERP',
        type: 'reachability',
        fromDeviceName: 'AP-Reuniones',
        toTarget: 'SRV-ERP',
        expected: false,
      },
    ],
  },
  {
    id: 'arch-02-campus-dos-naves',
    title: 'Campus Industrial de 2 Naves (>100 m)',
    difficulty: 'Ingeniería',
    category: 'Enlace Fibra + Rack IDF',
    description:
      'La Nave A (Administración) y la Nave B (Logística) están separadas por un patio exterior de más de 135 metros. Un cable Cat6 directo perderá señal al superar los 100 m: despliega un Switch en RACK-IDF-B unido por Fibra Óptica a SW-MDF-A y distribuye en Cat6 dentro de la Nave B.',
    maxBudget: 3650,
    enableAccessPoints: false,
    floorplan: FLOORPLAN_02_CAMPUS,
    constraints: [
      'Presupuesto máximo total: $3,650 USD (habilitar RACK-IDF-B suma $260 de obra e instalación).',
      'El cruce del patio supera 100 m: utiliza un único troncal de Fibra Óptica entre racks por las trincheras subterráneas.',
      'Mantén las bajadas locales en Nave A y Nave B en Cat6 (<= 100 m) para no disparar el presupuesto.',
      'PC-Almacen-1 y PC-Almacen-2 deben alcanzar vía HTTP a SRV-Central (10.50.0.10).',
    ],
    hints: [
      'Agrega un Switch L2 desde la paleta y ubícalo exactamente dentro del recuadro RACK-IDF-B.',
      'Tira un cable de Fibra entre SW-MDF-A y el nuevo Switch en RACK-IDF-B (pasa directo por ambas trincheras). Luego conecta ambos PCs con Cat6 al switch IDF.',
    ],
    initialTopology: buildArch02Topology(),
    assertions: [
      {
        id: 'a2_b',
        description: 'Presupuesto físico total <= $3,650 USD',
        type: 'budget_limit',
        maxBudget: 3650,
      },
      {
        id: 'a2_p',
        description: 'Integridad L1: sin cables Cat6 > 100 m ni muros sin ducto',
        type: 'physical_integrity',
        allowPenalizedWalls: false,
      },
      {
        id: 'a2_r',
        description: 'Switch IDF instalado dentro de RACK-IDF-B',
        type: 'rack_placement',
        rackId: 'rack-idf-b',
        deviceType: 'switch',
        minDevices: 1,
      },
      {
        id: 'a2_c1',
        description: 'PC-Almacen-1 accede vía HTTP a SRV-Central',
        type: 'reachability',
        fromDeviceName: 'PC-Almacen-1',
        toTarget: 'SRV-Central',
        protocol: 'HTTP',
        expected: true,
      },
      {
        id: 'a2_c2',
        description: 'PC-Almacen-2 accede vía HTTP a SRV-Central',
        type: 'reachability',
        fromDeviceName: 'PC-Almacen-2',
        toTarget: 'SRV-Central',
        protocol: 'HTTP',
        expected: true,
      },
    ],
  },
  {
    id: 'arch-03-sede-datacenter-multirack',
    title: 'Datacenter & Sede Multi-Rack (MDF + 2 IDF)',
    difficulty: 'Experto',
    category: 'Backbone Fibra L3 & IDF Dual',
    description:
      'Diseña el backbone físico de una sede con Datacenter blindado (MDF) y dos alas corporativas (Ingeniería y Finanzas). RTR-Core ya tiene configuradas eth0 (10.100.1.1), eth1 (10.100.2.1) y eth2 (10.100.3.1): instala un Switch en cada rack IDF, tiende troncales de Fibra por los ductos y enlaza cada subred respetando 100 m en Cat6.',
    maxBudget: 6250,
    enableAccessPoints: true,
    floorplan: FLOORPLAN_03_DATACENTER,
    constraints: [
      'Presupuesto máximo total: $6,250 USD (incluye instalación de RACK-IDF-NORTE $240 y RACK-IDF-SUR $240).',
      'Conecta RTR-Core:eth0 a SRV-DB (10.100.1.0/24) en Cat6 dentro del Datacenter.',
      'Conecta RTR-Core:eth1 por Fibra al switch en RACK-IDF-NORTE (Ala Norte 10.100.2.0/24).',
      'Conecta RTR-Core:eth2 por Fibra al switch en RACK-IDF-SUR usando waypoints por el Ducto Troncal Sur (o vía Ducto Norte + Inter-Alas).',
    ],
    hints: [
      'El enlace RTR-Core:eth2 -> Switch IDF Sur cruza el muro blindado del Datacenter: selecciona el cable en Vista 2D y agrega un punto de ruta justo sobre el Ducto Troncal Sur.',
      'Verifica que PC-Ing y AP-Norte conecten al Switch IDF Norte y PC-Finanzas al Switch IDF Sur en Cat6.',
    ],
    initialTopology: buildArch03Topology(),
    assertions: [
      {
        id: 'a3_b',
        description: 'Presupuesto físico total <= $6,250 USD',
        type: 'budget_limit',
        maxBudget: 6250,
      },
      {
        id: 'a3_p',
        description: 'Todos los enlaces cumplen <=100m Cat6 y ductos del plano',
        type: 'physical_integrity',
        allowPenalizedWalls: false,
      },
      {
        id: 'a3_r1',
        description: 'Switch instalado en RACK-IDF-NORTE',
        type: 'rack_placement',
        rackId: 'rack-idf-norte',
        deviceType: 'switch',
        minDevices: 1,
      },
      {
        id: 'a3_r2',
        description: 'Switch instalado en RACK-IDF-SUR',
        type: 'rack_placement',
        rackId: 'rack-idf-sur',
        deviceType: 'switch',
        minDevices: 1,
      },
      {
        id: 'a3_c1',
        description: 'PC-Ing accede vía HTTP a SRV-DB',
        type: 'reachability',
        fromDeviceName: 'PC-Ing',
        toTarget: 'SRV-DB',
        protocol: 'HTTP',
        expected: true,
      },
      {
        id: 'a3_c2',
        description: 'AP-Norte accede vía HTTP a SRV-DB',
        type: 'reachability',
        fromDeviceName: 'AP-Norte',
        toTarget: 'SRV-DB',
        protocol: 'HTTP',
        expected: true,
      },
      {
        id: 'a3_c3',
        description: 'PC-Finanzas accede vía HTTP a SRV-DB',
        type: 'reachability',
        fromDeviceName: 'PC-Finanzas',
        toTarget: 'SRV-DB',
        protocol: 'HTTP',
        expected: true,
      },
    ],
  },
];

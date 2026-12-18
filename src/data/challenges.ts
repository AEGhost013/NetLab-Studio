/**
 * @file challenges.ts
 * @description Desafíos técnicos de ingeniería con restricciones reales de presupuesto de materiales (BOM),
 * aislamiento de seguridad y pruebas automatizadas.
 */

import { ChallengeDefinition, NetworkTopology } from '../types/network';
import { createDevice } from '../engine/deviceFactory';

function buildC1(): NetworkTopology {
  const pcAdmin = createDevice('pc', 170, 320, [], 'PC-Admin');
  const pcGuest = createDevice('pc', 570, 320, [pcAdmin], 'PC-Invitados');
  const srv = createDevice('server', 370, 90, [pcAdmin, pcGuest], 'SRV-Contable');

  pcAdmin.interfaces[0].ip = '192.168.10.10';
  pcAdmin.interfaces[0].cidr = 24;

  pcGuest.interfaces[0].ip = '192.168.20.10';
  pcGuest.interfaces[0].cidr = 24;

  srv.interfaces[0].ip = '192.168.10.50';
  srv.interfaces[0].cidr = 24;
  srv.services.httpEnabled = true;
  srv.services.httpTitle = 'Sistema Contable Interno';

  return {
    devices: [pcAdmin, pcGuest, srv],
    links: [],
  };
}

function buildC2(): NetworkTopology {
  const wan = createDevice('wan', 640, 170, [], 'WAN-Cloud');
  const srv = createDevice('server', 150, 340, [wan], 'SRV-App');
  const pc = createDevice('pc', 340, 340, [wan, srv], 'PC-Oficina');

  srv.interfaces[0].ip = '172.16.10.50';
  srv.interfaces[0].cidr = 24;
  srv.defaultGateway = '172.16.10.1';
  srv.services.httpEnabled = true;
  srv.services.httpTitle = 'API Sucursal';

  pc.interfaces[0].ip = '172.16.10.20';
  pc.interfaces[0].cidr = 24;
  pc.defaultGateway = '172.16.10.1';

  return {
    devices: [wan, srv, pc],
    links: [],
  };
}

function buildC3(): NetworkTopology {
  const pc1 = createDevice('pc', 140, 330, [], 'PC-Finanzas');
  const pc2 = createDevice('pc', 330, 330, [pc1], 'PC-RRHH');
  const pc3 = createDevice('pc', 540, 330, [pc1, pc2], 'PC-Invitado');
  const srv = createDevice('server', 330, 70, [pc1, pc2, pc3], 'SRV-Portal');

  pc1.interfaces[0].ip = '10.20.10.10';
  pc1.interfaces[0].cidr = 24;
  pc1.defaultGateway = '10.20.10.1';

  pc2.interfaces[0].ip = '10.20.20.10';
  pc2.interfaces[0].cidr = 24;
  pc2.defaultGateway = '10.20.20.1';

  pc3.interfaces[0].ip = '10.20.30.10';
  pc3.interfaces[0].cidr = 24;
  pc3.defaultGateway = '10.20.30.1';

  srv.interfaces[0].ip = '10.20.40.100';
  srv.interfaces[0].cidr = 24;
  srv.defaultGateway = '10.20.40.1';
  srv.services.httpEnabled = true;
  srv.services.httpTitle = 'Portal Corporativo Seguro';

  return {
    devices: [pc1, pc2, pc3, srv],
    links: [],
  };
}

function buildC4(): NetworkTopology {
  const sw = createDevice('switch', 380, 175, [], 'SW-Oficina');
  const pcEmp = createDevice('pc', 165, 330, [sw], 'PC-Empleado');
  const pcKiosko = createDevice('pc', 595, 330, [sw, pcEmp], 'PC-Kiosko');
  const srv = createDevice('server', 380, 55, [sw, pcEmp, pcKiosko], 'SRV-Banca');

  pcEmp.interfaces[0].ip = '192.168.50.10';
  pcEmp.interfaces[0].cidr = 24;

  pcKiosko.interfaces[0].ip = '192.168.50.20';
  pcKiosko.interfaces[0].cidr = 24;

  srv.interfaces[0].ip = '192.168.50.100';
  srv.interfaces[0].cidr = 24;
  srv.services = {
    httpEnabled: true,
    httpTitle: 'Banca Interna (HTTP Sin Cifrar)',
    httpsEnabled: false,
    httpsTitle: 'Banca Segura TLS 1.3',
    tlsCertDomain: 'banca.local',
  };

  return {
    devices: [sw, pcEmp, pcKiosko, srv],
    links: [
      { id: 'c4_l1', fromDeviceId: pcEmp.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/1', media: 'cat6' },
      { id: 'c4_l2', fromDeviceId: pcKiosko.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/2', media: 'cat6' },
      { id: 'c4_l3', fromDeviceId: srv.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/3', media: 'cat6' },
    ],
  };
}

function buildC5(): NetworkTopology {
  const pcAnalista = createDevice('pc', 120, 290, [], 'PC-Analista');
  const pcSoporte = createDevice('pc', 120, 390, [pcAnalista], 'PC-Soporte');
  const sw = createDevice('switch', 280, 330, [pcAnalista, pcSoporte], 'SW-Lan');
  const rtr = createDevice('router', 445, 190, [pcAnalista, pcSoporte, sw], 'RTR-Sucursal');
  const wan = createDevice('wan', 655, 190, [pcAnalista, pcSoporte, sw, rtr], 'WAN-Cloud');

  pcAnalista.interfaces[0].ip = '10.50.10.20';
  pcAnalista.interfaces[0].cidr = 24;
  pcAnalista.defaultGateway = '10.50.10.1';

  pcSoporte.interfaces[0].ip = '10.50.20.20';
  pcSoporte.interfaces[0].cidr = 24;
  pcSoporte.defaultGateway = '10.50.20.1';

  // Switch segmentado en VLAN 10 (Analista) y VLAN 20 (Soporte) con Trunk hacia RTR-Sucursal
  sw.interfaces[0].switchMode = 'access';
  sw.interfaces[0].accessVlan = 10;
  sw.interfaces[1].switchMode = 'access';
  sw.interfaces[1].accessVlan = 20;
  sw.interfaces[2].switchMode = 'trunk';
  sw.interfaces[2].allowedVlans = [10, 20];

  // Router con eth0.10 lista, pero SIN subinterfaz eth0.20 y SIN regla NAT hacia WAN
  rtr.interfaces[0].ip = '';
  rtr.interfaces[0].subinterfaces = [
    { id: 'c5_sub10', vlanId: 10, ip: '10.50.10.1', cidr: 24, adminUp: true },
  ];
  rtr.interfaces[1].ip = '203.0.113.2';
  rtr.interfaces[1].cidr = 24;

  return {
    devices: [pcAnalista, pcSoporte, sw, rtr, wan],
    links: [
      { id: 'c5_l1', fromDeviceId: pcAnalista.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/1', media: 'cat6' },
      { id: 'c5_l2', fromDeviceId: pcSoporte.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/2', media: 'cat6' },
      { id: 'c5_l3', fromDeviceId: sw.id, fromInterface: 'gi0/3', toDeviceId: rtr.id, toInterface: 'eth0', media: 'cat6' },
      { id: 'c5_l4', fromDeviceId: rtr.id, fromInterface: 'eth1', toDeviceId: wan.id, toInterface: 'wan0', media: 'cat6' },
    ],
  };
}

export const BUILTIN_CHALLENGES: ChallengeDefinition[] = [
  {
    id: 'challenge-01-vlan-budget',
    title: 'Oficina Segmentada de Bajo Costo',
    difficulty: 'Estándar',
    category: 'Segmentación VLAN & BOM',
    description:
      'El cliente ya posee 2 PCs y 1 Servidor ($680 iniciales). Debes conectarlos y garantizar que PC-Admin acceda por HTTP a SRV-Contable, mientras PC-Invitados queda totalmente aislado en otra VLAN, sin gastar más de $960 totales.',
    maxBudget: 960,
    constraints: [
      'Presupuesto total máximo (incluyendo equipos existentes, nuevos y cables): $960.',
      'PC-Admin debe alcanzar por HTTP a SRV-Contable (192.168.10.50).',
      'PC-Invitados NO debe poder alcanzar ni hacer Ping a SRV-Contable.',
      'Ahorra hardware: un solo Switch L2 ($220) + 3 cables Cat6 ($45) suman $265 extra.',
    ],
    initialTopology: buildC1(),
    assertions: [
      { id: 'c1_b', description: 'Presupuesto total <= $960 USD', type: 'budget_limit', maxBudget: 960 },
      { id: 'c1_v', description: 'VLAN 10 configurada para Admin y Servidor', type: 'vlan_configured', vlanId: 10, minPorts: 2 },
      { id: 'c1_r1', description: 'PC-Admin accede vía HTTP a SRV-Contable', type: 'reachability', fromDeviceName: 'PC-Admin', toTarget: 'SRV-Contable', protocol: 'HTTP', expected: true },
      { id: 'c1_r2', description: 'PC-Invitados aislado de SRV-Contable', type: 'reachability', fromDeviceName: 'PC-Invitados', toTarget: 'SRV-Contable', expected: false },
    ],
  },
  {
    id: 'challenge-02-wan-nat-bom',
    title: 'Salida a Internet con NAT Económico',
    difficulty: 'Ingeniería',
    category: 'Enrutamiento & NAT',
    description:
      'Conecta la sucursal (PC-Oficina y SRV-App en 172.16.10.0/24) hacia WAN-Cloud (203.0.113.10) usando un Router y un Switch sin exceder $1,260 de presupuesto total.',
    maxBudget: 1260,
    constraints: [
      'Presupuesto máximo total: $1,260 USD (PC $150 + SRV $380 + SW $220 + RTR $450 + cables Cat6 $15 c/u).',
      'Nota de ingeniería: usar cable Cat6 en lugar de Fibra ahorra $30 críticos para ajustar el presupuesto.',
      'Tanto PC-Oficina como SRV-App deben salir a WAN-Cloud mediante SNAT.',
    ],
    initialTopology: buildC2(),
    assertions: [
      { id: 'c2_b', description: 'Presupuesto total <= $1,260 USD', type: 'budget_limit', maxBudget: 1260 },
      { id: 'c2_r1', description: 'PC-Oficina alcanza a WAN-Cloud (203.0.113.10)', type: 'reachability', fromDeviceName: 'PC-Oficina', toTarget: '203.0.113.10', expected: true },
      { id: 'c2_r2', description: 'SRV-App alcanza a WAN-Cloud (203.0.113.10)', type: 'reachability', fromDeviceName: 'SRV-App', toTarget: '203.0.113.10', expected: true },
      { id: 'c2_n', description: 'Traducción NAT activa en el Router de borde', type: 'nat_active' },
    ],
  },
  {
    id: 'challenge-03-stick-isolation',
    title: 'Arquitectura Router-on-a-Stick Selectiva',
    difficulty: 'Experto',
    category: 'VLAN 802.1Q & Aislamiento L3',
    description:
      'Diseña una red corporativa con 4 subredes distintas (Finanzas VLAN 10, RRHH VLAN 20, Invitado VLAN 30 y SRV-Portal VLAN 40) usando un único Switch y un único Router-on-a-Stick dentro de $1,580.',
    maxBudget: 1580,
    constraints: [
      'Presupuesto máximo: $1,580 USD (equipos iniciales ya suman $830).',
      'PC-Finanzas y PC-RRHH deben acceder por HTTP a SRV-Portal (10.20.40.100).',
      'PC-Invitado debe permanecer aislado: sin subinterfaz VLAN 30 en el router ni acceso al portal.',
    ],
    initialTopology: buildC3(),
    assertions: [
      { id: 'c3_b', description: 'Presupuesto total <= $1,580 USD', type: 'budget_limit', maxBudget: 1580 },
      { id: 'c3_v10', description: 'VLAN 10 configurada en el Switch', type: 'vlan_configured', vlanId: 10, minPorts: 2 },
      { id: 'c3_r1', description: 'PC-Finanzas accede por HTTP a SRV-Portal', type: 'reachability', fromDeviceName: 'PC-Finanzas', toTarget: 'SRV-Portal', protocol: 'HTTP', expected: true },
      { id: 'c3_r2', description: 'PC-RRHH accede por HTTP a SRV-Portal', type: 'reachability', fromDeviceName: 'PC-RRHH', toTarget: 'SRV-Portal', protocol: 'HTTP', expected: true },
      { id: 'c3_r3', description: 'PC-Invitado aislado de SRV-Portal', type: 'reachability', fromDeviceName: 'PC-Invitado', toTarget: 'SRV-Portal', expected: false },
    ],
  },
  {
    id: 'challenge-04-live-http-audit',
    title: 'Auditoría en Vivo: Migrar HTTP a HTTPS',
    difficulty: 'Ingeniería',
    category: 'Tráfico en Vivo & Seguridad Web',
    description:
      'Observa el tráfico web en tiempo real: PC-Empleado navega por HTTP inseguro (texto plano :80), sus intentos HTTPS (:443) fallan y PC-Kiosko accede sin permiso a SRV-Banca. Corrige el servidor y segmenta por VLAN sin gastar en hardware adicional ($945).',
    maxBudget: 945,
    constraints: [
      'Presupuesto máximo: $945 USD (todo el hardware necesario ya está instalado).',
      'Inspecciona el tráfico en vivo y habilita HTTPS (puerto 443) en SRV-Banca.',
      'Desactiva el puerto inseguro HTTP (80) en SRV-Banca para bloquear texto plano.',
      'Segmenta SW-Oficina: coloca PC-Empleado y SRV-Banca en VLAN 10 y aísla a PC-Kiosko en otra VLAN.',
    ],
    initialTopology: buildC4(),
    liveTrafficFlows: [
      {
        id: 'c4_live_http',
        label: 'PC-Empleado → http://192.168.50.100/login',
        fromDeviceName: 'PC-Empleado',
        toTarget: '192.168.50.100',
        path: '/login',
        protocol: 'HTTP',
        method: 'POST',
      },
      {
        id: 'c4_live_https',
        label: 'PC-Empleado → https://192.168.50.100/banca',
        fromDeviceName: 'PC-Empleado',
        toTarget: '192.168.50.100',
        path: '/banca',
        protocol: 'HTTPS',
        method: 'GET',
      },
      {
        id: 'c4_live_kiosko',
        label: 'PC-Kiosko → https://192.168.50.100/admin',
        fromDeviceName: 'PC-Kiosko',
        toTarget: '192.168.50.100',
        path: '/admin',
        protocol: 'HTTPS',
        method: 'GET',
      },
    ],
    assertions: [
      { id: 'c4_b', description: 'Presupuesto total <= $945 USD', type: 'budget_limit', maxBudget: 945 },
      { id: 'c4_v10', description: 'VLAN 10 configurada para PC-Empleado y SRV-Banca', type: 'vlan_configured', vlanId: 10, minPorts: 2 },
      { id: 'c4_https', description: 'PC-Empleado accede por HTTPS cifrado (:443) a SRV-Banca', type: 'reachability', fromDeviceName: 'PC-Empleado', toTarget: 'SRV-Banca', protocol: 'HTTPS', expected: true },
      { id: 'c4_no_http', description: 'Puerto inseguro HTTP (:80) deshabilitado en SRV-Banca', type: 'reachability', fromDeviceName: 'PC-Empleado', toTarget: 'SRV-Banca', protocol: 'HTTP', expected: false },
      { id: 'c4_iso', description: 'PC-Kiosko aislado sin acceso HTTPS a SRV-Banca', type: 'reachability', fromDeviceName: 'PC-Kiosko', toTarget: 'SRV-Banca', protocol: 'HTTPS', expected: false },
    ],
  },
  {
    id: 'challenge-05-live-wan-https-debug',
    title: 'Diagnóstico en Vivo: Corte HTTPS hacia Internet',
    difficulty: 'Experto',
    category: 'Tráfico en Vivo & NAT / Routing',
    description:
      'Dos estaciones intentan navegar por HTTPS hacia WAN-Cloud en tiempo real pero ambas fallan en puntos distintos de la red. Abre el Inspector de Paquetes para leer exactamente dónde cae cada flujo y repara Router-on-a-Stick + SNAT dentro de $1,030.',
    maxBudget: 1030,
    constraints: [
      'Presupuesto máximo: $1,030 USD (sin hardware extra; reparación puramente lógica).',
      'Analiza las trazas EN VIVO de PC-Analista (VLAN 10: 10.50.10.20) y PC-Soporte (VLAN 20: 10.50.20.20).',
      'Configura en RTR-Sucursal la subinterfaz faltante para VLAN 20 (10.50.20.1/24) y las reglas SNAT hacia eth1.',
      'Ambos equipos deben ver sus flujos HTTPS hacia 203.0.113.10 en verde.',
    ],
    initialTopology: buildC5(),
    liveTrafficFlows: [
      {
        id: 'c5_live_analista',
        label: 'PC-Analista → https://203.0.113.10/dashboard',
        fromDeviceName: 'PC-Analista',
        toTarget: '203.0.113.10',
        path: '/dashboard',
        protocol: 'HTTPS',
        method: 'GET',
      },
      {
        id: 'c5_live_soporte',
        label: 'PC-Soporte → https://203.0.113.10/tickets',
        fromDeviceName: 'PC-Soporte',
        toTarget: '203.0.113.10',
        path: '/tickets',
        protocol: 'HTTPS',
        method: 'GET',
      },
    ],
    assertions: [
      { id: 'c5_b', description: 'Presupuesto total <= $1,030 USD', type: 'budget_limit', maxBudget: 1030 },
      { id: 'c5_r1', description: 'PC-Analista navega por HTTPS hacia WAN-Cloud (203.0.113.10)', type: 'reachability', fromDeviceName: 'PC-Analista', toTarget: '203.0.113.10', protocol: 'HTTPS', expected: true },
      { id: 'c5_r2', description: 'PC-Soporte navega por HTTPS hacia WAN-Cloud (203.0.113.10)', type: 'reachability', fromDeviceName: 'PC-Soporte', toTarget: '203.0.113.10', protocol: 'HTTPS', expected: true },
      { id: 'c5_n', description: 'Traducción SNAT activa en RTR-Sucursal', type: 'nat_active', routerName: 'RTR-Sucursal' },
    ],
  },
];

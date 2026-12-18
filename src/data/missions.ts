/**
 * @file missions.ts
 * @description Catálogo progresivo de Misiones Guiadas desde nivel principiante absoluto (2 nodos)
 * hasta configuración avanzada de VLANs 802.1Q, DHCP/DNS y NAT/PAT.
 */

import { MissionDefinition, NetworkDevice, NetworkTopology } from '../types/network';
import { createDevice } from '../engine/deviceFactory';

function buildTutorial(): NetworkTopology {
  const pc1 = createDevice('pc', 500, 220, [], 'PC-1');
  pc1.interfaces[0].ip = '192.168.1.10';
  pc1.interfaces[0].cidr = 24;
  pc1.locked = true;
  return { devices: [pc1], links: [] };
}

function buildM1(): NetworkTopology {
  const pc1 = createDevice('pc', 210, 220, [], 'PC-1');
  const pc2 = createDevice('pc', 530, 220, [pc1], 'PC-2');
  return { devices: [pc1, pc2], links: [] };
}

function buildM2(): NetworkTopology {
  const sw = createDevice('switch', 370, 140, [], 'SW-Core');
  const pc1 = createDevice('pc', 170, 310, [sw], 'PC-A');
  const pc2 = createDevice('pc', 370, 340, [sw, pc1], 'PC-B');
  const pc3 = createDevice('pc', 570, 310, [sw, pc1, pc2], 'PC-C');

  pc1.interfaces[0].ip = '192.168.1.10';
  pc1.interfaces[0].cidr = 24;
  pc2.interfaces[0].ip = '192.168.1.20';
  pc2.interfaces[0].cidr = 24;

  return {
    devices: [sw, pc1, pc2, pc3],
    links: [
      { id: 'm2_l1', fromDeviceId: pc1.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/1', media: 'cat6' },
      { id: 'm2_l2', fromDeviceId: pc2.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/2', media: 'cat6' },
    ],
  };
}

function buildM3(): NetworkTopology {
  const r1 = createDevice('router', 270, 140, [], 'RTR-1');
  const r2 = createDevice('router', 520, 140, [r1], 'RTR-2');
  const pc1 = createDevice('pc', 150, 320, [r1, r2], 'PC-Norte');
  const pc2 = createDevice('pc', 640, 320, [r1, r2, pc1], 'PC-Sur');

  // Enlace WAN punto a punto entre R1 y R2 ya configurado parcialmente
  r1.interfaces[1].ip = '172.16.0.1';
  r1.interfaces[1].cidr = 30;
  r2.interfaces[1].ip = '172.16.0.2';
  r2.interfaces[1].cidr = 30;

  r1.interfaces[0].ip = '192.168.10.1';
  r1.interfaces[0].cidr = 24;
  r2.interfaces[0].ip = '192.168.20.1';
  r2.interfaces[0].cidr = 24;

  pc1.interfaces[0].ip = '192.168.10.10';
  pc1.interfaces[0].cidr = 24;
  pc1.defaultGateway = '192.168.10.1';

  pc2.interfaces[0].ip = '192.168.20.10';
  pc2.interfaces[0].cidr = 24;
  pc2.defaultGateway = '192.168.20.1';

  return {
    devices: [r1, r2, pc1, pc2],
    links: [
      { id: 'm3_l1', fromDeviceId: pc1.id, fromInterface: 'eth0', toDeviceId: r1.id, toInterface: 'eth0', media: 'cat6' },
      { id: 'm3_l2', fromDeviceId: r1.id, fromInterface: 'eth1', toDeviceId: r2.id, toInterface: 'eth1', media: 'fiber' },
      { id: 'm3_l3', fromDeviceId: pc2.id, fromInterface: 'eth0', toDeviceId: r2.id, toInterface: 'eth0', media: 'cat6' },
    ],
  };
}

function buildM4(): NetworkTopology {
  const rtr = createDevice('router', 380, 90, [], 'RTR-Core');
  const sw = createDevice('switch', 380, 230, [rtr], 'SW-Acceso');
  const pcSales = createDevice('pc', 190, 370, [rtr, sw], 'PC-Ventas');
  const pcEng = createDevice('pc', 570, 370, [rtr, sw, pcSales], 'PC-Ing');

  pcSales.interfaces[0].ip = '10.10.10.10';
  pcSales.interfaces[0].cidr = 24;
  pcSales.defaultGateway = '10.10.10.1';

  pcEng.interfaces[0].ip = '10.10.20.10';
  pcEng.interfaces[0].cidr = 24;
  pcEng.defaultGateway = '10.10.20.1';

  return {
    devices: [rtr, sw, pcSales, pcEng],
    links: [
      { id: 'm4_l1', fromDeviceId: pcSales.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/1', media: 'cat6' },
      { id: 'm4_l2', fromDeviceId: pcEng.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/2', media: 'cat6' },
      { id: 'm4_l3', fromDeviceId: sw.id, fromInterface: 'gi0/3', toDeviceId: rtr.id, toInterface: 'eth0', media: 'cat6' },
    ],
  };
}

function buildM5(): NetworkTopology {
  const sw = createDevice('switch', 380, 170, [], 'SW-LAN');
  const srv = createDevice('server', 380, 60, [sw], 'SRV-Servicios');
  const pc1 = createDevice('pc', 190, 320, [sw, srv], 'PC-Cliente1');
  const pc2 = createDevice('pc', 570, 320, [sw, srv, pc1], 'PC-Cliente2');

  srv.interfaces[0].ip = '192.168.50.2';
  srv.interfaces[0].cidr = 24;
  srv.services = {
    httpEnabled: true,
    httpTitle: 'Intranet Corporativa NetLab',
    httpsEnabled: true,
    httpsTitle: 'Intranet Segura NetLab (TLS 1.3)',
    tlsCertDomain: 'intranet.local',
    dnsEnabled: true,
    dnsRecords: [{ hostname: 'intranet.local', ip: '192.168.50.2' }],
    dhcp: {
      enabled: false,
      poolStart: '192.168.50.100',
      poolEnd: '192.168.50.150',
      cidr: 24,
      gateway: '192.168.50.1',
      dnsServer: '192.168.50.2',
      leases: {},
    },
  };

  return {
    devices: [sw, srv, pc1, pc2],
    links: [
      { id: 'm5_l1', fromDeviceId: srv.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/1', media: 'cat6' },
      { id: 'm5_l2', fromDeviceId: pc1.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/2', media: 'cat6' },
      { id: 'm5_l3', fromDeviceId: pc2.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/3', media: 'cat6' },
    ],
  };
}

function buildM6(): NetworkTopology {
  const wan = createDevice('wan', 630, 150, [], 'WAN-Internet');
  const rtr = createDevice('router', 410, 150, [wan], 'RTR-Borde');
  const sw = createDevice('switch', 230, 230, [wan, rtr], 'SW-Oficina');
  const pc = createDevice('pc', 140, 360, [wan, rtr, sw], 'PC-Interna');

  rtr.interfaces[0].ip = '10.0.10.1';
  rtr.interfaces[0].cidr = 24;
  rtr.interfaces[1].ip = '203.0.113.1';
  rtr.interfaces[1].cidr = 24;

  // WAN solo conoce la red pública 203.0.113.0/24; no tiene ruta a la LAN privada 10.0.10.0/24!
  // Por eso sin NAT el paquete Echo Reply nunca puede regresar a 10.0.10.10.
  pc.interfaces[0].ip = '10.0.10.10';
  pc.interfaces[0].cidr = 24;
  pc.defaultGateway = '10.0.10.1';

  return {
    devices: [wan, rtr, sw, pc] as NetworkDevice[],
    links: [
      { id: 'm6_l1', fromDeviceId: pc.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/1', media: 'cat6' },
      { id: 'm6_l2', fromDeviceId: sw.id, fromInterface: 'gi0/2', toDeviceId: rtr.id, toInterface: 'eth0', media: 'cat6' },
      { id: 'm6_l3', fromDeviceId: rtr.id, fromInterface: 'eth1', toDeviceId: wan.id, toInterface: 'wan0', media: 'fiber' },
    ],
  };
}

export const GUIDED_MISSIONS: MissionDefinition[] = [
  {
    id: 'mission-00-tutorial',
    order: 1,
    level: 'Principiante',
    isTutorial: true,
    title: 'Tutorial: Primeros Pasos en NetLab Studio',
    concept: 'Caja de Herramientas, Cableado por Arrastre, Inspector IP y Ping',
    summary:
      'Bienvenido al simulador. En este tutorial guiado no solo aprenderás a colocar equipos, cablearlos por arrastre, darles dirección IP y hacer Ping, sino también la teoría paso a paso de lo que ocurre en cada capa de la red.',
    tutorialSteps: [
      {
        id: 'tut_0_intro_theory',
        title: 'Teoría inicial: ¿Qué vas a construir?',
        isTheoryStep: true,
        instruction:
          'Una red nace cuando dos dispositivos tienen un medio físico por donde enviar señales (Capa 1), tarjetas con dirección MAC (Capa 2) y direcciones IP compatibles (Capa 3) para identificarse.',
        theory:
          'PC-1 ya existe en el escenario con la IP 192.168.1.10/24. Tu misión será crear PC-2, unirlos físicamente y configurarlo para que ambos puedan dialogar.',
      },
      {
        id: 'tut_1_add_pc',
        title: '1. Coloca tu segundo equipo (PC-2)',
        instruction:
          'Pulsa el botón "+ PC" en la Caja de Herramientas para añadir PC-2 al escenario junto a PC-1.',
        theory:
          'Un "host" o dispositivo final (como un PC o servidor) es el origen y destino de los datos en la red.',
        targetId: 'add-pc',
        calloutLabel: 'Toca aquí: + PC',
        autoAdvanceOn: { type: 'min_devices', deviceType: 'pc', count: 2 },
      },
      {
        id: 'tut_1b_theory_node',
        title: '¿Qué acaba de ocurrir al crear PC-2?',
        isTheoryStep: true,
        instruction:
          'El equipo PC-2 apareció con una tarjeta de red (NIC llamada eth0) y una dirección física MAC única grabada de fábrica, pero todavía está aislado: no tiene cable ni dirección IP.',
        theory:
          'La dirección MAC sirve para distinguir tarjetas en un mismo cable (Capa 2), mientras que el cable físico (Capa 1) aún no existe.',
      },
      {
        id: 'tut_2_select_cable',
        title: '2. Elige la herramienta Cable Cat6',
        instruction:
          'Activa "Cable Cat6" en la Caja de Herramientas (o pulsa la tecla C) para preparar el cableado.',
        theory:
          'Antes de enviar cualquier dato lógico, necesitamos elegir el medio de transmisión físico adecuado.',
        targetId: 'tool-wire-cat6',
        calloutLabel: 'Toca Cable Cat6 (C)',
        autoAdvanceOn: { type: 'tool_active', tool: 'wire-cat6' },
      },
      {
        id: 'tut_2b_theory_cable',
        title: '¿Qué es un cable Ethernet Cat6? (Capa Física)',
        isTheoryStep: true,
        instruction:
          'El cable Cat6 usa 4 pares de cobre trenzados para transportar señales eléctricas (ceros y unos) entre tarjetas de red a velocidades de hasta 1 Gbps y hasta 100 metros de distancia.',
        theory:
          'El trenzado del cobre cancela interferencias electromagnéticas externas para que los bits lleguen limpios.',
      },
      {
        id: 'tut_3_drag_cable',
        title: '3. Conecta PC-1 con PC-2 arrastrando',
        instruction:
          'En el lienzo, mantén pulsado sobre PC-1 y arrastra hasta PC-2 (o toca primero uno y luego el otro) para unir sus interfaces eth0.',
        theory:
          'Al enlazar dos puertos libres se establece el circuito físico punto a punto entre ambos ordenadores.',
        targetId: 'canvas',
        targetDeviceName: 'PC-1',
        calloutLabel: 'Arrastra de PC-1 a PC-2',
        autoAdvanceOn: { type: 'link_exists', minLinks: 1 },
      },
      {
        id: 'tut_3b_theory_link',
        title: '¿Qué pasó al conectar el cable? (Enlace UP)',
        isTheoryStep: true,
        instruction:
          'El enlace físico acaba de subir (Link UP): ya existe camino eléctrico para mover bits entre PC-1 y PC-2. Sin embargo, si enviaras un paquete ahora, PC-2 no sabría responder porque carece de dirección IP.',
        theory:
          'Tener cable sin IP es como tender una línea telefónica sin haber asignado un número a la casa de tu amigo.',
      },
      {
        id: 'tut_4_select_tool',
        title: '4. Vuelve a la herramienta Seleccionar',
        instruction:
          'Pulsa "Seleccionar (V)" para salir del modo cableado y poder abrir la configuración de los equipos.',
        theory:
          'Cambiamos de editar la infraestructura física (Capa 1) a inspeccionar la configuración lógica (Capas 2 y 3).',
        targetId: 'tool-select',
        calloutLabel: 'Toca Seleccionar (V)',
        autoAdvanceOn: { type: 'tool_active', tool: 'select' },
      },
      {
        id: 'tut_4b_theory_modes',
        title: 'Capa Física vs Configuración Lógica',
        isTheoryStep: true,
        instruction:
          'Con la herramienta Seleccionar podrás abrir el Inspector del sistema operativo de cada nodo: allí viven sus interfaces, tablas ARP, rutas y consola CLI.',
        theory:
          'En redes reales, primero se cablea el rack o escritorio y después un administrador inicia sesión en el equipo para configurarlo.',
      },
      {
        id: 'tut_5_select_pc2',
        title: '5. Selecciona PC-2 en el lienzo',
        instruction:
          'Haz clic o toca sobre el nuevo equipo PC-2 para abrir su Inspector y Consola CLI.',
        theory:
          'Vamos a revisar su interfaz eth0 y dotarla de una identidad lógica en la red.',
        targetId: 'canvas',
        targetDeviceName: 'PC-2',
        calloutLabel: 'Toca PC-2 en el lienzo',
        autoAdvanceOn: { type: 'device_selected', deviceName: 'PC-2' },
      },
      {
        id: 'tut_5b_theory_ip',
        title: 'Anatomía de la IP 192.168.1.20/24 (Capa 3)',
        isTheoryStep: true,
        instruction:
          'PC-1 tiene 192.168.1.10/24. El sufijo /24 (máscara 255.255.255.0) indica que los 3 primeros números (192.168.1) identifican a la red común y el último número (.10 o .20) identifica de forma única a cada equipo.',
        theory:
          'Si dieras a PC-2 la misma IP .10 habría un conflicto; si pusieras otra red (ej. 10.0.0.20), no se verían directamente.',
      },
      {
        id: 'tut_6_set_ip',
        title: '6. Asigna la IP 192.168.1.20/24 a PC-2',
        instruction:
          'En la consola CLI escribe "set ip eth0 192.168.1.20/24" y pulsa Enter (o introdúcela en la pestaña Configuración).',
        theory:
          'Al asignar esta IP, PC-2 ya pertenece a la misma subred local 192.168.1.0/24 que PC-1.',
        targetId: 'inspector-cli-input',
        calloutLabel: 'Escribe: set ip eth0 192.168.1.20/24',
        autoAdvanceOn: { type: 'ip_configured', deviceName: 'PC-2' },
      },
      {
        id: 'tut_6b_theory_ping',
        title: '¿Qué hace un Ping internamente? (ARP + ICMP)',
        isTheoryStep: true,
        instruction:
          'Al lanzar un Ping hacia 192.168.1.10 ocurren dos cosas: 1) El protocolo ARP pregunta por el cable "¿qué MAC tiene 192.168.1.10?"; 2) Con esa MAC conocida, ICMP envía un Echo Request y espera un Echo Reply de vuelta.',
        theory:
          'ARP traduce de IP (Capa 3) a MAC (Capa 2), mientras que ICMP verifica que ambos sentidos de comunicación funcionan.',
      },
      {
        id: 'tut_7_ping',
        title: '7. Prueba la conexión con Ping',
        instruction:
          'Activa "Ping Rápido (P)" y toca PC-1 y PC-2, o ejecuta "ping 192.168.1.10" en la consola de PC-2 para ver viajar el paquete.',
        theory:
          'Verás cómo los paquetes viajan por el cable Cat6 y confirman la conectividad de ida y vuelta.',
        targetId: 'tool-quick-ping',
        calloutLabel: 'Toca Ping Rápido (P) o usa CLI',
        autoAdvanceOn: { type: 'trace_recorded', requireSuccess: true },
      },
      {
        id: 'tut_7b_theory_summary',
        title: 'Resumen: ¡Las 3 capas trabajaron juntas!',
        isTheoryStep: true,
        instruction:
          'Acabas de completar el ciclo fundamental de cualquier red: el cable Cat6 movió los bits (Capa 1), ARP usó las tarjetas MAC (Capa 2) y las IPs .10 y .20 guiaron los paquetes ICMP (Capa 3).',
        theory:
          'Toda red doméstica, empresarial o de Internet se apoya en estos mismos tres pilares.',
      },
      {
        id: 'tut_8_verify',
        title: '8. Verifica y completa el Tutorial',
        instruction:
          '¡Comunicación exitosa! Pulsa "Verificar Objetivos de Misión" en el panel Tarea para finalizar el tutorial.',
        theory:
          'El evaluador comprobará los 2 equipos, el enlace físico y la respuesta ICMP real.',
        targetId: 'verify-button',
        calloutLabel: 'Pulsa aquí para completar',
      },
    ],
    stepsGuide: [
      'En la Caja de Herramientas, pulsa "+ PC" para añadir PC-2 (con su NIC eth0 y MAC de fábrica).',
      'Selecciona "Cable Cat6 (C)" y arrastra desde PC-1 hasta PC-2 para establecer el enlace físico de Capa 1.',
      'Activa "Seleccionar (V)", toca PC-2 y asígnale 192.168.1.20/24 para ubicarlo en la misma subred que PC-1 (192.168.1.10/24).',
      'Usa "Ping Rápido (P)" o ejecuta "ping 192.168.1.10" en la consola de PC-2 para observar ARP + ICMP.',
      'Pulsa "Verificar Objetivos" en el panel de Tarea para completar el tutorial.',
    ],
    hints: [
      'PC-1 ya tiene configurada la dirección 192.168.1.10/24; solo debes colocar, cablear y configurar PC-2 en la misma subred (192.168.1.x/24).',
      'Puedes conectar cables arrastrando de un nodo a otro, o tocando primero el origen y luego el destino.',
      'En la consola CLI de PC-2 escribe: set ip eth0 192.168.1.20/24',
    ],
    recommendedCommands: [
      'set ip eth0 192.168.1.20/24',
      'ping 192.168.1.10',
      'ip addr',
    ],
    initialTopology: buildTutorial(),
    assertions: [
      { id: 'm0_a1', description: 'Agregar un segundo equipo PC (PC-2) desde la Caja de Herramientas', type: 'min_devices', deviceType: 'pc', count: 2 },
      { id: 'm0_a2', description: 'Conectar PC-1 y PC-2 con un cable Cat6', type: 'link_exists', minLinks: 1 },
      { id: 'm0_a3', description: 'PC-1 debe alcanzar por Ping a PC-2 en la red 192.168.1.0/24', type: 'reachability', fromDeviceName: 'PC-1', toTarget: 'PC-2', expected: true },
    ],
  },
  {
    id: 'mission-01-two-nodes',
    order: 2,
    level: 'Principiante',
    title: 'Conexión Directa de 2 Nodos',
    concept: 'Capa Física (L1), Direccionamiento IPv4 y Subred Local',
    summary:
      'Ahora sin red preconfigurada: conecta directamente dos computadoras con un cable Ethernet Cat6, asígnales direcciones IP de la misma subred a ambas y comprueba que se comunican con Ping.',
    stepsGuide: [
      'Activa la herramienta "Cable Cat6 (C)" en la Caja de Herramientas y une eth0 de PC-1 con eth0 de PC-2.',
      'Selecciona PC-1 y asígnale la IP 192.168.1.10/24 (desde el Inspector o consola CLI).',
      'Selecciona PC-2 y asígnale la IP 192.168.1.20/24.',
      'Abre la consola CLI de PC-1 y ejecuta "ping 192.168.1.20" para observar ARP + ICMP.',
    ],
    hints: [
      'Ambas IP deben compartir los tres primeros octetos (192.168.1.x) con máscara /24 para pertenecer a la misma subred.',
      'En consola CLI puedes usar: set ip eth0 192.168.1.10/24',
    ],
    recommendedCommands: [
      'set ip eth0 192.168.1.10/24',
      'ping 192.168.1.20',
    ],
    initialTopology: buildM1(),
    assertions: [
      { id: 'm1_a1', description: 'Al menos 1 enlace físico conectado entre PC-1 y PC-2', type: 'link_exists', minLinks: 1 },
      { id: 'm1_a2', description: 'PC-1 debe alcanzar por Ping a PC-2', type: 'reachability', fromDeviceName: 'PC-1', toTarget: 'PC-2', expected: true },
    ],
  },
  {
    id: 'mission-02-switch-mac',
    order: 3,
    level: 'Básico',
    title: 'Switch L2, ARP y Tabla MAC',
    concept: 'Conmutación Ethernet (Capa 2) y Aprendizaje Dinámico',
    summary:
      'Cuando hay más de dos equipos necesitamos un Switch. Conecta PC-C al puerto libre del Switch, configúrale una IP válida y observa cómo SW-Core aprende las direcciones MAC de cada puerto.',
    stepsGuide: [
      'Conecta eth0 de PC-C al puerto gi0/3 de SW-Core usando un cable Cat6.',
      'Configura PC-C con la dirección 192.168.1.30/24.',
      'Ejecuta "ping 192.168.1.10" desde PC-C y revisa la pestaña Tabla MAC en SW-Core.',
    ],
    hints: [
      'Al enviar el primer Ping, PC-C lanza un ARP Broadcast para descubrir la MAC de 192.168.1.10.',
      'Puedes inspeccionar las direcciones aprendidas con "show mac-address-table" en SW-Core.',
    ],
    recommendedCommands: [
      'set ip eth0 192.168.1.30/24',
      'ping 192.168.1.10',
      'show mac-address-table',
    ],
    initialTopology: buildM2(),
    assertions: [
      { id: 'm2_a1', description: '3 enlaces conectados al Switch SW-Core', type: 'link_exists', minLinks: 3 },
      { id: 'm2_a2', description: 'PC-C debe alcanzar a PC-A (192.168.1.10)', type: 'reachability', fromDeviceName: 'PC-C', toTarget: 'PC-A', expected: true },
      { id: 'm2_a3', description: 'PC-C debe alcanzar a PC-B (192.168.1.20)', type: 'reachability', fromDeviceName: 'PC-C', toTarget: 'PC-B', expected: true },
    ],
  },
  {
    id: 'mission-03-static-routing',
    order: 4,
    level: 'Intermedio',
    title: 'Subredes IPv4 y Enrutamiento Estático',
    concept: 'Capa 3, Longest Prefix Match y Rutas Estáticas entre Routers',
    summary:
      'PC-Norte (192.168.10.0/24) y PC-Sur (192.168.20.0/24) están en redes distintas separadas por dos routers. Configura las rutas estáticas en ambos sentidos para permitir la comunicación completa.',
    stepsGuide: [
      'En RTR-1, agrega una ruta estática hacia la red 192.168.20.0/24 vía 172.16.0.2.',
      'En RTR-2, agrega la ruta de retorno hacia 192.168.10.0/24 vía 172.16.0.1.',
      'Prueba conectividad ejecutando "ping 192.168.20.10" desde PC-Norte.',
    ],
    hints: [
      'El tráfico necesita ruta de ida (en RTR-1) y ruta de vuelta (en RTR-2) para completar Echo Request y Echo Reply.',
      'Comando CLI en RTR-1: route add 192.168.20.0/24 172.16.0.2',
    ],
    recommendedCommands: [
      'route add 192.168.20.0/24 172.16.0.2',
      'route add 192.168.10.0/24 172.16.0.1',
      'traceroute 192.168.20.10',
    ],
    initialTopology: buildM3(),
    assertions: [
      { id: 'm3_a1', description: 'PC-Norte debe alcanzar a PC-Sur a través de ambos routers', type: 'reachability', fromDeviceName: 'PC-Norte', toTarget: 'PC-Sur', expected: true },
    ],
  },
  {
    id: 'mission-04-vlans-stick',
    order: 5,
    level: 'Intermedio',
    title: 'VLANs 802.1Q y Router-on-a-Stick',
    concept: 'Segmentación L2 con VLANs, Puertos Trunk y Subinterfaces',
    summary:
      'Aísla Ventas (VLAN 10) e Ingeniería (VLAN 20) en el mismo switch y configura un enlace Trunk 802.1Q hacia RTR-Core con subinterfaces eth0.10 y eth0.20 para enrutar entre ambas VLANs.',
    stepsGuide: [
      'En SW-Acceso: asigna gi0/1 a VLAN 10 (access) y gi0/2 a VLAN 20 (access).',
      'Configura el puerto gi0/3 de SW-Acceso como modo TRUNK permitiendo las VLANs 10 y 20.',
      'En RTR-Core: crea subinterfaz eth0.10 con IP 10.10.10.1/24 y eth0.20 con IP 10.10.20.1/24.',
      'Verifica que PC-Ventas logre hacer ping a PC-Ing pasando por el router.',
    ],
    hints: [
      'En CLI de SW-Acceso: vlan access gi0/1 10, vlan access gi0/2 20, vlan trunk gi0/3 10,20',
      'En CLI de RTR-Core: subif eth0.10 10.10.10.1/24 y subif eth0.20 10.10.20.1/24',
    ],
    recommendedCommands: [
      'vlan access gi0/1 10',
      'vlan trunk gi0/3 10,20',
      'subif eth0.10 10.10.10.1/24',
    ],
    initialTopology: buildM4(),
    assertions: [
      { id: 'm4_a1', description: 'VLAN 10 configurada en SW-Acceso', type: 'vlan_configured', vlanId: 10, minPorts: 2 },
      { id: 'm4_a2', description: 'VLAN 20 configurada en SW-Acceso', type: 'vlan_configured', vlanId: 20, minPorts: 2 },
      { id: 'm4_a3', description: 'Comunicación inter-VLAN exitosa entre PC-Ventas y PC-Ing', type: 'reachability', fromDeviceName: 'PC-Ventas', toTarget: 'PC-Ing', expected: true },
    ],
  },
  {
    id: 'mission-05-dhcp-dns',
    order: 6,
    level: 'Avanzado',
    title: 'Servicios de Red: DHCP y DNS',
    concept: 'Asignación Dinámica de IPs y Resolución de Nombres HTTP',
    summary:
      'Habilita el servidor DHCP en SRV-Servicios para entregar configuración automática a las estaciones de trabajo y prueba el acceso web mediante el dominio intranet.local.',
    stepsGuide: [
      'Selecciona SRV-Servicios y activa el servicio DHCP en la pestaña de Servicios/Inspector.',
      'Abre la CLI de PC-Cliente1 y PC-Cliente2 y ejecuta "dhclient" en cada uno para obtener IP, máscara y DNS.',
      'Desde PC-Cliente1 ejecuta "curl intranet.local" y confirma respuesta HTTP 200 OK.',
    ],
    hints: [
      'El pool DHCP ya tiene definido el rango 192.168.50.100 - 192.168.50.150 y el DNS 192.168.50.2; solo debes activarlo.',
      'Después de ejecutar dhclient, verifica con "ip addr" que se asignó IP y servidor DNS.',
    ],
    recommendedCommands: [
      'dhclient',
      'ip addr',
      'curl intranet.local',
    ],
    initialTopology: buildM5(),
    liveTrafficFlows: [
      {
        id: 'm5_live_http',
        label: 'PC-Cliente1 → http://intranet.local',
        fromDeviceName: 'PC-Cliente1',
        toTarget: 'intranet.local',
        path: '/portal',
        protocol: 'HTTP',
        method: 'GET',
      },
      {
        id: 'm5_live_https',
        label: 'PC-Cliente2 → https://intranet.local',
        fromDeviceName: 'PC-Cliente2',
        toTarget: 'intranet.local',
        path: '/sesion',
        protocol: 'HTTPS',
        method: 'GET',
      },
    ],
    assertions: [
      { id: 'm5_a1', description: 'PC-Cliente1 obtuvo concesión IP mediante DHCP', type: 'dhcp_leased', deviceName: 'PC-Cliente1' },
      { id: 'm5_a2', description: 'PC-Cliente2 obtuvo concesión IP mediante DHCP', type: 'dhcp_leased', deviceName: 'PC-Cliente2' },
      { id: 'm5_a3', description: 'PC-Cliente1 accede vía HTTP a intranet.local usando DNS', type: 'reachability', fromDeviceName: 'PC-Cliente1', toTarget: 'intranet.local', protocol: 'HTTP', expected: true },
    ],
  },
  {
    id: 'mission-06-nat-wan',
    order: 7,
    level: 'Avanzado',
    title: 'Traducción NAT / PAT hacia Internet',
    concept: 'SNAT / Masquerade de Redes Privadas RFC1918 a IP Pública',
    summary:
      'La red interna 10.0.10.0/24 no es enrutable en la WAN pública. Observa en tiempo real cómo los paquetes HTTPS de PC-Interna hacia Internet se descartan en el retorno hasta que configures SNAT en RTR-Borde.',
    stepsGuide: [
      'Observa en el lienzo y en Paquetes cómo el tráfico web en vivo hacia 203.0.113.10 falla en el retorno desde WAN.',
      'En RTR-Borde, crea una regla SNAT para la red origen 10.0.10.0/24 saliendo por eth1.',
      'Comprueba cómo el tráfico HTTPS en tiempo real cambia a verde y revisa "show nat" en RTR-Borde.',
    ],
    hints: [
      'En consola CLI de RTR-Borde ejecuta: nat snat 10.0.10.0/24 eth1',
      'Puedes inspeccionar las traducciones activas en RTR-Borde con "show nat".',
    ],
    recommendedCommands: [
      'nat snat 10.0.10.0/24 eth1',
      'curl https://203.0.113.10',
      'show nat',
    ],
    initialTopology: buildM6(),
    liveTrafficFlows: [
      {
        id: 'm6_live_https',
        label: 'PC-Interna → https://203.0.113.10',
        fromDeviceName: 'PC-Interna',
        toTarget: '203.0.113.10',
        path: '/cloud',
        protocol: 'HTTPS',
        method: 'GET',
      },
      {
        id: 'm6_live_http',
        label: 'PC-Interna → http://203.0.113.10',
        fromDeviceName: 'PC-Interna',
        toTarget: '203.0.113.10',
        path: '/status',
        protocol: 'HTTP',
        method: 'GET',
      },
    ],
    assertions: [
      { id: 'm6_a1', description: 'PC-Interna alcanza a WAN-Internet (203.0.113.10)', type: 'reachability', fromDeviceName: 'PC-Interna', toTarget: '203.0.113.10', expected: true },
      { id: 'm6_a2', description: 'RTR-Borde registra traducciones NAT activas', type: 'nat_active', routerName: 'RTR-Borde' },
    ],
  },
];

// ============================================================================
// CAMPAÑA TUTORIAL: FUNDAMENTOS DE REDES (CONCEPTOS BÁSICOS INTERACTIVOS)
// ============================================================================

function buildFundNet01(): NetworkTopology {
  const pcA = createDevice('pc', 210, 220, [], 'PC-A');
  pcA.interfaces[0].ip = '192.168.1.10';
  pcA.interfaces[0].cidr = 24;
  pcA.locked = true;

  const pcB = createDevice('pc', 530, 220, [pcA], 'PC-B');
  pcB.interfaces[0].ip = '192.168.1.20';
  pcB.interfaces[0].cidr = 24;
  pcB.locked = true;

  return { devices: [pcA, pcB], links: [] };
}

function buildFundNet02(): NetworkTopology {
  const pcA = createDevice('pc', 210, 220, [], 'PC-A');
  pcA.interfaces[0].ip = '192.168.1.10';
  pcA.interfaces[0].cidr = 24;
  pcA.locked = true;

  const pcB = createDevice('pc', 530, 220, [pcA], 'PC-B');
  pcB.locked = true;

  return {
    devices: [pcA, pcB],
    links: [
      {
        id: 'fn2_l1',
        fromDeviceId: pcA.id,
        fromInterface: 'eth0',
        toDeviceId: pcB.id,
        toInterface: 'eth0',
        media: 'cat6',
      },
    ],
  };
}

function buildFundNet03(): NetworkTopology {
  const pc1 = createDevice('pc', 210, 220, [], 'PC-1');
  pc1.interfaces[0].ip = '192.168.1.10';
  pc1.interfaces[0].cidr = 24;
  pc1.locked = true;

  const srv = createDevice('server', 540, 220, [pc1], 'SRV-Web');
  srv.interfaces[0].ip = '192.168.1.50';
  srv.interfaces[0].cidr = 24;
  srv.services = { httpEnabled: true, httpTitle: 'Servidor de Prueba' };
  srv.locked = true;

  return {
    devices: [pc1, srv],
    links: [
      {
        id: 'fn3_l1',
        fromDeviceId: pc1.id,
        fromInterface: 'eth0',
        toDeviceId: srv.id,
        toInterface: 'eth0',
        media: 'cat6',
      },
    ],
  };
}

function buildFundNet04(): NetworkTopology {
  const sw = createDevice('switch', 380, 140, [], 'SW-Central');
  sw.locked = true;

  const pc1 = createDevice('pc', 170, 320, [sw], 'PC-1');
  pc1.interfaces[0].ip = '192.168.1.10';
  pc1.interfaces[0].cidr = 24;
  pc1.locked = true;

  const pc2 = createDevice('pc', 380, 340, [sw, pc1], 'PC-2');
  pc2.interfaces[0].ip = '192.168.1.11';
  pc2.interfaces[0].cidr = 24;
  pc2.locked = true;

  const pc3 = createDevice('pc', 590, 320, [sw, pc1, pc2], 'PC-3');
  pc3.interfaces[0].ip = '192.168.1.12';
  pc3.interfaces[0].cidr = 24;
  pc3.locked = true;

  return {
    devices: [sw, pc1, pc2, pc3],
    links: [
      {
        id: 'fn4_l1',
        fromDeviceId: pc1.id,
        fromInterface: 'eth0',
        toDeviceId: sw.id,
        toInterface: 'gi0/1',
        media: 'cat6',
      },
    ],
  };
}

function buildFundNet05(): NetworkTopology {
  const pc = createDevice('pc', 150, 220, [], 'PC-Oficina');
  pc.interfaces[0].ip = '192.168.1.10';
  pc.interfaces[0].cidr = 24;
  pc.defaultGateway = '192.168.1.1';
  pc.locked = true;

  const rtr = createDevice('router', 380, 220, [pc], 'RTR-Puerta');
  rtr.interfaces[0].ip = '192.168.1.1';
  rtr.interfaces[0].cidr = 24;
  rtr.interfaces[1].ip = '10.0.0.1';
  rtr.interfaces[1].cidr = 24;
  rtr.locked = true;

  const srv = createDevice('server', 610, 220, [pc, rtr], 'SRV-Nube');
  srv.interfaces[0].ip = '10.0.0.10';
  srv.interfaces[0].cidr = 24;
  srv.defaultGateway = '10.0.0.1';
  srv.services = { httpEnabled: true, httpTitle: 'Servidor Red Remota' };
  srv.locked = true;

  return {
    devices: [pc, rtr, srv],
    links: [
      {
        id: 'fn5_l1',
        fromDeviceId: pc.id,
        fromInterface: 'eth0',
        toDeviceId: rtr.id,
        toInterface: 'eth0',
        media: 'cat6',
      },
    ],
  };
}

function buildFundNet06(): NetworkTopology {
  const sw = createDevice('switch', 380, 175, [], 'SW-Casa');
  sw.locked = true;

  const pcNav = createDevice('pc', 175, 325, [sw], 'PC-Navegador');
  pcNav.interfaces[0].ip = '192.168.1.10';
  pcNav.interfaces[0].cidr = 24;
  pcNav.locked = true;

  const pcMovil = createDevice('pc', 585, 325, [sw, pcNav], 'PC-Movil');
  pcMovil.interfaces[0].ip = '192.168.1.11';
  pcMovil.interfaces[0].cidr = 24;
  pcMovil.locked = true;

  const srv = createDevice('server', 380, 60, [sw, pcNav, pcMovil], 'SRV-Portal');
  srv.interfaces[0].ip = '192.168.1.80';
  srv.interfaces[0].cidr = 24;
  srv.services = {
    httpEnabled: true,
    httpTitle: 'Portal Web Local (HTTP)',
    httpsEnabled: false,
    httpsTitle: 'Portal Web Seguro (HTTPS TLS 1.3)',
    tlsCertDomain: 'portal.local',
  };
  srv.locked = true;

  return {
    devices: [sw, pcNav, pcMovil, srv],
    links: [
      {
        id: 'fn6_l1',
        fromDeviceId: pcNav.id,
        fromInterface: 'eth0',
        toDeviceId: sw.id,
        toInterface: 'gi0/1',
        media: 'cat6',
      },
      {
        id: 'fn6_l2',
        fromDeviceId: pcMovil.id,
        fromInterface: 'eth0',
        toDeviceId: sw.id,
        toInterface: 'gi0/2',
        media: 'cat6',
      },
      {
        id: 'fn6_l3',
        fromDeviceId: srv.id,
        fromInterface: 'eth0',
        toDeviceId: sw.id,
        toInterface: 'gi0/3',
        media: 'cat6',
      },
    ],
  };
}

export const FUNDAMENTALS_TUTORIAL_MISSIONS: MissionDefinition[] = [
  {
    id: 'tutorial-net-01-what-is-network',
    order: 1,
    level: 'Principiante',
    isTutorial: true,
    title: '¿Qué es una Red? (Conexión Física)',
    concept: 'Capa Física (L1): dos equipos conectados por un medio para compartir datos',
    summary:
      'Una red informática nace cuando dos o más dispositivos autónomos se conectan mediante un medio físico (cable o aire) para intercambiar información. Conecta PC-A y PC-B con un cable Cat6 y observa qué ocurre.',
    tutorialSteps: [
      {
        id: 'f1_t0',
        title: 'Teoría: ¿Qué es una red informática?',
        isTheoryStep: true,
        instruction:
          'Tener dos ordenadores encendidos en una misma mesa no forma una red: están aislados. Una red existe cuando creas un canal físico que permite transmitir bits (impulsos de 0 y 1) de un nodo a otro.',
        theory:
          'En el modelo OSI, este canal material se llama Capa 1 (Capa Física). PC-A y PC-B ya tienen dirección IP, pero sin medio físico están incomunicados.',
      },
      {
        id: 'f1_s1',
        title: '1. Elige el Cable Ethernet (Cat6)',
        instruction:
          'Sin un medio físico, los datos no tienen por dónde viajar. Selecciona "Cable Cat6 (C)" en la Caja de Herramientas.',
        theory:
          'Elegimos cobre Cat6, el estándar más usado en redes locales (LAN) para distancias cortas de oficina o casa.',
        targetId: 'tool-wire-cat6',
        calloutLabel: 'Toca Cable Cat6',
        autoAdvanceOn: { type: 'tool_active', tool: 'wire-cat6' },
      },
      {
        id: 'f1_t1',
        title: '¿Cómo viajan los datos por el cable Cat6?',
        isTheoryStep: true,
        instruction:
          'Dentro de un cable Cat6 hay 8 hilos de cobre agrupados en 4 pares trenzados. La tarjeta de red (NIC) convierte los archivos o mensajes en pulsos de voltaje que viajan por esos hilos.',
        theory:
          'Mientras más trenzado está el cobre, menos ruido eléctrico entra y mayor velocidad soporta (hasta 1.000 Mbps / 1 Gbps).',
      },
      {
        id: 'f1_s2',
        title: '2. Une PC-A y PC-B para crear la red',
        instruction:
          'Arrastra desde PC-A hasta PC-B (o toca uno y luego el otro) para tender el cable físico entre sus tarjetas de red eth0.',
        theory:
          'Estás creando una red punto a punto (Peer-to-Peer): el enlace directo más simple posible.',
        targetId: 'canvas',
        targetDeviceName: 'PC-A',
        calloutLabel: 'Conecta PC-A con PC-B',
        autoAdvanceOn: { type: 'link_exists', minLinks: 1 },
      },
      {
        id: 'f1_t2',
        title: '¡Enlace físico activo! (Link UP)',
        isTheoryStep: true,
        instruction:
          'Al conectar el cable, ambas tarjetas de red detectaron señal portadora en el otro extremo y encendieron el enlace (Link UP). Ahora la Capa Física está lista para transportar mensajes.',
        theory:
          'Cuando ves una luz verde parpadear detrás del puerto RJ-45 de tu PC real, significa exactamente esto: enlace físico activo.',
      },
      {
        id: 'f1_s3',
        title: '3. Comprueba que ya existe comunicación',
        instruction:
          'Activa "Ping Rápido (P)" y toca PC-A y PC-B para enviar la primera señal digital a través de tu nueva red.',
        theory:
          'Como ambos equipos ya tenían IP válida de fábrica, la llegada del cable basta para que el mensaje viaje.',
        targetId: 'tool-quick-ping',
        calloutLabel: 'Usa Ping Rápido',
        autoAdvanceOn: { type: 'trace_recorded', requireSuccess: true },
      },
      {
        id: 'f1_t3',
        title: 'Lo que acabas de lograr: Red Punto a Punto',
        isTheoryStep: true,
        instruction:
          'Un paquete viajó convertido en señales eléctricas desde PC-A hasta PC-B y volvió la confirmación. Ya has construido una red funcional de dos nodos.',
        theory:
          'El siguiente paso en fundamentos será entender cómo sabe la red a qué dispositivo va cada mensaje: la dirección IP.',
      },
      {
        id: 'f1_s4',
        title: '4. Completa la lección',
        instruction:
          '¡Listo! Pulsa "Verificar Objetivos" para validar tu red punto a punto y continuar.',
        targetId: 'verify-button',
        calloutLabel: 'Pulsa aquí',
      },
    ],
    stepsGuide: [
      'Selecciona "Cable Cat6" para preparar el medio físico (Capa 1).',
      'Conecta PC-A con PC-B para establecer el enlace punto a punto (Link UP).',
      'Prueba la comunicación con "Ping Rápido" y pulsa Verificar Objetivos.',
    ],
    hints: [
      'Tanto PC-A (192.168.1.10) como PC-B (192.168.1.20) ya tienen IP; solo les falta el cable físico.',
    ],
    recommendedCommands: ['ping 192.168.1.20'],
    initialTopology: buildFundNet01(),
    assertions: [
      { id: 'fn1_a1', description: 'Unir PC-A y PC-B con un cable físico Cat6', type: 'link_exists', minLinks: 1 },
      { id: 'fn1_a2', description: 'PC-A se comunica con PC-B', type: 'reachability', fromDeviceName: 'PC-A', toTarget: 'PC-B', expected: true },
    ],
  },
  {
    id: 'tutorial-net-02-what-is-ip',
    order: 2,
    level: 'Principiante',
    isTutorial: true,
    title: '¿Qué es una Dirección IP? (Identidad en la Red)',
    concept: 'Direccionamiento IPv4: cómo se identifica cada dispositivo en una red',
    summary:
      'Una dirección IP (como 192.168.1.10) funciona como la dirección postal de un equipo dentro de la red. PC-A y PC-B ya están unidos por cable, pero PC-B no tiene IP y nadie puede localizarlo.',
    tutorialSteps: [
      {
        id: 'f2_t0',
        title: 'Teoría: ¿Por qué no basta con el cable? (MAC vs IP)',
        isTheoryStep: true,
        instruction:
          'Cada tarjeta de red trae un número de serie fijo llamado MAC (Capa 2), como el número de chasis de un coche. Pero para organizar direcciones y encontrar equipos fácilmente en redes grandes, usamos direcciones IP lógicas (Capa 3), como 192.168.1.10.',
        theory:
          'La IP es como tu código postal + número de calle: cambia si cambias de red y permite saber en qué "barrio" (subred) está cada equipo.',
      },
      {
        id: 'f2_s1',
        title: '1. Selecciona PC-B',
        instruction:
          'Toca PC-B en el lienzo para abrir su panel de configuración e identidad de red.',
        theory:
          'Inspeccionaremos su interfaz eth0, que ahora mismo está vacía en Capa 3.',
        targetId: 'canvas',
        targetDeviceName: 'PC-B',
        calloutLabel: 'Toca PC-B',
        autoAdvanceOn: { type: 'device_selected', deviceName: 'PC-B' },
      },
      {
        id: 'f2_t1',
        title: 'Anatomía de 192.168.1.20/24 y la máscara',
        isTheoryStep: true,
        instruction:
          'Una IPv4 tiene 4 números (octetos) del 0 al 255 separados por puntos. El "/24" (máscara 255.255.255.0) dice: los primeros 3 números (192.168.1) son el nombre de la red, y el último (.20) es el nombre propio de PC-B.',
        theory:
          'PC-A es 192.168.1.10/24. Como comparten el bloque "192.168.1", sabrán que viven en la misma red local; y como .20 es distinto a .10, no chocarán.',
      },
      {
        id: 'f2_s2',
        title: '2. Asigna la IP 192.168.1.20/24 a PC-B',
        instruction:
          'En Configuración, escribe 192.168.1.20/24 en la interfaz eth0 (misma familia 192.168.1.x que PC-A) para que puedan reconocerse.',
        theory:
          'Al guardarla, el sistema operativo de PC-B registra que responderá a cualquier paquete destinado a 192.168.1.20.',
        targetId: 'inspector-ip-input',
        calloutLabel: 'Escribe: 192.168.1.20/24',
        autoAdvanceOn: { type: 'ip_configured', deviceName: 'PC-B' },
      },
      {
        id: 'f2_t2',
        title: '¡Identidad configurada en la misma subred!',
        isTheoryStep: true,
        instruction:
          'Ahora PC-A (192.168.1.10) y PC-B (192.168.1.20) forman parte de la subred 192.168.1.0/24. Cuando PC-A quiera hablar con .20, verá que coincide su prefijo "192.168.1" y enviará el paquete directo por el cable.',
        theory:
          'Si por error hubieras escrito 192.168.2.20/24, PC-A creería que PC-B está en otra red y no podría alcanzarlo sin un Router.',
      },
      {
        id: 'f2_s3',
        title: '3. Verifica la identidad IP',
        instruction:
          'Pulsa "Verificar Objetivos" para comprobar que PC-A ya encuentra y alcanza a PC-B mediante su nueva IP.',
        targetId: 'verify-button',
        calloutLabel: 'Pulsa para verificar',
      },
    ],
    stepsGuide: [
      'Toca PC-B para inspeccionar su interfaz eth0.',
      'Asigna 192.168.1.20/24 para ubicarlo en la misma subred 192.168.1.0/24 que PC-A.',
      'Pulsa Verificar Objetivos.',
    ],
    hints: [
      'El sufijo /24 indica que los primeros 3 números (192.168.1) identifican la red y el último (.20) identifica al equipo.',
    ],
    recommendedCommands: ['set ip eth0 192.168.1.20/24', 'ip addr'],
    initialTopology: buildFundNet02(),
    assertions: [
      { id: 'fn2_a1', description: 'PC-A alcanza a PC-B usando su nueva dirección IP', type: 'reachability', fromDeviceName: 'PC-A', toTarget: 'PC-B', expected: true },
    ],
  },
  {
    id: 'tutorial-net-03-what-is-ping',
    order: 3,
    level: 'Principiante',
    isTutorial: true,
    title: '¿Qué es un Ping? (ICMP y Paquetes)',
    concept: 'Protocolo ICMP Echo Request / Echo Reply y resolución ARP',
    summary:
      'El comando "ping" es la herramienta universal para diagnosticar si otro equipo responde: envía un mensaje ICMP Echo Request y mide cuánto tarda en volver el Echo Reply.',
    tutorialSteps: [
      {
        id: 'f3_t0',
        title: 'Teoría: ¿Qué es exactamente un Ping?',
        isTheoryStep: true,
        instruction:
          'Ping funciona usando el protocolo ICMP (Capa 3). Su nombre viene del sonido del sonar de un submarino: envía un pulso ("Echo Request: ¿estás ahí?") y escucha el eco de regreso ("Echo Reply: sí, aquí estoy").',
        theory:
          'Además de confirmar que hay ruta de ida y vuelta, muestra la latencia en milisegundos (ms) y el TTL (Tiempo de Vida, que evita que un paquete dé vueltas infinitas).',
      },
      {
        id: 'f3_s1',
        title: '1. Selecciona PC-1',
        instruction:
          'Toca PC-1 en el lienzo para abrir su terminal de comandos (Consola CLI).',
        theory:
          'Desde la CLI los técnicos ejecutan diagnósticos precisos como ping, traceroute o ip addr.',
        targetId: 'canvas',
        targetDeviceName: 'PC-1',
        calloutLabel: 'Toca PC-1',
        autoAdvanceOn: { type: 'device_selected', deviceName: 'PC-1' },
      },
      {
        id: 'f3_t1',
        title: 'Paso previo oculto: ¿Cómo sabe PC-1 la MAC del servidor?',
        isTheoryStep: true,
        instruction:
          'Aunque tú escribirás la IP 192.168.1.50, el cable físico entrega tramas usando direcciones MAC. Por eso, justo antes del primer Ping, PC-1 lanza un aviso ARP a la red diciendo: "¿Quién tiene 192.168.1.50? Dime tu MAC".',
        theory:
          'Una vez SRV-Web responde con su MAC, PC-1 la guarda en su caché ARP y ya puede disparar el paquete ICMP.',
      },
      {
        id: 'f3_s2',
        title: '2. Envía un Ping al Servidor',
        instruction:
          'Escribe "ping 192.168.1.50" en la consola de PC-1 y pulsa Enter para preguntar a SRV-Web si responde.',
        theory:
          'Esto generará una traza real de paquetes que podrás analizar paso a paso.',
        targetId: 'inspector-cli-input',
        calloutLabel: 'Escribe: ping 192.168.1.50',
        autoAdvanceOn: { type: 'cli_executed', commandContains: 'ping' },
      },
      {
        id: 'f3_t2',
        title: 'Interpretando la salida del comando Ping',
        isTheoryStep: true,
        instruction:
          'Si ves líneas como "bytes from 192.168.1.50... ttl=64", significa tres éxitos simultáneos: ARP encontró al servidor, el Request alcanzó su sistema operativo y el Reply logró regresar a PC-1.',
        theory:
          'Si dijera "Request timed out" o "Destination Host Unreachable", habría un fallo de cable, IP errónea o ruta bloqueada.',
      },
      {
        id: 'f3_s3',
        title: '3. Abre el Inspector de Paquetes',
        instruction:
          'Abre el Inspector de Paquetes inferior para ver el viaje detallado de ARP e ICMP salto por salto.',
        theory:
          'Inspeccionar paquetes reales es la mejor forma de entender cómo dialogan los protocolos.',
        targetId: 'packet-inspector',
        calloutLabel: 'Revisa los paquetes aquí',
        autoAdvanceOn: { type: 'panel_open', panel: 'bottom' },
      },
      {
        id: 'f3_t3',
        title: 'Leyendo la traza: Capa 2 (ARP) + Capa 3 (ICMP)',
        isTheoryStep: true,
        instruction:
          'En el Inspector verás cada fase registrada: primero la resolución ARP (preguntar la MAC de .50) y después el intercambio ICMP Echo Request → Echo Reply entre eth0 de ambos dispositivos.',
        theory:
          'Siempre que diagnostiques una red, recuerda este orden: primero enlace físico, luego ARP y después ICMP.',
      },
      {
        id: 'f3_s4',
        title: '4. Completa la lección',
        instruction:
          '¡Excelente! Pulsa "Verificar Objetivos" para cerrar este módulo.',
        targetId: 'verify-button',
        calloutLabel: 'Pulsa aquí',
      },
    ],
    stepsGuide: [
      'Selecciona PC-1 y ejecuta "ping 192.168.1.50" en su consola CLI.',
      'Abre el Inspector de Paquetes para analizar la resolución ARP e ICMP.',
      'Pulsa Verificar Objetivos.',
    ],
    hints: [
      'Si Ping devuelve "bytes from 192.168.1.50... ttl=64", significa que la red de ida y vuelta funciona.',
    ],
    recommendedCommands: ['ping 192.168.1.50', 'arp -a'],
    initialTopology: buildFundNet03(),
    assertions: [
      { id: 'fn3_a1', description: 'PC-1 recibe respuesta ICMP desde SRV-Web (192.168.1.50)', type: 'reachability', fromDeviceName: 'PC-1', toTarget: 'SRV-Web', expected: true },
    ],
  },
  {
    id: 'tutorial-net-04-what-is-switch',
    order: 4,
    level: 'Básico',
    isTutorial: true,
    title: '¿Qué es un Switch? (Conectando Varios Equipos)',
    concept: 'Switch L2: distribuidor inteligente que une múltiples equipos en una misma red',
    summary:
      'Con un cable directo solo puedes unir 2 computadoras. Un Switch tiene múltiples puertos y aprende qué equipo está en cada puerto para conectar toda una oficina o salón.',
    tutorialSteps: [
      {
        id: 'f4_t0',
        title: 'Teoría: ¿Cómo conectamos 3 o más equipos?',
        isTheoryStep: true,
        instruction:
          'Un PC normal suele tener un solo puerto Ethernet. Para unir 3, 10 o 48 equipos en una misma red local usamos un Switch (conmutador de Capa 2) que actúa como distribuidor central.',
        theory:
          'El Switch no necesita IP para funcionar: trabaja exclusivamente leyendo las direcciones MAC de las tramas Ethernet.',
      },
      {
        id: 'f4_s1',
        title: '1. Activa Cable Cat6',
        instruction:
          'PC-1 ya está conectado a SW-Central. Selecciona "Cable Cat6 (C)" para conectar los demás equipos al Switch.',
        theory:
          'Cada equipo usará un cable independiente hacia un puerto libre (gi0/2, gi0/3...) del Switch.',
        targetId: 'tool-wire-cat6',
        calloutLabel: 'Toca Cable Cat6',
        autoAdvanceOn: { type: 'tool_active', tool: 'wire-cat6' },
      },
      {
        id: 'f4_t1',
        title: 'Topología en Estrella (Star Topology)',
        isTheoryStep: true,
        instruction:
          'Al conectar todos los PCs a un Switch central formamos una "topología en estrella". Si se corta el cable de un PC, los demás siguen comunicándose con normalidad.',
        theory:
          'Es la arquitectura estándar de oficinas, escuelas y routers domésticos (los puertos LAN traseros de tu router de casa son un Switch integrado).',
      },
      {
        id: 'f4_s2',
        title: '2. Conecta PC-2 al Switch SW-Central',
        instruction:
          'Arrastra un cable desde PC-2 hasta SW-Central para enchufarlo en un puerto libre.',
        theory:
          'Al enchufarlo, SW-Central queda físicamente unido tanto a PC-1 como a PC-2.',
        targetId: 'canvas',
        targetDeviceName: 'PC-2',
        calloutLabel: 'Une PC-2 con SW-Central',
        autoAdvanceOn: { type: 'link_exists', minLinks: 2 },
      },
      {
        id: 'f4_t2',
        title: '¿Cómo aprende el Switch quién está en cada puerto?',
        isTheoryStep: true,
        instruction:
          'El Switch mantiene en memoria una "Tabla MAC" (CAM Table). Cuando recibe datos desde un puerto, anota la MAC de origen asociada a ese número de puerto (ej: MAC de PC-2 → gi0/2).',
        theory:
          'Este aprendizaje es automático: no tienes que programar manualmente qué equipo conectaste en cada boca.',
      },
      {
        id: 'f4_s3',
        title: '3. Conecta PC-3 al Switch SW-Central',
        instruction:
          'Ahora arrastra un cable desde PC-3 hasta SW-Central para unir los 3 equipos en la misma red local.',
        theory:
          'Los tres PCs comparten la red 192.168.1.0/24 (.10, .11 y .12).',
        targetId: 'canvas',
        targetDeviceName: 'PC-3',
        calloutLabel: 'Une PC-3 con SW-Central',
        autoAdvanceOn: { type: 'link_exists', minLinks: 3 },
      },
      {
        id: 'f4_t3',
        title: 'Switch inteligente vs antiguo Hub (Unicast)',
        isTheoryStep: true,
        instruction:
          'Si aún no conoce el puerto del destino (o es una pregunta ARP), el Switch reenvía la trama por todos los puertos (flooding). Pero en cuanto conoce la MAC de PC-3, envía los datos solo hacia el puerto de PC-3 sin molestar a PC-2.',
        theory:
          'Eso hace que los Switches modernos sean rápidos, seguros y eviten colisiones en el cable.',
      },
      {
        id: 'f4_s4',
        title: '4. Prueba la comunicación a través del Switch',
        instruction:
          'Usa "Ping Rápido (P)" tocando PC-1 y luego PC-3 para ver cómo el Switch reenvía la señal hacia el puerto correcto.',
        theory:
          'Observa cómo el paquete entra al Switch desde PC-1 y sale directo hacia PC-3.',
        targetId: 'tool-quick-ping',
        calloutLabel: 'Usa Ping Rápido',
        autoAdvanceOn: { type: 'trace_recorded', requireSuccess: true },
      },
      {
        id: 'f4_t4',
        title: '¿Qué acaba de ocurrir en SW-Central?',
        isTheoryStep: true,
        instruction:
          'SW-Central leyó la MAC de origen de PC-1, consultó su tabla para ubicar a PC-3 y conmutó el tráfico entre ambos puertos dentro de la misma LAN 192.168.1.0/24.',
        theory:
          'Recuerda la regla de oro: el Switch une muchos equipos dentro de UNA misma red; para unir redes distintas necesitaremos un Router.',
      },
      {
        id: 'f4_s5',
        title: '5. Verifica la red local completa',
        instruction:
          'Pulsa "Verificar Objetivos" para confirmar que todos los equipos se comunican mediante el Switch.',
        targetId: 'verify-button',
        calloutLabel: 'Pulsa para verificar',
      },
    ],
    stepsGuide: [
      'Conecta PC-2 y PC-3 a SW-Central con cables Cat6 (topología en estrella).',
      'Envía un ping entre PC-1 y PC-3 para que el Switch conmute en Capa 2 y pulsa Verificar Objetivos.',
    ],
    hints: [
      'El Switch trabaja en Capa 2 usando direcciones MAC y conecta equipos dentro de la misma red (192.168.1.x).',
    ],
    recommendedCommands: ['ping 192.168.1.12', 'show mac-address-table'],
    initialTopology: buildFundNet04(),
    assertions: [
      { id: 'fn4_a1', description: 'Los 3 equipos están conectados a SW-Central', type: 'link_exists', minLinks: 3 },
      { id: 'fn4_a2', description: 'PC-1 alcanza a PC-2 a través del Switch', type: 'reachability', fromDeviceName: 'PC-1', toTarget: 'PC-2', expected: true },
      { id: 'fn4_a3', description: 'PC-1 alcanza a PC-3 a través del Switch', type: 'reachability', fromDeviceName: 'PC-1', toTarget: 'PC-3', expected: true },
    ],
  },
  {
    id: 'tutorial-net-05-what-is-router',
    order: 5,
    level: 'Básico',
    isTutorial: true,
    title: '¿Qué es un Router? (Uniendo Redes Distintas)',
    concept: 'Router L3 y Puerta de Enlace (Gateway): puente entre redes con distintas IPs',
    summary:
      'Un Switch solo comunica IPs de la misma familia. Cuando PC-Oficina (192.168.1.x) quiere hablar con SRV-Nube (10.0.0.x), necesita un Router que conecte y enrute ambas redes.',
    tutorialSteps: [
      {
        id: 'f5_t0',
        title: 'Teoría: ¿Por qué no sirve un Switch aquí?',
        isTheoryStep: true,
        instruction:
          'PC-Oficina vive en la red 192.168.1.0/24 y SRV-Nube vive en la red 10.0.0.0/24. Como tienen prefijos IP distintos, nunca pueden hablarse directamente en Capa 2: hace falta un Router (Capa 3) que traduzca y decida caminos entre redes.',
        theory:
          'Internet entero es exactamente eso: millones de redes privadas conectadas entre sí mediante Routers.',
      },
      {
        id: 'f5_s1',
        title: '1. Selecciona Cable Cat6',
        instruction:
          'PC-Oficina ya está unido al puerto interno del Router RTR-Puerta. Elige "Cable Cat6 (C)" para conectar el Router hacia la segunda red.',
        theory:
          'Cada puerto de un Router pertenece a una red IP diferente.',
        targetId: 'tool-wire-cat6',
        calloutLabel: 'Toca Cable Cat6',
        autoAdvanceOn: { type: 'tool_active', tool: 'wire-cat6' },
      },
      {
        id: 'f5_t1',
        title: 'Un Router tiene una pata en cada red',
        isTheoryStep: true,
        instruction:
          'A diferencia de un PC normal, RTR-Puerta tiene dos interfaces configuradas: eth0 con IP 192.168.1.1 (dentro de la oficina) y eth1 con IP 10.0.0.1 (dentro de la red del servidor). Así sirve de puente entre ambos mundos.',
        theory:
          'Esa IP 192.168.1.1 se configura en PC-Oficina como su "Puerta de Enlace" (Default Gateway): la salida hacia el exterior.',
      },
      {
        id: 'f5_s2',
        title: '2. Conecta RTR-Puerta con SRV-Nube',
        instruction:
          'Arrastra desde RTR-Puerta hasta SRV-Nube para enlazar la interfaz eth1 del Router (10.0.0.1) con la red 10.0.0.0/24.',
        theory:
          'Al unirlos, el Router ya conoce físicamente las dos subredes en su tabla de enrutamiento.',
        targetId: 'canvas',
        targetDeviceName: 'RTR-Puerta',
        calloutLabel: 'Conecta RTR-Puerta → SRV-Nube',
        autoAdvanceOn: { type: 'link_exists', minLinks: 2 },
      },
      {
        id: 'f5_t2',
        title: '¿Cómo viaja el paquete de 192.168.1.10 a 10.0.0.10?',
        isTheoryStep: true,
        instruction:
          '1) PC-Oficina detecta que 10.0.0.10 está fuera de su red 192.168.1.x y envía el paquete a su Gateway (192.168.1.1). 2) RTR-Puerta consulta su tabla de rutas, ve que 10.0.0.0/24 sale por eth1 y lo reenvía hacia SRV-Nube.',
        theory:
          'En cada salto por un Router el TTL del paquete disminuye en 1 y cambia la MAC de enlace, pero la IP origen y destino finales se mantienen.',
      },
      {
        id: 'f5_s3',
        title: '3. Haz Ping entre dos redes distintas',
        instruction:
          'Activa "Ping Rápido (P)" y toca PC-Oficina (192.168.1.10) y luego SRV-Nube (10.0.0.10) para ver al Router cruzar de una red a otra.',
        theory:
          'Verás en la animación cómo el paquete pasa primero por RTR-Puerta antes de alcanzar el servidor.',
        targetId: 'tool-quick-ping',
        calloutLabel: 'Ping: PC-Oficina → SRV-Nube',
        autoAdvanceOn: { type: 'trace_recorded', requireSuccess: true },
      },
      {
        id: 'f5_t3',
        title: '¡Curso de Fundamentos completado!',
        isTheoryStep: true,
        instruction:
          'Acabas de recorrer toda la arquitectura base de las redes modernas: cables físicos (L1), tarjetas MAC y Switches (L2), más direcciones IP, ICMP Ping y Routers como Puerta de Enlace (L3).',
        theory:
          'Ya estás listo para afrontar la campaña principal de misiones reales con VLANs, subredes y NAT.',
      },
      {
        id: 'f5_s4',
        title: '4. Finaliza el Curso de Fundamentos',
        instruction:
          'Pulsa "Verificar Objetivos" para completar este módulo y guardar tu progreso.',
        targetId: 'verify-button',
        calloutLabel: 'Pulsa para completar',
      },
    ],
    stepsGuide: [
      'Conecta RTR-Puerta (eth1: 10.0.0.1) con SRV-Nube (10.0.0.10) usando Cable Cat6.',
      'Envía un Ping desde PC-Oficina hacia SRV-Nube observando el salto por la Puerta de Enlace y pulsa Verificar Objetivos.',
    ],
    hints: [
      'PC-Oficina envía paquetes destinados fuera de 192.168.1.x hacia su Puerta de Enlace (192.168.1.1 en RTR-Puerta).',
    ],
    recommendedCommands: ['ping 10.0.0.10', 'traceroute 10.0.0.10'],
    initialTopology: buildFundNet05(),
    assertions: [
      { id: 'fn5_a1', description: 'RTR-Puerta enlaza ambas redes', type: 'link_exists', minLinks: 2 },
      { id: 'fn5_a2', description: 'PC-Oficina alcanza a SRV-Nube pasando por RTR-Puerta', type: 'reachability', fromDeviceName: 'PC-Oficina', toTarget: 'SRV-Nube', expected: true },
    ],
  },
  {
    id: 'tutorial-net-06-http-https-traffic',
    order: 6,
    level: 'Básico',
    isTutorial: true,
    title: 'Tráfico Web en Vivo: HTTP vs HTTPS',
    concept: 'Navegación web en tiempo real, puertos TCP 80/443 y cifrado TLS',
    summary:
      'En una red real siempre hay usuarios navegando y generando paquetes continuamente. Observa el tráfico HTTP y HTTPS en tiempo real sobre los cables, inspecciona sus cabeceras y habilita HTTPS en SRV-Portal.',
    liveTrafficFlows: [
      {
        id: 'fn6_live_http',
        label: 'PC-Navegador → http://192.168.1.80/inicio',
        fromDeviceName: 'PC-Navegador',
        toTarget: '192.168.1.80',
        path: '/inicio',
        protocol: 'HTTP',
        method: 'GET',
      },
      {
        id: 'fn6_live_https',
        label: 'PC-Movil → https://192.168.1.80/banca',
        fromDeviceName: 'PC-Movil',
        toTarget: '192.168.1.80',
        path: '/banca',
        protocol: 'HTTPS',
        method: 'GET',
      },
    ],
    tutorialSteps: [
      {
        id: 'f6_t0',
        title: 'Teoría: ¿Qué es el tráfico web en tiempo real?',
        isTheoryStep: true,
        instruction:
          'Cuando alguien abre una página web, su navegador envía peticiones HTTP o HTTPS continuamente. HTTP usa el puerto TCP 80 y envía el texto sin cifrar; HTTPS usa el puerto TCP 443 y protege los datos con TLS.',
        theory:
          'En el lienzo verás pulsos ámbar para HTTP (:80), pulsos verde esmeralda para HTTPS (:443) y pulsos rojos (DROP) cuando un servidor rechaza la conexión.',
      },
      {
        id: 'f6_s1',
        title: '1. Abre el Inspector de Paquetes en Vivo',
        instruction:
          'Abre el panel inferior "Paquetes" para ver las peticiones en tiempo real de PC-Navegador (HTTP) y PC-Movil (HTTPS).',
        theory:
          'Notarás que PC-Navegador recibe respuesta OK por HTTP, pero PC-Movil recibe error ERR porque SRV-Portal tiene apagado el puerto 443.',
        targetId: 'packet-inspector',
        calloutLabel: 'Abre Paquetes para ver en vivo',
        autoAdvanceOn: { type: 'panel_open', panel: 'bottom' },
      },
      {
        id: 'f6_t1',
        title: 'Leyendo un paquete HTTP vs HTTPS en vivo',
        isTheoryStep: true,
        instruction:
          'Si seleccionas una traza HTTP verás "TEXTO PLANO · :80". Si seleccionas una traza HTTPS fallida verás "PORT_443_CLOSED": el cable y la IP funcionan, pero falta el servicio cifrado HTTPS en el servidor.',
        theory:
          'Puedes usar el botón "Pausar Vivo" en Paquetes en cualquier momento para congelar el flujo y leer cada cabecera con calma.',
      },
      {
        id: 'f6_s2',
        title: '2. Selecciona SRV-Portal en el lienzo',
        instruction:
          'Toca el servidor SRV-Portal para abrir sus Servicios y activar la navegación cifrada por HTTPS.',
        theory:
          'SRV-Portal ya atiende en el puerto 80 (HTTP), pero las apps modernas exigen HTTPS en el puerto 443.',
        targetId: 'canvas',
        targetDeviceName: 'SRV-Portal',
        calloutLabel: 'Toca SRV-Portal',
        autoAdvanceOn: { type: 'device_selected', deviceName: 'SRV-Portal' },
      },
      {
        id: 'f6_s3',
        title: '3. Activa el servicio HTTPS / TLS (Puerto 443)',
        instruction:
          'En el Inspector de SRV-Portal, marca "Servicio Web HTTPS / TLS (Puerto 443)" (o escribe "https on" en su consola CLI).',
        theory:
          'Al habilitar el puerto 443 con TLS 1.3, SRV-Portal aceptará peticiones cifradas en tiempo real desde PC-Movil.',
        targetId: 'inspector-tab-config',
        calloutLabel: 'Activa HTTPS (Puerto 443)',
        autoAdvanceOn: { type: 'https_enabled', deviceName: 'SRV-Portal' },
      },
      {
        id: 'f6_t2',
        title: '¡Tráfico HTTPS cifrado fluyendo en vivo!',
        isTheoryStep: true,
        instruction:
          'Mira el lienzo: los paquetes de PC-Movil ya no se marcan en rojo, ahora viajan en color esmeralda con etiqueta HTTPS y en Cabeceras muestran "TLS 1.3 CIFRADO" en el puerto :443.',
        theory:
          'Observar el tráfico en vivo te permite detectar al instante qué usuario usa conexiones inseguras (HTTP) o qué puerto está bloqueado.',
      },
      {
        id: 'f6_s4',
        title: '4. Verifica y completa la lección',
        instruction:
          'Pulsa "Verificar Objetivos" para confirmar que tanto HTTP como HTTPS responden correctamente en tiempo real.',
        targetId: 'verify-button',
        calloutLabel: 'Pulsa para verificar',
      },
    ],
    stepsGuide: [
      'Abre el panel "Paquetes" y observa el tráfico en vivo: HTTP (:80) funciona, pero HTTPS (:443) falla con PORT_443_CLOSED.',
      'Selecciona SRV-Portal y activa "Servicio Web HTTPS / TLS (Puerto 443)" (o ejecuta "https on" en CLI).',
      'Observa los nuevos pulsos verdes HTTPS en el lienzo y pulsa Verificar Objetivos.',
    ],
    hints: [
      'En el Inspector de SRV-Portal, pestaña Configuración, encontrarás el interruptor "Servicio Web HTTPS / TLS (Puerto 443)".',
      'Si el flujo avanza rápido en el Inspector de Paquetes, pulsa "Pausar Vivo" para leer las cabeceras de TCP :80 y :443.',
    ],
    recommendedCommands: ['https on', 'show services', 'curl https://192.168.1.80'],
    initialTopology: buildFundNet06(),
    assertions: [
      {
        id: 'fn6_a1',
        description: 'PC-Navegador navega por HTTP (puerto 80) hacia SRV-Portal',
        type: 'reachability',
        fromDeviceName: 'PC-Navegador',
        toTarget: 'SRV-Portal',
        protocol: 'HTTP',
        expected: true,
      },
      {
        id: 'fn6_a2',
        description: 'PC-Movil navega por HTTPS cifrado (puerto 443) hacia SRV-Portal',
        type: 'reachability',
        fromDeviceName: 'PC-Movil',
        toTarget: 'SRV-Portal',
        protocol: 'HTTPS',
        expected: true,
      },
    ],
  },
];


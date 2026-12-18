/**
 * @file templates.ts
 * @description Plantillas listas para usar en Modo Libre (desde lienzo vacío hasta red corporativa).
 */

import { NetworkTopology } from '../types/network';
import { createDevice } from '../engine/deviceFactory';

export interface FreeTemplate {
  id: string;
  name: string;
  description: string;
  build: () => NetworkTopology;
}

export const FREE_TEMPLATES: FreeTemplate[] = [
  {
    id: 'tpl-empty',
    name: 'Lienzo Vacío',
    description: 'Comienza desde cero agregando tus propios equipos, cables y políticas.',
    build: () => ({ devices: [], links: [] }),
  },
  {
    id: 'tpl-basic-lan',
    name: 'LAN de Oficina (Switch + 3 PCs)',
    description: 'Red local en 192.168.1.0/24 lista para probar ARP, Ping y tabla MAC.',
    build: () => {
      const sw = createDevice('switch', 380, 140, [], 'SW-Oficina');
      const pc1 = createDevice('pc', 180, 320, [sw], 'PC-1');
      const pc2 = createDevice('pc', 380, 350, [sw, pc1], 'PC-2');
      const pc3 = createDevice('pc', 580, 320, [sw, pc1, pc2], 'PC-3');
      pc1.interfaces[0].ip = '192.168.1.10';
      pc1.interfaces[0].cidr = 24;
      pc2.interfaces[0].ip = '192.168.1.20';
      pc2.interfaces[0].cidr = 24;
      pc3.interfaces[0].ip = '192.168.1.30';
      pc3.interfaces[0].cidr = 24;
      return {
        devices: [sw, pc1, pc2, pc3],
        links: [
          { id: 'tl1', fromDeviceId: pc1.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/1', media: 'cat6' },
          { id: 'tl2', fromDeviceId: pc2.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/2', media: 'cat6' },
          { id: 'tl3', fromDeviceId: pc3.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/3', media: 'cat6' },
        ],
      };
    },
  },
  {
    id: 'tpl-enterprise-nat',
    name: 'Red Corporativa con VLANs y NAT',
    description: 'Topología completa con Router-on-a-Stick, Switch Trunk, Servidor DHCP/DNS/HTTP y salida WAN.',
    build: () => {
      const wan = createDevice('wan', 640, 110, [], 'WAN-Publica');
      const rtr = createDevice('router', 430, 110, [wan], 'RTR-Gateway');
      const sw = createDevice('switch', 260, 230, [wan, rtr], 'SW-Core');
      const srv = createDevice('server', 120, 110, [wan, rtr, sw], 'SRV-Corp');
      const pc1 = createDevice('pc', 150, 370, [wan, rtr, sw, srv], 'PC-Ventas');
      const pc2 = createDevice('pc', 370, 370, [wan, rtr, sw, srv, pc1], 'PC-Tech');

      sw.interfaces[0].switchMode = 'access';
      sw.interfaces[0].accessVlan = 10;
      sw.interfaces[1].switchMode = 'access';
      sw.interfaces[1].accessVlan = 20;
      sw.interfaces[2].switchMode = 'access';
      sw.interfaces[2].accessVlan = 10;
      sw.interfaces[3].switchMode = 'trunk';
      sw.interfaces[3].allowedVlans = [10, 20];

      rtr.interfaces[0].subinterfaces = [
        { id: 's10', vlanId: 10, ip: '10.10.10.1', cidr: 24, adminUp: true },
        { id: 's20', vlanId: 20, ip: '10.10.20.1', cidr: 24, adminUp: true },
      ];
      rtr.interfaces[1].ip = '203.0.113.1';
      rtr.interfaces[1].cidr = 24;
      rtr.natRules = [
        { id: 'nr1', type: 'snat', sourceCidr: '10.10.0.0/16', outInterface: 'eth1' },
      ];

      srv.interfaces[0].ip = '10.10.10.5';
      srv.interfaces[0].cidr = 24;
      srv.defaultGateway = '10.10.10.1';
      srv.services = {
        httpEnabled: true,
        httpTitle: 'Portal Corporativo NetLab',
        dnsEnabled: true,
        dnsRecords: [{ hostname: 'portal.corp.local', ip: '10.10.10.5' }],
      };

      pc1.interfaces[0].ip = '10.10.10.10';
      pc1.interfaces[0].cidr = 24;
      pc1.defaultGateway = '10.10.10.1';
      pc1.dnsServer = '10.10.10.5';

      pc2.interfaces[0].ip = '10.10.20.10';
      pc2.interfaces[0].cidr = 24;
      pc2.defaultGateway = '10.10.20.1';
      pc2.dnsServer = '10.10.10.5';

      return {
        devices: [wan, rtr, sw, srv, pc1, pc2],
        links: [
          { id: 'el1', fromDeviceId: pc1.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/1', media: 'cat6' },
          { id: 'el2', fromDeviceId: pc2.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/2', media: 'cat6' },
          { id: 'el3', fromDeviceId: srv.id, fromInterface: 'eth0', toDeviceId: sw.id, toInterface: 'gi0/3', media: 'cat6' },
          { id: 'el4', fromDeviceId: sw.id, fromInterface: 'gi0/4', toDeviceId: rtr.id, toInterface: 'eth0', media: 'fiber' },
          { id: 'el5', fromDeviceId: rtr.id, fromInterface: 'eth1', toDeviceId: wan.id, toInterface: 'wan0', media: 'fiber' },
        ],
      };
    },
  },
];

/**
 * @file deviceFactory.ts
 * @description Fábrica de dispositivos de red preconfigurados con interfaces físicas,
 * direcciones MAC únicas y soporte opcional para perfiles de fabricantes/SO cargados desde complementos.
 */

import {
  CustomDeviceTypeDef,
  DeviceType,
  NetworkDevice,
  NetworkInterface,
  NetworkTopology,
  VendorProfile,
} from '../types/network';
import { createId, generateMac } from './ipUtils';

let macSequence = 100;

function nextMac(): string {
  macSequence += 1;
  return generateMac(macSequence * 7919);
}

/** Construye interfaces físicas estándar según categoría del equipo y prefijo del fabricante */
export function createDefaultInterfaces(
  type: DeviceType,
  interfacePrefix?: string,
  countOverride?: number
): NetworkInterface[] {
  const mkIface = (name: string): NetworkInterface => ({
    id: createId('if'),
    name,
    mac: nextMac(),
    adminUp: true,
    switchMode: 'access',
    accessVlan: 1,
    allowedVlans: [1],
    subinterfaces: [],
  });

  if (countOverride && countOverride > 0) {
    const prefix = interfacePrefix || (type === 'switch' ? 'gi0/' : 'eth');
    const startIdx = prefix === 'ether' || prefix === 'gi0/' ? 1 : 0;
    return Array.from({ length: countOverride }, (_, idx) =>
      mkIface(`${prefix}${startIdx + idx}`)
    );
  }

  switch (type) {
    case 'pc':
      return [mkIface('eth0')];
    case 'server':
      return [mkIface('eth0'), mkIface('eth1')];
    case 'router': {
      const p = interfacePrefix || 'eth';
      const startIdx = p === 'ether' || p === 'gi0/' ? 1 : 0;
      return [
        mkIface(`${p}${startIdx}`),
        mkIface(`${p}${startIdx + 1}`),
        mkIface(`${p}${startIdx + 2}`),
      ];
    }
    case 'switch': {
      const p = interfacePrefix || 'gi0/';
      return [
        mkIface(`${p}1`),
        mkIface(`${p}2`),
        mkIface(`${p}3`),
        mkIface(`${p}4`),
        mkIface(`${p}5`),
        mkIface(`${p}6`),
      ];
    }
    case 'wan':
      return [mkIface('wan0')];
  }
}

/** Instancia un dispositivo nuevo (genérico, basado en perfil de fabricante o nodo personalizado de plugin) */
export function createDevice(
  type: DeviceType,
  x: number,
  y: number,
  existingDevices: NetworkDevice[] = [],
  customName?: string,
  vendorProfile?: VendorProfile,
  customDeviceType?: CustomDeviceTypeDef
): NetworkDevice {
  const resolvedType = customDeviceType?.baseType || type;
  const prefixMap: Record<DeviceType, string> = {
    pc: 'PC',
    switch: 'SW',
    router: 'RTR',
    server: 'SRV',
    wan: 'WAN',
  };

  let nextNum =
    existingDevices.filter((d) =>
      customDeviceType
        ? d.customDeviceTypeId === customDeviceType.id
        : d.type === resolvedType && !d.customDeviceTypeId
    ).length + 1;

  const basePrefix = customDeviceType
    ? (customDeviceType.categoryLabel || customDeviceType.name.slice(0, 3)).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'EXT'
    : vendorProfile
    ? `${vendorProfile.brand.slice(0, 3).toUpperCase()}-${prefixMap[resolvedType]}`
    : prefixMap[resolvedType];

  let candidateName = customName || `${basePrefix}-${nextNum}`;
  while (existingDevices.some((d) => d.name.toLowerCase() === candidateName.toLowerCase())) {
    nextNum += 1;
    candidateName = `${basePrefix}-${nextNum}`;
  }

  const device: NetworkDevice = {
    id: createId(resolvedType),
    name: candidateName,
    type: resolvedType,
    x,
    y,
    customDeviceTypeId: customDeviceType?.id,
    customAttributes: customDeviceType?.defaultAttributes
      ? { ...customDeviceType.defaultAttributes }
      : {},
    pluginData: {},
    vendorProfileId: vendorProfile?.id,
    vendorBrand: customDeviceType?.categoryLabel || vendorProfile?.brand,
    vendorLabel: customDeviceType?.name || vendorProfile?.name,
    vendorColor: customDeviceType?.accentColor || vendorProfile?.accentColor,
    defaultTtl: customDeviceType?.defaultTtl ?? vendorProfile?.defaultTtl ?? 64,
    interfaces: createDefaultInterfaces(
      resolvedType,
      customDeviceType?.interfacePrefix || vendorProfile?.interfacePrefix,
      customDeviceType?.interfaceCount
    ),
    macTable: [],
    arpTable: [],
    routes: [],
    natRules: [],
    natTranslations: [],
    services:
      resolvedType === 'server'
        ? {
            dnsEnabled: false,
            dnsRecords: [],
            httpEnabled: true,
            httpTitle: `${candidateName} Web Service`,
          }
        : {},
    cliHistory: [
      {
        id: createId('cli'),
        kind: 'info',
        text: customDeviceType
          ? `${customDeviceType.name} (${candidateName}) listo. ${customDeviceType.notes || 'Escribe "help" para ver comandos.'}`
          : vendorProfile
          ? `${vendorProfile.welcomeBanner} Escribe "help" para ver comandos.`
          : `${candidateName} listo. Escribe "help" para ver los comandos disponibles.`,
      },
    ],
    commandLog: [],
  };

  if (resolvedType === 'wan') {
    device.interfaces[0].ip = '203.0.113.10';
    device.interfaces[0].cidr = 24;
    device.services = {
      httpEnabled: true,
      httpTitle: 'Public Cloud Endpoint (203.0.113.10)',
      httpsEnabled: true,
      httpsTitle: 'Public Cloud TLS Endpoint (203.0.113.10)',
      tlsCertDomain: 'cloud.public.net',
      dnsEnabled: true,
      dnsRecords: [{ hostname: 'cloud.public.net', ip: '203.0.113.10' }],
    };
  }

  return device;
}

/** Clona profundamente una topología para evitar mutaciones cruzadas */
export function cloneTopology(topology: NetworkTopology): NetworkTopology {
  return JSON.parse(JSON.stringify(topology)) as NetworkTopology;
}

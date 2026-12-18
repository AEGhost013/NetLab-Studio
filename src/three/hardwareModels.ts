/**
 * @file hardwareModels.ts
 * @description Generador procedural de modelos 3D compuestos (5-9 piezas PBR por equipo)
 * anclados en el suelo (y = 0), más texturas Canvas procedurales sin dependencias externas.
 */

import * as THREE from 'three';
import { DeviceType } from '../types/network';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return `rgba(56, 189, 248, ${alpha})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Crea textura procedural de suelo técnico con grilla y marcadores de coordenadas */
export function createFloorGridTexture(
  maxAnisotropy: number,
  floorHex = '#090F1D',
  gridHex = '#38BDF8'
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = floorHex;
  ctx.fillRect(0, 0, size, size);

  // Sub-grilla fina
  ctx.strokeStyle = hexToRgba(gridHex, 0.09);
  ctx.lineWidth = 1;
  for (let i = 0; i <= size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Borde principal del módulo
  ctx.strokeStyle = hexToRgba(gridHex, 0.24);
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, size, size);

  // Marcadores de esquina
  ctx.fillStyle = hexToRgba(gridHex, 0.35);
  ctx.fillRect(0, 0, 8, 2);
  ctx.fillRect(0, 0, 2, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Crea textura de pantalla para PCs según color de marca/SO */
function createMonitorScreenTexture(accentHex: string, label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0B1324';
  ctx.fillRect(0, 0, 256, 160);

  // Barra superior simulada
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 256, 18);

  // Líneas de consola simulada
  ctx.fillStyle = '#38BDF8';
  ctx.font = 'bold 14px monospace';
  ctx.fillText(`> ${label.slice(0, 14)}`, 12, 42);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '11px monospace';
  ctx.fillText('ETH0: LINK UP', 12, 68);
  ctx.fillText('L2/L3 ACTIVE', 12, 88);
  ctx.fillStyle = '#10B981';
  ctx.fillText('STATUS: READY', 12, 114);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crea textura de sombra de contacto suave para el suelo bajo cada equipo */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const DEFAULT_ACCENTS: Record<DeviceType, string> = {
  pc: '#38BDF8',
  switch: '#10B981',
  router: '#F59E0B',
  server: '#818CF8',
  wan: '#06B6D4',
};

/** Construye un grupo 3D compuesto (5-9 partes) con pivote en el centro de la base (y = 0) */
export function buildDeviceModelGroup(
  type: DeviceType,
  deviceId: string,
  label: string,
  accentHex?: string,
  chassisHex?: string
): THREE.Group {
  const accent = accentHex || DEFAULT_ACCENTS[type];
  const group = new THREE.Group();
  group.userData.deviceId = deviceId;

  const darkChassisMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(chassisHex || '#1E293B'),
    roughness: 0.42,
    metalness: 0.65,
  });

  const matteDarkMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.78,
    metalness: 0.15,
  });

  const brushedMetalMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.25,
    metalness: 0.88,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accent),
    emissive: new THREE.Color(accent),
    emissiveIntensity: 0.55,
    roughness: 0.3,
    metalness: 0.4,
  });

  const ledGreenMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x10b981,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });

  // 1. Placa base de estación en el suelo (contact grounding)
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.08, 24), matteDarkMat);
  pad.position.y = 0.04;
  pad.receiveShadow = true;
  group.add(pad);

  // Aro de selección (se muestra/intensifica al seleccionar o pasar hover)
  const selectRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accent),
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
  });
  const selectRing = new THREE.Mesh(new THREE.RingGeometry(1.28, 1.44, 32), selectRingMat);
  selectRing.rotation.x = -Math.PI / 2;
  selectRing.position.y = 0.03;
  selectRing.name = 'selection-ring';
  group.add(selectRing);

  if (type === 'pc') {
    // Monitor + Torre lateral + Teclado
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.95, 0.85), darkChassisMat);
    tower.position.set(0.65, 0.55, -0.1);
    tower.castShadow = true;
    group.add(tower);

    const towerStrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.05), accentMat);
    towerStrip.position.set(0.65, 0.56, 0.33);
    group.add(towerStrip);

    const standBase = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.07, 0.5), brushedMetalMat);
    standBase.position.set(-0.22, 0.11, -0.08);
    standBase.castShadow = true;
    group.add(standBase);

    const standNeck = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.45, 0.12), brushedMetalMat);
    standNeck.position.set(-0.22, 0.35, -0.18);
    standNeck.castShadow = true;
    group.add(standNeck);

    const monitorBody = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.8, 0.1), darkChassisMat);
    monitorBody.position.set(-0.22, 0.82, -0.12);
    monitorBody.castShadow = true;
    group.add(monitorBody);

    const screenTex = createMonitorScreenTexture(accent, label);
    const screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      emissiveMap: screenTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.55,
      roughness: 0.2,
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.68), screenMat);
    screen.position.set(-0.22, 0.82, -0.065);
    group.add(screen);

    const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.05, 0.32), matteDarkMat);
    keyboard.position.set(-0.22, 0.1, 0.45);
    group.add(keyboard);
  } else if (type === 'switch') {
    // Chasis 1.5U de rack con bahía de puertos y LEDs
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.45, 1.1), darkChassisMat);
    body.position.y = 0.3;
    body.castShadow = true;
    group.add(body);

    const topPlate = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.05, 0.96), brushedMetalMat);
    topPlate.position.y = 0.54;
    group.add(topPlate);

    const faceAccent = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.07, 0.06), accentMat);
    faceAccent.position.set(0, 0.44, 0.54);
    group.add(faceAccent);

    // 6 puertos RJ45 frontales
    for (let i = 0; i < 6; i++) {
      const port = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.08), matteDarkMat);
      port.position.set(-0.68 + i * 0.27, 0.24, 0.54);
      group.add(port);

      const led = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.04), ledGreenMat);
      led.position.set(-0.68 + i * 0.27, 0.34, 0.55);
      group.add(led);
    }

    // Orejas de rack
    const earL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 0.14), brushedMetalMat);
    earL.position.set(-1.0, 0.3, 0.48);
    group.add(earL);
    const earR = earL.clone();
    earR.position.x = 1.0;
    group.add(earR);
  } else if (type === 'router') {
    // Chasis router con antenas articuladas y panel frontal
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.48, 1.15), darkChassisMat);
    body.position.y = 0.32;
    body.castShadow = true;
    group.add(body);

    const bevelCap = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 0.98), brushedMetalMat);
    bevelCap.position.y = 0.58;
    group.add(bevelCap);

    const badgeStrip = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.06), accentMat);
    badgeStrip.position.set(0, 0.44, 0.57);
    group.add(badgeStrip);

    // 2 antenas traseras
    [-0.52, 0.52].forEach((ax) => {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.14, 12), brushedMetalMat);
      collar.position.set(ax, 0.62, -0.42);
      group.add(collar);

      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 0.95, 12), matteDarkMat);
      antenna.position.set(ax, 1.1, -0.45);
      antenna.rotation.x = -0.14;
      antenna.castShadow = true;
      group.add(antenna);
    });

    // LEDs de actividad frontales
    for (let i = 0; i < 3; i++) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.05), ledGreenMat);
      led.position.set(-0.4 + i * 0.4, 0.24, 0.57);
      group.add(led);
    }
  } else if (type === 'server') {
    // Torre servidor vertical con bahías de discos
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.65, 1.25), darkChassisMat);
    chassis.position.y = 0.9;
    chassis.castShadow = true;
    group.add(chassis);

    const topCap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 1.15), brushedMetalMat);
    topCap.position.y = 1.75;
    group.add(topCap);

    const vertBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.4, 0.06), accentMat);
    vertBeacon.position.set(-0.42, 0.92, 0.62);
    group.add(vertBeacon);

    // 4 bahías hot-swap frontales
    for (let i = 0; i < 4; i++) {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.07), matteDarkMat);
      bay.position.set(0.06, 0.42 + i * 0.29, 0.62);
      group.add(bay);

      const bayLed = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.04), ledGreenMat);
      bayLed.position.set(0.32, 0.42 + i * 0.29, 0.66);
      group.add(bayLed);
    }
  } else {
    // WAN: Pedestal + núcleo icosaédrico + anillo orbital giratorio
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.42, 0.65, 16), brushedMetalMat);
    pillar.position.y = 0.4;
    pillar.castShadow = true;
    group.add(pillar);

    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 1), accentMat);
    core.position.y = 1.18;
    core.name = 'wan-core';
    core.castShadow = true;
    group.add(core);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.055, 12, 36), brushedMetalMat);
    ring.position.y = 1.18;
    ring.rotation.x = Math.PI / 3;
    ring.name = 'wan-ring';
    group.add(ring);
  }

  // Caja invisible de colisión amplia para raycasting rápido y cómodo con un solo clic
  const hitbox = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 2.0, 2.3),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitbox.position.y = 0.95;
  hitbox.userData.deviceId = deviceId;
  hitbox.name = 'hitbox';
  group.add(hitbox);

  return group;
}

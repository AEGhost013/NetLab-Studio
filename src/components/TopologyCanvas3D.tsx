/**
 * @file TopologyCanvas3D.tsx
 * @description Escenario 3D interactivo tipo videojuego con Three.js para simular la red:
 * - Modelos 3D compuestos por marca/tipo (MikroTik, Cisco, Windows, Linux, etc.)
 * - Selección limpia con un solo clic (sin el bug de mantener presionado)
 * - Arrastre fluido de equipos sobre el suelo 3D sincronizado con las coordenadas de topología
 * - Cableado 3D curvo (Cat6 / Fibra) puerto a puerto y animación de paquetes viajando por los cables
 * - Soporte de detección Software WebGL (SwiftShader), RoomEnvironment y controles de cámara
 */

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AlertTriangle, Lock, Plus, RotateCcw, Unlink } from 'lucide-react';
import {
  LinkMediaType,
  LivePacketPulse,
  NetworkDevice,
  NetworkLink,
  NetworkTopology,
  PacketHopStep,
  ThemeDefinition,
} from '../types/network';
import { findLinkOnInterface } from '../engine/networkEngine';
import { evaluateLinkPhysicalStatus } from '../engine/physicalArchitecture';
import {
  buildDeviceModelGroup,
  createContactShadowTexture,
  createFloorGridTexture,
} from '../three/hardwareModels';
import { CanvasTool } from './TopologyCanvas';

interface TopologyCanvas3DProps {
  topology: NetworkTopology;
  activeTheme: ThemeDefinition;
  selectedDeviceId: string | null;
  selectedLinkId: string | null;
  activeTool: CanvasTool;
  activeStep: PacketHopStep | null;
  pingSourceId: string | null;
  onSelectDevice: (id: string | null) => void;
  onSelectLink: (id: string | null) => void;
  onMoveDevice: (id: string, x: number, y: number) => void;
  onCreateLink: (
    fromDeviceId: string,
    fromInterface: string,
    toDeviceId: string,
    toInterface: string,
    media: LinkMediaType
  ) => void;
  onDeleteLink: (linkId: string) => void;
  onQuickPingStep: (deviceId: string) => void;
  onUpdateLinkWaypoints?: (linkId: string, waypoints: Array<{ x: number; y: number }>) => void;
  onToggleLinkMedia?: (linkId: string) => void;
  onChangeLinkInterfaces?: (linkId: string, side: 'from' | 'to', nextInterface: string) => void;
  livePulses?: LivePacketPulse[];
}

interface ScreenLabel {
  id: string;
  name: string;
  ipLabel: string;
  brand?: string;
  positionLocked?: boolean;
  x: number;
  y: number;
  visible: boolean;
}

// Conversión bidireccional entre coordenadas 2D del lienzo (px) y mundo 3D (unidades métricas)
const SCALE_2D_TO_3D = 0.025;
const CENTER_2D_X = 380;
const CENTER_2D_Y = 230;

function toWorldPos(dev: NetworkDevice): { wx: number; wz: number } {
  return {
    wx: (dev.x - CENTER_2D_X) * SCALE_2D_TO_3D,
    wz: (dev.y - CENTER_2D_Y) * SCALE_2D_TO_3D,
  };
}

function to2DPos(wx: number, wz: number): { x: number; y: number } {
  return {
    x: Math.round(wx / SCALE_2D_TO_3D + CENTER_2D_X),
    y: Math.round(wz / SCALE_2D_TO_3D + CENTER_2D_Y),
  };
}

function toWorldFrom2DCenter(x: number, y: number): { wx: number; wz: number } {
  return {
    wx: (x - 66 - CENTER_2D_X) * SCALE_2D_TO_3D,
    wz: (y - 38 - CENTER_2D_Y) * SCALE_2D_TO_3D,
  };
}

// Helpers reutilizables fuera del loop para evitar Garbage Collection por frame
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();
const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _intersectPt = new THREE.Vector3();
const _projVec = new THREE.Vector3();

export const TopologyCanvas3D: React.FC<TopologyCanvas3DProps> = ({
  topology,
  activeTheme,
  selectedDeviceId,
  selectedLinkId,
  activeTool,
  activeStep,
  pingSourceId,
  onSelectDevice,
  onSelectLink,
  onMoveDevice,
  onCreateLink,
  onDeleteLink,
  onQuickPingStep,
  onUpdateLinkWaypoints,
  onToggleLinkMedia,
  onChangeLinkInterfaces,
  livePulses = [],
}) => {
  const mountRef = useRef<HTMLDivElement>(null);

  const [wirePending, setWirePending] = useState<{
    deviceId: string;
    interfaceName: string;
  } | null>(null);

  const [wireNotice, setWireNotice] = useState<string | null>(null);

  const [portPicker, setPortPicker] = useState<{
    deviceId: string;
    role: 'source' | 'target';
    screenX: number;
    screenY: number;
  } | null>(null);

  const [screenLabels, setScreenLabels] = useState<ScreenLabel[]>([]);
  const [contextLost, setContextLost] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<'iso' | 'top' | 'focus'>('iso');

  // Referencias mutables para evitar reconstruir la escena WebGL al cambiar estado React
  const stateRef = useRef({
    topology,
    activeTheme,
    selectedDeviceId,
    selectedLinkId,
    activeTool,
    activeStep,
    pingSourceId,
    wirePending,
    livePulses,
  });
  stateRef.current = {
    topology,
    activeTheme,
    selectedDeviceId,
    selectedLinkId,
    activeTool,
    activeStep,
    pingSourceId,
    wirePending,
    livePulses,
  };

  const callbacksRef = useRef({
    onSelectDevice,
    onSelectLink,
    onMoveDevice,
    onQuickPingStep,
    onCreateLink,
  });
  callbacksRef.current = {
    onSelectDevice,
    onSelectLink,
    onMoveDevice,
    onQuickPingStep,
    onCreateLink,
  };

  const sceneCtxRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    deviceGroups: Map<string, { group: THREE.Group; signature: string }>;
    linkCurves: Map<string, { mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3 }>;
    packetMesh: THREE.Mesh;
    livePulsePool: THREE.Mesh[];
    packetProgress: number;
    lastActiveStepKey: string;
    desiredCamPos: THREE.Vector3 | null;
    desiredTarget: THREE.Vector3 | null;
    syncTopologyToScene: () => void;
    syncThemeToScene: () => void;
  } | null>(null);

  const isWiringTool = activeTool === 'wire-cat6' || activeTool === 'wire-fiber';
  const wireMedia: LinkMediaType = activeTool === 'wire-fiber' ? 'fiber' : 'cat6';

  // Inicialización única del motor Three.js
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 500);
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const initTheme = stateRef.current.activeTheme;
    scene.background = new THREE.Color(initTheme.colors.sceneBg);
    scene.fog = new THREE.FogExp2(initTheme.colors.sceneBg, 0.022);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || 800) / (container.clientHeight || 500),
      0.1,
      120
    );
    camera.position.set(0, 12.5, 13.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 5;
    controls.maxDistance = 32;
    controls.target.set(0, 0, 0);

    // Iluminación de estudio de 3 puntos (Key cálida + Hemisphere fría + Rim)
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.7);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.5);
    keyLight.position.set(10, 16, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -16;
    keyLight.shadow.camera.right = 16;
    keyLight.shadow.camera.top = 16;
    keyLight.shadow.camera.bottom = -16;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(new THREE.Color(initTheme.colors.accent), 0.65);
    rimLight.position.set(-12, 8, -10);
    scene.add(rimLight);

    // Suelo técnico infinito visual con grilla procedural
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    let floorTex = createFloorGridTexture(
      maxAniso,
      initTheme.colors.sceneFloor,
      initTheme.colors.gridLine
    );
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.25,
    });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const contactShadowTex = createContactShadowTexture();

    const floorplanLayerGroup = new THREE.Group();
    const devicesLayerGroup = new THREE.Group();
    const linksLayerGroup = new THREE.Group();
    scene.add(floorplanLayerGroup);
    scene.add(devicesLayerGroup);
    scene.add(linksLayerGroup);
    let lastFloorplanSig = '';

    // Esfera de paquete animado 3D
    const packetMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    });
    const packetMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), packetMat);
    packetMesh.visible = false;
    scene.add(packetMesh);

    // Pool reutilizable de esferas para tráfico HTTP/HTTPS en tiempo real
    const livePulseGeo = new THREE.SphereGeometry(0.17, 12, 12);
    const livePulsePool: THREE.Mesh[] = Array.from({ length: 12 }, () => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x10b981,
        emissiveIntensity: 1.45,
        roughness: 0.2,
      });
      const m = new THREE.Mesh(livePulseGeo, mat);
      m.visible = false;
      scene.add(m);
      return m;
    });

    // Línea elástica reutilizable para previsualizar el arrastre de cable en 3D
    const previewWireGeo = new THREE.BufferGeometry();
    previewWireGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, 0, 0]), 3)
    );
    const previewWireMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
    });
    const previewWireLine = new THREE.Line(previewWireGeo, previewWireMat);
    previewWireLine.visible = false;
    previewWireLine.frustumCulled = false;
    scene.add(previewWireLine);

    const deviceGroups = new Map<string, { group: THREE.Group; signature: string }>();
    const linkCurves = new Map<string, { mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3 }>();

    const syncTopologyToScene = () => {
      const {
        topology: topo,
        activeTheme: theme,
        selectedDeviceId: selDev,
        selectedLinkId: selLink,
        pingSourceId: pingSrc,
        wirePending: wp,
      } = stateRef.current;

      const aliveDevIds = new Set(topo.devices.map((d) => d.id));
      for (const [id, entry] of deviceGroups.entries()) {
        if (!aliveDevIds.has(id)) {
          devicesLayerGroup.remove(entry.group);
          deviceGroups.delete(id);
        }
      }

      for (const dev of topo.devices) {
        const sig = `${dev.type}:${dev.vendorProfileId || ''}:${dev.vendorColor || ''}:${theme.colors.chassis}:${dev.name}`;
        let entry = deviceGroups.get(dev.id);
        if (!entry || entry.signature !== sig) {
          if (entry) devicesLayerGroup.remove(entry.group);
          const group = buildDeviceModelGroup(
            dev.type,
            dev.id,
            dev.name,
            dev.vendorColor,
            theme.colors.chassis
          );
          const shadowPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(2.6, 2.6),
            new THREE.MeshBasicMaterial({
              map: contactShadowTex,
              transparent: true,
              depthWrite: false,
              opacity: 0.55,
            })
          );
          shadowPlane.rotation.x = -Math.PI / 2;
          shadowPlane.position.y = 0.012;
          group.add(shadowPlane);

          devicesLayerGroup.add(group);
          entry = { group, signature: sig };
          deviceGroups.set(dev.id, entry);
        }

        const { wx, wz } = toWorldPos(dev);
        entry.group.position.set(wx, 0, wz);

        // Actualizar aro de selección / wiring / ping
        const ring = entry.group.getObjectByName('selection-ring') as THREE.Mesh | undefined;
        if (ring) {
          const mat = ring.material as THREE.MeshBasicMaterial;
          if (dev.id === selDev) {
            mat.color.set(theme.colors.accent);
            mat.opacity = 0.9;
          } else if (dev.id === wp?.deviceId || dev.id === pingSrc) {
            mat.color.setHex(0xf59e0b);
            mat.opacity = 0.9;
          } else {
            mat.opacity = 0;
          }
        }
      }

      // Sincronizar plano arquitectónico 3D (salas, racks MDF/IDF y muros con ductos)
      const fpSig = topo.floorplan
        ? `${topo.floorplan.rooms.length}:${topo.floorplan.racks.length}:${topo.floorplan.walls.length}:${topo.devices.map((d) => `${d.x},${d.y}`).join(';')}`
        : '';
      if (fpSig !== lastFloorplanSig) {
        lastFloorplanSig = fpSig;
        while (floorplanLayerGroup.children.length > 0) {
          const child = floorplanLayerGroup.children.pop()!;
          floorplanLayerGroup.remove(child);
          if ((child as THREE.Mesh).geometry) (child as THREE.Mesh).geometry.dispose();
          const mat = (child as THREE.Mesh).material;
          if (mat && !Array.isArray(mat)) mat.dispose();
        }

        if (topo.floorplan) {
          const roomColors: Record<string, number> = {
            mdf: 0x0c4a6e,
            idf: 0x064e3b,
            server_room: 0x312e81,
            hallway: 0x1e293b,
            yard: 0x451a03,
            warehouse: 0x1e293b,
            office: 0x0f172a,
          };

          for (const room of topo.floorplan.rooms) {
            const w3 = room.width * SCALE_2D_TO_3D;
            const d3 = room.height * SCALE_2D_TO_3D;
            const center = toWorldFrom2DCenter(
              room.x + room.width / 2,
              room.y + room.height / 2
            );
            const slab = new THREE.Mesh(
              new THREE.BoxGeometry(w3, 0.03, d3),
              new THREE.MeshStandardMaterial({
                color: roomColors[room.roomType] ?? 0x1e293b,
                roughness: 0.85,
                metalness: 0.15,
                transparent: true,
                opacity: 0.55,
              })
            );
            slab.position.set(center.wx, 0.015, center.wz);
            slab.receiveShadow = true;
            floorplanLayerGroup.add(slab);
          }

          for (const rack of topo.floorplan.racks) {
            const w3 = rack.width * SCALE_2D_TO_3D;
            const d3 = rack.height * SCALE_2D_TO_3D;
            const h3 = 1.45;
            const center = toWorldFrom2DCenter(
              rack.x + rack.width / 2,
              rack.y + rack.height / 2
            );
            const rackFrame = new THREE.LineSegments(
              new THREE.EdgesGeometry(new THREE.BoxGeometry(w3, h3, d3)),
              new THREE.LineBasicMaterial({
                color: rack.rackType === 'MDF' ? 0x38bdf8 : 0x10b981,
              })
            );
            rackFrame.position.set(center.wx, h3 / 2, center.wz);
            floorplanLayerGroup.add(rackFrame);
          }

          for (const wall of topo.floorplan.walls) {
            const openings = [...(wall.conduitOpenings || [])].sort(
              (a, b) => a.startRatio - b.startRatio
            );
            const lerp2D = (r: number) => ({
              x: wall.x1 + (wall.x2 - wall.x1) * r,
              y: wall.y1 + (wall.y2 - wall.y1) * r,
            });
            const addWallSeg = (rA: number, rB: number, isConduit: boolean) => {
              if (rB - rA <= 0.005) return;
              const p1 = lerp2D(rA);
              const p2 = lerp2D(rB);
              const w1 = toWorldFrom2DCenter(p1.x, p1.y);
              const w2 = toWorldFrom2DCenter(p2.x, p2.y);
              const segLen = Math.hypot(w2.wx - w1.wx, w2.wz - w1.wz);
              const angle = -Math.atan2(w2.wz - w1.wz, w2.wx - w1.wx);
              const midX = (w1.wx + w2.wx) / 2;
              const midZ = (w1.wz + w2.wz) / 2;

              if (isConduit) {
                const portal = new THREE.Mesh(
                  new THREE.BoxGeometry(segLen, 0.08, 0.22),
                  new THREE.MeshStandardMaterial({
                    color: 0x10b981,
                    emissive: 0x10b981,
                    emissiveIntensity: 0.45,
                  })
                );
                portal.position.set(midX, 0.05, midZ);
                portal.rotation.y = angle;
                floorplanLayerGroup.add(portal);
              } else {
                const wallMesh = new THREE.Mesh(
                  new THREE.BoxGeometry(segLen, 1.35, 0.14),
                  new THREE.MeshStandardMaterial({
                    color: wall.strictBlock ? 0x9f1239 : 0xc2410c,
                    transparent: true,
                    opacity: 0.48,
                    roughness: 0.7,
                  })
                );
                wallMesh.position.set(midX, 0.675, midZ);
                wallMesh.rotation.y = angle;
                floorplanLayerGroup.add(wallMesh);
              }
            };

            let cursor = 0;
            for (const op of openings) {
              addWallSeg(cursor, op.startRatio, false);
              addWallSeg(op.startRatio, op.endRatio, true);
              cursor = op.endRatio;
            }
            addWallSeg(cursor, 1, false);
          }
        }
      }

      // Sincronizar cables curvos 3D
      for (const entry of linkCurves.values()) {
        linksLayerGroup.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        (entry.mesh.material as THREE.Material).dispose();
      }
      linkCurves.clear();

      for (const link of topo.links) {
        const devA = topo.devices.find((d) => d.id === link.fromDeviceId);
        const devB = topo.devices.find((d) => d.id === link.toDeviceId);
        if (!devA || !devB) continue;

        const pA = toWorldPos(devA);
        const pB = toWorldPos(devB);
        const start = new THREE.Vector3(pA.wx, 0.34, pA.wz);
        const end = new THREE.Vector3(pB.wx, 0.34, pB.wz);

        const curvePoints: THREE.Vector3[] = [start];
        if (link.waypoints && link.waypoints.length > 0) {
          for (const wp of link.waypoints) {
            const wPos = toWorldFrom2DCenter(wp.x, wp.y);
            curvePoints.push(new THREE.Vector3(wPos.wx, 0.14, wPos.wz));
          }
        } else {
          const mid = start.clone().lerp(end, 0.5);
          mid.y = 0.08;
          curvePoints.push(mid);
        }
        curvePoints.push(end);

        const curve = new THREE.CatmullRomCurve3(curvePoints);
        const tubeGeo = new THREE.TubeGeometry(
          curve,
          Math.max(20, curvePoints.length * 10),
          link.media === 'fiber' ? 0.055 : 0.045,
          8,
          false
        );

        const ifA = devA.interfaces.find((i) => i.name === link.fromInterface);
        const ifB = devB.interfaces.find((i) => i.name === link.toInterface);
        const isUp = Boolean(ifA?.adminUp && ifB?.adminUp);
        const isSel = link.id === selLink;
        const phys = topo.floorplan ? evaluateLinkPhysicalStatus(link, topo) : null;
        const hasPhysError = Boolean(
          phys && (phys.exceedsCat6Limit || phys.blockedByWall)
        );
        const hasWallPenalty = Boolean(
          phys && !phys.blockedByWall && phys.wallViolations.length > 0
        );

        const accentColor = new THREE.Color(theme.colors.accent).getHex();
        const colorHex = hasPhysError
          ? 0xef4444
          : hasWallPenalty
          ? 0xf97316
          : isSel
          ? accentColor
          : !isUp
          ? 0x475569
          : link.media === 'fiber'
          ? 0xf59e0b
          : accentColor;

        const tubeMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: isSel || hasPhysError ? 0.65 : isUp ? 0.2 : 0,
          roughness: 0.35,
          metalness: 0.5,
        });

        const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
        tubeMesh.userData.linkId = link.id;
        linksLayerGroup.add(tubeMesh);
        linkCurves.set(link.id, { mesh: tubeMesh, curve });
      }
    };

    const syncThemeToScene = () => {
      const t = stateRef.current.activeTheme;
      scene.background = new THREE.Color(t.colors.sceneBg);
      scene.fog = new THREE.FogExp2(t.colors.sceneBg, 0.022);
      rimLight.color.set(t.colors.accent);
      const nextFloorTex = createFloorGridTexture(maxAniso, t.colors.sceneFloor, t.colors.gridLine);
      floorMat.map = nextFloorTex;
      floorMat.needsUpdate = true;
      floorTex.dispose();
      floorTex = nextFloorTex;
      syncTopologyToScene();
    };

    sceneCtxRef.current = {
      scene,
      camera,
      controls,
      deviceGroups,
      linkCurves,
      packetMesh,
      livePulsePool,
      packetProgress: 0,
      lastActiveStepKey: '',
      desiredCamPos: null,
      desiredTarget: null,
      syncTopologyToScene,
      syncThemeToScene,
    };

    syncTopologyToScene();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Cancelar transiciones automáticas de cámara si el usuario interactúa manualmente
    controls.addEventListener('start', () => {
      if (sceneCtxRef.current) {
        sceneCtxRef.current.desiredCamPos = null;
        sceneCtxRef.current.desiredTarget = null;
      }
    });

    // Raycasting limpio de un solo clic, arrastre de equipos y arrastre de cables 3D
    let dragDeviceId: string | null = null;
    let dragWireSourceId: string | null = null;
    let hoverWireTargetId: string | null = null;
    let downX = 0;
    let downY = 0;
    let didDrag = false;

    const getHitInfo = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);

      const devTargets: THREE.Object3D[] = [];
      for (const entry of deviceGroups.values()) {
        const hb = entry.group.getObjectByName('hitbox');
        if (hb) devTargets.push(hb);
      }
      const devHits = _raycaster.intersectObjects(devTargets, false);
      if (devHits.length > 0) {
        return { deviceId: devHits[0].object.userData.deviceId as string, rect };
      }

      const linkTargets = Array.from(linkCurves.values()).map((l) => l.mesh);
      const linkHits = _raycaster.intersectObjects(linkTargets, false);
      if (linkHits.length > 0) {
        return { linkId: linkHits[0].object.userData.linkId as string, rect };
      }

      return { rect };
    };

    const cancelActiveDrag = () => {
      if (dragWireSourceId) {
        previewWireLine.visible = false;
        dragWireSourceId = null;
        hoverWireTargetId = null;
        controls.enabled = true;
        syncTopologyToScene();
      }
      if (dragDeviceId) {
        dragDeviceId = null;
        controls.enabled = true;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!e.isPrimary) {
        cancelActiveDrag();
        return;
      }
      if (e.button !== 0) return;
      downX = e.clientX;
      downY = e.clientY;
      didDrag = false;

      const hit = getHitInfo(e.clientX, e.clientY);
      const tool = stateRef.current.activeTool;
      const isWire = tool === 'wire-cat6' || tool === 'wire-fiber';
      if (hit.deviceId && tool === 'select') {
        const hitDev = stateRef.current.topology.devices.find((d) => d.id === hit.deviceId);
        if (!hitDev?.positionLocked) {
          dragDeviceId = hit.deviceId;
          controls.enabled = false;
        }
      } else if (hit.deviceId && isWire && !stateRef.current.wirePending) {
        dragWireSourceId = hit.deviceId;
        hoverWireTargetId = null;
        controls.enabled = false;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      if (dragWireSourceId) {
        const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
        if (dist > 6) didDrag = true;
        if (!didDrag) return;

        const srcDev = stateRef.current.topology.devices.find((d) => d.id === dragWireSourceId);
        if (!srcDev) return;

        const srcW = toWorldPos(srcDev);
        const hit = getHitInfo(e.clientX, e.clientY);
        const prevHover = hoverWireTargetId;
        hoverWireTargetId =
          hit.deviceId && hit.deviceId !== dragWireSourceId ? hit.deviceId : null;

        let endX = srcW.wx;
        let endZ = srcW.wz;
        if (hoverWireTargetId) {
          const tgtDev = stateRef.current.topology.devices.find(
            (d) => d.id === hoverWireTargetId
          );
          if (tgtDev) {
            const tgtW = toWorldPos(tgtDev);
            endX = tgtW.wx;
            endZ = tgtW.wz;
          }
        } else if (_raycaster.ray.intersectPlane(_floorPlane, _intersectPt)) {
          endX = _intersectPt.x;
          endZ = _intersectPt.z;
        }

        const posAttr = previewWireGeo.getAttribute('position') as THREE.BufferAttribute;
        posAttr.setXYZ(0, srcW.wx, 0.42, srcW.wz);
        posAttr.setXYZ(1, endX, hoverWireTargetId ? 0.42 : 0.16, endZ);
        posAttr.needsUpdate = true;
        previewWireMat.color.setHex(
          stateRef.current.activeTool === 'wire-fiber' ? 0xf59e0b : 0x38bdf8
        );
        previewWireLine.visible = true;

        const srcRing = deviceGroups
          .get(dragWireSourceId)
          ?.group.getObjectByName('selection-ring') as THREE.Mesh | undefined;
        if (srcRing) {
          const mat = srcRing.material as THREE.MeshBasicMaterial;
          mat.color.setHex(0xf59e0b);
          mat.opacity = 0.95;
        }
        if (prevHover && prevHover !== hoverWireTargetId) {
          const oldRing = deviceGroups
            .get(prevHover)
            ?.group.getObjectByName('selection-ring') as THREE.Mesh | undefined;
          if (oldRing) (oldRing.material as THREE.MeshBasicMaterial).opacity = 0;
        }
        if (hoverWireTargetId) {
          const tgtRing = deviceGroups
            .get(hoverWireTargetId)
            ?.group.getObjectByName('selection-ring') as THREE.Mesh | undefined;
          if (tgtRing) {
            const mat = tgtRing.material as THREE.MeshBasicMaterial;
            mat.color.setHex(0x10b981);
            mat.opacity = 0.95;
          }
        }
        return;
      }

      if (!dragDeviceId) return;
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 4) didDrag = true;

      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);

      if (_raycaster.ray.intersectPlane(_floorPlane, _intersectPt)) {
        const clampedX = THREE.MathUtils.clamp(_intersectPt.x, -12, 12);
        const clampedZ = THREE.MathUtils.clamp(_intersectPt.z, -8.5, 8.5);
        const pos2d = to2DPos(clampedX, clampedZ);
        callbacksRef.current.onMoveDevice(dragDeviceId, pos2d.x, pos2d.y);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return;

      if (dragWireSourceId) {
        controls.enabled = true;
        previewWireLine.visible = false;
        const sourceId = dragWireSourceId;
        const targetHoverId = hoverWireTargetId;
        const draggedWire = didDrag || Math.hypot(e.clientX - downX, e.clientY - downY) > 6;
        dragWireSourceId = null;
        hoverWireTargetId = null;

        if (!draggedWire) {
          const rect = renderer.domElement.getBoundingClientRect();
          setPortPicker({
            deviceId: sourceId,
            role: 'source',
            screenX: e.clientX - rect.left,
            screenY: e.clientY - rect.top,
          });
          syncTopologyToScene();
          return;
        }

        const hit = getHitInfo(e.clientX, e.clientY);
        const dropId = hit.deviceId && hit.deviceId !== sourceId ? hit.deviceId : targetHoverId;

        if (dropId && dropId !== sourceId) {
          const topo = stateRef.current.topology;
          const srcDev = topo.devices.find((d) => d.id === sourceId);
          const dstDev = topo.devices.find((d) => d.id === dropId);
          const fromIface = srcDev?.interfaces.find(
            (i) => !findLinkOnInterface(topo, sourceId, i.name)
          )?.name;
          const toIface = dstDev?.interfaces.find(
            (i) => !findLinkOnInterface(topo, dropId, i.name)
          )?.name;
          const media: LinkMediaType =
            stateRef.current.activeTool === 'wire-fiber' ? 'fiber' : 'cat6';

          if (fromIface && toIface) {
            callbacksRef.current.onCreateLink(sourceId, fromIface, dropId, toIface, media);
            setWirePending(null);
            setPortPicker(null);
          } else {
            setWireNotice(
              !fromIface
                ? 'El equipo origen no tiene puertos libres'
                : 'El equipo destino no tiene puertos libres'
            );
          }
        }
        syncTopologyToScene();
        return;
      }

      if (dragDeviceId) {
        controls.enabled = true;
      }

      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      const wasClick = !didDrag && dist <= 6;
      const releasedDragId = dragDeviceId;
      dragDeviceId = null;

      if (!wasClick) return;

      const hit = getHitInfo(e.clientX, e.clientY);
      const tool = stateRef.current.activeTool;

      if (hit.deviceId || releasedDragId) {
        const targetId = hit.deviceId || releasedDragId!;
        if (tool === 'quick-ping') {
          callbacksRef.current.onQuickPingStep(targetId);
          return;
        }
        if (tool === 'wire-cat6' || tool === 'wire-fiber') {
          const wp = stateRef.current.wirePending;
          const sx = e.clientX - hit.rect.left;
          const sy = e.clientY - hit.rect.top;
          if (!wp) {
            setPortPicker({ deviceId: targetId, role: 'source', screenX: sx, screenY: sy });
          } else if (wp.deviceId === targetId) {
            setWirePending(null);
            setPortPicker(null);
          } else {
            setPortPicker({ deviceId: targetId, role: 'target', screenX: sx, screenY: sy });
          }
          return;
        }
        setPortPicker(null);
        callbacksRef.current.onSelectLink(null);
        callbacksRef.current.onSelectDevice(targetId);
        return;
      }

      if (hit.linkId) {
        setPortPicker(null);
        callbacksRef.current.onSelectDevice(null);
        callbacksRef.current.onSelectLink(hit.linkId);
        return;
      }

      // Clic en el suelo vacío deselecciona
      setPortPicker(null);
      callbacksRef.current.onSelectDevice(null);
      callbacksRef.current.onSelectLink(null);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', cancelActiveDrag);

    // ResizeObserver para ajustar el canvas si se ocultan/muestran los paneles laterales
    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Bucle de renderizado continuo respetando Software WebGL
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let labelTick = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const ctx = sceneCtxRef.current;

      if (ctx) {
        // Suavizado de cámara hacia presets
        if (ctx.desiredCamPos && ctx.desiredTarget) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, ctx.desiredCamPos.x, 6, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, ctx.desiredCamPos.y, 6, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, ctx.desiredCamPos.z, 6, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, ctx.desiredTarget.x, 6, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, ctx.desiredTarget.y, 6, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, ctx.desiredTarget.z, 6, delta);

          if (camera.position.distanceTo(ctx.desiredCamPos) < 0.05) {
            ctx.desiredCamPos = null;
            ctx.desiredTarget = null;
          }
        }

        // Animación sutil del núcleo WAN
        for (const entry of ctx.deviceGroups.values()) {
          const wanRing = entry.group.getObjectByName('wan-ring');
          const wanCore = entry.group.getObjectByName('wan-core');
          if (wanRing) wanRing.rotation.z += delta * 0.9;
          if (wanCore) wanCore.rotation.y += delta * 0.6;
        }

        // Animación de esfera de paquete sobre la curva del enlace activo
        const step = stateRef.current.activeStep;
        if (step) {
          const stepKey = `${step.packetId}_${step.stepIndex}`;
          if (ctx.lastActiveStepKey !== stepKey) {
            ctx.lastActiveStepKey = stepKey;
            ctx.packetProgress = 0;
          }
          const linkObj = ctx.linkCurves.get(step.linkId);
          if (linkObj) {
            ctx.packetMesh.visible = true;
            ctx.packetProgress = Math.min(1, ctx.packetProgress + delta * 1.45);
            const isForward =
              stateRef.current.topology.links.find((l) => l.id === step.linkId)?.fromDeviceId ===
              step.fromDeviceId;
            const t = isForward ? ctx.packetProgress : 1 - ctx.packetProgress;
            linkObj.curve.getPointAt(THREE.MathUtils.clamp(t, 0, 1), _projVec);
            ctx.packetMesh.position.copy(_projVec);

            const pMat = ctx.packetMesh.material as THREE.MeshStandardMaterial;
            const hex =
              step.status === 'DROP'
                ? 0xef4444
                : step.status === 'BROADCAST'
                ? 0xf59e0b
                : 0x38bdf8;
            pMat.color.setHex(hex);
            pMat.emissive.setHex(hex);
          } else {
            ctx.packetMesh.visible = false;
          }
        } else {
          ctx.packetMesh.visible = false;
        }

        // Animación de pulsos de tráfico HTTP/HTTPS en tiempo real
        const nowMs = performance.now();
        const activePulses = stateRef.current.livePulses.filter(
          (p) => nowMs >= p.startTime && nowMs <= p.startTime + p.durationMs
        );
        for (let i = 0; i < ctx.livePulsePool.length; i++) {
          const sphere = ctx.livePulsePool[i];
          const pulse = activePulses[i];
          if (!pulse) {
            sphere.visible = false;
            continue;
          }
          const linkObj = ctx.linkCurves.get(pulse.linkId);
          if (!linkObj) {
            sphere.visible = false;
            continue;
          }
          const rawP = THREE.MathUtils.clamp((nowMs - pulse.startTime) / pulse.durationMs, 0, 1);
          const prog = pulse.status === 'DROP' ? Math.min(rawP, 0.52) : rawP;
          const isForward =
            stateRef.current.topology.links.find((l) => l.id === pulse.linkId)?.fromDeviceId ===
            pulse.fromDeviceId;
          const t = isForward ? prog : 1 - prog;
          linkObj.curve.getPointAt(THREE.MathUtils.clamp(t, 0, 1), _projVec);
          sphere.position.copy(_projVec);
          sphere.visible = true;

          const sMat = sphere.material as THREE.MeshStandardMaterial;
          const hex =
            pulse.status === 'DROP'
              ? 0xef4444
              : pulse.protocol === 'HTTPS'
              ? 0x10b981
              : 0xf59e0b;
          sMat.color.setHex(hex);
          sMat.emissive.setHex(hex);
        }

        controls.update();
        renderer.render(scene, camera);

        // Proyección periódica de etiquetas DOM sobre los nodos 3D
        labelTick += delta;
        if (labelTick >= 0.05) {
          labelTick = 0;
          const w = container?.clientWidth || 800;
          const h = container?.clientHeight || 500;
          const nextLabels: ScreenLabel[] = stateRef.current.topology.devices.map((dev) => {
            const { wx, wz } = toWorldPos(dev);
            _projVec.set(wx, dev.type === 'server' || dev.type === 'wan' ? 2.05 : 1.45, wz);
            _projVec.project(camera);
            const sx = ((_projVec.x + 1) / 2) * w;
            const sy = (-(_projVec.y - 1) / 2) * h;
            const ip =
              dev.interfaces.find((i) => i.ip)?.ip ||
              dev.interfaces.flatMap((i) => i.subinterfaces).find((s) => s.ip)?.ip ||
              (dev.type === 'switch' ? `${dev.interfaces.length}p L2` : 'Sin IP');
            return {
              id: dev.id,
              name: dev.name,
              ipLabel: ip,
              brand: dev.vendorBrand,
              positionLocked: Boolean(dev.positionLocked),
              x: sx,
              y: sy,
              visible: _projVec.z < 1 && sx > -40 && sx < w + 40 && sy > -20 && sy < h + 20,
            };
          });
          setScreenLabels(nextLabels);
        }
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', cancelActiveDrag);
      controls.dispose();
      previewWireGeo.dispose();
      previewWireMat.dispose();
      livePulseGeo.dispose();
      livePulsePool.forEach((m) => (m.material as THREE.Material).dispose());
      floorTex.dispose();
      contactShadowTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    if (!isWiringTool) {
      setWirePending(null);
      setPortPicker(null);
      setWireNotice(null);
    }
  }, [isWiringTool]);

  useEffect(() => {
    if (!wireNotice) return;
    const t = window.setTimeout(() => setWireNotice(null), 2600);
    return () => window.clearTimeout(t);
  }, [wireNotice]);

  // Re-sincronizar escena cada vez que cambia la topología o selección
  useEffect(() => {
    sceneCtxRef.current?.syncTopologyToScene();
  }, [topology, selectedDeviceId, selectedLinkId, pingSourceId, wirePending]);

  // Re-sincronizar escena 3D en vivo cuando el usuario cambia de Pack de Tema
  useEffect(() => {
    sceneCtxRef.current?.syncThemeToScene();
  }, [activeTheme]);

  const applyCameraPreset = (preset: 'iso' | 'top' | 'focus') => {
    setCameraPreset(preset);
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    if (preset === 'iso') {
      ctx.desiredCamPos = new THREE.Vector3(0, 12.5, 13.5);
      ctx.desiredTarget = new THREE.Vector3(0, 0, 0);
    } else if (preset === 'top') {
      ctx.desiredCamPos = new THREE.Vector3(0, 19.5, 2.2);
      ctx.desiredTarget = new THREE.Vector3(0, 0, 0);
    } else if (preset === 'focus') {
      const targetDev =
        topology.devices.find((d) => d.id === selectedDeviceId) || topology.devices[0];
      if (targetDev) {
        const { wx, wz } = toWorldPos(targetDev);
        ctx.desiredCamPos = new THREE.Vector3(wx + 3.8, 4.4, wz + 5.2);
        ctx.desiredTarget = new THREE.Vector3(wx, 0.5, wz);
      }
    }
  };

  const handlePickPort = (deviceId: string, ifaceName: string, role: 'source' | 'target') => {
    if (role === 'source') {
      setWirePending({ deviceId, interfaceName: ifaceName });
      setPortPicker(null);
    } else if (wirePending) {
      onCreateLink(
        wirePending.deviceId,
        wirePending.interfaceName,
        deviceId,
        ifaceName,
        wireMedia
      );
      setWirePending(null);
      setPortPicker(null);
    }
  };

  const selectedLink: NetworkLink | undefined = topology.links.find(
    (l) => l.id === selectedLinkId
  );

  const pickerDevice = portPicker
    ? topology.devices.find((d) => d.id === portPicker.deviceId)
    : undefined;

  return (
    <div className="relative flex-1 bg-noc-canvas overflow-hidden select-none">
      {/* Contenedor dedicado exclusivamente al canvas WebGL */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {contextLost && (
        <div className="absolute inset-0 z-30 bg-noc-canvas flex items-center justify-center p-6 text-center">
          <div className="max-w-sm space-y-2 border border-noc-border bg-noc-surface p-5 rounded-lg">
            <div className="text-sm font-semibold text-slate-100">
              Contexto WebGL pausado
            </div>
            <p className="text-xs text-slate-400">
              Puedes cambiar a Vista 2D (Legacy) desde la barra superior en cualquier momento.
            </p>
          </div>
        </div>
      )}

      {/* Etiquetas flotantes DOM proyectadas sobre cada equipo 3D */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-10">
        {screenLabels.map((lbl) => {
          if (!lbl.visible) return null;
          const isSel = lbl.id === selectedDeviceId;
          return (
            <div
              key={lbl.id}
              data-tour-device={lbl.name}
              style={{
                transform: `translate3d(${lbl.x}px, ${lbl.y}px, 0) translate(-50%, -100%)`,
              }}
              className={`absolute top-0 left-0 px-2 py-1 rounded border text-[10px] leading-tight whitespace-nowrap ${
                isSel
                  ? 'bg-noc-titlebar border-noc-accent text-slate-100'
                  : 'bg-noc-canvas/90 border-noc-border text-slate-300'
              }`}
            >
              <div className="font-semibold flex items-center gap-1">
                {lbl.positionLocked && <Lock className="w-2.5 h-2.5 text-amber-400 shrink-0" />}
                <span>{lbl.name}</span>
                {lbl.brand && <span className="text-noc-accent font-mono">· {lbl.brand}</span>}
              </div>
              <div className="font-mono text-[9px] text-slate-400 tabular-nums">
                {lbl.ipLabel}
              </div>
            </div>
          );
        })}
      </div>

      {/* Controles compactos de cámara 3D en esquina superior derecha */}
      <div className="absolute top-2 right-2 sm:top-3 sm:right-3 z-20 flex items-center gap-0.5 sm:gap-1 p-1 rounded-md bg-noc-surface/95 border border-noc-border">
        {(
          [
            { id: 'iso', label: 'Isométrica' },
            { id: 'top', label: 'Superior' },
            { id: 'focus', label: 'Enfocar' },
          ] as const
        ).map((cam) => (
          <button
            key={cam.id}
            type="button"
            onClick={() => applyCameraPreset(cam.id)}
            className={`px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              cameraPreset === cam.id
                ? 'bg-noc-accent text-noc-accent-text font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            {cam.label}
          </button>
        ))}
      </div>

      {/* Aviso discreto de herramienta activa o controles 3D */}
      <div className="absolute top-12 left-2 right-2 sm:top-3 sm:left-3 sm:right-auto z-20 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-md bg-noc-surface/95 border border-noc-border text-[11px] sm:text-xs text-slate-300 flex flex-wrap items-center justify-between sm:justify-start gap-2 sm:gap-3">
        {wireNotice ? (
          <span className="text-amber-300 font-medium">{wireNotice}</span>
        ) : isWiringTool ? (
          <>
            <span>
              {wirePending
                ? `Cable ${wireMedia.toUpperCase()}: toca equipo destino (${wirePending.interfaceName})`
                : `Cableado 3D (${wireMedia.toUpperCase()}): arrastra de equipo a equipo o toca para elegir puerto`}
            </span>
            {(wirePending || portPicker) && (
              <button
                type="button"
                onClick={() => {
                  setWirePending(null);
                  setPortPicker(null);
                }}
                className="text-noc-accent hover:text-noc-accent-hover font-medium cursor-pointer whitespace-nowrap"
              >
                Cancelar
              </button>
            )}
          </>
        ) : activeTool === 'quick-ping' ? (
          <span>
            {pingSourceId
              ? 'Ping rápido 3D: toca el equipo destino'
              : 'Ping rápido 3D: toca el equipo origen'}
          </span>
        ) : (
          <span className="text-[10px] sm:text-[11px] text-slate-400">
            <span className="sm:hidden">Tocar: seleccionar · Arrastrar: mover/rotar · Pellizcar: zoom</span>
            <span className="hidden sm:inline">
              Clic: seleccionar · Arrastrar equipo: mover · Botón derecho/fondo: rotar cámara · Rueda: zoom
            </span>
          </span>
        )}
      </div>

      {/* Selector de puerto al cablear en 3D */}
      {portPicker && pickerDevice && (
        <div
          style={{
            left: Math.max(
              8,
              Math.min(portPicker.screenX, (mountRef.current?.clientWidth || 360) - 204)
            ),
            top: Math.max(
              48,
              Math.min(portPicker.screenY, (mountRef.current?.clientHeight || 360) - 180)
            ),
          }}
          className="absolute z-30 w-48 rounded-md border border-noc-border bg-noc-elevated p-2 space-y-1 shadow-xl"
        >
          <div className="flex items-center justify-between text-[10px] font-semibold text-slate-200 pb-1 border-b border-noc-border">
            <span>
              {portPicker.role === 'source' ? 'Puerto origen' : 'Puerto destino'} ({pickerDevice.name})
            </span>
            <button
              type="button"
              onClick={() => setPortPicker(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              ×
            </button>
          </div>
          {pickerDevice.interfaces.map((iface) => {
            const busy = Boolean(findLinkOnInterface(topology, pickerDevice.id, iface.name));
            return (
              <button
                key={iface.id}
                type="button"
                disabled={busy}
                onClick={() => handlePickPort(pickerDevice.id, iface.name, portPicker.role)}
                className={`w-full px-2 py-1 text-left font-mono text-[11px] rounded flex items-center justify-between ${
                  busy
                    ? 'text-slate-500 cursor-not-allowed'
                    : 'text-slate-100 hover:bg-noc-accent hover:text-noc-accent-text cursor-pointer'
                }`}
              >
                <span>{iface.name}</span>
                <span className="text-[9px]">{busy ? 'OCUPADO' : 'LIBRE'}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Tarjeta de enlace seleccionado */}
      {selectedLink && (() => {
        const phys = topology.floorplan
          ? evaluateLinkPhysicalStatus(selectedLink, topology)
          : null;
        const fromDev = topology.devices.find((d) => d.id === selectedLink.fromDeviceId);
        const toDev = topology.devices.find((d) => d.id === selectedLink.toDeviceId);
        const fromOptions = fromDev
          ? fromDev.interfaces.filter(
              (i) =>
                i.name === selectedLink.fromInterface ||
                !findLinkOnInterface(topology, fromDev.id, i.name)
            )
          : [];
        const toOptions = toDev
          ? toDev.interfaces.filter(
              (i) =>
                i.name === selectedLink.toInterface ||
                !findLinkOnInterface(topology, toDev.id, i.name)
            )
          : [];
        return (
          <div className="absolute bottom-2 left-2 right-2 sm:bottom-auto sm:top-12 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-30 p-2 sm:p-2.5 rounded-md border border-noc-border bg-noc-surface flex flex-wrap items-center gap-2 sm:gap-2.5 text-xs shadow-xl sm:max-w-[92%]">
            <div className="font-mono text-slate-200 tabular-nums flex items-center gap-1.5">
              <span>{selectedLink.media.toUpperCase()} ·</span>
              {onChangeLinkInterfaces && fromOptions.length > 0 ? (
                <select
                  aria-label="Puerto origen"
                  value={selectedLink.fromInterface}
                  onChange={(e) => onChangeLinkInterfaces(selectedLink.id, 'from', e.target.value)}
                  className="bg-noc-elevated border border-noc-border rounded px-1.5 py-0.5 text-[11px] text-slate-100 cursor-pointer"
                >
                  {fromOptions.map((i) => (
                    <option key={i.id} value={i.name}>
                      {fromDev?.name}:{i.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span>{selectedLink.fromInterface}</span>
              )}
              <span className="text-slate-400">↔</span>
              {onChangeLinkInterfaces && toOptions.length > 0 ? (
                <select
                  aria-label="Puerto destino"
                  value={selectedLink.toInterface}
                  onChange={(e) => onChangeLinkInterfaces(selectedLink.id, 'to', e.target.value)}
                  className="bg-noc-elevated border border-noc-border rounded px-1.5 py-0.5 text-[11px] text-slate-100 cursor-pointer"
                >
                  {toOptions.map((i) => (
                    <option key={i.id} value={i.name}>
                      {toDev?.name}:{i.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span>{selectedLink.toInterface}</span>
              )}
              {phys && (
                <span className="ml-1 text-sky-300">
                  ({phys.lengthMeters} m · ${phys.cableCost})
                </span>
              )}
            </div>
            {phys?.reason && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {phys.reason}
              </span>
            )}
            {topology.floorplan && onToggleLinkMedia && (
              <button
                type="button"
                onClick={() => onToggleLinkMedia(selectedLink.id)}
                className="px-2.5 py-1 text-xs font-medium text-sky-300 hover:text-sky-200 border border-sky-500/40 rounded cursor-pointer whitespace-nowrap"
              >
                Cambiar a {selectedLink.media === 'cat6' ? 'Fibra' : 'Cat6'}
              </button>
            )}
            {topology.floorplan && onUpdateLinkWaypoints && (selectedLink.waypoints?.length || 0) > 0 && (
              <button
                type="button"
                onClick={() => onUpdateLinkWaypoints(selectedLink.id, [])}
                className="px-2 py-1 text-xs font-medium text-slate-300 hover:text-white border border-noc-border rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                Recto
              </button>
            )}
            {topology.floorplan && (
              <span className="text-[11px] text-amber-300 flex items-center gap-1">
                <Plus className="w-3 h-3" />
                Edita waypoints en Vista 2D
              </span>
            )}
            <button
              type="button"
              onClick={() => onDeleteLink(selectedLink.id)}
              className="px-2.5 py-1 text-xs font-medium text-red-300 hover:text-red-200 border border-red-500/40 rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Unlink className="w-3 h-3" />
              Desconectar
            </button>
          </div>
        );
      })()}
    </div>
  );
};

/**
 * @file MissionMap3D.tsx
 * @description Mapa 3D interactivo de misiones con Three.js: nodos compuestos sobre plataformas
 * técnicas, enlaces curvos 3D con pulsos de datos, raycasting por clic/doble clic, etiquetas
 * proyectadas en DOM y dock inferior colapsable sin obstruir el lienzo.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { MissionDefinition, ThemeDefinition } from '../types/network';
import {
  createContactShadowTexture,
  createFloorGridTexture,
} from '../three/hardwareModels';

interface MissionMap3DProps {
  missions: MissionDefinition[];
  completedMissionIds: string[];
  activeTheme: ThemeDefinition;
  allowDeleteCustom?: boolean;
  onStartMission: (mission: MissionDefinition, resumeAutosave?: boolean) => void;
  onDeleteCustomMission?: (id: string) => void;
}

interface NodePlacement {
  mission: MissionDefinition;
  index: number;
  wx: number;
  wz: number;
}

interface ScreenLabel {
  id: string;
  order: number;
  title: string;
  level: string;
  isTutorial: boolean;
  status: 'done' | 'next' | 'pending';
  x: number;
  y: number;
  visible: boolean;
}

// Helpers reutilizables fuera del loop para cero Garbage Collection por frame
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();
const _projVec = new THREE.Vector3();

function computeNodePlacements(
  missions: MissionDefinition[],
  isCompact: boolean
): NodePlacement[] {
  const maxCols = isCompact ? 2 : 3;
  const cols = missions.length <= maxCols ? Math.max(1, missions.length) : maxCols;
  const spacingX = isCompact ? 4.3 : 5.2;
  const spacingZ = isCompact ? 4.4 : 4.6;
  const totalRows = Math.max(1, Math.ceil(missions.length / Math.max(1, cols)));

  return missions.map((mission, idx) => {
    const row = Math.floor(idx / Math.max(1, cols));
    const rawCol = idx % Math.max(1, cols);
    const col = row % 2 === 0 ? rawCol : cols - 1 - rawCol;
    const wx = (col - (cols - 1) / 2) * spacingX;
    const wz = (row - (totalRows - 1) / 2) * spacingZ;
    return { mission, index: idx, wx, wz };
  });
}

function buildMissionNodeGroup(
  missionId: string,
  status: 'done' | 'next' | 'pending',
  accentHex: string,
  chassisHex: string,
  contactShadowTex: THREE.CanvasTexture
): THREE.Group {
  const group = new THREE.Group();
  group.userData.missionId = missionId;

  const statusColorHex =
    status === 'done'
      ? 0x10b981
      : status === 'next'
      ? new THREE.Color(accentHex).getHex()
      : 0x64748b;

  // 1. Sombra de contacto suave en el suelo (y = 0.01)
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 3.4),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.6,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.012;
  group.add(shadowPlane);

  // 2. Plinto octogonal inferior (anclado en y = 0)
  const plinthMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(chassisHex),
    roughness: 0.55,
    metalness: 0.6,
  });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.28, 0.28, 8), plinthMat);
  plinth.position.y = 0.14;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // 3. Bisel metálico superior
  const bezelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.28,
    metalness: 0.85,
  });
  const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.96, 0.14, 8), bezelMat);
  bezel.position.y = 0.35;
  bezel.castShadow = true;
  group.add(bezel);

  // 4. Anillo luminoso de estado
  const ringMat = new THREE.MeshStandardMaterial({
    color: statusColorHex,
    emissive: statusColorHex,
    emissiveIntensity: status === 'pending' ? 0.25 : 0.85,
    roughness: 0.25,
    metalness: 0.3,
  });
  const statusRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.055, 10, 32), ringMat);
  statusRing.rotation.x = Math.PI / 2;
  statusRing.position.y = 0.31;
  statusRing.name = 'status-ring';
  group.add(statusRing);

  // 5. Aro exterior de selección (visible al seleccionar o pasar el cursor)
  const selRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accentHex),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const selectionRing = new THREE.Mesh(new THREE.RingGeometry(1.38, 1.56, 36), selRingMat);
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.025;
  selectionRing.name = 'selection-ring';
  group.add(selectionRing);

  // 6. Núcleo flotante holográfico (forma distinta según completado o activo)
  const coreGeo =
    status === 'done'
      ? new THREE.IcosahedronGeometry(0.46, 0)
      : new THREE.OctahedronGeometry(0.44, 0);
  const coreMat = new THREE.MeshStandardMaterial({
    color: statusColorHex,
    emissive: statusColorHex,
    emissiveIntensity: status === 'pending' ? 0.35 : 0.95,
    roughness: 0.18,
    metalness: 0.72,
    flatShading: true,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = 1.15;
  core.castShadow = true;
  core.name = 'mission-core';
  group.add(core);

  // 7. Pequeño anillo orbital alrededor del núcleo
  const orbitMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.25,
    metalness: 0.9,
  });
  const orbitRing = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.024, 8, 32), orbitMat);
  orbitRing.position.y = 1.15;
  orbitRing.rotation.x = Math.PI / 3;
  orbitRing.name = 'orbit-ring';
  group.add(orbitRing);

  // 8. Hitbox cilíndrico invisible para raycasting fiable y rápido
  const hitbox = new THREE.Mesh(
    new THREE.CylinderGeometry(1.32, 1.32, 1.9, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitbox.position.y = 0.95;
  hitbox.userData.missionId = missionId;
  group.add(hitbox);

  group.traverse((obj) => {
    obj.userData.missionId = missionId;
  });

  return group;
}

export const MissionMap3D: React.FC<MissionMap3DProps> = ({
  missions,
  completedMissionIds,
  activeTheme,
  allowDeleteCustom = false,
  onStartMission,
  onDeleteCustomMission,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [selectedMissionId, setSelectedMissionId] = useState<string>(missions[0]?.id || '');
  const [hoveredMissionId, setHoveredMissionId] = useState<string | null>(null);
  const [screenLabels, setScreenLabels] = useState<ScreenLabel[]>([]);
  const [contextLost, setContextLost] = useState(false);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  // Mantener selección válida cuando cambia el pack o lista de misiones
  useEffect(() => {
    if (missions.length > 0 && !missions.some((m) => m.id === selectedMissionId)) {
      setSelectedMissionId(missions[0].id);
    }
  }, [missions, selectedMissionId]);

  const placements = useMemo(
    () => computeNodePlacements(missions, isCompactViewport),
    [missions, isCompactViewport]
  );

  const selectedMission =
    missions.find((m) => m.id === selectedMissionId) || missions[0] || null;

  const stateRef = useRef({
    missions,
    placements,
    completedMissionIds,
    activeTheme,
    selectedMissionId,
    hoveredMissionId,
  });
  stateRef.current = {
    missions,
    placements,
    completedMissionIds,
    activeTheme,
    selectedMissionId,
    hoveredMissionId,
  };

  const callbacksRef = useRef({
    onStartMission,
  });
  callbacksRef.current = { onStartMission };

  const sceneCtrlRef = useRef<{
    desiredCamPos: THREE.Vector3 | null;
    desiredTarget: THREE.Vector3 | null;
    syncNodes: () => void;
    syncTheme: () => void;
    resetCamera: () => void;
  } | null>(null);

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
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 900, container.clientHeight || 560);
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
    scene.fog = new THREE.FogExp2(initTheme.colors.sceneBg, 0.02);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const initW = container.clientWidth || 900;
    const initH = container.clientHeight || 560;
    const initCompact = initW < 640;

    const camera = new THREE.PerspectiveCamera(
      initCompact ? 48 : 45,
      initW / initH,
      0.1,
      140
    );
    if (initCompact) {
      camera.position.set(0, 14.5, 16.5);
    } else {
      camera.position.set(0, 11.5, 13.5);
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2.2;
    controls.minPolarAngle = 0.25;
    controls.minDistance = 6;
    controls.maxDistance = 42;
    controls.target.set(0, initCompact ? 0.2 : 0.6, initCompact ? 1.6 : 0);

    // Cancelar transición de cámara si el usuario interactúa manualmente
    const onControlsStart = () => {
      if (sceneCtrlRef.current) {
        sceneCtrlRef.current.desiredCamPos = null;
        sceneCtrlRef.current.desiredTarget = null;
      }
    };
    controls.addEventListener('start', onControlsStart);

    // Iluminación de estudio de 3 puntos
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.55);
    keyLight.position.set(12, 18, 12);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -20;
    keyLight.shadow.camera.right = 20;
    keyLight.shadow.camera.top = 20;
    keyLight.shadow.camera.bottom = -20;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(new THREE.Color(initTheme.colors.accent), 0.7);
    rimLight.position.set(-14, 9, -12);
    scene.add(rimLight);

    // Suelo técnico con grilla procedural
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    let floorTex = createFloorGridTexture(
      maxAniso,
      initTheme.colors.sceneFloor,
      initTheme.colors.gridLine
    );
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.74,
      metalness: 0.24,
    });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const contactShadowTex = createContactShadowTexture();
    const nodesLayer = new THREE.Group();
    const conduitsLayer = new THREE.Group();
    scene.add(conduitsLayer);
    scene.add(nodesLayer);

    const nodeGroups = new Map<string, { group: THREE.Group; signature: string }>();
    const conduitEntries: Array<{
      curve: THREE.CatmullRomCurve3;
      pulseMesh: THREE.Mesh;
      active: boolean;
      phase: number;
    }> = [];

    const disposeGroup = (grp: THREE.Object3D) => {
      grp.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material.dispose();
          }
        }
      });
    };

    const syncNodes = () => {
      const {
        placements: pl,
        completedMissionIds: doneIds,
        activeTheme: theme,
        selectedMissionId: selId,
        hoveredMissionId: hovId,
      } = stateRef.current;

      // Limpiar nodos obsoletos
      const aliveIds = new Set(pl.map((p) => p.mission.id));
      for (const [id, entry] of nodeGroups.entries()) {
        if (!aliveIds.has(id)) {
          nodesLayer.remove(entry.group);
          disposeGroup(entry.group);
          nodeGroups.delete(id);
        }
      }

      // Crear o actualizar nodos 3D
      for (let i = 0; i < pl.length; i += 1) {
        const item = pl[i];
        const isDone = doneIds.includes(item.mission.id);
        const prevDone = i === 0 || doneIds.includes(pl[i - 1].mission.id);
        const status: 'done' | 'next' | 'pending' = isDone
          ? 'done'
          : prevDone
          ? 'next'
          : 'pending';
        const sig = `${item.mission.id}:${status}:${theme.colors.accent}:${theme.colors.chassis}`;

        let entry = nodeGroups.get(item.mission.id);
        if (!entry || entry.signature !== sig) {
          if (entry) {
            nodesLayer.remove(entry.group);
            disposeGroup(entry.group);
          }
          const grp = buildMissionNodeGroup(
            item.mission.id,
            status,
            theme.colors.accent,
            theme.colors.chassis,
            contactShadowTex
          );
          nodesLayer.add(grp);
          entry = { group: grp, signature: sig };
          nodeGroups.set(item.mission.id, entry);
        }

        entry.group.position.set(item.wx, 0, item.wz);

        const selRing = entry.group.getObjectByName('selection-ring') as THREE.Mesh | undefined;
        if (selRing) {
          const mat = selRing.material as THREE.MeshBasicMaterial;
          if (item.mission.id === selId) {
            mat.color.set(theme.colors.accent);
            mat.opacity = 0.92;
          } else if (item.mission.id === hovId) {
            mat.color.setHex(0xf8fafc);
            mat.opacity = 0.55;
          } else {
            mat.opacity = 0;
          }
        }
      }

      // Reconstruir conductos 3D curvos entre nodos consecutivos
      while (conduitsLayer.children.length > 0) {
        const ch = conduitsLayer.children[0];
        conduitsLayer.remove(ch);
        disposeGroup(ch);
      }
      conduitEntries.length = 0;

      const accentHex = new THREE.Color(theme.colors.accent).getHex();
      for (let i = 0; i < pl.length - 1; i += 1) {
        const a = pl[i];
        const b = pl[i + 1];
        const isPrevDone = doneIds.includes(a.mission.id);
        const isHighlight =
          a.mission.id === selId || b.mission.id === selId || isPrevDone;

        const pStart = new THREE.Vector3(a.wx, 0.28, a.wz);
        const pEnd = new THREE.Vector3(b.wx, 0.28, b.wz);
        const mid = pStart.clone().lerp(pEnd, 0.5);
        mid.y = 0.12;
        const curve = new THREE.CatmullRomCurve3([pStart, mid, pEnd]);

        const tubeGeo = new THREE.TubeGeometry(curve, 24, isPrevDone ? 0.08 : 0.055, 8, false);
        const colorHex = isPrevDone ? 0x10b981 : isHighlight ? accentHex : 0x334155;
        const tubeMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: isPrevDone ? 0.55 : isHighlight ? 0.35 : 0.08,
          roughness: 0.35,
          metalness: 0.5,
        });
        const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
        conduitsLayer.add(tubeMesh);

        // Pulso energético viajando por conductos completados o activos
        const pulseMat = new THREE.MeshStandardMaterial({
          color: isPrevDone ? 0x34d399 : accentHex,
          emissive: isPrevDone ? 0x34d399 : accentHex,
          emissiveIntensity: 1.2,
          roughness: 0.2,
        });
        const pulseMesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), pulseMat);
        pulseMesh.visible = isHighlight;
        conduitsLayer.add(pulseMesh);

        conduitEntries.push({
          curve,
          pulseMesh,
          active: isHighlight,
          phase: (i * 0.27) % 1,
        });
      }
    };

    const syncTheme = () => {
      const t = stateRef.current.activeTheme;
      scene.background = new THREE.Color(t.colors.sceneBg);
      scene.fog = new THREE.FogExp2(t.colors.sceneBg, 0.02);
      rimLight.color.set(t.colors.accent);
      const nextTex = createFloorGridTexture(maxAniso, t.colors.sceneFloor, t.colors.gridLine);
      floorMat.map = nextTex;
      floorMat.needsUpdate = true;
      floorTex.dispose();
      floorTex = nextTex;
      syncNodes();
    };

    const resetCamera = () => {
      if (!sceneCtrlRef.current) return;
      const compactNow = (container?.clientWidth || window.innerWidth) < 640;
      sceneCtrlRef.current.desiredCamPos = compactNow
        ? new THREE.Vector3(0, 14.5, 16.5)
        : new THREE.Vector3(0, 11.5, 13.5);
      sceneCtrlRef.current.desiredTarget = compactNow
        ? new THREE.Vector3(0, 0.2, 1.6)
        : new THREE.Vector3(0, 0.6, 0);
    };

    sceneCtrlRef.current = {
      desiredCamPos: null,
      desiredTarget: null,
      syncNodes,
      syncTheme,
      resetCamera,
    };

    syncNodes();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycasting de hover, selección por clic y lanzamiento por doble clic
    let downX = 0;
    let downY = 0;
    let lastHoverCheck = 0;

    const pickMissionAt = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);

      const hits = _raycaster.intersectObjects(nodesLayer.children, true);
      for (const hit of hits) {
        const id = hit.object.userData.missionId as string | undefined;
        if (id) return id;
      }
      return null;
    };

    const focusNode = (missionId: string) => {
      const pl = stateRef.current.placements.find((p) => p.mission.id === missionId);
      if (!pl || !sceneCtrlRef.current) return;
      sceneCtrlRef.current.desiredTarget = new THREE.Vector3(pl.wx, 0.7, pl.wz);
      sceneCtrlRef.current.desiredCamPos = new THREE.Vector3(pl.wx, 8.8, pl.wz + 9.2);
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const missionId = pickMissionAt(e.clientX, e.clientY);
      if (missionId) {
        setSelectedMissionId(missionId);
        focusNode(missionId);
      }
    };

    const onDoubleClick = (e: MouseEvent) => {
      const missionId = pickMissionAt(e.clientX, e.clientY);
      if (!missionId) return;
      const target = stateRef.current.missions.find((m) => m.id === missionId);
      if (target) {
        callbacksRef.current.onStartMission(target, false);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;
      const missionId = pickMissionAt(e.clientX, e.clientY);
      renderer.domElement.style.cursor = missionId ? 'pointer' : 'grab';
      setHoveredMissionId((prev) => (prev === missionId ? prev : missionId));
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('dblclick', onDoubleClick);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      const compact = w < 640;
      setIsCompactViewport((prev) => (prev === compact ? prev : compact));
      camera.fov = compact ? 48 : 45;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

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
      const elapsed = clock.getElapsedTime();
      const ctrl = sceneCtrlRef.current;

      if (ctrl) {
        if (ctrl.desiredCamPos && ctrl.desiredTarget) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, ctrl.desiredCamPos.x, 5.5, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, ctrl.desiredCamPos.y, 5.5, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, ctrl.desiredCamPos.z, 5.5, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, ctrl.desiredTarget.x, 5.5, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, ctrl.desiredTarget.y, 5.5, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, ctrl.desiredTarget.z, 5.5, delta);

          if (camera.position.distanceTo(ctrl.desiredCamPos) < 0.08) {
            ctrl.desiredCamPos = null;
            ctrl.desiredTarget = null;
          }
        }
      }

      // Rotación y levitación suave de núcleos 3D
      let idx = 0;
      for (const entry of nodeGroups.values()) {
        const core = entry.group.getObjectByName('mission-core');
        const orbit = entry.group.getObjectByName('orbit-ring');
        if (core) {
          core.rotation.y += delta * 0.85;
          core.position.y = 1.15 + Math.sin(elapsed * 2.1 + idx * 0.9) * 0.08;
        }
        if (orbit) {
          orbit.rotation.z += delta * 0.65;
          orbit.rotation.y -= delta * 0.4;
          orbit.position.y = 1.15 + Math.sin(elapsed * 2.1 + idx * 0.9) * 0.08;
        }
        idx += 1;
      }

      // Pulsos de datos en conductos activos
      for (const conduit of conduitEntries) {
        if (!conduit.active) continue;
        conduit.phase = (conduit.phase + delta * 0.42) % 1;
        conduit.curve.getPointAt(conduit.phase, _projVec);
        conduit.pulseMesh.position.copy(_projVec);
      }

      controls.update();
      renderer.render(scene, camera);

      // Proyección periódica de etiquetas DOM sobre los nodos 3D
      labelTick += delta;
      if (labelTick >= 0.05) {
        labelTick = 0;
        const w = container?.clientWidth || 900;
        const h = container?.clientHeight || 560;
        const { placements: pl, completedMissionIds: doneIds } = stateRef.current;

        const nextLabels: ScreenLabel[] = pl.map((item, i) => {
          _projVec.set(item.wx, 2.05, item.wz);
          _projVec.project(camera);
          const sx = ((_projVec.x + 1) / 2) * w;
          const sy = (-(_projVec.y - 1) / 2) * h;
          const isDone = doneIds.includes(item.mission.id);
          const prevDone = i === 0 || doneIds.includes(pl[i - 1].mission.id);
          const status: 'done' | 'next' | 'pending' = isDone
            ? 'done'
            : prevDone
            ? 'next'
            : 'pending';
          return {
            id: item.mission.id,
            order: item.mission.order,
            title: item.mission.title,
            level: item.mission.level,
            isTutorial: Boolean(item.mission.isTutorial || item.mission.tutorialSteps?.length),
            status,
            x: sx,
            y: sy,
            visible:
              _projVec.z < 1 &&
              sx > -40 &&
              sx < w + 40 &&
              sy > 24 &&
              sy < h - (w < 640 ? 96 : 60),
          };
        });
        setScreenLabels(nextLabels);
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('dblclick', onDoubleClick);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      envTex.dispose();
      floorTex.dispose();
      contactShadowTex.dispose();
      disposeGroup(nodesLayer);
      disposeGroup(conduitsLayer);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneCtrlRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneCtrlRef.current?.syncNodes();
  }, [placements, completedMissionIds, selectedMissionId, hoveredMissionId]);

  useEffect(() => {
    sceneCtrlRef.current?.syncTheme();
  }, [activeTheme]);

  if (missions.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-400">
        No hay misiones cargadas en esta sección todavía.
      </div>
    );
  }

  return (
    <div className="flex-1 relative w-full h-full min-h-[300px] overflow-hidden bg-noc-canvas select-none">
      {/* Contenedor aislado para el canvas WebGL */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Etiquetas proyectadas de cada nodo 3D */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {screenLabels.map((lbl) => {
          if (!lbl.visible) return null;
          const isSelected = lbl.id === selectedMission?.id;
          return (
            <div
              key={lbl.id}
              style={{
                transform: `translate(${Math.round(lbl.x)}px, ${Math.round(lbl.y)}px) translate(-50%, -100%)`,
                backgroundColor: isSelected ? 'rgba(15, 23, 42, 0.94)' : 'rgba(11, 17, 32, 0.86)',
              }}
              className={`absolute top-0 left-0 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded border text-center transition-colors ${
                isSelected
                  ? 'border-noc-accent shadow-lg z-10'
                  : lbl.status === 'done'
                  ? 'border-emerald-500/60'
                  : 'border-noc-border'
              }`}
            >
              <div className="flex items-center justify-center gap-1 sm:gap-1.5 font-mono text-[10px] tabular-nums whitespace-nowrap">
                {lbl.isTutorial && (
                  <>
                    <span className="text-amber-300 font-semibold">
                      <span className="sm:hidden">TUT</span>
                      <span className="hidden sm:inline">TUTORIAL</span>
                    </span>
                    <span className="text-slate-500">·</span>
                  </>
                )}
                <span className="text-noc-accent font-semibold">
                  #{String(lbl.order).padStart(2, '0')}
                </span>
                <span className="hidden sm:inline text-slate-500">·</span>
                <span
                  className={`${
                    isCompactViewport && !isSelected ? 'hidden sm:inline' : ''
                  } ${
                    lbl.status === 'done'
                      ? 'text-emerald-400'
                      : lbl.status === 'next'
                      ? 'text-amber-300'
                      : 'text-slate-400'
                  }`}
                >
                  {lbl.status === 'done'
                    ? isCompactViewport
                      ? 'OK'
                      : 'COMPLETADA'
                    : lbl.status === 'next'
                    ? isCompactViewport
                      ? 'SIG.'
                      : 'SIGUIENTE'
                    : lbl.level}
                </span>
              </div>
              <div
                className={`text-[10px] sm:text-[11px] font-medium text-slate-100 truncate ${
                  isCompactViewport ? 'max-w-[104px]' : 'max-w-[160px]'
                }`}
              >
                {lbl.title}
              </div>
            </div>
          );
        })}
      </div>

      {/* Ayuda discreta de cámara arriba a la izquierda */}
      <div
        style={{ backgroundColor: 'rgba(11, 17, 32, 0.86)' }}
        className="absolute top-2 left-2 sm:top-3 sm:left-3 z-10 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded border border-noc-border text-[10px] sm:text-[11px] text-slate-300 inline-flex items-center gap-2 sm:gap-3 max-w-[calc(100%-1rem)]"
      >
        <span className="sm:hidden truncate">Toca nodo · Arrastra para rotar</span>
        <span className="hidden sm:inline">
          Clic: seleccionar nodo · Doble clic: iniciar · Arrastrar: rotar mapa
        </span>
        <button
          type="button"
          onClick={() => sceneCtrlRef.current?.resetCamera()}
          className="text-noc-accent hover:text-noc-accent-hover inline-flex items-center gap-1 font-medium cursor-pointer whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
          Centrar
        </button>
      </div>

      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-noc-canvas/95 p-6 text-center">
          <div className="max-w-sm space-y-2">
            <div className="text-sm font-semibold text-slate-100">
              Contexto 3D suspendido temporalmente
            </div>
            <p className="text-xs text-slate-400">
              Cambia a la vista en Cuadrícula arriba o recarga la página si el controlador WebGL no se restablece automáticamente.
            </p>
          </div>
        </div>
      )}

      {/* Dock inferior ergonómico y colapsable */}
      {selectedMission && (
        <div
          style={{
            maxWidth: 'min(900px, calc(100% - 1rem))',
            transform: hudCollapsed
              ? 'translate(-50%, calc(100% + 12px))'
              : 'translate(-50%, 0)',
          }}
          className="absolute bottom-2.5 sm:bottom-4 left-1/2 w-[calc(100%-1rem)] z-20 transition-transform duration-200"
        >
          {/* Pestaña para colapsar / expandir el dock */}
          <div className="flex justify-center mb-1">
            <button
              type="button"
              onClick={() => setHudCollapsed((c) => !c)}
              style={{
                backgroundColor: 'rgba(17, 24, 39, 0.94)',
                transform: hudCollapsed ? 'translateY(-36px)' : 'none',
              }}
              className="px-2.5 py-0.5 sm:py-1 rounded-t border border-noc-border text-[10px] sm:text-[11px] font-medium text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              {hudCollapsed ? (
                <>
                  <ChevronUp className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  <span>Ver Nivel</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  <span>Ocultar</span>
                </>
              )}
            </button>
          </div>

          <div
            style={{ backgroundColor: 'rgba(17, 24, 39, 0.95)' }}
            className="rounded-lg border border-noc-border px-3 py-2.5 sm:px-5 sm:py-3.5 shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4"
          >
            <div className="space-y-0.5 sm:space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-mono">
                {(selectedMission.isTutorial || Boolean(selectedMission.tutorialSteps?.length)) && (
                  <>
                    <span className="text-amber-300 font-semibold">
                      <span className="sm:hidden">TUTORIAL</span>
                      <span className="hidden sm:inline">TUTORIAL INTERACTIVO</span>
                    </span>
                    <span className="text-slate-500">·</span>
                  </>
                )}
                <span className="text-noc-accent font-semibold tabular-nums">
                  Misión {String(selectedMission.order).padStart(2, '0')} · {selectedMission.level}
                </span>
                <span className="hidden sm:inline text-slate-500">·</span>
                <span className="hidden sm:inline text-slate-300">{selectedMission.concept}</span>
                <span className="hidden sm:inline text-slate-500">·</span>
                <span className="hidden sm:inline text-slate-400 tabular-nums">
                  {selectedMission.assertions.length} objetivos ·{' '}
                  {selectedMission.initialTopology.devices.length} equipos
                </span>
                {completedMissionIds.includes(selectedMission.id) && (
                  <>
                    <span className="text-slate-500">·</span>
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" />
                      Completada
                    </span>
                  </>
                )}
              </div>
              <div className="font-display text-sm sm:text-base font-semibold text-slate-100 truncate">
                {selectedMission.title}
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 line-clamp-1 sm:line-clamp-2">
                {selectedMission.summary}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {allowDeleteCustom && selectedMission.isCustom && onDeleteCustomMission && (
                <button
                  type="button"
                  title="Eliminar misión JSON"
                  onClick={() => onDeleteCustomMission(selectedMission.id)}
                  className="p-2 text-slate-400 hover:text-red-400 border border-noc-border rounded-md cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onStartMission(selectedMission, false)}
                className={`w-full sm:w-auto px-4 py-2 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  selectedMission.isTutorial || Boolean(selectedMission.tutorialSteps?.length)
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-noc-accent hover:bg-noc-accent-hover text-noc-accent-text'
                }`}
              >
                <Play className="w-3.5 h-3.5" />
                {selectedMission.isTutorial || Boolean(selectedMission.tutorialSteps?.length)
                  ? 'Iniciar Tutorial'
                  : 'Iniciar Nivel'}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

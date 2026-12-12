import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { THEMES } from '../config/themes';
import type { HoloModelId, HoloShaderMode, ThemeId } from '../types/jarvis';

export interface HoloPartMeta {
  id: string;
  label: string;
  obj: THREE.Object3D;
  assembledPos: THREE.Vector3;
  explodedDir: THREE.Vector3;
  explodeDist: number;
  highlightOnLabel?: boolean;
  orbitMeta?: {
    radius: number;
    speed: number;
    angle: number;
    tiltX: number;
    tiltZ: number;
  };
  spinAxis?: 'x' | 'y' | 'z';
  spinSpeed?: number;
}

export interface HoloCallout2D {
  id: string;
  label: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface HoloModelTelemetry {
  modelId: HoloModelId;
  title: string;
  subtitle: string;
  partsCount: number;
  triangles: number;
  dimensionsLabel: string;
}

export interface HoloLabPresetMeta {
  id: HoloModelId;
  shortLabel: string;
  title: string;
}

export const HOLO_PRESETS: HoloLabPresetMeta[] = [
  { id: 'arc_reactor', shortLabel: 'Arc Reactor', title: 'Stark Arc Reactor Mk II' },
  { id: 'repulsor_turbine', shortLabel: 'Turbine', title: 'Mark III Repulsor Jet Turbine' },
  { id: 'mark_helmet', shortLabel: 'Helmet', title: 'Stark Tactical Helmet Assembly' },
  { id: 'planetary_gear', shortLabel: 'Gearbox', title: 'Precision Planetary Gearbox' },
  { id: 'geometry_solids', shortLabel: '3D Geometry', title: 'Olympiad Platonic Duality Lab' },
  { id: 'solar_orrery', shortLabel: 'Orrery', title: 'Keplerian Orbital Mechanics' },
];

const HOLO_VERT = /* glsl */ `
  #include <clipping_planes_pars_vertex>
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vec4 mvPosition = viewMatrix * worldPosition;
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
    #include <clipping_planes_vertex>
  }
`;

const HOLO_FRAG = /* glsl */ `
  #include <clipping_planes_pars_fragment>
  uniform float uTime;
  uniform int uMode;
  uniform vec3 uPrimary;
  uniform vec3 uBright;
  uniform vec3 uHot;
  uniform bool uSliceEnabled;
  uniform float uSliceY;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  void main() {
    #include <clipping_planes_fragment>

    vec3 n = normalize(vNormalView);
    if (!gl_FrontFacing) n = -n;
    float ndotv = clamp(abs(dot(n, normalize(vViewDir))), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.2);

    vec3 col = uPrimary;
    float alpha = 0.65;

    if (uMode == 0) {
      // HOLOGRAM: Stark translucent glass + scanlines + bright rim
      float scan = 0.82 + 0.18 * sin(vWorldPos.y * 42.0 - uTime * 5.0);
      float fineScan = 0.90 + 0.10 * sin(vLocalPos.x * 24.0 + uTime * 2.0);
      col = mix(uPrimary * 0.42, uBright, fresnel * 0.88) + uHot * pow(fresnel, 3.6) * 0.7;
      col *= scan * fineScan;
      alpha = mix(0.24, 0.90, fresnel);
    } else if (uMode == 1) {
      // WIREFRAME companion glow fill
      col = mix(uPrimary * 0.14, uBright, fresnel);
      alpha = mix(0.10, 0.55, fresnel);
    } else if (uMode == 2) {
      // X-RAY: High-contrast clinical cyan-white depth reveal
      vec3 xrayCyan = vec3(0.22, 0.92, 1.0);
      vec3 xrayDeep = vec3(0.03, 0.18, 0.34);
      col = mix(xrayDeep, xrayCyan, fresnel * 0.92) + vec3(0.85, 0.98, 1.0) * pow(fresnel, 4.0);
      alpha = mix(0.08, 0.86, pow(fresnel, 1.35));
    } else {
      // THERMAL: Animated structural stress heatmap (cool blue -> cyan -> yellow -> crimson)
      float heat = clamp(
        0.55 - length(vWorldPos) * 0.24 + 0.16 * sin(vWorldPos.y * 5.0 + uTime * 2.4) + 0.12 * cos(vWorldPos.x * 6.0 - uTime * 1.8),
        0.0,
        1.0
      );
      vec3 c0 = vec3(0.06, 0.18, 0.65);
      vec3 c1 = vec3(0.05, 0.78, 0.88);
      vec3 c2 = vec3(1.0, 0.82, 0.12);
      vec3 c3 = vec3(1.0, 0.16, 0.08);
      if (heat < 0.33) col = mix(c0, c1, heat / 0.33);
      else if (heat < 0.66) col = mix(c1, c2, (heat - 0.33) / 0.33);
      else col = mix(c2, c3, (heat - 0.66) / 0.34);
      col += fresnel * 0.28;
      alpha = mix(0.72, 0.95, fresnel);
    }

    // Glowing Laser Cross-Section Cut Rim
    if (uSliceEnabled) {
      float cutDist = abs(vWorldPos.y - uSliceY);
      float cutEdge = smoothstep(0.045, 0.0, cutDist);
      col = mix(col, vec3(0.45, 1.0, 1.0), cutEdge * 0.95);
      alpha = max(alpha, cutEdge * 0.98);
    }

    gl_FragColor = vec4(col, alpha);
  }
`;

function buildGearGeometry(
  teeth: number,
  innerRadius: number,
  rootRadius: number,
  tipRadius: number,
  thickness: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.22;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.66;
    const a4 = a0 + step * 0.78;

    const p0x = Math.cos(a0) * rootRadius;
    const p0y = Math.sin(a0) * rootRadius;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);

    shape.lineTo(Math.cos(a1) * rootRadius, Math.sin(a1) * rootRadius);
    shape.lineTo(Math.cos(a2) * tipRadius, Math.sin(a2) * tipRadius);
    shape.lineTo(Math.cos(a3) * tipRadius, Math.sin(a3) * tipRadius);
    shape.lineTo(Math.cos(a4) * rootRadius, Math.sin(a4) * rootRadius);
  }
  shape.closePath();

  if (innerRadius > 0.02) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 1,
    curveSegments: 18,
  });
  geom.translate(0, 0, -thickness * 0.5);
  return geom;
}

export class HoloLabEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private assemblyRoot: THREE.Group;
  private floorGroup: THREE.Group;
  private slicerMesh: THREE.Group;
  private slicerRingMat: THREE.MeshBasicMaterial;
  private slicerFillMat: THREE.MeshBasicMaterial;
  private clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 2.5);

  private parts: HoloPartMeta[] = [];
  private modelGeometries: THREE.BufferGeometry[] = [];
  private sharedShaderMat: THREE.ShaderMaterial;
  private wireOverlayMat: THREE.MeshBasicMaterial;
  private wireMeshes: THREE.Mesh[] = [];

  private currentExplode = 0;
  private targetExplode = 0;
  private sliceEnabled = false;
  private sliceY = 0.0;
  private labelsEnabled = true;
  private shaderMode: HoloShaderMode = 'hologram';
  private activeModelId: HoloModelId = 'arc_reactor';

  private clock = new THREE.Clock();
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private width = 640;
  private height = 420;

  private onTelemetry?: (telemetry: HoloModelTelemetry) => void;
  private onCallouts?: (callouts: HoloCallout2D[]) => void;

  constructor(
    container: HTMLElement,
    themeId: ThemeId,
    callbacks?: {
      onTelemetry?: (t: HoloModelTelemetry) => void;
      onCallouts?: (c: HoloCallout2D[]) => void;
    }
  ) {
    this.container = container;
    this.onTelemetry = callbacks?.onTelemetry;
    this.onCallouts = callbacks?.onCallouts;

    const rect = container.getBoundingClientRect();
    this.width = Math.max(240, Math.round(rect.width || 640));
    this.height = Math.max(200, Math.round(rect.height || 420));

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.localClippingEnabled = true;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.domElement.style.cssText = 'width:100%;height:100%;display:block;outline:none;';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, this.width / this.height, 0.1, 100);
    this.camera.position.set(0.3, 1.35, 5.15);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 2.1;
    this.controls.maxDistance = 12;

    const palette = THEMES[themeId] ?? THEMES.gold;
    this.sharedShaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMode: { value: 0 },
        uPrimary: { value: new THREE.Color(palette.shader.primary) },
        uBright: { value: new THREE.Color(palette.shader.bright) },
        uHot: { value: new THREE.Color(palette.shader.hot) },
        uSliceEnabled: { value: false },
        uSliceY: { value: 0 },
      },
      vertexShader: HOLO_VERT,
      fragmentShader: HOLO_FRAG,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: true,
      clipping: true,
      clippingPlanes: [],
    });

    this.wireOverlayMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(palette.shader.bright),
      wireframe: true,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      clippingPlanes: [],
    });

    this.assemblyRoot = new THREE.Group();
    this.scene.add(this.assemblyRoot);

    // Tactical CAD Hologram Base Grid
    this.floorGroup = new THREE.Group();
    this.floorGroup.position.y = -1.65;
    const grid = new THREE.GridHelper(6.4, 24, palette.shader.primary, palette.shader.deep);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.24;
    this.floorGroup.add(grid);

    for (const r of [1.2, 2.0, 2.8]) {
      const ringGeo = new THREE.RingGeometry(r - 0.008, r + 0.008, 72);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: palette.shader.bright,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
      });
      this.floorGroup.add(new THREE.Mesh(ringGeo, ringMat));
    }
    this.scene.add(this.floorGroup);

    // Laser Cross-Section Slicer Plane Visual
    this.slicerMesh = new THREE.Group();
    const sRingGeo = new THREE.TorusGeometry(2.05, 0.018, 12, 72);
    sRingGeo.rotateX(Math.PI / 2);
    this.slicerRingMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });
    this.slicerMesh.add(new THREE.Mesh(sRingGeo, this.slicerRingMat));

    const sDiscGeo = new THREE.CircleGeometry(2.04, 64);
    sDiscGeo.rotateX(-Math.PI / 2);
    this.slicerFillMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.slicerMesh.add(new THREE.Mesh(sDiscGeo, this.slicerFillMat));
    this.slicerMesh.visible = false;
    this.scene.add(this.slicerMesh);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width: w, height: h } = entry.contentRect;
          if (w > 100 && h > 100) this.resize(w, h);
        }
      });
      this.resizeObserver.observe(this.container);
    }

    this.loadPreset('arc_reactor');
    this.startLoop();
  }

  public setTheme(themeId: ThemeId): void {
    const palette = THEMES[themeId] ?? THEMES.gold;
    (this.sharedShaderMat.uniforms.uPrimary!.value as THREE.Color).set(palette.shader.primary);
    (this.sharedShaderMat.uniforms.uBright!.value as THREE.Color).set(palette.shader.bright);
    (this.sharedShaderMat.uniforms.uHot!.value as THREE.Color).set(palette.shader.hot);
    this.wireOverlayMat.color.set(palette.shader.bright);
  }

  public setShaderMode(mode: HoloShaderMode): void {
    this.shaderMode = mode;
    const modeIdx = mode === 'hologram' ? 0 : mode === 'wireframe' ? 1 : mode === 'xray' ? 2 : 3;
    this.sharedShaderMat.uniforms.uMode!.value = modeIdx;
    this.wireOverlayMat.opacity =
      mode === 'wireframe' ? 0.88 : mode === 'hologram' ? 0.24 : mode === 'xray' ? 0.18 : 0.08;
    for (const wMesh of this.wireMeshes) {
      wMesh.visible = mode !== 'thermal' || this.wireOverlayMat.opacity > 0.05;
    }
  }

  public setExplode(value: number): void {
    this.targetExplode = Math.max(0, Math.min(1, value));
  }

  public setSlice(enabled: boolean, heightY?: number): void {
    this.sliceEnabled = enabled;
    if (typeof heightY === 'number') {
      this.sliceY = Math.max(-1.6, Math.min(1.6, heightY));
    }
    this.clipPlane.constant = this.sliceY;
    this.slicerMesh.visible = enabled;
    this.slicerMesh.position.y = this.sliceY;
    this.sharedShaderMat.uniforms.uSliceEnabled!.value = enabled;
    this.sharedShaderMat.uniforms.uSliceY!.value = this.sliceY;

    const planes = enabled ? [this.clipPlane] : [];
    this.sharedShaderMat.clippingPlanes = planes;
    this.wireOverlayMat.clippingPlanes = planes;
    this.sharedShaderMat.needsUpdate = true;
    this.wireOverlayMat.needsUpdate = true;
  }

  public setLabelsEnabled(enabled: boolean): void {
    this.labelsEnabled = enabled;
    if (!enabled) this.onCallouts?.([]);
  }

  public applyHandRotate(dx: number, dy: number): void {
    this.applyHandTransform(dx, dy, 0, 0, 0);
  }

  public applyHandTransform(
    dx: number,
    dy: number,
    dRoll = 0,
    explodeDelta = 0,
    sliceDelta = 0
  ): { explode: number; sliceY: number; sliceEnabled: boolean } {
    this.assemblyRoot.rotation.y += dx * 4.5;
    this.assemblyRoot.rotation.x = Math.max(
      -1.2,
      Math.min(1.2, this.assemblyRoot.rotation.x + dy * 3.5)
    );
    if (dRoll !== 0) {
      this.assemblyRoot.rotation.z = Math.max(
        -1.5,
        Math.min(1.5, this.assemblyRoot.rotation.z + dRoll * 1.8)
      );
    }
    if (explodeDelta !== 0) {
      this.setExplode(this.targetExplode + explodeDelta);
    }
    if (sliceDelta !== 0) {
      this.setSlice(true, this.sliceY + sliceDelta);
    }
    return {
      explode: this.targetExplode,
      sliceY: this.sliceY,
      sliceEnabled: this.sliceEnabled,
    };
  }

  public captureSnapshotDataUrl(): string | null {
    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.renderer.domElement.toDataURL('image/jpeg', 0.9);
    return dataUrl;
  }

  public cyclePreset(): HoloModelId {
    const idx = HOLO_PRESETS.findIndex((p) => p.id === this.activeModelId);
    const next = HOLO_PRESETS[(idx + 1) % HOLO_PRESETS.length]!;
    this.loadPreset(next.id);
    return next.id;
  }

  public cyclePresetPrev(): HoloModelId {
    const idx = HOLO_PRESETS.findIndex((p) => p.id === this.activeModelId);
    const prev = HOLO_PRESETS[(idx - 1 + HOLO_PRESETS.length) % HOLO_PRESETS.length]!;
    this.loadPreset(prev.id);
    return prev.id;
  }

  private clearAssembly(): void {
    for (const child of [...this.assemblyRoot.children]) {
      this.assemblyRoot.remove(child);
    }
    for (const geo of this.modelGeometries) {
      geo.dispose();
    }
    this.modelGeometries = [];
    this.parts = [];
    this.wireMeshes = [];
    this.assemblyRoot.rotation.set(0, 0, 0);
  }

  private registerPart(
    id: string,
    label: string,
    geometry: THREE.BufferGeometry,
    assembledPos: THREE.Vector3,
    explodedDir: THREE.Vector3,
    explodeDist: number,
    options?: {
      rotation?: THREE.Euler;
      highlightOnLabel?: boolean;
      spinAxis?: 'x' | 'y' | 'z';
      spinSpeed?: number;
      orbitMeta?: HoloPartMeta['orbitMeta'];
    }
  ): THREE.Group {
    this.modelGeometries.push(geometry);
    const group = new THREE.Group();
    group.position.copy(assembledPos);
    if (options?.rotation) group.rotation.copy(options.rotation);

    const mesh = new THREE.Mesh(geometry, this.sharedShaderMat);
    const wire = new THREE.Mesh(geometry, this.wireOverlayMat);
    wire.scale.setScalar(1.003);
    this.wireMeshes.push(wire);

    group.add(mesh);
    group.add(wire);
    this.assemblyRoot.add(group);

    this.parts.push({
      id,
      label,
      obj: group,
      assembledPos: assembledPos.clone(),
      explodedDir: explodedDir.lengthSq() > 0 ? explodedDir.clone().normalize() : new THREE.Vector3(0, 1, 0),
      explodeDist,
      highlightOnLabel: options?.highlightOnLabel ?? false,
      spinAxis: options?.spinAxis,
      spinSpeed: options?.spinSpeed,
      orbitMeta: options?.orbitMeta,
    });
    return group;
  }

  private emitStats(title: string, subtitle: string, dims: string): void {
    let tris = 0;
    for (const g of this.modelGeometries) {
      tris += g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
    }
    this.onTelemetry?.({
      modelId: this.activeModelId,
      title,
      subtitle,
      partsCount: this.parts.length,
      triangles: Math.round(tris),
      dimensionsLabel: dims,
    });
  }

  public loadPreset(id: HoloModelId): void {
    if (id === 'custom_cad') return;
    this.clearAssembly();
    this.activeModelId = id;
    this.targetExplode = 0;
    this.currentExplode = 0;

    if (id === 'arc_reactor') {
      // 17-Part Stark Arc Reactor Mark II
      this.registerPart(
        'core',
        'Badassium Core Ring',
        new THREE.TorusGeometry(0.42, 0.11, 20, 56),
        new THREE.Vector3(0, 0, 0.08),
        new THREE.Vector3(0, 0, 1),
        1.1,
        { highlightOnLabel: true }
      );
      this.registerPart(
        'nucleus',
        'Plasma Emitter',
        new THREE.OctahedronGeometry(0.24, 1),
        new THREE.Vector3(0, 0, 0.12),
        new THREE.Vector3(0, 0, 1),
        1.5,
        { spinAxis: 'z', spinSpeed: 1.4 }
      );
      this.registerPart(
        'inner_ring',
        'Magnetic Containment Ring',
        new THREE.TorusGeometry(0.68, 0.045, 14, 56),
        new THREE.Vector3(0, 0, 0.02),
        new THREE.Vector3(0, 0, 1),
        0.75,
        { highlightOnLabel: true }
      );
      this.registerPart(
        'outer_housing',
        'Titanium Housing',
        new THREE.TorusGeometry(1.16, 0.14, 20, 64),
        new THREE.Vector3(0, 0, -0.04),
        new THREE.Vector3(0, 0, -1),
        0.55,
        { highlightOnLabel: true }
      );
      this.registerPart(
        'glass_lens',
        'Optical Containment Lens',
        new THREE.RingGeometry(0.46, 0.92, 48),
        new THREE.Vector3(0, 0, 0.24),
        new THREE.Vector3(0, 0, 1),
        1.45,
        { highlightOnLabel: true }
      );
      this.registerPart(
        'heatsink',
        'Rear Heat Sink Plate',
        new THREE.CylinderGeometry(0.95, 0.85, 0.16, 24),
        new THREE.Vector3(0, 0, -0.26),
        new THREE.Vector3(0, 0, -1),
        1.3,
        { rotation: new THREE.Euler(Math.PI / 2, 0, 0), highlightOnLabel: true }
      );
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.12);
        this.registerPart(
          `coil_${i}`,
          i === 1 ? 'Copper Toroidal Coils (x10)' : `Coil #${i + 1}`,
          new THREE.TorusGeometry(0.14, 0.055, 12, 20),
          new THREE.Vector3(Math.cos(a) * 0.92, Math.sin(a) * 0.92, 0.05),
          dir,
          0.95,
          { rotation: new THREE.Euler(0, 0, a), highlightOnLabel: i === 1 }
        );
      }
      for (let c = 0; c < 3; c++) {
        const a = (c / 3) * Math.PI * 2 + Math.PI / 6;
        const dir = new THREE.Vector3(Math.cos(a), Math.sin(a), -0.1);
        this.registerPart(
          `clamp_${c}`,
          c === 0 ? 'Structural Mount Clamps (x3)' : `Clamp #${c + 1}`,
          new THREE.BoxGeometry(0.24, 0.14, 0.24),
          new THREE.Vector3(Math.cos(a) * 1.24, Math.sin(a) * 1.24, -0.05),
          dir,
          1.15,
          { rotation: new THREE.Euler(0, 0, a), highlightOnLabel: c === 0 }
        );
      }
      this.emitStats('Stark Arc Reactor Mk II', 'New Element Synthesis Core', '2.6m × 2.6m × 0.7m');
    } else if (id === 'repulsor_turbine') {
      // 18-Part Mark III Repulsor Jet Turbine
      this.assemblyRoot.rotation.y = -0.55;
      this.registerPart(
        'shaft',
        'Central Drive Shaft',
        new THREE.CylinderGeometry(0.11, 0.11, 2.35, 20),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, 1),
        0.1,
        { rotation: new THREE.Euler(Math.PI / 2, 0, 0), highlightOnLabel: true, spinAxis: 'z', spinSpeed: 2.2 }
      );
      this.registerPart(
        'nose',
        'Intake Nose Cone',
        new THREE.ConeGeometry(0.32, 0.62, 24),
        new THREE.Vector3(0, 0, 1.15),
        new THREE.Vector3(0, 0, 1),
        1.15,
        { rotation: new THREE.Euler(Math.PI / 2, 0, 0), highlightOnLabel: true }
      );
      this.registerPart(
        'shroud',
        'Titanium Intake Shroud',
        new THREE.CylinderGeometry(0.86, 0.94, 0.72, 32, 1, true),
        new THREE.Vector3(0, 0, 0.56),
        new THREE.Vector3(0, 1, 0.4),
        0.95,
        { rotation: new THREE.Euler(Math.PI / 2, 0, 0), highlightOnLabel: true }
      );
      this.registerPart(
        'combustor',
        'Combustion Chamber Ring',
        new THREE.TorusGeometry(0.76, 0.12, 16, 40),
        new THREE.Vector3(0, 0, -0.15),
        new THREE.Vector3(0, -1, 0),
        0.85,
        { highlightOnLabel: true }
      );
      this.registerPart(
        'nozzle',
        'Afterburner Exhaust Nozzle',
        new THREE.CylinderGeometry(0.82, 0.56, 0.82, 28, 1, true),
        new THREE.Vector3(0, 0, -0.95),
        new THREE.Vector3(0, 0, -1),
        1.1,
        { rotation: new THREE.Euler(Math.PI / 2, 0, 0), highlightOnLabel: true }
      );
      this.registerPart(
        'ion_core',
        'Repulsor Ion Core',
        new THREE.IcosahedronGeometry(0.26, 1),
        new THREE.Vector3(0, 0, -0.58),
        new THREE.Vector3(0, 0, -1),
        0.55,
        { spinAxis: 'z', spinSpeed: -2.0 }
      );
      for (let b = 0; b < 12; b++) {
        const a = (b / 12) * Math.PI * 2;
        const dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.15);
        this.registerPart(
          `blade_${b}`,
          b === 2 ? 'Compressor Fan Blades (x12)' : `Blade #${b + 1}`,
          new THREE.BoxGeometry(0.06, 0.58, 0.18),
          new THREE.Vector3(Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.54),
          dir,
          1.05,
          { rotation: new THREE.Euler(0.35, 0, a + Math.PI / 2), highlightOnLabel: b === 2 }
        );
      }
      this.emitStats('Mark III Repulsor Turbine', 'High-Thrust Micro-Jet Propulsion', '1.9m × 1.9m × 2.8m');
    } else if (id === 'mark_helmet') {
      // 9-Part Stylized Stark Tactical Helmet
      this.registerPart(
        'faceplate',
        'Gold-Titanium Faceplate',
        new THREE.BoxGeometry(0.92, 1.06, 0.24),
        new THREE.Vector3(0, 0.04, 0.52),
        new THREE.Vector3(0, 0.45, 1),
        1.15,
        { highlightOnLabel: true }
      );
      this.registerPart(
        'eye_l',
        'Left Optical HUD Visor',
        new THREE.BoxGeometry(0.28, 0.08, 0.12),
        new THREE.Vector3(-0.22, 0.22, 0.65),
        new THREE.Vector3(-0.35, 0.4, 1),
        1.45,
        { rotation: new THREE.Euler(0, 0, -0.14), highlightOnLabel: true }
      );
      this.registerPart(
        'eye_r',
        'Right Optical HUD Visor',
        new THREE.BoxGeometry(0.28, 0.08, 0.12),
        new THREE.Vector3(0.22, 0.22, 0.65),
        new THREE.Vector3(0.35, 0.4, 1),
        1.45,
        { rotation: new THREE.Euler(0, 0, 0.14) }
      );
      this.registerPart(
        'crown',
        'Brow Crown Armor Dome',
        new THREE.SphereGeometry(0.74, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
        new THREE.Vector3(0, 0.34, 0.0),
        new THREE.Vector3(0, 1, 0),
        1.05,
        { highlightOnLabel: true }
      );
      this.registerPart(
        'jaw_l',
        'Left Jaw Armor Plate',
        new THREE.BoxGeometry(0.24, 0.72, 0.78),
        new THREE.Vector3(-0.56, -0.22, 0.08),
        new THREE.Vector3(-1, -0.25, 0.2),
        1.1,
        { rotation: new THREE.Euler(0, 0.18, -0.14), highlightOnLabel: true }
      );
      this.registerPart(
        'jaw_r',
        'Right Jaw Armor Plate',
        new THREE.BoxGeometry(0.24, 0.72, 0.78),
        new THREE.Vector3(0.56, -0.22, 0.08),
        new THREE.Vector3(1, -0.25, 0.2),
        1.1,
        { rotation: new THREE.Euler(0, -0.18, 0.14) }
      );
      this.registerPart(
        'chin',
        'Articulated Chin Guard',
        new THREE.BoxGeometry(0.68, 0.28, 0.46),
        new THREE.Vector3(0, -0.62, 0.34),
        new THREE.Vector3(0, -1, 0.4),
        1.05,
        { highlightOnLabel: true }
      );
      this.registerPart(
        'cranium',
        'Rear Cranium Shell',
        new THREE.CylinderGeometry(0.64, 0.58, 1.04, 20),
        new THREE.Vector3(0, 0.02, -0.34),
        new THREE.Vector3(0, 0, -1),
        1.15,
        { highlightOnLabel: true }
      );
      this.registerPart(
        'comms',
        'Neural Transceiver Nodes',
        new THREE.CylinderGeometry(0.22, 0.22, 1.54, 16),
        new THREE.Vector3(0, 0.04, -0.05),
        new THREE.Vector3(0, 0.3, -0.4),
        0.75,
        { rotation: new THREE.Euler(0, 0, Math.PI / 2) }
      );
      this.emitStats('Stark Tactical Helmet', 'Mark 42 Modular Armor Sub-Plates', '1.6m × 1.9m × 1.8m');
    } else if (id === 'planetary_gear') {
      // 9-Part Extruded Mechanical Planetary Gearbox
      this.registerPart(
        'sun',
        'Central Sun Gear (14T)',
        buildGearGeometry(14, 0.14, 0.34, 0.44, 0.22),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, 1),
        1.15,
        { spinAxis: 'z', spinSpeed: 1.5, highlightOnLabel: true }
      );
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const r = 0.72;
        this.registerPart(
          `planet_${i}`,
          i === 0 ? 'Planet Gears (10T × 3)' : `Planet #${i + 1}`,
          buildGearGeometry(10, 0.1, 0.22, 0.3, 0.22),
          new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0),
          new THREE.Vector3(Math.cos(a), Math.sin(a), 0.35),
          0.9,
          { spinAxis: 'z', spinSpeed: -2.1, highlightOnLabel: i === 0 }
        );
      }
      this.registerPart(
        'ring_gear',
        'Outer Ring Gear Housing',
        buildGearGeometry(28, 1.04, 1.24, 1.32, 0.28),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, -1),
        0.95,
        { highlightOnLabel: true }
      );
      this.registerPart(
        'carrier',
        'Tri-Arm Carrier Plate',
        new THREE.TorusGeometry(0.72, 0.055, 10, 3),
        new THREE.Vector3(0, 0, 0.26),
        new THREE.Vector3(0, 0, 1),
        1.35,
        { spinAxis: 'z', spinSpeed: 0.45, highlightOnLabel: true }
      );
      this.registerPart(
        'input_shaft',
        'Input Drive Shaft',
        new THREE.CylinderGeometry(0.12, 0.12, 0.85, 18),
        new THREE.Vector3(0, 0, 0.46),
        new THREE.Vector3(0, 0, 1),
        1.65,
        { rotation: new THREE.Euler(Math.PI / 2, 0, 0), highlightOnLabel: true }
      );
      this.registerPart(
        'output_shaft',
        'Output Torque Shaft',
        new THREE.CylinderGeometry(0.16, 0.16, 0.75, 18),
        new THREE.Vector3(0, 0, -0.45),
        new THREE.Vector3(0, 0, -1),
        1.45,
        { rotation: new THREE.Euler(Math.PI / 2, 0, 0) }
      );
      this.emitStats('Precision Planetary Gearbox', 'Gear Ratio 1 : 3.0 Epicyclic Train', '2.6m × 2.6m × 1.2m');
    } else if (id === 'geometry_solids') {
      // Olympiad Platonic & Dual Nested Solids
      this.registerPart(
        'sphere',
        'Circumscribed Sphere R=1.25',
        new THREE.SphereGeometry(1.25, 24, 18),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 1, 0),
        1.1,
        { highlightOnLabel: true }
      );
      this.registerPart(
        'dodeca',
        'Dodecahedron (12 Faces)',
        new THREE.DodecahedronGeometry(0.95, 0),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(1, 0.2, 0),
        1.15,
        { highlightOnLabel: true, spinAxis: 'y', spinSpeed: 0.22 }
      );
      this.registerPart(
        'icosa',
        'Dual Icosahedron (20 Faces)',
        new THREE.IcosahedronGeometry(0.72, 0),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(-1, 0.2, 0),
        1.15,
        { highlightOnLabel: true, spinAxis: 'y', spinSpeed: -0.3 }
      );
      this.registerPart(
        'cube',
        'Inscribed Hexahedron (V=a³)',
        new THREE.BoxGeometry(0.84, 0.84, 0.84),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -1, 0.2),
        1.05,
        { highlightOnLabel: true, spinAxis: 'x', spinSpeed: 0.25 }
      );
      this.registerPart(
        'octa',
        'Core Octahedron (Euler V-E+F=2)',
        new THREE.OctahedronGeometry(0.45, 0),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, 1),
        1.25,
        { highlightOnLabel: true, spinAxis: 'z', spinSpeed: 0.45 }
      );
      this.registerPart(
        'plane',
        'Equatorial Cross-Section Disc',
        new THREE.CylinderGeometry(1.32, 1.32, 0.015, 48),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -1, -0.4),
        1.25
      );
      this.emitStats('Olympiad 3D Geometry Lab', 'Nested Platonic Duals • Euler χ = 2', 'R = 1.25 • Surface 19.63u²');
    } else if (id === 'solar_orrery') {
      // Keplerian Solar System Orrery
      this.registerPart(
        'sun_star',
        'Solar Fusion Star',
        new THREE.SphereGeometry(0.38, 24, 20),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 1, 0),
        0.0,
        { highlightOnLabel: true, spinAxis: 'y', spinSpeed: 0.3 }
      );
      const specs = [
        { name: 'Inner Terrestrial (T=0.6y)', r: 0.68, rad: 0.08, spd: 1.6, tiltX: 0.14, tiltZ: 0.06, a: 0.2 },
        { name: 'Terra Biosphere (1.0 AU)', r: 1.02, rad: 0.12, spd: 1.0, tiltX: -0.1, tiltZ: 0.12, a: 1.9 },
        { name: 'Jovian Gas Giant + Ring', r: 1.44, rad: 0.20, spd: 0.55, tiltX: 0.18, tiltZ: -0.12, a: 3.7 },
        { name: 'Cryo Outer Giant', r: 1.82, rad: 0.14, spd: 0.34, tiltX: -0.22, tiltZ: 0.08, a: 5.1 },
      ];
      specs.forEach((p, idx) => {
        const ringGeo = new THREE.TorusGeometry(p.r, 0.012, 8, 72);
        ringGeo.rotateX(Math.PI / 2);
        this.registerPart(
          `orbit_${idx}`,
          `Orbit Track ${idx + 1}`,
          ringGeo,
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, idx % 2 === 0 ? 1 : -1, 0),
          0.35 + idx * 0.22,
          { rotation: new THREE.Euler(p.tiltX, 0, p.tiltZ) }
        );
        this.registerPart(
          `planet_${idx}`,
          p.name,
          new THREE.SphereGeometry(p.rad, 18, 16),
          new THREE.Vector3(Math.cos(p.a) * p.r, 0, Math.sin(p.a) * p.r),
          new THREE.Vector3(0, idx % 2 === 0 ? 1 : -1, 0),
          0.35 + idx * 0.22,
          {
            highlightOnLabel: true,
            orbitMeta: { radius: p.r, speed: p.spd, angle: p.a, tiltX: p.tiltX, tiltZ: p.tiltZ },
          }
        );
      });
      this.emitStats('Keplerian Solar Orrery', 'T² ∝ a³ Orbital Mechanics', '3.6 AU Hologram Span');
    }
    this.setShaderMode(this.shaderMode);
  }

  public async loadCadFile(file: File): Promise<HoloModelTelemetry> {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const buf = await file.arrayBuffer();

    let extractedMeshes: Array<{ name: string; geometry: THREE.BufferGeometry }> = [];

    if (ext === 'stl') {
      const loader = new STLLoader();
      const geom = loader.parse(buf);
      geom.computeVertexNormals();
      extractedMeshes = [{ name: file.name.replace(/\.stl$/i, ''), geometry: geom }];
    } else if (ext === 'obj') {
      const loader = new OBJLoader();
      const text = new TextDecoder().decode(buf);
      const group = loader.parse(text);
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.geometry) {
            const cloned = m.geometry.clone();
            cloned.applyMatrix4(m.matrixWorld);
            cloned.computeVertexNormals();
            extractedMeshes.push({ name: m.name || 'OBJ Part', geometry: cloned });
          }
        }
      });
    } else if (ext === 'glb' || ext === 'gltf') {
      const loader = new GLTFLoader();
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        loader.parse(buf, '', resolve, reject);
      });
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.geometry) {
            const cloned = m.geometry.clone();
            cloned.applyMatrix4(m.matrixWorld);
            cloned.computeVertexNormals();
            extractedMeshes.push({ name: m.name || 'GLB Mesh', geometry: cloned });
          }
        }
      });
    } else {
      throw new Error('Unsupported CAD format. Please load .STL, .OBJ, .GLB, or .GLTF.');
    }

    if (extractedMeshes.length === 0) {
      throw new Error('No 3D mesh geometry found inside that CAD file.');
    }

    this.clearAssembly();
    this.activeModelId = 'custom_cad';
    this.targetExplode = 0;
    this.currentExplode = 0;

    // Normalize bounding box across all extracted geometries
    const fullBox = new THREE.Box3();
    for (const item of extractedMeshes) {
      item.geometry.computeBoundingBox();
      if (item.geometry.boundingBox) fullBox.union(item.geometry.boundingBox);
    }

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    fullBox.getSize(size);
    fullBox.getCenter(center);
    const maxDim = Math.max(0.0001, size.x, size.y, size.z);
    const normScale = 2.3 / maxDim;

    extractedMeshes.forEach((item, idx) => {
      item.geometry.translate(-center.x, -center.y, -center.z);
      item.geometry.scale(normScale, normScale, normScale);
      item.geometry.computeBoundingBox();
      const partCenter = new THREE.Vector3();
      item.geometry.boundingBox?.getCenter(partCenter);

      const dir =
        extractedMeshes.length === 1
          ? new THREE.Vector3(0, 0, 0)
          : partCenter.lengthSq() > 0.001
            ? partCenter.clone().normalize()
            : new THREE.Vector3(Math.cos(idx), Math.sin(idx), 0.3);

      this.registerPart(
        `cad_${idx}`,
        item.name,
        item.geometry,
        new THREE.Vector3(0, 0, 0),
        dir,
        extractedMeshes.length === 1 ? 0 : 1.0,
        { highlightOnLabel: idx < 5 }
      );

      // Single-mesh STL/OBJ gets a holographic exploded peel shell layer!
      if (extractedMeshes.length === 1) {
        const shellGeo = item.geometry.clone();
        shellGeo.scale(1.06, 1.06, 1.06);
        this.registerPart(
          'cad_peel',
          'Holographic Envelope Shell',
          shellGeo,
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, 1, 0.35),
          0.65,
          { highlightOnLabel: true }
        );
      }
    });

    const dimsStr = `${(size.x * normScale).toFixed(2)} × ${(size.y * normScale).toFixed(2)} × ${(size.z * normScale).toFixed(2)} u`;
    this.setShaderMode(this.shaderMode);
    let tris = 0;
    for (const g of this.modelGeometries) {
      tris += g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
    }
    this.emitStats(file.name, `Custom ${ext.toUpperCase()} CAD Assembly`, dimsStr);
    return {
      modelId: 'custom_cad',
      title: file.name,
      subtitle: `Custom ${ext.toUpperCase()} CAD Assembly`,
      partsCount: this.parts.length,
      triangles: Math.round(tris),
      dimensionsLabel: dimsStr,
    };
  }

  public resize(w: number, h: number): void {
    this.width = Math.max(200, Math.round(w));
    this.height = Math.max(180, Math.round(h));
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height);
  }

  private startLoop(): void {
    const tempVec = new THREE.Vector3();
    const projVec = new THREE.Vector3();

    const tick = () => {
      this.rafId = requestAnimationFrame(tick);

      const dt = Math.min(0.05, this.clock.getDelta());
      const elapsed = this.clock.elapsedTime;
      this.sharedShaderMat.uniforms.uTime!.value = elapsed;

      // Smooth explode view interpolation
      this.currentExplode += (this.targetExplode - this.currentExplode) * Math.min(1, dt * 8.5);

      const callouts: HoloCallout2D[] = [];
      for (const p of this.parts) {
        if (p.orbitMeta) {
          p.orbitMeta.angle += p.orbitMeta.speed * dt * 0.7;
          const ox = Math.cos(p.orbitMeta.angle) * p.orbitMeta.radius;
          const oz = Math.sin(p.orbitMeta.angle) * p.orbitMeta.radius;
          tempVec.set(ox, 0, oz).applyEuler(new THREE.Euler(p.orbitMeta.tiltX, 0, p.orbitMeta.tiltZ));
          tempVec.addScaledVector(p.explodedDir, p.explodeDist * this.currentExplode);
          p.obj.position.copy(tempVec);
        } else {
          tempVec
            .copy(p.assembledPos)
            .addScaledVector(p.explodedDir, p.explodeDist * this.currentExplode);
          p.obj.position.copy(tempVec);
        }

        if (p.spinAxis && p.spinSpeed) {
          p.obj.rotation[p.spinAxis] += p.spinSpeed * dt;
        }

        if (this.labelsEnabled && p.highlightOnLabel && callouts.length < 5) {
          p.obj.getWorldPosition(projVec);
          projVec.project(this.camera);
          const inFront = projVec.z < 1 && projVec.z > -1;
          const sx = Math.min(this.width - 175, Math.max(18, (projVec.x * 0.5 + 0.5) * this.width));
          let sy = Math.min(this.height - 32, Math.max(22, (-projVec.y * 0.5 + 0.5) * this.height));
          for (const prev of callouts) {
            if (Math.abs(prev.y - sy) < 20 && Math.abs(prev.x - sx) < 165) {
              sy = Math.min(this.height - 32, prev.y + 20);
            }
          }
          if (inFront) {
            callouts.push({ id: p.id, label: p.label, x: sx, y: sy, visible: true });
          }
        }
      }

      if (this.labelsEnabled) {
        this.onCallouts?.(callouts);
      }

      this.controls.update();
      if (this.sliceEnabled) {
        this.slicerRingMat.opacity = 0.72 + Math.sin(elapsed * 8.0) * 0.24;
      }
      this.renderer.render(this.scene, this.camera);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.clearAssembly();
    this.sharedShaderMat.dispose();
    this.wireOverlayMat.dispose();
    this.slicerRingMat.dispose();
    this.slicerFillMat.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

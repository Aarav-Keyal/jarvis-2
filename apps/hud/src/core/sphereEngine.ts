import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { THEMES } from '../config/themes';
import type { AudioTelemetryFrame, CoreState, ThemeId, UiMode } from '../types/jarvis';
import { audioAnalyzer } from './audioAnalyzer';
import {
  ARC_RIBBON_FRAGMENT_SHADER,
  ARC_RIBBON_VERTEX_SHADER,
  GLASS_CONTAINMENT_FRAGMENT_SHADER,
  GLASS_CONTAINMENT_VERTEX_SHADER,
  SOLAR_PLASMA_FRAGMENT_SHADER,
  SOLAR_PLASMA_VERTEX_SHADER,
  STARDUST_FRAGMENT_SHADER,
  STARDUST_VERTEX_SHADER,
} from './sphereShaders';

interface TargetColors {
  deep: THREE.Color;
  primary: THREE.Color;
  bright: THREE.Color;
  hot: THREE.Color;
  rim: THREE.Color;
  bloomStrength: number;
}

function buildTargetColors(themeId: ThemeId): TargetColors {
  const spec = THEMES[themeId] ?? THEMES.gold;
  return {
    deep: new THREE.Color(spec.shader.deep),
    primary: new THREE.Color(spec.shader.primary),
    bright: new THREE.Color(spec.shader.bright),
    hot: new THREE.Color(spec.shader.hot),
    rim: new THREE.Color(spec.shader.rim),
    bloomStrength: Math.min(0.70, spec.shader.bloomStrength),
  };
}

interface PlasmaUniforms {
  [uniform: string]: THREE.IUniform;
  uTime: THREE.IUniform<number>;
  uEnergy: THREE.IUniform<number>;
  uBass: THREE.IUniform<number>;
  uMid: THREE.IUniform<number>;
  uDim: THREE.IUniform<number>;
  uColorDeep: THREE.IUniform<THREE.Color>;
  uColorPrimary: THREE.IUniform<THREE.Color>;
  uColorBright: THREE.IUniform<THREE.Color>;
  uColorHot: THREE.IUniform<THREE.Color>;
}

interface GlassUniforms {
  [uniform: string]: THREE.IUniform;
  uTime: THREE.IUniform<number>;
  uEnergy: THREE.IUniform<number>;
  uDim: THREE.IUniform<number>;
  uChromaticPulse: THREE.IUniform<number>;
  uColorRim: THREE.IUniform<THREE.Color>;
  uColorBright: THREE.IUniform<THREE.Color>;
}

interface ArcUniforms {
  [uniform: string]: THREE.IUniform;
  uTime: THREE.IUniform<number>;
  uEnergy: THREE.IUniform<number>;
  uDim: THREE.IUniform<number>;
  uColorPrimary: THREE.IUniform<THREE.Color>;
  uColorBright: THREE.IUniform<THREE.Color>;
  uColorHot: THREE.IUniform<THREE.Color>;
}

interface StardustUniforms {
  [uniform: string]: THREE.IUniform;
  uTime: THREE.IUniform<number>;
  uEnergy: THREE.IUniform<number>;
  uPull: THREE.IUniform<number>;
  uDim: THREE.IUniform<number>;
  uPixelRatio: THREE.IUniform<number>;
  uColorDeep: THREE.IUniform<THREE.Color>;
  uColorPrimary: THREE.IUniform<THREE.Color>;
  uColorBright: THREE.IUniform<THREE.Color>;
  uColorHot: THREE.IUniform<THREE.Color>;
}

interface SynapseMeta {
  edgeIdx: number;
  t: number;
  speed: number;
}

interface StickHolderMeta {
  phase: number;
  coreMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
}

function createFlareTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(256, 64, 2, 256, 64, 250);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.18, 'rgba(255, 240, 210, 0.78)');
    grad.addColorStop(0.55, 'rgba(255, 200, 140, 0.16)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createRadialDotTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(32, 32, 1, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.88)');
    grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.2)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * 10-Layer Cinema Ultra-Realism 3D Holographic Sphere Engine:
 * 1. Domain-warped 4-octave liquid solar plasma nucleus (r=0.72)
 * 2. Refractive dual-Fresnel glass containment shell with RGB chromatic dispersion (r=0.96)
 * 3. Outer & inner geodesic neural webs (r=1.30 & r=1.76) + circular vertex stars
 * 4. 64 traveling electric synapse pulses with fading comet tails
 * 5. 36 volumetric FFT-reactive light rays
 * 6. 4 sculpted tapered arc ribbons with brushed scanline micro-texture
 * 7. 3 precision telemetry rings (r=2.08, 2.52, 2.86) with degree ticks, cardinal brackets & micro-ticks
 * 8. 9,000 deep parallax stardust & ember bokeh particles across full viewport
 * 9. Holographic shockwave + chromatic micro-pulse
 * 10. Seamless 5-theme morphing + subtle camera breathing drift + Texting Mode dimming
 */
export class HolographicSphereEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  private holoRoot: THREE.Group;
  private plasmaMesh: THREE.Mesh;
  private glassShellMesh: THREE.Mesh;
  private flareSprite: THREE.Sprite;
  private flareMat: THREE.SpriteMaterial;

  private outerLatticeGroup: THREE.Group;
  private outerLineMat: THREE.LineBasicMaterial;
  private nodeDotMat: THREE.PointsMaterial;
  private synapsePoints: THREE.Points;
  private synapseMat: THREE.PointsMaterial;
  private synapseTailPoints: THREE.Points;
  private synapseTailMat: THREE.PointsMaterial;
  private synapsePositions: Float32Array;
  private synapseTailPositions: Float32Array;
  private synapseMeta: SynapseMeta[] = [];
  private edgePosArr: Float32Array;
  private totalEdgeCount: number;

  private innerLatticeGroup: THREE.Group;
  private innerLineMat: THREE.LineBasicMaterial;

  private sticksGroup: THREE.Group;
  private stickHolders: Array<{ mesh: THREE.Group; meta: StickHolderMeta }> = [];

  private arcsGroup: THREE.Group;
  private gyroGroup: THREE.Group;
  private gyroRingMats: Array<{ mat: THREE.LineBasicMaterial; baseOpacity: number }> = [];
  private gyroTickMats: Array<{ mat: THREE.LineBasicMaterial; baseOpacity: number }> = [];

  private particlesPoints: THREE.Points;
  private shockwaveRing: THREE.Mesh;
  private shockwaveMat: THREE.MeshBasicMaterial;
  private shockwaveProgress = 1.0;
  private chromaticPulse = 0.0;

  private plasmaUniforms: PlasmaUniforms;
  private glassUniforms: GlassUniforms;
  private arcUniforms: ArcUniforms;
  private stardustUniforms: StardustUniforms;

  private currentColors: TargetColors;
  private targetColors: TargetColors;

  private coreState: CoreState = 'idle';
  private uiMode: UiMode = 'speaking';
  private rafId: number | null = null;
  private clock = new THREE.Clock();
  private resizeObserver: ResizeObserver | null = null;

  private width = 1280;
  private height = 800;
  private currentHoloY = 0.32;
  private currentHoloScale = 1.0;
  private currentCameraZ = 9.2;
  private currentDim = 1.0;

  private pointerTarget = new THREE.Vector2(0, 0);
  private pointerSmooth = new THREE.Vector2(0, 0);
  private handTargetVelY = 0;
  private handTargetVelX = 0;
  private handTargetVelZ = 0;
  private manualRotY = 0;
  private manualRotX = 0;
  private manualRotZ = 0;
  private handScaleOffset = 0;
  private handActiveUntil = 0;
  private ringExpandFactor = 0;
  private smoothBass = 0;
  private smoothMid = 0;
  private smoothHigh = 0;
  private smoothEnergy = 0.14;

  private disposables: Array<{ dispose: () => void }> = [];
  private onTelemetryFrame?: (frame: AudioTelemetryFrame) => void;
  private onCoreScreenProjection?: (proj: { x: number; y: number; radiusPx: number }) => void;

  constructor(
    container: HTMLElement,
    initialTheme: ThemeId,
    initialUiMode: UiMode,
    callbacks?: {
      onTelemetryFrame?: (frame: AudioTelemetryFrame) => void;
      onCoreScreenProjection?: (proj: { x: number; y: number; radiusPx: number }) => void;
    }
  ) {
    this.container = container;
    this.uiMode = initialUiMode;
    this.onTelemetryFrame = callbacks?.onTelemetryFrame;
    this.onCoreScreenProjection = callbacks?.onCoreScreenProjection;

    this.currentColors = buildTargetColors(initialTheme);
    this.targetColors = buildTargetColors(initialTheme);

    this.width = Math.max(320, container.clientWidth || window.innerWidth);
    this.height = Math.max(320, container.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x020306, 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020306);

    this.currentCameraZ = this.getResponsiveBaseZ(this.width) + (initialUiMode === 'texting' ? 1.6 : 0);
    this.currentHoloY = initialUiMode === 'texting' ? 0.55 : this.getSpeakingHoloY(this.width);
    this.currentHoloScale = initialUiMode === 'texting' ? 0.85 : 1.0;
    this.currentDim = initialUiMode === 'texting' ? 0.28 : 1.0;

    this.camera = new THREE.PerspectiveCamera(45, this.width / this.height, 0.1, 100);
    this.camera.position.set(0, 0, this.currentCameraZ);

    try {
      const composer = new EffectComposer(this.renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(this.width, this.height),
        0.70 * this.currentDim,
        0.40,
        0.44
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.bloomPass = bloomPass;
    } catch {
      this.composer = null;
      this.bloomPass = null;
    }

    this.holoRoot = new THREE.Group();
    this.holoRoot.position.y = this.currentHoloY;
    this.holoRoot.scale.setScalar(this.currentHoloScale);
    this.scene.add(this.holoRoot);

    const dotTexture = createRadialDotTexture();
    const flareTexture = createFlareTexture();
    this.disposables.push(dotTexture, flareTexture);

    // 1. Domain-Warped Liquid Solar Plasma Nucleus (r = 0.72)
    const plasmaGeo = new THREE.SphereGeometry(0.72, 64, 64);
    this.disposables.push(plasmaGeo);
    this.plasmaUniforms = {
      uTime: { value: 0 },
      uEnergy: { value: 0.15 },
      uBass: { value: 0 },
      uMid: { value: 0 },
      uDim: { value: this.currentDim },
      uColorDeep: { value: this.currentColors.deep.clone() },
      uColorPrimary: { value: this.currentColors.primary.clone() },
      uColorBright: { value: this.currentColors.bright.clone() },
      uColorHot: { value: this.currentColors.hot.clone() },
    };
    const plasmaMat = new THREE.ShaderMaterial({
      uniforms: this.plasmaUniforms,
      vertexShader: SOLAR_PLASMA_VERTEX_SHADER,
      fragmentShader: SOLAR_PLASMA_FRAGMENT_SHADER,
    });
    this.disposables.push(plasmaMat);
    this.plasmaMesh = new THREE.Mesh(plasmaGeo, plasmaMat);
    this.holoRoot.add(this.plasmaMesh);

    // 2. Refractive Holographic Glass Containment Shell (r = 0.96)
    const glassGeo = new THREE.SphereGeometry(0.96, 48, 48);
    this.disposables.push(glassGeo);
    this.glassUniforms = {
      uTime: { value: 0 },
      uEnergy: { value: 0.15 },
      uDim: { value: this.currentDim },
      uChromaticPulse: { value: 0 },
      uColorRim: { value: this.currentColors.rim.clone() },
      uColorBright: { value: this.currentColors.bright.clone() },
    };
    const glassMat = new THREE.ShaderMaterial({
      uniforms: this.glassUniforms,
      vertexShader: GLASS_CONTAINMENT_VERTEX_SHADER,
      fragmentShader: GLASS_CONTAINMENT_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });
    this.disposables.push(glassMat);
    this.glassShellMesh = new THREE.Mesh(glassGeo, glassMat);
    this.holoRoot.add(this.glassShellMesh);

    this.flareMat = new THREE.SpriteMaterial({
      map: flareTexture,
      color: this.currentColors.primary.clone(),
      transparent: true,
      opacity: 0.24 * this.currentDim,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(this.flareMat);
    this.flareSprite = new THREE.Sprite(this.flareMat);
    this.flareSprite.scale.set(4.8, 0.36, 1);
    this.holoRoot.add(this.flareSprite);

    // 3 & 4. Dual Geodesic Neural Webs (r=1.30 & r=1.76) + 64 Traveling Synapses w/ Comet Tails
    this.outerLatticeGroup = new THREE.Group();
    const outerIco = new THREE.IcosahedronGeometry(1.76, 3);
    const outerEdges = new THREE.EdgesGeometry(outerIco);
    this.disposables.push(outerIco, outerEdges);

    this.outerLineMat = new THREE.LineBasicMaterial({
      color: this.currentColors.bright.clone(),
      transparent: true,
      opacity: 0.56 * this.currentDim,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(this.outerLineMat);
    this.outerLatticeGroup.add(new THREE.LineSegments(outerEdges, this.outerLineMat));

    this.nodeDotMat = new THREE.PointsMaterial({
      color: this.currentColors.hot.clone(),
      map: dotTexture,
      size: 0.082,
      transparent: true,
      opacity: 0.86 * this.currentDim,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(this.nodeDotMat);
    this.outerLatticeGroup.add(new THREE.Points(outerIco, this.nodeDotMat));

    const posAttr = outerEdges.getAttribute('position');
    this.edgePosArr = posAttr ? (posAttr.array as Float32Array) : new Float32Array(0);
    this.totalEdgeCount = Math.max(1, Math.floor(this.edgePosArr.length / 6));
    const synapseCount = 64;
    this.synapsePositions = new Float32Array(synapseCount * 3);
    this.synapseTailPositions = new Float32Array(synapseCount * 3);
    for (let i = 0; i < synapseCount; i++) {
      this.synapseMeta.push({
        edgeIdx: Math.floor(Math.random() * this.totalEdgeCount),
        t: Math.random(),
        speed: 0.016 + Math.random() * 0.032,
      });
    }

    const synGeo = new THREE.BufferGeometry();
    synGeo.setAttribute('position', new THREE.BufferAttribute(this.synapsePositions, 3));
    const tailGeo = new THREE.BufferGeometry();
    tailGeo.setAttribute('position', new THREE.BufferAttribute(this.synapseTailPositions, 3));
    this.disposables.push(synGeo, tailGeo);

    this.synapseMat = new THREE.PointsMaterial({
      color: this.currentColors.hot.clone(),
      map: dotTexture,
      size: 0.15,
      transparent: true,
      opacity: 0.96 * this.currentDim,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.synapseTailMat = new THREE.PointsMaterial({
      color: this.currentColors.bright.clone(),
      map: dotTexture,
      size: 0.10,
      transparent: true,
      opacity: 0.45 * this.currentDim,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(this.synapseMat, this.synapseTailMat);
    this.synapsePoints = new THREE.Points(synGeo, this.synapseMat);
    this.synapseTailPoints = new THREE.Points(tailGeo, this.synapseTailMat);
    this.outerLatticeGroup.add(this.synapseTailPoints);
    this.outerLatticeGroup.add(this.synapsePoints);
    this.holoRoot.add(this.outerLatticeGroup);

    this.innerLatticeGroup = new THREE.Group();
    const innerIco = new THREE.IcosahedronGeometry(1.30, 2);
    const innerEdges = new THREE.EdgesGeometry(innerIco);
    innerIco.dispose();
    this.disposables.push(innerEdges);
    this.innerLineMat = new THREE.LineBasicMaterial({
      color: this.currentColors.primary.clone(),
      transparent: true,
      opacity: 0.44 * this.currentDim,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(this.innerLineMat);
    this.innerLatticeGroup.add(new THREE.LineSegments(innerEdges, this.innerLineMat));
    this.holoRoot.add(this.innerLatticeGroup);

    // 5. 36 Volumetric FFT-Reactive Light Rays
    this.sticksGroup = new THREE.Group();
    const stickCount = 36;
    const upVec = new THREE.Vector3(0, 1, 0);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < stickCount; i++) {
      const y = 1 - (i / (stickCount - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = i * goldenAngle;
      const dir = new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r).normalize();

      const baseLen = 2.25 + (i % 5) * 0.20;
      const holder = new THREE.Group();
      holder.quaternion.setFromUnitVectors(upVec, dir);

      const coreGeo = new THREE.CylinderGeometry(0.0026, 0.0095, baseLen, 6, 1, true);
      coreGeo.translate(0, baseLen * 0.5 + 0.34, 0);
      const coreMat = new THREE.MeshBasicMaterial({
        color: this.currentColors.bright.clone(),
        transparent: true,
        opacity: 0.72 * this.currentDim,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const haloGeo = new THREE.CylinderGeometry(0.008, 0.036, baseLen * 0.96, 6, 1, true);
      haloGeo.translate(0, baseLen * 0.48 + 0.34, 0);
      const haloMat = new THREE.MeshBasicMaterial({
        color: this.currentColors.primary.clone(),
        transparent: true,
        opacity: 0.46 * this.currentDim,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      this.disposables.push(coreGeo, coreMat, haloGeo, haloMat);
      holder.add(new THREE.Mesh(coreGeo, coreMat));
      holder.add(new THREE.Mesh(haloGeo, haloMat));

      this.sticksGroup.add(holder);
      this.stickHolders.push({
        mesh: holder,
        meta: { phase: i * 0.73, coreMat, haloMat },
      });
    }
    this.holoRoot.add(this.sticksGroup);

    // 6. 4 Sculpted Tapered Arc Ribbons with Brushed Scanline Texture
    this.arcsGroup = new THREE.Group();
    this.arcUniforms = {
      uTime: { value: 0 },
      uEnergy: { value: 0.15 },
      uDim: { value: this.currentDim },
      uColorPrimary: { value: this.currentColors.primary.clone() },
      uColorBright: { value: this.currentColors.bright.clone() },
      uColorHot: { value: this.currentColors.hot.clone() },
    };
    const sharedArcMat = new THREE.ShaderMaterial({
      uniforms: this.arcUniforms,
      vertexShader: ARC_RIBBON_VERTEX_SHADER,
      fragmentShader: ARC_RIBBON_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(sharedArcMat);

    const arcConfigs = [
      { r: 2.32, span: Math.PI * 1.44, tube: 0.066, rx: 0.38, ry: 0.22, rz: 0.15, speed: 0.34 },
      { r: 2.58, span: Math.PI * 1.28, tube: 0.050, rx: -0.52, ry: 0.4, rz: -0.25, speed: -0.26 },
      { r: 2.14, span: Math.PI * 1.20, tube: 0.040, rx: 0.18, ry: -0.45, rz: 0.55, speed: 0.42 },
      { r: 2.74, span: Math.PI * 1.36, tube: 0.035, rx: -0.24, ry: -0.28, rz: -0.62, speed: -0.19 },
    ];

    for (const cfg of arcConfigs) {
      const pts: THREE.Vector3[] = [];
      const segs = 72;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * cfg.span;
        pts.push(new THREE.Vector3(Math.cos(a) * cfg.r, Math.sin(a) * cfg.r, 0));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, 72, cfg.tube, 8, false);
      this.disposables.push(tubeGeo);

      const mesh = new THREE.Mesh(tubeGeo, sharedArcMat);
      const pivot = new THREE.Group();
      pivot.rotation.set(cfg.rx, cfg.ry, cfg.rz);
      pivot.add(mesh);
      pivot.userData = { speed: cfg.speed };
      this.arcsGroup.add(pivot);
    }
    this.holoRoot.add(this.arcsGroup);

    // 7. 3 Precision Orbital Telemetry Rings (r=2.08, 2.52, 2.86) + Cardinal Targeting Brackets
    this.gyroGroup = new THREE.Group();
    const gyroConfigs = [
      { r: 2.08, ticks: 48, rx: -0.16, ry: -0.32, speed: -0.15, ringOp: 0.28, tickOp: 0.44, brackets: false },
      { r: 2.52, ticks: 72, rx: 0.22, ry: 0.12, speed: 0.12, ringOp: 0.30, tickOp: 0.48, brackets: true },
      { r: 2.86, ticks: 96, rx: -0.32, ry: 0.22, speed: -0.09, ringOp: 0.28, tickOp: 0.48, brackets: true },
    ];

    for (const cfg of gyroConfigs) {
      const ringPivot = new THREE.Group();
      ringPivot.rotation.set(cfg.rx, cfg.ry, 0);

      const circlePts: THREE.Vector3[] = [];
      for (let i = 0; i <= 128; i++) {
        const a = (i / 128) * Math.PI * 2;
        circlePts.push(new THREE.Vector3(Math.cos(a) * cfg.r, Math.sin(a) * cfg.r, 0));
      }
      const ringGeo = new THREE.BufferGeometry().setFromPoints(circlePts);
      const ringMat = new THREE.LineBasicMaterial({
        color: this.currentColors.bright.clone(),
        transparent: true,
        opacity: cfg.ringOp * this.currentDim,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.disposables.push(ringGeo, ringMat);
      this.gyroRingMats.push({ mat: ringMat, baseOpacity: cfg.ringOp });
      ringPivot.add(new THREE.Line(ringGeo, ringMat));

      const tickVerts: number[] = [];
      for (let i = 0; i < cfg.ticks; i++) {
        const a = (i / cfg.ticks) * Math.PI * 2;
        const len = i % 6 === 0 ? 0.12 : 0.048;
        tickVerts.push(
          Math.cos(a) * cfg.r,
          Math.sin(a) * cfg.r,
          0,
          Math.cos(a) * (cfg.r + len),
          Math.sin(a) * (cfg.r + len),
          0
        );
      }
      // Cardinal targeting brackets at 0, 90, 180, 270 degrees
      if (cfg.brackets) {
        for (let q = 0; q < 4; q++) {
          const baseA = (q * Math.PI) / 2;
          const span = 0.075;
          const rOut = cfg.r + 0.16;
          tickVerts.push(
            Math.cos(baseA - span) * rOut, Math.sin(baseA - span) * rOut, 0,
            Math.cos(baseA + span) * rOut, Math.sin(baseA + span) * rOut, 0,
            Math.cos(baseA - span) * cfg.r, Math.sin(baseA - span) * cfg.r, 0,
            Math.cos(baseA - span) * rOut, Math.sin(baseA - span) * rOut, 0,
            Math.cos(baseA + span) * cfg.r, Math.sin(baseA + span) * cfg.r, 0,
            Math.cos(baseA + span) * rOut, Math.sin(baseA + span) * rOut, 0
          );
        }
      }

      const tickGeo = new THREE.BufferGeometry();
      tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickVerts, 3));
      const tickMat = new THREE.LineBasicMaterial({
        color: this.currentColors.hot.clone(),
        transparent: true,
        opacity: cfg.tickOp * this.currentDim,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.disposables.push(tickGeo, tickMat);
      this.gyroTickMats.push({ mat: tickMat, baseOpacity: cfg.tickOp });
      ringPivot.add(new THREE.LineSegments(tickGeo, tickMat));

      ringPivot.userData = { speed: cfg.speed };
      this.gyroGroup.add(ringPivot);
    }
    this.holoRoot.add(this.gyroGroup);

    // 8. 9,000 Deep Parallax Starfield + Volumetric Bokeh Ember Dust
    const particleCount = 9000;
    const pPositions = new Float32Array(particleCount * 3);
    const pSeeds = new Float32Array(particleCount * 4);
    const pColorMix = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
      const isDeepSky = i > 6000;
      const r = isDeepSky ? 3.2 + Math.random() * 7.2 : 1.98 + Math.random() * 1.15;
      const angle = Math.random() * Math.PI * 2;
      const band = i % 3;
      const tilt = (band === 0 ? 0.42 : band === 1 ? -0.52 : 0.14) + (Math.random() - 0.5) * 0.55;
      const ySpread = (Math.random() - 0.5) * (isDeepSky ? 5.2 : 0.72);

      pPositions[i * 3] = Math.cos(angle) * r;
      pPositions[i * 3 + 1] = Math.sin(angle) * r * Math.cos(tilt) + ySpread;
      pPositions[i * 3 + 2] = Math.sin(angle) * r * Math.sin(tilt);

      pSeeds[i * 4] = r;
      pSeeds[i * 4 + 1] = angle;
      pSeeds[i * 4 + 2] =
        (isDeepSky ? 0.05 + Math.random() * 0.08 : 0.22 + Math.random() * 0.34) *
        (i % 2 === 0 ? 1 : -0.8);
      pSeeds[i * 4 + 3] = isDeepSky ? 1.2 + Math.random() * 2.1 : 1.7 + Math.random() * 2.9;

      pColorMix[i] = Math.random();
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    pGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeeds, 4));
    pGeo.setAttribute('aColorMix', new THREE.BufferAttribute(pColorMix, 1));
    this.disposables.push(pGeo);

    this.stardustUniforms = {
      uTime: { value: 0 },
      uEnergy: { value: 0.15 },
      uPull: { value: 0 },
      uDim: { value: this.currentDim },
      uPixelRatio: { value: dpr },
      uColorDeep: { value: this.currentColors.deep.clone() },
      uColorPrimary: { value: this.currentColors.primary.clone() },
      uColorBright: { value: this.currentColors.bright.clone() },
      uColorHot: { value: this.currentColors.hot.clone() },
    };
    const pMat = new THREE.ShaderMaterial({
      uniforms: this.stardustUniforms,
      vertexShader: STARDUST_VERTEX_SHADER,
      fragmentShader: STARDUST_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.disposables.push(pMat);
    this.particlesPoints = new THREE.Points(pGeo, pMat);
    this.holoRoot.add(this.particlesPoints);

    // 9. Expanding 3D Shockwave Ring
    const swGeo = new THREE.TorusGeometry(1.0, 0.024, 12, 72);
    this.shockwaveMat = new THREE.MeshBasicMaterial({
      color: this.currentColors.bright.clone(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(swGeo, this.shockwaveMat);
    this.shockwaveRing = new THREE.Mesh(swGeo, this.shockwaveMat);
    this.holoRoot.add(this.shockwaveRing);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width: w, height: h } = entry.contentRect;
          if (w > 64 && h > 64) {
            this.resize(w, h);
          }
        }
      });
      this.resizeObserver.observe(this.container);
    }

    this.startLoop();
  }

  private getResponsiveBaseZ(w: number): number {
    if (w < 640) return 11.2;
    if (w < 900) return 10.0;
    return 9.1;
  }

  private getSpeakingHoloY(w: number): number {
    return w < 640 ? 0.30 : 0.34;
  }

  public setTheme(themeId: ThemeId): void {
    this.targetColors = buildTargetColors(themeId);
  }

  public setCoreState(state: CoreState): void {
    this.coreState = state;
  }

  public setUiMode(mode: UiMode): void {
    this.uiMode = mode;
  }

  public triggerShockwave(): void {
    this.shockwaveProgress = 0.0;
    this.chromaticPulse = 1.0;
  }

  public setPointer(normX: number, normY: number): void {
    this.pointerTarget.set(
      Math.max(-1, Math.min(1, normX)),
      Math.max(-1, Math.min(1, normY))
    );
  }

  /**
   * Apply direct 6-DOF mid-air gesture rotation (Pitch/Yaw/Roll) + inertia + depth zoom.
   */
  public applyHandRotation(
    dx: number,
    dy: number,
    depthDelta = 0,
    ringExpand = 0,
    dRoll = 0
  ): void {
    this.handActiveUntil = performance.now() + 260;
    this.handTargetVelY = Math.max(-9, Math.min(9, this.handTargetVelY + dx * 6.5));
    this.handTargetVelX = Math.max(-7, Math.min(7, this.handTargetVelX + dy * 5.2));
    this.handTargetVelZ = Math.max(-7, Math.min(7, this.handTargetVelZ + dRoll * 5.0));

    this.manualRotY += dx * 4.2;
    this.manualRotX = Math.max(-1.35, Math.min(1.35, this.manualRotX + dy * 3.2));
    this.manualRotZ = Math.max(-1.6, Math.min(1.6, this.manualRotZ + dRoll * 1.65));

    if (depthDelta !== 0) {
      const targetOffset = Math.max(-0.24, Math.min(0.34, this.handScaleOffset - depthDelta * 0.45));
      this.handScaleOffset += (targetOffset - this.handScaleOffset) * 0.55;
    }
    if (ringExpand > 0) {
      this.ringExpandFactor = Math.max(0, Math.min(1, ringExpand));
    }
    this.chromaticPulse = Math.max(this.chromaticPulse, 0.24);
  }

  public triggerKineticPulse(intensity = 0.85): void {
    this.triggerShockwave();
    this.chromaticPulse = Math.max(this.chromaticPulse, Math.min(1, intensity));
    this.ringExpandFactor = Math.max(this.ringExpandFactor, Math.min(0.85, intensity * 0.55));
  }

  public applyHandSpin(dx: number, dy: number): void {
    this.applyHandRotation(dx, dy);
  }

  public resetOrientation(): void {
    this.handTargetVelY = 0;
    this.handTargetVelX = 0;
    this.handTargetVelZ = 0;
    this.manualRotX = 0;
    this.manualRotZ = 0;
    this.handScaleOffset = 0;
    this.ringExpandFactor = 0;
    this.chromaticPulse = 0.8;
  }

  public brakeRotation(): void {
    this.handTargetVelY *= 0.15;
    this.handTargetVelX *= 0.15;
    this.handTargetVelZ *= 0.15;
  }

  public applyPunchShockwave(): void {
    this.triggerKineticPulse(1.0);
    this.handScaleOffset = 0.14;
    this.ringExpandFactor = 0.65;
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(200, Math.round(width));
    this.height = Math.max(200, Math.round(height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height);

    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(this.width, this.height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(this.width, this.height);
    }
    this.stardustUniforms.uPixelRatio.value = dpr;
  }

  private startLoop(): void {
    const projVec = new THREE.Vector3();

    const tick = () => {
      this.rafId = requestAnimationFrame(tick);

      const dt = Math.min(0.05, this.clock.getDelta());
      const elapsed = this.clock.elapsedTime;

      const telemetry = audioAnalyzer.sampleTelemetry(
        this.coreState === 'speaking',
        this.coreState === 'listening',
        elapsed
      );
      this.onTelemetryFrame?.(telemetry);

      const lerpAudio = 1 - Math.exp(-dt * 14);
      this.smoothBass += (telemetry.bass - this.smoothBass) * lerpAudio;
      this.smoothMid += (telemetry.mid - this.smoothMid) * lerpAudio;
      this.smoothHigh += (telemetry.high - this.smoothHigh) * lerpAudio;

      const stateTargetEnergy =
        this.coreState === 'speaking'
          ? 0.42 + this.smoothBass * 0.45 + this.smoothMid * 0.18
          : this.coreState === 'thinking'
            ? 0.62 + Math.sin(elapsed * 8.0) * 0.14
            : this.coreState === 'listening'
              ? 0.30 + this.smoothMid * 0.42
              : this.coreState === 'alert'
                ? 0.85
                : 0.10 + Math.sin(elapsed * 2.0) * 0.04;

      this.smoothEnergy += (stateTargetEnergy - this.smoothEnergy) * (1 - Math.exp(-dt * 6));
      this.chromaticPulse = Math.max(0, this.chromaticPulse - dt * 1.8);

      const cLerp = Math.min(1, dt * 4.5);
      this.currentColors.deep.lerp(this.targetColors.deep, cLerp);
      this.currentColors.primary.lerp(this.targetColors.primary, cLerp);
      this.currentColors.bright.lerp(this.targetColors.bright, cLerp);
      this.currentColors.hot.lerp(this.targetColors.hot, cLerp);
      this.currentColors.rim.lerp(this.targetColors.rim, cLerp);
      this.currentColors.bloomStrength +=
        (this.targetColors.bloomStrength - this.currentColors.bloomStrength) * cLerp;

      const modeLerp = Math.min(1, dt * 5.2);
      const baseZ = this.getResponsiveBaseZ(this.width);
      const targetCamZ = this.uiMode === 'texting' ? baseZ + 1.6 : baseZ;
      const targetY = this.uiMode === 'texting' ? 0.55 : this.getSpeakingHoloY(this.width);
      const targetScale = this.uiMode === 'texting' ? 0.85 : 1.0;
      const targetDim = this.uiMode === 'texting' ? 0.28 : 1.0;

      this.currentCameraZ += (targetCamZ - this.currentCameraZ) * modeLerp;
      this.currentHoloY += (targetY - this.currentHoloY) * modeLerp;
      this.currentHoloScale += (targetScale - this.currentHoloScale) * modeLerp;
      this.currentDim += (targetDim - this.currentDim) * modeLerp;

      this.holoRoot.position.y = this.currentHoloY;

      const isHandRotating = performance.now() < this.handActiveUntil;
      if (
        !isHandRotating &&
        Math.abs(this.handTargetVelY) < 0.025 &&
        Math.abs(this.handTargetVelX) < 0.025
      ) {
        this.manualRotY += dt * 0.14;
      }

      this.manualRotY += this.handTargetVelY * dt;
      this.manualRotX = Math.max(
        -1.35,
        Math.min(1.35, this.manualRotX + this.handTargetVelX * dt)
      );
      this.manualRotZ = Math.max(
        -1.6,
        Math.min(1.6, this.manualRotZ + this.handTargetVelZ * dt)
      );

      // Silky zero-gravity Stark inertia (~0.91 per 60Hz frame)
      const inertiaDecay = Math.pow(0.91, dt * 60);
      this.handTargetVelY *= inertiaDecay;
      this.handTargetVelX *= inertiaDecay;
      this.handTargetVelZ *= inertiaDecay;

      if (!isHandRotating) {
        this.handScaleOffset *= Math.exp(-dt * 1.4);
        this.ringExpandFactor *= Math.exp(-dt * 2.2);
      }

      this.holoRoot.rotation.set(this.manualRotX, this.manualRotY, this.manualRotZ);
      this.holoRoot.scale.setScalar(
        Math.max(0.75, Math.min(1.32, this.currentHoloScale + this.handScaleOffset))
      );

      const ringBoost = 1 + this.ringExpandFactor * 0.28;
      this.arcsGroup.scale.setScalar(ringBoost);
      this.gyroGroup.scale.setScalar(1 + this.ringExpandFactor * 0.18);

      this.pointerSmooth.lerp(this.pointerTarget, Math.min(1, dt * 4.5));
      const camDriftX = Math.sin(elapsed * 0.35) * 0.09;
      const camDriftY = Math.cos(elapsed * 0.28) * 0.06;
      this.camera.position.x = this.pointerSmooth.x * 0.45 + camDriftX;
      this.camera.position.y = -this.pointerSmooth.y * 0.28 + camDriftY;
      this.camera.position.z = this.currentCameraZ;
      this.camera.lookAt(0, this.currentHoloY * 0.4, 0);

      // Update shaders
      this.plasmaUniforms.uTime.value = elapsed;
      this.plasmaUniforms.uEnergy.value = this.smoothEnergy;
      this.plasmaUniforms.uBass.value = this.smoothBass;
      this.plasmaUniforms.uMid.value = this.smoothMid;
      this.plasmaUniforms.uDim.value = this.currentDim;
      this.plasmaUniforms.uColorDeep.value.copy(this.currentColors.deep);
      this.plasmaUniforms.uColorPrimary.value.copy(this.currentColors.primary);
      this.plasmaUniforms.uColorBright.value.copy(this.currentColors.bright);
      this.plasmaUniforms.uColorHot.value.copy(this.currentColors.hot);

      this.glassUniforms.uTime.value = elapsed;
      this.glassUniforms.uEnergy.value = this.smoothEnergy;
      this.glassUniforms.uDim.value = this.currentDim;
      this.glassUniforms.uChromaticPulse.value = this.chromaticPulse;
      this.glassUniforms.uColorRim.value.copy(this.currentColors.rim);
      this.glassUniforms.uColorBright.value.copy(this.currentColors.bright);

      this.arcUniforms.uTime.value = elapsed;
      this.arcUniforms.uEnergy.value = this.smoothEnergy;
      this.arcUniforms.uDim.value = this.currentDim;
      this.arcUniforms.uColorPrimary.value.copy(this.currentColors.primary);
      this.arcUniforms.uColorBright.value.copy(this.currentColors.bright);
      this.arcUniforms.uColorHot.value.copy(this.currentColors.hot);

      this.stardustUniforms.uTime.value = elapsed;
      this.stardustUniforms.uEnergy.value = this.smoothEnergy;
      this.stardustUniforms.uPull.value = this.coreState === 'listening' ? 1.0 : 0.0;
      this.stardustUniforms.uDim.value = this.currentDim;
      this.stardustUniforms.uColorDeep.value.copy(this.currentColors.deep);
      this.stardustUniforms.uColorPrimary.value.copy(this.currentColors.primary);
      this.stardustUniforms.uColorBright.value.copy(this.currentColors.bright);
      this.stardustUniforms.uColorHot.value.copy(this.currentColors.hot);

      if (this.bloomPass) {
        const stateBoost =
          this.coreState === 'alert'
            ? 0.36
            : this.coreState === 'thinking'
              ? 0.28
              : this.coreState === 'speaking'
                ? 0.18 + this.smoothBass * 0.24
                : 0.0;
        this.bloomPass.strength = (this.currentColors.bloomStrength + stateBoost) * this.currentDim;
      }

      const speedMult =
        this.uiMode === 'texting'
          ? 0.48
          : this.coreState === 'thinking'
            ? 2.4
            : this.coreState === 'alert'
              ? 2.0
              : this.coreState === 'speaking'
                ? 1.55
                : this.coreState === 'listening'
                  ? 1.3
                  : 1.0;

      // Geodesic lattices + circular node dots + 64 comet synapses
      this.outerLatticeGroup.rotation.y += dt * 0.22 * speedMult;
      this.outerLatticeGroup.rotation.x += dt * 0.11 * speedMult;
      this.innerLatticeGroup.rotation.y -= dt * 0.4 * speedMult;
      this.innerLatticeGroup.rotation.z += dt * 0.18 * speedMult;

      this.outerLineMat.color.copy(this.currentColors.bright);
      this.outerLineMat.opacity = 0.56 * this.currentDim;
      this.nodeDotMat.color.copy(this.currentColors.hot);
      this.nodeDotMat.opacity = 0.86 * this.currentDim;
      this.synapseMat.color.copy(this.currentColors.hot);
      this.synapseMat.opacity = 0.96 * this.currentDim;
      this.synapseTailMat.color.copy(this.currentColors.bright);
      this.synapseTailMat.opacity = 0.45 * this.currentDim;
      this.innerLineMat.color.copy(this.currentColors.primary);
      this.innerLineMat.opacity = 0.44 * this.currentDim;

      for (let i = 0; i < this.synapseMeta.length; i++) {
        const s = this.synapseMeta[i]!;
        s.t += s.speed * speedMult * (dt * 60) * 0.65;
        if (s.t >= 1.0) {
          s.t = 0.0;
          s.edgeIdx = Math.floor(Math.random() * this.totalEdgeCount);
        }
        const idx = s.edgeIdx * 6;
        const x0 = this.edgePosArr[idx] ?? 0;
        const y0 = this.edgePosArr[idx + 1] ?? 0;
        const z0 = this.edgePosArr[idx + 2] ?? 0;
        const x1 = this.edgePosArr[idx + 3] ?? 0;
        const y1 = this.edgePosArr[idx + 4] ?? 0;
        const z1 = this.edgePosArr[idx + 5] ?? 0;

        this.synapsePositions[i * 3] = x0 + (x1 - x0) * s.t;
        this.synapsePositions[i * 3 + 1] = y0 + (y1 - y0) * s.t;
        this.synapsePositions[i * 3 + 2] = z0 + (z1 - z0) * s.t;

        const tailT = Math.max(0, s.t - 0.14);
        this.synapseTailPositions[i * 3] = x0 + (x1 - x0) * tailT;
        this.synapseTailPositions[i * 3 + 1] = y0 + (y1 - y0) * tailT;
        this.synapseTailPositions[i * 3 + 2] = z0 + (z1 - z0) * tailT;
      }
      (this.synapsePoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.synapseTailPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      // 36 Volumetric rays
      this.sticksGroup.rotation.y += dt * 0.17 * speedMult;
      this.sticksGroup.rotation.z += dt * 0.08 * speedMult;
      for (let i = 0; i < this.stickHolders.length; i++) {
        const entry = this.stickHolders[i]!;
        const surge =
          1.0 +
          this.smoothEnergy *
            (0.24 + 0.16 * Math.sin(elapsed * 8.0 + entry.meta.phase) + this.smoothBass * 0.25);
        entry.mesh.scale.set(1, surge, 1);
        entry.meta.coreMat.color.copy(this.currentColors.bright);
        entry.meta.coreMat.opacity = 0.70 * this.currentDim;
        entry.meta.haloMat.color.copy(this.currentColors.primary);
        entry.meta.haloMat.opacity = 0.46 * this.currentDim;
      }

      // 4 Arc Ribbons + 3 Precision Telemetry Rings
      for (const child of this.arcsGroup.children) {
        const spd = Number(child.userData.speed || 0.2);
        child.rotation.z += spd * dt * 0.72 * speedMult;
      }
      for (const child of this.gyroGroup.children) {
        const spd = Number(child.userData.speed || 0.1);
        child.rotation.z += spd * dt * 0.72 * speedMult;
      }
      for (const r of this.gyroRingMats) {
        r.mat.color.copy(this.currentColors.bright);
        r.mat.opacity = r.baseOpacity * this.currentDim;
      }
      for (const tk of this.gyroTickMats) {
        tk.mat.color.copy(this.currentColors.hot);
        tk.mat.opacity = tk.baseOpacity * this.currentDim;
      }

      // Lens flare pulse
      this.flareSprite.scale.set(4.6 + this.smoothEnergy * 1.8, 0.36 + this.smoothEnergy * 0.18, 1);
      this.flareMat.color.copy(this.currentColors.primary);
      this.flareMat.opacity = (0.24 + this.smoothEnergy * 0.22) * this.currentDim;

      // 3D Shockwave Ring
      if (this.shockwaveProgress < 1.0) {
        this.shockwaveProgress = Math.min(1.0, this.shockwaveProgress + dt * 1.65);
        const s = 0.65 + this.shockwaveProgress * 4.2;
        this.shockwaveRing.scale.setScalar(s);
        this.shockwaveMat.color.copy(this.currentColors.bright);
        this.shockwaveMat.opacity = (1.0 - this.shockwaveProgress) * 0.85 * this.currentDim;
      } else {
        this.shockwaveMat.opacity = 0;
      }

      if (this.onCoreScreenProjection) {
        projVec.set(0, this.currentHoloY, 0).project(this.camera);
        const sx = (projVec.x * 0.5 + 0.5) * this.width;
        const sy = (-projVec.y * 0.5 + 0.5) * this.height;
        const radiusPx = Math.min(this.width, this.height) * (this.uiMode === 'texting' ? 0.14 : 0.21);
        this.onCoreScreenProjection({ x: sx, y: sy, radiusPx });
      }

      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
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

    for (const item of this.disposables) {
      try {
        item.dispose();
      } catch {
        // Ignore disposal error
      }
    }
    this.disposables = [];
    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

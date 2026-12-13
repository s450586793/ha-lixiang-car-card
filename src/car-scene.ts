// 3D 理想车辆场景：加载按部件拆分的 GLB，按车辆状态驱动车门、尾门、车窗动画。
import {
  ACESFilmicToneMapping, BoxGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, DirectionalLight,
  Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Object3D,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Plane, Quaternion, RingGeometry, Scene, ShaderMaterial,
  SRGBColorSpace, TubeGeometry, Vector3, WebGLRenderer, type Material,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { CarState, DoorKey } from "./car-state.ts";

const KEYS: DoorKey[] = ["fl", "fr", "rl", "rr"];
const DURATION = 1.2;

interface Hinge { axis: [number, number, number]; maxAngleDeg: number }
interface Slide { dir: [number, number, number]; travel: number; clipY: number }
interface Animated { node: Object3D; kind: "hinge" | "slide"; hinge?: Hinge; slide?: Slide; base: Vector3; value: number; from: number; to: number; t: number; start: number }

function materialFor(name: string, paintColor: number): Material | null {
  switch (name) {
    case "paint": return new MeshPhysicalMaterial({ color: paintColor, metalness: 0.35, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.0 });
    case "glass": return new MeshPhysicalMaterial({ color: 0x07090b, metalness: 0.2, roughness: 0.02, transparent: true, opacity: 0.84, envMapIntensity: 1.4, depthWrite: false });
    case "trim_black": return new MeshStandardMaterial({ color: 0x08090a, metalness: 0.2, roughness: 0.38 });
    case "chrome": return new MeshStandardMaterial({ color: 0xd9dbe0, metalness: 1, roughness: 0.12 });
    case "tire": return new MeshStandardMaterial({ color: 0x111214, metalness: 0, roughness: 0.92 });
    case "rim": return new MeshStandardMaterial({ color: 0x9a9da3, metalness: 0.9, roughness: 0.28 });
    case "rim_dark": return new MeshStandardMaterial({ color: 0x1d1f22, metalness: 0.6, roughness: 0.38 });
    case "brake": return new MeshStandardMaterial({ color: 0x5c5f63, metalness: 0.8, roughness: 0.5 });
    case "plate": return new MeshStandardMaterial({ color: 0x1e2024, metalness: 0.25, roughness: 0.35 });
    case "light_red": return new MeshStandardMaterial({ color: 0x8a0d10, metalness: 0.1, roughness: 0.25, emissive: 0x2a0000 });
    case "interior": return new MeshStandardMaterial({ color: 0x2a1a14, metalness: 0, roughness: 0.75 });
    case "interior_seat": return new MeshStandardMaterial({ color: 0x8a7a6c, metalness: 0, roughness: 0.65 });
    case "trim_grey": return new MeshStandardMaterial({ color: 0x55585d, metalness: 0.4, roughness: 0.4 });
    default: return null;
  }
}

/** 椭圆柔和地面阴影（贴图），比实时阴影便宜且在浅色背景上更接近 App 渲染图。 */
function contactShadow(): Mesh {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(128, 128, 6, 128, 128, 126);
  grad.addColorStop(0, "rgba(0,0,0,0.5)");
  grad.addColorStop(0.5, "rgba(0,0,0,0.2)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.setTransform(1, 0, 0, 0.5, 0, 0); // 椭圆：纵向压缩一半
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new CanvasTexture(c);
  const mesh = new Mesh(new PlaneGeometry(6.4, 2.9), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.002;
  mesh.renderOrder = -1;
  return mesh;
}

/** 充电中车底 3D 点阵汇聚波纹着色器，适配深色/浅色地面。 */
function chargingFloor(): { mesh: Mesh; material: ShaderMaterial } {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uFade: { value: 0 },
      uDark: { value: 0 },
    },
    vertexShader: `
      varying vec2 vXZ;
      void main() {
        vXZ = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uFade;
      uniform float uDark;
      varying vec2 vXZ;
      void main() {
        if (uFade <= 0.001) discard;
        vec2 e = vec2(vXZ.x / 4.05, vXZ.y / 2.42);
        float r = length(e);
        float outer = 1.0 - smoothstep(0.52, 1.0, r);
        if (outer <= 0.001) discard;

        vec2 cell = fract(vXZ / 0.16) - 0.5;
        float dotMask = 1.0 - smoothstep(0.11, 0.31, length(cell));

        float w1 = fract(r * 1.15 + uTime * 0.42);
        float w2 = fract(r * 1.15 + uTime * 0.42 + 0.5);
        float p1 = exp(-pow((w1 - 0.5) * 4.2, 2.0));
        float p2 = exp(-pow((w2 - 0.5) * 4.2, 2.0)) * 0.72;
        float wave = max(p1, p2);

        float glow = (0.10 + 0.24 * wave) * (1.0 - smoothstep(0.22, 0.94, r));
        float dotInt = (0.12 + 0.88 * wave) * dotMask;

        vec3 darkDot = mix(vec3(0.10, 0.62, 0.32), vec3(0.42, 0.96, 0.64), wave);
        vec3 lightDot = mix(vec3(0.08, 0.62, 0.32), vec3(0.12, 0.76, 0.40), wave);
        vec3 col = mix(lightDot, darkDot, uDark);

        float alphaDots = dotInt * outer * mix(0.68, 0.92, uDark);
        float alphaGlow = glow * outer * mix(0.22, 0.58, uDark);
        float alpha = clamp(alphaDots + alphaGlow, 0.0, 1.0) * uFade;

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const mesh = new Mesh(new PlaneGeometry(8.6, 5.2), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.001;
  mesh.renderOrder = -2;
  mesh.visible = false;
  return { mesh, material };
}

interface ChargingGear {
  portGroup: Group;
  chargerGroup: Group;
  portRingMat: MeshBasicMaterial;
  ledMat: MeshStandardMaterial;
  cableMat: ShaderMaterial;
}

/**
 * 右后侧充电口盖、充电枪、悬垂线缆与家充桩立柱模型。
 * 坐标基于 lixiang-l8.glb 右后翼子板实测表面（x=1.80, y=1.07, z=-0.955）。
 */
function buildChargingGear(paintColor: number): ChargingGear {
  const portPos = new Vector3(1.80, 1.07, -0.955);
  const paintMat = materialFor("paint", paintColor) as Material;
  const darkMetalMat = new MeshStandardMaterial({ color: 0x1b1d21, metalness: 0.45, roughness: 0.4 });
  const pillarMat = new MeshStandardMaterial({ color: 0x262930, metalness: 0.65, roughness: 0.34 });
  const silverTrimMat = new MeshStandardMaterial({ color: 0x9ea3ad, metalness: 0.85, roughness: 0.25 });
  const glassFrontMat = new MeshPhysicalMaterial({ color: 0x0a0c0f, metalness: 0.2, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 });
  const portRingMat = new MeshBasicMaterial({ color: 0x38bdf8 });
  const ledMat = new MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.2, roughness: 0.2 });

  // 1) 右后充电口盖与插座
  const portGroup = new Group();
  portGroup.position.copy(portPos);
  portGroup.rotation.x = MathUtils.degToRad(14);
  portGroup.visible = false;

  const socket = new Mesh(new CylinderGeometry(0.054, 0.054, 0.022, 24), darkMetalMat);
  socket.rotation.x = Math.PI / 2;
  socket.position.z = 0.002;
  portGroup.add(socket);

  const portRing = new Mesh(new RingGeometry(0.041, 0.049, 24), portRingMat);
  portRing.rotation.y = Math.PI;
  portRing.position.z = -0.01;
  portGroup.add(portRing);

  const flapPivot = new Group();
  flapPivot.position.set(0.072, 0, -0.008);
  flapPivot.rotation.y = MathUtils.degToRad(-74);
  const flap = new Mesh(new BoxGeometry(0.142, 0.112, 0.012), paintMat);
  flap.position.set(-0.071, 0, 0);
  flapPivot.add(flap);
  portGroup.add(flapPivot);

  // 2) 充电桩 + 线缆 + 充电枪
  const chargerGroup = new Group();
  chargerGroup.visible = false;

  // 充电枪（插在右后充电口内，略微向后下方倾斜）
  const gunGroup = new Group();
  gunGroup.position.copy(portPos);
  gunGroup.rotation.x = MathUtils.degToRad(14);
  const nozzle = new Mesh(new CylinderGeometry(0.027, 0.031, 0.095, 20), darkMetalMat);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.z = -0.048;
  gunGroup.add(nozzle);

  const collar = new Mesh(new CylinderGeometry(0.034, 0.034, 0.024, 20), silverTrimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.z = -0.096;
  gunGroup.add(collar);

  const handle = new Mesh(new BoxGeometry(0.052, 0.078, 0.115), darkMetalMat);
  handle.position.set(0.028, -0.022, -0.148);
  handle.rotation.set(MathUtils.degToRad(26), MathUtils.degToRad(-24), 0);
  gunGroup.add(handle);

  const gunLed = new Mesh(new BoxGeometry(0.012, 0.012, 0.046), ledMat);
  gunLed.position.set(0.028, 0.018, -0.145);
  gunLed.rotation.set(MathUtils.degToRad(26), MathUtils.degToRad(-24), 0);
  gunGroup.add(gunLed);
  chargerGroup.add(gunGroup);

  // 充电桩立柱（位于车右后方地面，正面玻璃面板与状态灯带朝向右后方视角）
  const pilePos = new Vector3(2.38, 0, -1.78);
  const pile = new Group();
  pile.position.copy(pilePos);
  pile.rotation.y = MathUtils.degToRad(-148);

  // 桩底柔和地面阴影
  const sc = document.createElement("canvas");
  sc.width = 128; sc.height = 128;
  const sg = sc.getContext("2d")!;
  const grad = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, "rgba(0,0,0,0.42)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.16)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  sg.fillStyle = grad;
  sg.fillRect(0, 0, 128, 128);
  const pileShadow = new Mesh(new PlaneGeometry(0.74, 0.62), new MeshBasicMaterial({ map: new CanvasTexture(sc), transparent: true, depthWrite: false }));
  pileShadow.rotation.x = -Math.PI / 2;
  pileShadow.position.y = 0.002;
  pileShadow.renderOrder = -1;
  pile.add(pileShadow);

  const basePlate = new Mesh(new BoxGeometry(0.28, 0.026, 0.22), darkMetalMat);
  basePlate.position.y = 0.013;
  pile.add(basePlate);

  const post = new Mesh(new BoxGeometry(0.11, 1.18, 0.072), pillarMat);
  post.position.y = 0.60;
  pile.add(post);

  const headTrim = new Mesh(new BoxGeometry(0.244, 0.396, 0.094), silverTrimMat);
  headTrim.position.set(0, 1.06, 0.008);
  pile.add(headTrim);

  const headBody = new Mesh(new BoxGeometry(0.232, 0.382, 0.098), darkMetalMat);
  headBody.position.set(0, 1.06, 0.012);
  pile.add(headBody);

  const frontGlass = new Mesh(new BoxGeometry(0.212, 0.354, 0.014), glassFrontMat);
  frontGlass.position.set(0, 1.06, 0.058);
  pile.add(frontGlass);

  const frontLed = new Mesh(new BoxGeometry(0.028, 0.24, 0.01), ledMat);
  frontLed.position.set(0, 1.06, 0.066);
  pile.add(frontLed);

  const topLed = new Mesh(new BoxGeometry(0.18, 0.014, 0.014), ledMat);
  topLed.position.set(0, 1.258, 0.012);
  pile.add(topLed);

  const gland = new Mesh(new CylinderGeometry(0.024, 0.024, 0.04, 16), silverTrimMat);
  gland.position.set(0, 0.85, 0);
  pile.add(gland);
  chargerGroup.add(pile);

  // 悬垂充电线缆（从枪尾弧线垂落再上扬接入充电桩底部接口，充电中带流动绿光脉冲）
  const cableCurve = new CatmullRomCurve3([
    new Vector3(1.87, 1.00, -1.14),
    new Vector3(2.00, 0.56, -1.31),
    new Vector3(2.15, 0.16, -1.49),
    new Vector3(2.29, 0.22, -1.65),
    new Vector3(2.38, 0.85, -1.78),
  ]);
  const cableMat = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCharging: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalDir;
      void main() {
        vUv = uv;
        vNormalDir = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uCharging;
      varying vec2 vUv;
      varying vec3 vNormalDir;
      void main() {
        float shade = 0.55 + 0.45 * max(0.0, vNormalDir.y * 0.7 + vNormalDir.z * 0.5 + 0.3);
        vec3 base = vec3(0.08, 0.09, 0.105) * shade;
        float flow = fract(vUv.x * 2.4 + uTime * 0.78);
        float pulse = exp(-pow((flow - 0.5) * 5.2, 2.0)) * uCharging;
        vec3 col = mix(base, vec3(0.24, 0.92, 0.54), pulse * 0.88);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const cable = new Mesh(new TubeGeometry(cableCurve, 52, 0.017, 12, false), cableMat);
  chargerGroup.add(cable);

  return { portGroup, chargerGroup, portRingMat, ledMat, cableMat };
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const DEFAULT_TARGET = new Vector3(0.05, 0.78, 0);
const DEFAULT_DIR = new Vector3(-5.6, 2.1, 6.2).sub(DEFAULT_TARGET).normalize();
const PLUGGED_DIR = new Vector3(-4.8, 2.2, -6.7).sub(DEFAULT_TARGET).normalize();

export class CarScene {
  readonly ready: Promise<void>;
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(28, 1, 0.1, 60);
  private controls: OrbitControls;
  private animated = new Map<string, Animated>();
  private frame = 0;
  private disposed = false;
  private dirty = true;
  private paused = false;
  private defaultDistance = 0;
  private chargingMat: ShaderMaterial;
  private chargingFloorMesh: Mesh;
  private gear: ChargingGear;
  private charging = false;
  private wasPlugged: boolean | null = null;
  private camTween: { fromDir: Vector3; q: Quaternion; t: number; start: number } | null = null;
  private chargeFade = 0;
  private chargeTime = 0;
  private lastFrameTime = performance.now();
  private onLost = (e: Event) => { e.preventDefault(); this.paused = true; cancelAnimationFrame(this.frame); };
  private onRestored = () => { this.buildEnvironment(); this.dirty = true; this.paused = false; this.loop(); };

  private paintColor: number;

  constructor(private canvas: HTMLCanvasElement, glbUrl: string, paintColor = "#050506") {
    const parsed = Number.parseInt(paintColor.replace("#", ""), 16);
    this.paintColor = Number.isFinite(parsed) ? parsed : 0x050506;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.localClippingEnabled = true;
    this.buildEnvironment();
    // 平板上 WebGL 上下文可能被回收：恢复后重建环境贴图并重绘
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onRestored);
    this.scene.add(new HemisphereLight(0xffffff, 0xd8dbe0, 0.6));
    const key = new DirectionalLight(0xffffff, 1.6);
    key.position.set(-3, 6, 4);
    this.scene.add(key);
    const cf = chargingFloor();
    this.chargingFloorMesh = cf.mesh;
    this.chargingMat = cf.material;
    this.scene.add(this.chargingFloorMesh);
    this.scene.add(contactShadow());
    this.gear = buildChargingGear(this.paintColor);
    this.scene.add(this.gear.portGroup);
    this.scene.add(this.gear.chargerGroup);
    // 默认视角：左前 3/4（车头朝 -X，左侧 = +Z），与 App 车图一致
    this.camera.position.set(-5.6, 2.1, 6.2);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0.05, 0.78, 0);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 5.2;
    this.controls.maxDistance = 12;
    this.controls.minPolarAngle = MathUtils.degToRad(48);
    this.controls.maxPolarAngle = MathUtils.degToRad(86);
    this.controls.addEventListener("start", () => { this.camTween = null; });
    this.controls.addEventListener("change", () => { this.dirty = true; });
    this.controls.update();
    this.ready = new Promise((resolve, reject) => {
      new GLTFLoader().load(glbUrl, (gltf) => {
        this.install(gltf.scene);
        resolve();
      }, undefined, (e) => reject(e instanceof Error ? e : new Error(String(e))));
    });
    this.loop();
  }

  private buildEnvironment(): void {
    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment?.dispose();
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }

  private install(root: Object3D): void {
    const shared = new Map<string, Material>();
    const windowClip = [new Plane(new Vector3(0, 1, 0), 0)];
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh) {
        const name = (mesh.material as Material).name;
        const inWindow = !!mesh.parent && (mesh.parent.name.startsWith("window_") || mesh.name.startsWith("window_"));
        if (inWindow && name === "glass") {
          const m = materialFor("glass", this.paintColor) as MeshPhysicalMaterial;
          m.clippingPlanes = windowClip;
          mesh.material = m;
        } else {
          if (!shared.has(name)) shared.set(name, materialFor(name, this.paintColor) ?? (mesh.material as Material));
          mesh.material = shared.get(name)!;
        }
        if (name === "glass") mesh.renderOrder = 2;
      }
      const hinge = o.userData.hinge as Hinge | undefined;
      const slide = o.userData.slide as Slide | undefined;
      if (hinge) this.animated.set(o.name, { node: o, kind: "hinge", hinge, base: o.position.clone(), value: 0, from: 0, to: 0, t: 1, start: 0 });
      if (slide) {
        this.animated.set(o.name, { node: o, kind: "slide", slide, base: o.position.clone(), value: 0, from: 0, to: 0, t: 1, start: 0 });
        windowClip[0].constant = -slide.clipY; // y >= clipY 保留；所有车窗腰线同高
      }
    });
    this.scene.add(root);
    this.dirty = true;
  }

  setDark(dark: boolean): void {
    this.chargingMat.uniforms.uDark.value = dark ? 1 : 0;
    this.dirty = true;
  }

  private setCameraDirection(dir: Vector3): void {
    const dist = this.camera.position.distanceTo(this.controls.target) || this.defaultDistance || 8.6;
    this.camera.position.copy(this.controls.target).addScaledVector(dir, dist);
    this.controls.update();
    this.dirty = true;
  }

  /** animate=false 时直接定格（首次加载），否则 1.2 s 补间。 */
  setState(car: CarState, animate: boolean): void {
    if (this.wasPlugged !== car.plugged) {
      this.wasPlugged = car.plugged;
      const toDir = car.plugged ? PLUGGED_DIR : DEFAULT_DIR;
      if (!animate) {
        this.camTween = null;
        this.setCameraDirection(toDir);
      } else {
        const fromDir = this.camera.position.clone().sub(this.controls.target).normalize();
        const q = new Quaternion().setFromUnitVectors(fromDir, toDir);
        this.camTween = { fromDir, q, t: 0, start: performance.now() };
      }
    }
    this.gear.portGroup.visible = car.chargePortOpen;
    this.gear.chargerGroup.visible = car.plugged;
    const accent = car.charging ? 0x2dd46f : car.chargeDone ? 0x22c55e : car.plugged ? 0x38bdf8 : 0xf59e0b;
    this.gear.portRingMat.color.setHex(accent);
    this.gear.ledMat.color.setHex(accent);
    this.gear.ledMat.emissive.setHex(accent);
    this.gear.ledMat.emissiveIntensity = car.charging ? 1.5 : 1.1;
    this.gear.cableMat.uniforms.uCharging.value = car.charging ? 1 : 0;
    if (this.charging !== car.charging) {
      this.charging = car.charging;
      if (!animate) {
        this.chargeFade = car.charging ? 1 : 0;
        this.chargingMat.uniforms.uFade.value = this.chargeFade;
        this.chargingFloorMesh.visible = this.chargeFade > 0.001;
      }
    }
    const targets: Record<string, number> = { tailgate: car.tailgate ? 1 : 0 };
    for (const k of KEYS) {
      targets[`door_${k}`] = car.doors[k] ? 1 : 0;
      targets[`window_${k}`] = (car.windows[k] ?? 0) / 100; // 未知时保持关闭姿态
    }
    for (const [name, to] of Object.entries(targets)) {
      const a = this.animated.get(name);
      if (!a || (Math.abs(a.to - to) < 1e-4 && (animate || a.t >= 1))) continue;
      if (animate) { a.from = a.value; a.to = to; a.t = 0; a.start = performance.now(); }
      else { a.from = a.to = a.value = to; a.t = 1; this.apply(a); }
    }
    this.dirty = true;
  }

  private apply(a: Animated): void {
    if (a.kind === "hinge" && a.hinge) {
      a.node.quaternion.copy(new Quaternion().setFromAxisAngle(new Vector3(...a.hinge.axis), MathUtils.degToRad(a.hinge.maxAngleDeg * a.value)));
    } else if (a.slide) {
      const d = a.slide.dir;
      a.node.position.set(a.base.x + d[0] * a.slide.travel * a.value, a.base.y + d[1] * a.slide.travel * a.value, a.base.z + d[2] * a.slide.travel * a.value);
    }
  }

  /** 测试辅助：各部件当前开度（0–1）。 */
  pose(): Record<string, number> {
    return Object.fromEntries([...this.animated].map(([k, a]) => [k, Math.round(a.value * 1000) / 1000]));
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = 28;
    this.camera.updateProjectionMatrix();
    // 按宽高比拉远，保证竖屏时整车可见（横屏 1.5 以上保持默认距离）；保留用户缩放比例
    const distance = 8.6 * Math.max(1, 1.55 / this.camera.aspect) * (this.camera.aspect < 0.7 ? 0.82 : 1);
    const offset = this.camera.position.clone().sub(this.controls.target);
    const ratio = this.defaultDistance > 0 ? offset.length() / this.defaultDistance : 1;
    this.defaultDistance = distance;
    this.camera.position.copy(this.controls.target).addScaledVector(offset.normalize(), distance * ratio);
    this.controls.minDistance = distance * 0.62;
    this.controls.maxDistance = distance * 1.5;
    this.controls.update();
    this.dirty = true;
  }

  /** 卡片离开页面时暂停渲染循环，回来时恢复（复用 GPU 资源，不重新下载模型）。 */
  pause(): void { this.paused = true; cancelAnimationFrame(this.frame); }
  resume(): void {
    if (this.disposed || !this.paused) return;
    this.paused = false;
    this.lastFrameTime = performance.now();
    // 暂停期间的状态变化直接定格，不补播
    for (const a of this.animated.values()) if (a.t < 1) { a.t = 1; a.value = a.to; this.apply(a); }
    this.dirty = true;
    this.loop();
  }

  private loop = (): void => {
    if (this.disposed || this.paused) return;
    this.frame = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    let moving = false;
    for (const a of this.animated.values()) {
      if (a.t >= 1) continue;
      // 按墙钟时间推进，慢设备掉帧时动画仍在 1.2 s 内完成
      a.t = Math.min(1, (now - a.start) / 1000 / DURATION);
      a.value = a.from + (a.to - a.from) * ease(a.t);
      this.apply(a);
      moving = true;
    }
    if (this.camTween) {
      const ct = this.camTween;
      ct.t = Math.min(1, (now - ct.start) / 1000 / DURATION);
      const q = new Quaternion().slerpQuaternions(new Quaternion(), ct.q, ease(ct.t));
      const dir = ct.fromDir.clone().applyQuaternion(q).normalize();
      this.setCameraDirection(dir);
      if (ct.t >= 1) this.camTween = null;
      moving = true;
    }
    const targetFade = this.charging ? 1 : 0;
    if (this.charging || this.chargeFade > 0.001) {
      if (this.chargeFade < targetFade) this.chargeFade = Math.min(1, this.chargeFade + dt * 2.5);
      else if (this.chargeFade > targetFade) this.chargeFade = Math.max(0, this.chargeFade - dt * 2.5);
      this.chargeTime += dt;
      this.chargingMat.uniforms.uTime.value = this.chargeTime;
      this.chargingMat.uniforms.uFade.value = this.chargeFade;
      this.chargingFloorMesh.visible = this.chargeFade > 0.001;
      this.gear.cableMat.uniforms.uTime.value = this.chargeTime;
      this.gear.ledMat.emissiveIntensity = 1.0 + 0.55 * (0.5 + 0.5 * Math.sin(this.chargeTime * 3.2));
      moving = true;
    }
    const damping = this.controls.update();
    if (moving || damping || this.dirty) {
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
    }
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    this.controls.dispose();
    const materials = new Set<Material>();
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(m);
    });
    for (const m of materials) { (m as MeshBasicMaterial).map?.dispose(); m.dispose(); }
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}



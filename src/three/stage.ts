import {
  BackSide, BoxGeometry, Color, DirectionalLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, NeutralToneMapping,
  PCFShadowMap, PerspectiveCamera, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer, type Texture,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Config } from '../state/config';
import { Car } from './car';
import { buildEnvironment, type Ambience } from './environment';
import { ContactShadow, makeFloor } from './floor';
import { GATE_SPACING, shellUniforms } from './shellMaterial';

export type ViewName = 'front' | 'side' | 'rear' | 'wheel' | 'top' | 'drive';

const VIEWS: Record<ViewName, { from: [number, number, number]; to: [number, number, number] }> = {
  front: { from: [5.3, 1.35, 4.1], to: [0.1, 0.5, 0] },
  side: { from: [0.05, 0.95, 7.0], to: [0.05, 0.52, 0] },
  rear: { from: [-5.2, 1.55, 3.9], to: [-0.1, 0.52, 0] },
  wheel: { from: [2.75, 0.62, 2.7], to: [1.3, 0.42, 0.55] },
  top: { from: [-0.6, 7.2, 1.2], to: [0, 0.4, 0] },
  drive: { from: [-4.7, 1.25, 4.9], to: [0.15, 0.62, 0] },
};

const AMBIENCE = {
  day: { floor: '#aab4b7', haze: '#cdd5d7', ink: '#33474f', wall: '#b9c3c6', mirror: 0.13, key: 1.5, shade: 1, gate: '#ffffff' },
  night: { floor: '#2f373a', haze: '#2b3336', ink: '#8fa7af', wall: '#353e42', mirror: 0.24, key: 0.22, shade: 0.9, gate: '#e4f2f7' },
} as const;

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export interface Rect { x: number; y: number; w: number; h: number }

export class Stage {
  readonly car: Car;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 0.1, 120);
  private readonly controls: OrbitControls;
  private readonly contact = new ContactShadow();
  private readonly floor: ReturnType<typeof makeFloor>;
  private readonly key = new DirectionalLight('#ffffff', 1.5);
  private readonly wall: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly gates: InstancedMesh;
  private readonly gateMat = new MeshBasicMaterial({ transparent: true });
  private readonly env: Partial<Record<Ambience, Texture>> = {};
  private readonly colors = { floor: new Color(), haze: new Color(), ink: new Color(), wall: new Color() };

  private ambience: Ambience = 'day';
  private rect: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private rectTarget: Rect | null = null;
  private flight: { t: number; dur: number; p0: Vector3; q0: Vector3; p1: Vector3; q1: Vector3 } | null = null;
  private driving = 0;
  private driveTarget = 0;
  private distance = 0;
  private speed = 0;
  private dirty = 3;
  private shadowDirty = true;
  private slowFrames = 0;
  private maxPixelRatio: number;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.maxPixelRatio = Math.min(devicePixelRatio, 2);
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;

    this.car = new Car();
    this.scene.add(this.car.root);

    this.key.position.set(2.2, 7, 2.6);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    Object.assign(this.key.shadow.camera, { left: -2.8, right: 2.8, top: 2.2, bottom: -2.2, near: 3, far: 11 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.radius = 5;
    this.scene.add(this.key);

    this.floor = makeFloor(this.contact, Math.min(1024, Math.round(innerWidth * this.maxPixelRatio * 0.6)));
    this.scene.add(this.floor.mesh);

    this.wall = new Mesh(new SphereGeometry(26, 48, 32), new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: { haze: { value: this.colors.haze }, wall: { value: this.colors.wall } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 d; uniform vec3 haze, wall;
        #include <common>
        #include <dithering_pars_fragment>
        void main(){ float h = normalize(d).y;
          gl_FragColor = vec4(mix(haze, wall, smoothstep(0.0, 0.42, h)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <dithering_fragment>
        }`,
      dithering: true,
    }));
    this.scene.add(this.wall);

    this.gates = new InstancedMesh(new BoxGeometry(1, 1, 1), this.gateMat, 16);
    this.gates.frustumCulled = false;
    this.gates.visible = false;
    this.scene.add(this.gates);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, {
      enableDamping: true, dampingFactor: 0.07, minDistance: 2.2, maxDistance: 11, maxPolarAngle: Math.PI / 2 - 0.035,
      enablePan: false, rotateSpeed: 0.6, zoomSpeed: 0.7,
    });
    this.controls.addEventListener('start', () => (this.flight = null));
    this.controls.addEventListener('change', () => this.invalidate());
    const v = VIEWS.front;
    this.camera.position.set(...v.from);
    this.controls.target.set(...v.to);

    this.setAmbience('day');
    canvas.addEventListener('webglcontextrestored', () => {
      this.env.day = this.env.night = undefined;
      this.setAmbience(this.ambience);
    });
  }

  invalidate(): void {
    this.dirty = Math.max(this.dirty, 2);
  }

  apply(c: Config): void {
    this.car.apply(c.look, c.vehicle.wing, c.vehicle.tire);
    this.shadowDirty = true;
    this.invalidate();
  }

  setAmbience(mode: Ambience): void {
    this.ambience = mode;
    const a = AMBIENCE[mode];
    this.env[mode] ??= buildEnvironment(this.renderer, mode);
    this.scene.environment = this.env[mode]!;
    const u = this.floor.uniforms;
    (u.uFloor.value as Color).set(a.floor);
    (u.uInk.value as Color).set(a.ink);
    this.colors.haze.set(a.haze);
    this.colors.wall.set(a.wall);
    (u.uHaze.value as Color).copy(this.colors.haze);
    u.uMirror.value = a.mirror;
    u.uShade.value = a.shade;
    this.key.intensity = a.key;
    this.scene.environmentIntensity = mode === 'day' ? 0.92 : 2;
    this.gateMat.color.set(a.gate).multiplyScalar(mode === 'day' ? 1.6 : 2.4);
    this.invalidate();
  }

  /** The canvas always fills the window; the car is framed inside this free area. */
  setFrame(r: Rect, instant = false): void {
    this.rectTarget = r;
    if (instant || this.reduced.matches) {
      this.rect = { ...r };
      this.rectTarget = null;
    }
    this.project();
    this.invalidate();
  }

  resize(): void {
    this.renderer.setPixelRatio(this.maxPixelRatio);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.project();
    this.invalidate();
  }

  private project(): void {
    const { x, y, w, h } = this.rect;
    if (w < 2 || h < 2) return;
    this.camera.aspect = w / h;
    // Keep the whole car in view on narrow screens by fixing the horizontal angle instead.
    const wanted = 2 * Math.atan(Math.tan((41 * Math.PI) / 360) / this.camera.aspect) * (180 / Math.PI);
    this.camera.fov = Math.min(62, Math.max(24, wanted));
    this.camera.setViewOffset(w, h, -x, -y, innerWidth, innerHeight);
  }

  flyTo(name: ViewName, dur = 1.5): void {
    const v = VIEWS[name];
    if (this.reduced.matches) {
      this.camera.position.set(...v.from);
      this.controls.target.set(...v.to);
      this.controls.update();
      this.invalidate();
      return;
    }
    this.flight = { t: 0, dur, p0: this.camera.position.clone(), q0: this.controls.target.clone(), p1: new Vector3(...v.from), q1: new Vector3(...v.to) };
  }

  setDriving(on: boolean): void {
    this.driveTarget = on ? 1 : 0;
    this.invalidate();
  }

  setMotion(speed: number, brake: number, accel: number): void {
    this.speed = speed;
    this.car.brake = brake;
    this.car.pitch = Math.max(-0.012, Math.min(0.012, accel * 0.0009));
  }

  frame(dt: number): void {
    let active = this.car.update(dt);
    if (active) this.shadowDirty = true;

    if (this.rectTarget) {
      const k = 1 - Math.exp(-7 * dt);
      let rest = 0;
      for (const key of ['x', 'y', 'w', 'h'] as const) {
        this.rect[key] += (this.rectTarget[key] - this.rect[key]) * k;
        rest = Math.max(rest, Math.abs(this.rectTarget[key] - this.rect[key]));
      }
      if (rest < 0.5) {
        this.rect = { ...this.rectTarget };
        this.rectTarget = null;
      }
      this.project();
      active = true;
    }

    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / f.dur);
      const k = ease(f.t);
      this.controls.target.lerpVectors(f.q0, f.q1, k);
      // Interpolate around the car, not through it.
      const a = f.p0.clone().sub(f.q0);
      const b = f.p1.clone().sub(f.q1);
      const [ta, tb] = [Math.atan2(a.z, a.x), Math.atan2(b.z, b.x)];
      let turn = tb - ta;
      if (turn > Math.PI) turn -= 2 * Math.PI;
      if (turn < -Math.PI) turn += 2 * Math.PI;
      const theta = ta + turn * k;
      const flat = Math.hypot(a.x, a.z) * (1 - k) + Math.hypot(b.x, b.z) * k;
      this.camera.position.set(Math.cos(theta) * flat, a.y * (1 - k) + b.y * k, Math.sin(theta) * flat).add(this.controls.target);
      if (f.t >= 1) this.flight = null;
      active = true;
    }
    if (this.controls.update()) active = true;

    if (this.driving !== this.driveTarget) {
      const d = this.driveTarget - this.driving;
      this.driving = Math.abs(d) < 0.004 ? this.driveTarget : this.driving + d * (1 - Math.exp(-4 * dt));
      active = true;
    }
    if (this.speed > 0) {
      this.distance = (this.distance + this.speed * dt) % (GATE_SPACING * 3);
      this.car.roll(this.speed, dt);
      active = true;
    }
    if (!active && this.dirty <= 0) return;
    this.dirty--;

    const blur = Math.min(1, Math.max(0, (this.speed - 12) / 75));
    const u = this.floor.uniforms;
    u.uDrive.value = this.driving;
    u.uDist.value = this.distance;
    u.uBlur.value = blur;
    u.uLow.value = this.car.lowBeam * (this.ambience === 'night' ? 1 : 0.1);
    u.uTail.value = shellUniforms.uTail.value * (this.ambience === 'night' ? 0.5 : 0.04) + shellUniforms.uBrake.value * 0.6;
    shellUniforms.uDist.value = this.distance;
    shellUniforms.uGate.value = this.driving;
    shellUniforms.uGateBlur.value = blur;
    this.placeGates(blur);

    if (this.shadowDirty) {
      this.contact.render(this.renderer, this.scene, [this.floor.mesh, this.wall, this.gates]);
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
    }
    this.renderer.render(this.scene, this.camera);
    this.adaptResolution(dt);
  }

  private placeGates(blur: number): void {
    this.gates.visible = this.driving > 0.01;
    if (!this.gates.visible) return;
    this.gateMat.opacity = this.driving * (0.9 - 0.74 * blur);
    const m = new Matrix4();
    const len = 0.1 + blur * 3.2;
    // Posts between camera and car would sweep across the picture, so only the far side has them.
    const far = this.camera.position.z > 0 ? -4 : 4;
    for (let i = 0; i < 8; i++) {
      const x = (i - 4) * GATE_SPACING * 0.5 * 2 - (this.distance % GATE_SPACING) + (this.distance % GATE_SPACING > GATE_SPACING / 2 ? GATE_SPACING : 0);
      const parts: [number, number, number, number][] = [[0, 3.4, 8, 0.05], [far, 1.7, 0.05, 3.4]];
      parts.forEach(([z, y, d, h], k) => {
        m.makeScale(len, h, d).setPosition(x, y, z);
        this.gates.setMatrixAt(i * 2 + k, m);
      });
    }
    this.gates.instanceMatrix.needsUpdate = true;
  }

  /** Drops the pixel ratio step by step when the GPU cannot keep up. */
  private adaptResolution(dt: number): void {
    this.slowFrames = dt > 1 / 32 && dt < 0.2 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
    if (this.slowFrames > 40 && this.maxPixelRatio > 0.8) {
      this.maxPixelRatio = Math.max(0.8, this.maxPixelRatio * 0.8);
      this.slowFrames = 0;
      this.resize();
    }
  }

  get element(): HTMLCanvasElement {
    return this.canvas;
  }

  /** Current render target as PNG */
  snapshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL('image/png');
  }
}


import { AdditiveBlending, CanvasTexture, Color, DoubleSide, Group, Mesh, MeshPhysicalMaterial, Sprite, SpriteMaterial } from 'three';
import { tireRadius, type TireSize } from '../physics';
import type { CarLook } from '../state/config';
import { AXLE_F, AXLE_R, endAt } from './bodyField';
import { buildBodyGeometry, subset } from './bodyGeometry';
import { makeCarbonMaterial } from './carbon';
import {
  RearWing, makeDarkMaterial, makeDiffuser, makeExhaust, makeLiners, makeMirrors, makePlainPaint, makeProjectors,
  makeRearLettering, makeSills, makeSplitter, offsetPatch,
} from './parts';
import { FINISH_VECTOR, makeLampCoverMaterial, makeShellMaterial, shellUniforms } from './shellMaterial';
import { Wheel, makeWheelMaterials } from './wheels';

/** Exponential approach, independent of frame rate. Returns the target once close enough. */
const approach = (v: number, target: number, rate: number, dt: number) => {
  const n = target + (v - target) * Math.exp(-rate * dt);
  return Math.abs(n - target) < 1e-4 ? target : n;
};

function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.12, 'rgba(255,255,255,0.45)');
  r.addColorStop(0.4, 'rgba(255,255,255,0.08)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

export class Car {
  readonly root = new Group();
  private readonly body = new Group();
  private readonly wheels: Wheel[];
  private readonly wheelMats = makeWheelMaterials();
  private readonly mirrorPaint: MeshPhysicalMaterial;
  private readonly wing: RearWing;
  private readonly projector = makeProjectors();
  private readonly glows: Sprite[] = [];

  private targets = { ride: 0, wing: 0, drl: 0, low: 0, tail: 0, color: new Color(), rim: new Color(), caliper: new Color(), finish: FINISH_VECTOR.gloss, roof: 0, hood: 0 };
  private now = { ride: 0, wing: 0, low: 0 };
  brake = 0;
  pitch = 0;

  constructor() {
    const shell = buildBodyGeometry();
    const shellMat = makeShellMaterial();
    const bodyMesh = new Mesh(shell, shellMat);
    bodyMesh.castShadow = bodyMesh.receiveShadow = true;

    const dark = makeDarkMaterial();
    const carbon = makeCarbonMaterial();
    carbon.side = DoubleSide;
    this.mirrorPaint = makePlainPaint();

    const lampPatch = subset(shell, (x, y, z) => x > 1.5 && y > 0.43 && y < 0.68 && Math.abs(z) > 0.4 && Math.abs(z) < 0.93);
    const cover = new Mesh(lampPatch, makeLampCoverMaterial());
    cover.renderOrder = 2;

    this.wing = new RearWing(carbon, dark);
    this.body.add(
      bodyMesh, cover, offsetPatch(lampPatch, 0.075, dark), this.projector.group, makeLiners(dark), makeSplitter(carbon),
      makeSills(carbon), makeDiffuser(carbon, dark), makeExhaust(), makeRearLettering(), makeMirrors(this.mirrorPaint, dark), this.wing.group,
    );

    const tex = glowTexture();
    for (const z of [-0.7, 0.7]) {
      const s = new Sprite(new SpriteMaterial({ map: tex, color: '#dcecff', blending: AdditiveBlending, transparent: true, opacity: 0, depthWrite: false }));
      s.position.set(endAt(0.56, Math.abs(z), 1) + 0.06, 0.56, z);
      s.scale.setScalar(0.75);
      this.glows.push(s);
      this.body.add(s);
    }

    this.wheels = ([[true, 1], [true, -1], [false, 1], [false, -1]] as const).map(([front, side]) => {
      const w = new Wheel(front, side, this.wheelMats);
      w.group.position.set(front ? AXLE_F : AXLE_R, 0.35, side * (front ? 0.822 : 0.815));
      this.root.add(w.group);
      return w;
    });
    this.root.add(this.body);
  }

  apply(look: CarLook, wing: number, tire: TireSize): void {
    const t = this.targets;
    t.color.set(look.color);
    t.rim.set(look.rimColor);
    t.caliper.set(look.caliperColor);
    t.finish = FINISH_VECTOR[look.finish];
    t.roof = look.carbonRoof ? 1 : 0;
    t.hood = look.carbonHood ? 1 : 0;
    t.ride = look.rideMm / 1000;
    t.wing = wing;
    t.drl = look.lights === 'off' ? 0 : 1;
    t.low = look.lights === 'low' ? 1 : 0;
    t.tail = look.lights === 'off' ? 0 : look.lights === 'drl' ? 0.55 : 1;
    const radius = tireRadius(tire);
    // The arches are drawn for this window; the physics uses the unclamped radius.
    const visual = Math.min(0.378, Math.max(0.318, radius));
    for (const w of this.wheels) {
      w.setDesign(look.rim);
      w.setTire(tire, visual);
    }
  }

  /** Returns true while something is still moving */
  update(dt: number): boolean {
    const u = shellUniforms;
    const t = this.targets;
    let moving = false;
    const go = (v: number, target: number, rate: number) => {
      const n = approach(v, target, rate, dt);
      if (n !== target) moving = true;
      return n;
    };
    const mix = (c: Color, target: Color) => {
      c.setRGB(go(c.r, target.r, 9), go(c.g, target.g, 9), go(c.b, target.b, 9));
    };
    mix(u.uPaint.value, t.color);
    mix(this.wheelMats.rim.color, t.rim);
    mix(this.wheelMats.caliper.color, t.caliper);
    const f = u.uFinish.value;
    f.set(go(f.x, t.finish[0], 9), go(f.y, t.finish[1], 9), go(f.z, t.finish[2], 9), go(f.w, t.finish[3], 9));
    u.uCarbonParts.value.set(go(u.uCarbonParts.value.x, t.roof, 9), go(u.uCarbonParts.value.y, t.hood, 9));
    u.uDrl.value = go(u.uDrl.value, t.drl, 10);
    u.uTail.value = go(u.uTail.value, t.tail, 10);
    u.uBrake.value = go(u.uBrake.value, this.brake, 25);

    const m = this.mirrorPaint;
    m.color.copy(u.uPaint.value).lerp(CARBON_TINT, f.w);
    m.metalness = f.y * 0.4 + f.z * 0.78 + f.w * 0.3;
    m.roughness = f.x * 0.5 + f.y * 0.56 + f.z * 0.36 + f.w * 0.4;
    m.clearcoat = 1 - f.y;

    const n = this.now;
    n.low = go(n.low, t.low, 10);
    this.projector.lens.color.setRGB(0.05 + n.low * 5, 0.065 + n.low * 5.4, 0.075 + n.low * 5.8);
    for (const g of this.glows) g.material.opacity = 0.12 * u.uDrl.value + 0.6 * n.low;
    n.ride = go(n.ride, t.ride, 5);
    n.wing = go(n.wing, t.wing, 3.5);
    this.wing.set(n.wing);
    this.body.position.y = n.ride;
    const pitch = go(this.body.rotation.z, this.pitch, 6);
    this.body.rotation.z = pitch;
    return moving;
  }

  get lowBeam(): number {
    return this.now.low;
  }

  roll(speed: number, dt: number): void {
    const omega = speed / this.wheels[0].rolloutRadius;
    // Beyond ~20 rad/s a display can only show strobing, so the rest is carried by the blur disc.
    const visible = omega / (1 + omega / 26);
    const blur = Math.min(1, Math.max(0, (omega - 18) / 70));
    for (const w of this.wheels) w.spin(visible * dt, blur);
  }
}

const CARBON_TINT = new Color(0.03, 0.032, 0.034);

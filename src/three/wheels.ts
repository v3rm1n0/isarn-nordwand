import {
  BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry,
  Mesh, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, RingGeometry, SRGBColorSpace, Shape, Vector2,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RimDesign } from '../state/config';
import type { TireSize } from '../physics';
import { spline } from './spline';

const RIM_R = 0.262;

interface SpokeSpec {
  /** Angular offset of the centre line at radius r */
  angle: (r: number) => number;
  width: (r: number) => number;
  /** Outer face position along the axle */
  face: (r: number) => number;
  depth: (r: number) => number;
  /** Lean of the face across its width, for blade-like spokes */
  pitch?: number;
}

/** Lofts a chamfered bar along the radius */
function spokeGeometry(s: SpokeSpec, base: number, r0 = 0.045, r1 = RIM_R - 0.004): BufferGeometry {
  const steps = 22;
  const section: [number, number][] = [[-0.5, 1], [-0.5, 0.22], [-0.36, 0], [0.36, 0], [0.5, 0.22], [0.5, 1]];
  const verts: number[] = [];
  const point = (i: number, k: number) => {
    const r = r0 + ((r1 - r0) * i) / steps;
    const [u, d] = section[k];
    const w = s.width(r);
    const a = base + s.angle(r);
    const x = u * w;
    const z = s.face(r) - d * s.depth(r) + (s.pitch ?? 0) * u * w;
    return [Math.cos(a) * r - Math.sin(a) * x, Math.sin(a) * r + Math.cos(a) * x, z];
  };
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < section.length - 1; k++) {
      const [a, b, c, d] = [point(i, k), point(i + 1, k), point(i, k + 1), point(i + 1, k + 1)];
      verts.push(...a, ...b, ...c, ...c, ...b, ...d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3));
  g.computeVertexNormals();
  return g;
}

const lathe = (pts: [number, number][], seg = 96) => {
  const g = new LatheGeometry(pts.map(([r, z]) => new Vector2(r, z)), seg);
  g.rotateX(Math.PI / 2);
  return g;
};

function rimFace(design: RimDesign, half: number): BufferGeometry {
  const f = half - 0.012;
  const parts: BufferGeometry[] = [];
  const add = (count: number, spec: SpokeSpec, offset = 0) => {
    for (let i = 0; i < count; i++) parts.push(spokeGeometry(spec, offset + (i / count) * Math.PI * 2));
  };
  const dish = spline([[0.04, f - 0.034], [0.12, f - 0.022], [0.2, f - 0.008], [0.262, f - 0.004]]);
  const depth = spline([[0.04, 0.05], [0.15, 0.034], [0.262, 0.022]]);
  if (design === 'gabel') {
    for (const side of [-1, 1]) {
      const split = spline([[0.04, 0], [0.09, 0.02], [0.16, 0.13], [0.262, 0.215]]);
      add(7, { angle: (r) => side * split(r), width: spline([[0.04, 0.03], [0.12, 0.022], [0.262, 0.017]]), face: dish, depth });
    }
  } else if (design === 'turbine') {
    const sweep = spline([[0.04, 0], [0.12, 0.13], [0.2, 0.3], [0.262, 0.4]]);
    add(16, { angle: sweep, width: spline([[0.04, 0.014], [0.15, 0.022], [0.262, 0.036]]), face: dish, depth, pitch: 0.5 });
  } else if (design === 'monoblock') {
    for (const side of [-1, 1]) {
      const gap = (r: number) => side * Math.min(0.42, 0.021 / r);
      add(5, { angle: gap, width: spline([[0.04, 0.03], [0.15, 0.026], [0.262, 0.04]]), face: dish, depth });
    }
    add(5, { angle: () => 0, width: () => 0.03, face: (r) => dish(r) - 0.016, depth: () => 0.02 });
  } else {
    add(9, { angle: spline([[0.04, 0], [0.262, 0.12]]), width: spline([[0.04, 0.034], [0.12, 0.07], [0.2, 0.118], [0.262, 0.166]]), face: (r) => f - 0.012 - 0.12 * (0.262 - r) ** 2, depth: () => 0.012, pitch: 0.06 });
  }
  return mergeGeometries(parts)!;
}

function brakeTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#8b8e90';
  g.fillRect(0, 0, 1024, 1024);
  g.translate(512, 512);
  for (let r = 250; r < 512; r += 2) {
    g.strokeStyle = `rgba(${r % 4 ? '40,42,44' : '230,230,230'},0.12)`;
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.stroke();
  }
  g.fillStyle = '#101112';
  for (let i = 0; i < 40; i++) {
    for (let k = 0; k < 4; k++) {
      const a = (i / 40) * Math.PI * 2 + k * 0.055;
      const r = 325 + k * 47;
      g.beginPath();
      g.arc(Math.cos(a) * r, Math.sin(a) * r, 8.5, 0, 7);
      g.fill();
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function treadBump(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 128, 256);
  g.strokeStyle = '#000';
  g.lineWidth = 7;
  for (const [y0, y1, dx] of [[84, 108, 38], [148, 172, -38]] as const) {
    for (let x = -128; x < 256; x += 64) {
      g.beginPath();
      g.moveTo(x, y0);
      g.lineTo(x + dx, y1);
      g.stroke();
    }
  }
  const t = new CanvasTexture(c);
  t.wrapS = RepeatWrapping;
  t.repeat.set(34, 1);
  t.anisotropy = 8;
  return t;
}

function sidewallTexture(size: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  g.translate(512, 512);
  g.fillStyle = '#c9ced0';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const write = (text: string, centre: number, px: number, step: number) => {
    g.font = `700 ${px}px "Archivo Variable", sans-serif`;
    [...text].forEach((ch, i) => {
      g.save();
      g.rotate(centre + (i - (text.length - 1) / 2) * step);
      g.translate(0, -458);
      g.fillText(ch, 0, 0);
      g.restore();
    });
  };
  write('ISARN', 0, 58, 0.11);
  write('ISARN', Math.PI, 58, 0.11);
  write(size, Math.PI / 2, 32, 0.05);
  write(size, -Math.PI / 2, 32, 0.05);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class Wheel {
  readonly group = new Group();
  /** Rotating part; the caliper stays put */
  readonly spinner = new Group();
  private readonly tyre: Mesh;
  private readonly lettering: Mesh<RingGeometry, MeshStandardMaterial>;
  private readonly rim: Mesh;
  private readonly blurDisc: Mesh<RingGeometry, MeshStandardMaterial>;
  private readonly half: number;
  private design: RimDesign | null = null;
  private tyreKey = '';
  private radius = 0.35;

  constructor(
    private readonly front: boolean,
    private readonly side: 1 | -1,
    private readonly mats: WheelMaterials,
  ) {
    this.half = front ? 0.133 : 0.165;
    const h = this.half;
    this.tyre = new Mesh(new BufferGeometry(), mats.rubber);
    this.tyre.castShadow = true;
    this.rim = new Mesh(new BufferGeometry(), mats.rim);
    this.rim.castShadow = true;

    const barrel = new Mesh(
      lathe([[0.268, h - 0.004], [0.27, h - 0.012], [0.262, h - 0.016], [0.252, h - 0.03], [0.243, h - 0.07], [0.243, -h + 0.03], [0.266, -h + 0.006]]),
      mats.barrel,
    );
    const hub = new Mesh(lathe([[0, h - 0.028], [0.03, h - 0.03], [0.05, h - 0.044], [0.062, h - 0.06], [0.064, h - 0.11]], 48), mats.rim);
    const nut = new Mesh(new CylinderGeometry(0.021, 0.024, 0.028, 6), side > 0 ? mats.nutLeft : mats.nutRight);
    nut.rotation.x = Math.PI / 2;
    nut.position.z = h - 0.02;

    const disc = new Mesh(new CylinderGeometry(0.205, 0.205, 0.034, 72, 1), [mats.discEdge, mats.disc, mats.disc]);
    disc.rotation.x = Math.PI / 2;
    disc.position.z = h - 0.115;
    const bell = new Mesh(new CylinderGeometry(0.09, 0.098, 0.05, 40), mats.bell);
    bell.rotation.x = Math.PI / 2;
    bell.position.z = h - 0.095;

    this.lettering = new Mesh(new RingGeometry(0.29, 0.34, 96), mats.lettering.clone());
    this.blurDisc = new Mesh(new RingGeometry(0.05, 0.262, 64), mats.blur.clone());
    this.blurDisc.position.z = h - 0.012;
    this.blurDisc.visible = false;

    this.spinner.add(this.tyre, this.lettering, this.rim, barrel, hub, nut, disc, bell);
    this.group.add(this.spinner, this.blurDisc, this.makeCaliper());
    if (side < 0) this.group.rotation.y = Math.PI;
  }

  private makeCaliper(): Mesh {
    const s = new Shape();
    const [a0, a1] = [-0.55, 0.55];
    s.absarc(0, 0, 0.222, a0, a1, false);
    s.absarc(0, 0, 0.128, a1 - 0.1, a0 + 0.1, true);
    const g = new ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelSize: 0.007, bevelThickness: 0.008, bevelSegments: 3, curveSegments: 20 });
    // Calipers sit behind the front and ahead of the rear axle; the group flips on the right side.
    const towardsRear = this.front ? 1 : -1;
    g.rotateZ(towardsRear * this.side > 0 ? Math.PI : 0);
    const m = new Mesh(g, this.mats.caliper);
    m.position.z = this.half - 0.15;
    return m;
  }

  setDesign(design: RimDesign): void {
    if (design === this.design) return;
    this.design = design;
    this.rim.geometry.dispose();
    this.rim.geometry = rimFace(design, this.half);
  }

  setTire(size: TireSize, radius: number): void {
    const key = `${size.widthMm}/${size.aspectPct}/${size.rimIn}`;
    if (key === this.tyreKey) return;
    this.tyreKey = key;
    this.radius = radius;
    const R = radius;
    const h = this.half * (0.82 + 0.18 * (size.widthMm / 345));
    const groove = (z: number): [number, number][] => [[R, z + 0.006], [R - 0.007, z + 0.005], [R - 0.007, z - 0.005], [R, z - 0.006]];
    const g = lathe([
      [0.262, h - 0.012], [0.272, h + 0.002], [0.29, h + 0.0085], [R - 0.045, h + 0.0085], [R - 0.024, h + 0.002], [R - 0.009, h - 0.012],
      [R - 0.002, h - 0.028], ...groove(h * 0.55), ...groove(h * 0.2), ...groove(-h * 0.2), ...groove(-h * 0.55),
      [R - 0.002, -h + 0.028], [R - 0.012, -h + 0.008], [R - 0.05, -h - 0.004], [0.262, -h + 0.012],
    ].reverse() as [number, number][], 120);
    this.tyre.geometry.dispose();
    this.tyre.geometry = g;
    this.lettering.geometry.dispose();
    const outer = R - 0.026;
    this.lettering.geometry = new RingGeometry(outer * 0.8, outer, 96);
    this.lettering.position.z = h + 0.0105;
    this.lettering.material.map?.dispose();
    this.lettering.material.map = sidewallTexture(`${size.widthMm}/${size.aspectPct} ZR ${size.rimIn}`);
    this.lettering.material.needsUpdate = true;
    this.group.position.y = R;
    // The rim follows the tyre size: larger rims leave less sidewall.
    const k = (size.rimIn * 0.0254) / 2 / 0.254;
    for (const o of this.spinner.children) if (o !== this.tyre && o !== this.lettering) o.scale.set(o.rotation.x ? k : k, o.rotation.x ? 1 : k, o.rotation.x ? k : 1);
    this.blurDisc.scale.set(k, k, 1);
  }

  /** Spins forward by an angle; the blur disc fades in where single spokes would only strobe. */
  spin(angle: number, blur: number): void {
    this.spinner.rotation.z -= angle * this.side;
    this.blurDisc.visible = blur > 0.01;
    this.blurDisc.material.opacity = blur * 0.62;
  }

  get rolloutRadius(): number {
    return this.radius;
  }
}

export interface WheelMaterials {
  rubber: MeshStandardMaterial;
  rim: MeshPhysicalMaterial;
  barrel: MeshStandardMaterial;
  nutLeft: MeshStandardMaterial;
  nutRight: MeshStandardMaterial;
  disc: MeshStandardMaterial;
  discEdge: MeshStandardMaterial;
  bell: MeshStandardMaterial;
  caliper: MeshPhysicalMaterial;
  lettering: MeshStandardMaterial;
  blur: MeshStandardMaterial;
}

export function makeWheelMaterials(): WheelMaterials {
  return {
    rubber: new MeshStandardMaterial({ color: '#17191a', roughness: 0.86, bumpMap: treadBump(), bumpScale: 3 }),
    rim: new MeshPhysicalMaterial({ color: '#b9bec1', metalness: 0.92, roughness: 0.27, clearcoat: 0.6, clearcoatRoughness: 0.1, side: DoubleSide }),
    barrel: new MeshStandardMaterial({ color: '#3a3f42', metalness: 0.85, roughness: 0.4, side: DoubleSide }),
    nutLeft: new MeshStandardMaterial({ color: '#a3271f', metalness: 0.7, roughness: 0.35 }),
    nutRight: new MeshStandardMaterial({ color: '#24508f', metalness: 0.7, roughness: 0.35 }),
    disc: new MeshStandardMaterial({ map: brakeTexture(), metalness: 0.65, roughness: 0.42 }),
    discEdge: new MeshStandardMaterial({ color: '#3b3d3f', metalness: 0.6, roughness: 0.6 }),
    bell: new MeshStandardMaterial({ color: '#202325', metalness: 0.6, roughness: 0.45 }),
    caliper: new MeshPhysicalMaterial({ color: '#d99a1c', roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 }),
    lettering: new MeshStandardMaterial({ transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    blur: new MeshStandardMaterial({ color: '#555b5e', metalness: 0.8, roughness: 0.45, transparent: true, depthWrite: false }),
  };
}

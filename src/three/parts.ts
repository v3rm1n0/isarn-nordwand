import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Shape, SphereGeometry, TorusGeometry,
  type Material,
} from 'three';
import { ARCH_F, ARCH_R, endAt, sideAt, topAt } from './bodyField';

/** Quad strip from a grid of points */
function gridGeometry(rows: [number, number, number][][]): BufferGeometry {
  const cols = rows[0].length;
  const pos = new Float32Array(rows.length * cols * 3);
  rows.forEach((r, i) => r.forEach((p, j) => pos.set(p, (i * cols + j) * 3)));
  const idx: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      idx.push(a, a + 1, a + cols, a + cols, a + 1, a + cols + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Inner arch: follows the cut edge of the shell exactly, then runs inboard as a tunnel */
export function archLiner(arch: { x: number; y: number; r: number }, side: 1 | -1, material: Material): Mesh {
  const outline: [number, number][] = [[arch.x + arch.r, 0.108], [arch.x + arch.r, 0.24]];
  for (let i = 0; i <= 48; i++) {
    const a = (Math.PI * i) / 48;
    outline.push([arch.x + Math.cos(a) * arch.r, arch.y + Math.sin(a) * arch.r]);
  }
  outline.push([arch.x - arch.r, 0.24], [arch.x - arch.r, 0.108]);
  const rows = outline.map(([x, y]) => {
    const z = sideAt(x, y);
    const inset = (k: number): [number, number, number] => [arch.x + (x - arch.x) * k, arch.y + (y - arch.y) * k, 0];
    const lip = inset(1);
    const roll = inset(1.012);
    return [
      [lip[0], lip[1], side * (z + 0.0005)],
      [lip[0], lip[1], side * (z - 0.018)],
      [roll[0], roll[1], side * (z - 0.03)],
      [roll[0], roll[1], side * 0.63],
      [arch.x, arch.y, side * 0.63],
    ] as [number, number, number][];
  });
  return new Mesh(gridGeometry(rows), material);
}

export function makeLiners(material: Material): Group {
  const g = new Group();
  for (const side of [1, -1] as const) g.add(archLiner(ARCH_F, side, material), archLiner(ARCH_R, side, material));
  return g;
}

function plate(outline: [number, number][], thickness: number, y: number, material: Material): Mesh {
  const s = new Shape();
  outline.forEach(([x, z], i) => (i ? s.lineTo(x, z) : s.moveTo(x, z)));
  const g = new ExtrudeGeometry(s, { depth: thickness, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.003, bevelSegments: 2 });
  g.rotateX(Math.PI / 2);
  const m = new Mesh(g, material);
  m.position.y = y;
  m.castShadow = true;
  return m;
}

export function makeSplitter(carbon: Material): Group {
  const g = new Group();
  const lip: [number, number][] = [];
  for (let i = 0; i <= 40; i++) {
    const z = -0.86 + (1.72 * i) / 40;
    lip.push([2.372 - 0.36 * Math.pow(Math.abs(z) / 0.93, 2.6), z]);
  }
  g.add(plate([...lip, [1.72, 0.9], [1.72, -0.9]], 0.012, 0.106, carbon));
  for (const side of [1, -1]) {
    // Vertical guide vanes inside the outer intakes
    for (const z of [0.6, 0.72]) {
      const vane = new Mesh(new BoxGeometry(0.07, 0.2, 0.006), carbon);
      vane.position.set(endAt(0.28, z, 1) + 0.03, 0.272, side * z);
      vane.rotation.y = side * -0.22;
      g.add(vane);
    }
  }
  return g;
}

export function makeSills(carbon: Material): Group {
  const g = new Group();
  for (const side of [1, -1]) {
    const outer: [number, number][] = [];
    for (let i = 0; i <= 24; i++) {
      const x = 0.93 - (1.84 * i) / 24;
      outer.push([x, side * (sideAt(x, 0.16) + 0.012 + 0.04 * (i / 24))]);
    }
    g.add(plate([...outer, [-0.91, side * 0.6], [0.93, side * 0.6]], 0.012, 0.112, carbon));
    const fin = new Mesh(new BoxGeometry(0.26, 0.075, 0.007), carbon);
    fin.position.set(-0.77, 0.143, side * (sideAt(-0.77, 0.16) + 0.048));
    fin.rotation.y = side * 0.022;
    g.add(fin);
  }
  return g;
}

export function makeDiffuser(carbon: Material, dark: Material): Group {
  const g = new Group();
  const roofY = (t: number) => 0.112 + 0.215 * t * t * (3 - 2 * t) * 0.95;
  const [x0, x1] = [-1.72, -2.265];
  const rows: [number, number, number][][] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const x = x0 + (x1 - x0) * t;
    rows.push(Array.from({ length: 9 }, (_, j) => [x + 0.09 * ((j - 4) / 4) ** 2 * t, roofY(t), -0.8 + 0.2 * j] as [number, number, number]));
  }
  const tunnel = new Mesh(gridGeometry(rows), dark);
  g.add(tunnel);
  for (const z of [-0.8, -0.56, -0.34, -0.12, 0.12, 0.34, 0.56, 0.8]) {
    const s = new Shape();
    const end = x1 + 0.09 * (z / 0.8) ** 2 - 0.018;
    s.moveTo(x0, 0.1);
    for (let i = 0; i <= 14; i++) s.lineTo(x0 + (end - x0) * (i / 14), roofY(i / 14) + 0.012);
    s.lineTo(end + 0.045, 0.125);
    s.quadraticCurveTo(end + 0.07, 0.092, end + 0.13, 0.092);
    const fin = new Mesh(new ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false }), carbon);
    fin.position.z = z - 0.004;
    fin.castShadow = true;
    g.add(fin);
  }
  const edge: [number, number, number][][] = [];
  for (let j = 0; j <= 32; j++) {
    const z = -0.82 + (1.64 * j) / 32;
    const x = x1 + 0.09 * (z / 0.8) ** 2;
    edge.push([[x + 0.05, 0.322, z], [x - 0.022, 0.32, z], [x - 0.022, 0.334, z], [x + 0.05, 0.352, z]]);
  }
  g.add(new Mesh(gridGeometry(edge), carbon));
  return g;
}

export function makeExhaust(): Group {
  const g = new Group();
  const pipe = new MeshStandardMaterial({ color: '#8d8378', metalness: 1, roughness: 0.3, side: DoubleSide });
  const soot = new MeshStandardMaterial({ color: '#0b0a0a', roughness: 1 });
  for (const z of [-0.125, 0.125]) {
    const tube = new Mesh(new CylinderGeometry(0.066, 0.062, 0.16, 48, 1, true), pipe);
    const ring = new Mesh(new TorusGeometry(0.0665, 0.0045, 12, 56), pipe);
    const plug = new Mesh(new CylinderGeometry(0.06, 0.06, 0.01, 32), soot);
    tube.rotation.z = plug.rotation.z = Math.PI / 2;
    ring.rotation.y = Math.PI / 2;
    ring.position.x = -0.08;
    plug.position.x = 0.03;
    const one = new Group();
    one.add(tube, ring, plug);
    one.position.set(-2.12, 0.55, z);
    g.add(one);
  }
  return g;
}

export function makeRearLettering(): Mesh {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#dfe5e7';
  ctx.font = '600 74px "Archivo Variable", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  [...'NORDWAND'].forEach((ch, i) => ctx.fillText(ch, 512 + (i - 3.5) * 122, 52));
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  const m = new Mesh(
    new PlaneGeometry(0.62, 0.058),
    new MeshStandardMaterial({ map: t, transparent: true, metalness: 0.8, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  m.rotation.y = -Math.PI / 2;
  m.position.set(endAt(0.80, 0, -1) - 0.006, 0.80, 0);
  return m;
}

export function makeMirrors(paint: Material, dark: Material): Group {
  const g = new Group();
  const glass = new MeshStandardMaterial({ color: '#9fb0b7', metalness: 1, roughness: 0.05 });
  for (const side of [1, -1]) {
    const pod = new Mesh(new SphereGeometry(1, 40, 24), paint);
    // Teardrop housing, cut flat at the rear for the mirror glass
    const p = pod.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      p.setXYZ(i, Math.max(x, -0.35) * 0.1, y * 0.046 * (1 - 0.18 * z * side), z * 0.1);
    }
    pod.geometry.computeVertexNormals();
    pod.position.set(0.53, 0.925, side * 0.905);
    pod.rotation.y = side * -0.1;
    pod.castShadow = true;
    const lens = new Mesh(new SphereGeometry(1, 32, 16), glass);
    lens.scale.set(0.003, 0.035, 0.082);
    lens.position.set(-0.0355, 0, 0);
    pod.add(lens);
    const arm: [number, number, number][][] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const z = side * (0.6 + 0.25 * t);
      const y = 0.845 + 0.065 * t;
      const x = 0.55 - 0.01 * t;
      arm.push([[x + 0.035, y, z], [x, y + 0.009, z], [x - 0.04, y, z], [x, y - 0.007, z], [x + 0.035, y, z]]);
    }
    g.add(pod, new Mesh(gridGeometry(arm), dark));
  }
  return g;
}

/** Cambered airfoil, inverted: thickness after NACA 4-digit, chord along -x */
function foil(chord: number, thickness: number, camber: number): [number, number][] {
  const n = 18;
  const up: [number, number][] = [];
  const down: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const x = (1 - Math.cos((Math.PI * i) / n)) / 2;
    const t = 5 * thickness * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
    const c = -4 * camber * x * (1 - x);
    up.push([-x * chord, (c + t) * chord]);
    down.push([-x * chord, (c - t) * chord]);
  }
  return [...up, ...down.reverse()];
}

export class RearWing {
  readonly group = new Group();
  private readonly blade = new Group();
  private readonly base = topAt(-1.93, 0);

  constructor(carbon: Material, dark: Material) {
    const span = 0.8;
    const rows: [number, number, number][][] = [];
    for (let i = 0; i <= 44; i++) {
      const z = -span + (2 * span * i) / 44;
      const k = Math.abs(z) / span;
      const chord = 0.29 - 0.05 * k ** 3;
      const sweep = 0.09 * k * k;
      const lift = 0.012 * (1 - k * k);
      rows.push(foil(chord, 0.075, 0.05).map(([x, y]) => [x + sweep, y + lift, z]));
    }
    const wing = new Mesh(gridGeometry(rows), carbon);
    wing.castShadow = true;
    this.blade.add(wing);
    for (const side of [1, -1]) {
      const s = new Shape();
      s.moveTo(0.12, 0.018);
      s.lineTo(-0.17, 0.026);
      s.lineTo(-0.175, -0.045);
      s.quadraticCurveTo(-0.05, -0.06, 0.12, 0.0);
      const end = new Mesh(new ExtrudeGeometry(s, { depth: 0.007, bevelEnabled: false }), carbon);
      end.position.z = side * span - 0.0035;
      this.blade.add(end);

      const strut = new Shape();
      strut.moveTo(-0.03, 0);
      strut.lineTo(-0.16, 0);
      strut.lineTo(-0.12, -0.34);
      strut.lineTo(0.02, -0.34);
      const m = new Mesh(new ExtrudeGeometry(strut, { depth: 0.014, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004 }), dark);
      m.position.z = side * 0.4 - 0.007;
      m.castShadow = true;
      this.group.add(m);
    }
    this.group.add(this.blade);
    this.set(0);
  }

  /** 0 rests on the tail, 1 is fully extended */
  set(t: number): void {
    this.group.position.set(-1.9 - 0.07 * t, this.base + 0.012 + 0.23 * t, 0);
    this.blade.rotation.z = -0.045 + 0.2 * t;
  }
}

export interface LampUnit {
  group: Group;
  lens: MeshBasicMaterial;
}

/** Three projector modules per side behind the clear cover */
export function makeProjectors(): LampUnit {
  const group = new Group();
  const lens = new MeshBasicMaterial({ color: '#30383c' });
  const ringMat = new MeshStandardMaterial({ color: '#aeb6b9', metalness: 1, roughness: 0.22 });
  const body = new MeshStandardMaterial({ color: '#15191b', metalness: 0.6, roughness: 0.5 });
  for (const side of [1, -1]) {
    [[0.6, 0.533, 0.0165], [0.69, 0.557, 0.0195], [0.785, 0.581, 0.022]].forEach(([z, y, r]) => {
      const x = endAt(y, z, 1) - 0.035;
      const one = new Group();
      const eye = new Mesh(new SphereGeometry(r * 0.82, 24, 16), lens);
      eye.scale.x = 0.5;
      const ring = new Mesh(new TorusGeometry(r, r * 0.13, 12, 36), ringMat);
      ring.rotation.y = Math.PI / 2;
      const can = new Mesh(new CylinderGeometry(r * 1.05, r * 1.05, 0.05, 24), body);
      can.rotation.z = Math.PI / 2;
      can.position.x = -0.028;
      one.add(eye, ring, can);
      one.position.set(x, y, side * z);
      group.add(one);
    });
  }
  return { group, lens };
}

/** Shell patch pushed inwards along its normals, closing the lamp opening from behind */
export function offsetPatch(source: BufferGeometry, distance: number, material: Material): Mesh {
  const g = source.toNonIndexed();
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - n.getX(i) * distance, p.getY(i) - n.getY(i) * distance, p.getZ(i) - n.getZ(i) * distance);
  return new Mesh(g, material);
}

export const makeDarkMaterial = () => new MeshStandardMaterial({ color: '#0c0f10', roughness: 0.85, side: DoubleSide });
export const makePlainPaint = () => new MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.03 });

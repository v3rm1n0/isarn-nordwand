import { BufferAttribute, BufferGeometry } from 'three';
import { cabinMembership, castFromInside, fieldNormal } from './bodyField';

const SPINE_Y = 0.36;
const SPINE_F = 1.72;
const SPINE_R = -1.72;

interface Options {
  capRings?: number;
  midRings?: number;
  half?: number;
}

/**
 * Meshes the implicit body by casting rays from a spine inside the car: perpendicular along
 * the middle, fanning out over nose and tail. Each ring is re-spaced by arc length so the flat
 * shoulders get as many vertices as the steep flanks. Normals come from the field gradient.
 */
export function buildBodyGeometry({ capRings = 130, midRings = 320, half = 170 }: Options = {}): BufferGeometry {
  const rings: { x: number; phi: number }[] = [];
  for (let i = 0; i < capRings; i++) rings.push({ x: SPINE_F, phi: (Math.PI / 2) * (1 - i / capRings) });
  for (let i = 0; i <= midRings; i++) rings.push({ x: SPINE_F + ((SPINE_R - SPINE_F) * i) / midRings, phi: 0 });
  for (let i = 1; i <= capRings; i++) rings.push({ x: SPINE_R, phi: -(Math.PI / 2) * (i / capRings) });

  const cols = half * 2 + 1;
  const pos = new Float32Array(rings.length * cols * 3);
  const nor = new Float32Array(rings.length * cols * 3);
  const cab = new Float32Array(rings.length * cols);
  const n: [number, number, number] = [0, 0, 0];

  const coarse = 72;
  const seeds = new Float64Array(coarse + 1).fill(0.6);
  const arc = new Float64Array(coarse + 1);

  rings.forEach(({ x, phi }, ri) => {
    const cos = Math.max(Math.cos(phi), 1e-4);
    const sin = Math.sin(phi);
    const hit = (theta: number, guess: number) => {
      const dy = Math.sin(theta) * cos;
      const dz = Math.cos(theta) * cos;
      const r = castFromInside(x, SPINE_Y, 0, sin, dy, dz, guess);
      return { r, x: x + sin * r, y: SPINE_Y + dy * r, z: dz * r };
    };

    let prev = hit(-Math.PI / 2, seeds[0]);
    seeds[0] = prev.r;
    for (let j = 1; j <= coarse; j++) {
      const h = hit(-Math.PI / 2 + (Math.PI * j) / coarse, seeds[j]);
      seeds[j] = h.r;
      // The angular term keeps spacing sane where a ring collapses towards the pole.
      arc[j] = arc[j - 1] + Math.hypot(h.x - prev.x, h.y - prev.y, h.z - prev.z) + 0.004;
      prev = h;
    }

    let c = 0;
    for (let j = 0; j <= half; j++) {
      const target = (arc[coarse] * j) / half;
      while (c < coarse - 1 && arc[c + 1] < target) c++;
      const f = Math.min(1, (target - arc[c]) / (arc[c + 1] - arc[c]));
      const theta = -Math.PI / 2 + (Math.PI * (c + f)) / coarse;
      const h = hit(theta, seeds[c] + (seeds[c + 1] - seeds[c]) * f);
      fieldNormal(h.x, h.y, h.z, n);
      const a = (ri * cols + j) * 3;
      const b = (ri * cols + (cols - 1 - j)) * 3;
      cab[a / 3] = cab[b / 3] = cabinMembership(h.x, h.y, h.z);
      pos.set([h.x, h.y, h.z], a);
      nor.set(n, a);
      pos.set([h.x, h.y, -h.z], b);
      nor.set([n[0], n[1], -n[2]], b);
    }
  });

  const index = new Uint32Array((rings.length - 1) * (cols - 1) * 6);
  let k = 0;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + cols;
      index.set([a, a + 1, b, b, a + 1, b + 1], k);
      k += 6;
    }
  }

  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('cabin', new BufferAttribute(cab, 1));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

/** Triangles of a geometry whose centroid satisfies a predicate, sharing the vertex buffers */
export function subset(g: BufferGeometry, keep: (x: number, y: number, z: number) => boolean): BufferGeometry {
  const p = g.getAttribute('position');
  const idx = g.getIndex()!;
  const out: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const [a, b, c] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3;
    const y = (p.getY(a) + p.getY(b) + p.getY(c)) / 3;
    const z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
    if (keep(x, y, z)) out.push(a, b, c);
  }
  const s = new BufferGeometry();
  s.setAttribute('position', p);
  s.setAttribute('normal', g.getAttribute('normal'));
  s.setIndex(out);
  return s;
}

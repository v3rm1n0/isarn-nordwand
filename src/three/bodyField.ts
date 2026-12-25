import { clamp, smax, smin, smoothstep, spline } from './spline';

/**
 * The bodywork is an implicit surface: field(x, y, z) < 0 is inside.
 * x points forward, y up, z to the side; metres, ground at y = 0, origin mid-wheelbase.
 */
export const AXLE_F = 1.36;
export const AXLE_R = -1.36;
export const ARCH_F = { x: AXLE_F, y: 0.35, r: 0.388 };
export const ARCH_R = { x: AXLE_R, y: 0.36, r: 0.402 };

const hoodLine = spline([[2.5, 0.36], [2.3, 0.445], [2.0, 0.53], [1.6, 0.615], [1.2, 0.68], [0.8, 0.735], [0.2, 0.775], [-0.5, 0.805], [-1.1, 0.835], [-1.7, 0.862], [-2.1, 0.88], [-2.4, 0.9]]);
const planWidth = spline([[2.45, 0.86], [2.0, 0.925], [1.6, 0.972], [1.3, 0.985], [0.9, 0.96], [0.4, 0.93], [-0.1, 0.928], [-0.6, 0.962], [-1.1, 1.008], [-1.5, 1.012], [-1.9, 0.975], [-2.3, 0.9]]);
const roofLine = spline([[1.25, 0.5], [0.95, 0.695], [0.65, 0.858], [0.35, 0.985], [0.05, 1.078], [-0.25, 1.118], [-0.55, 1.113], [-0.95, 1.062], [-1.4, 0.975], [-1.85, 0.876], [-2.2, 0.79]]);
const cabinWidth = spline([[1.2, 0.3], [0.9, 0.5], [0.6, 0.645], [0.25, 0.735], [-0.15, 0.758], [-0.55, 0.725], [-1.0, 0.61], [-1.5, 0.44], [-2.0, 0.27], [-2.3, 0.18]]);

const gauss = (x: number, s: number) => Math.exp(-(x * x) / (2 * s * s));

function topSurface(x: number, az: number): number {
  const front = 0.155 * gauss(x - 1.33, 0.4);
  const rear = 0.1 * gauss(x + 1.3, 0.5);
  const crest = gauss(az - 0.76, 0.19);
  // Shallow channels on either side of a central spine on the nose
  const channel = 0.035 * gauss(az - 0.36, 0.13) * smoothstep(0.9, 1.5, x) * (1 - smoothstep(2.0, 2.4, x));
  return hoodLine(x) + (front + rear) * crest - channel;
}

function sideSurface(x: number, y: number): number {
  const lean = 0.34 * Math.max(0, y - 0.6) ** 2 + 0.1 * Math.max(0, 0.42 - y) ** 1.5;
  // Door scallop: deepens towards the rear and ends in the side intake
  const into = smoothstep(0.86, -0.62, x);
  const along = into * smoothstep(-0.7, -0.62, x);
  const upper = 0.665 - 0.03 * (0.8 - x);
  const vertical = smoothstep(0.17, 0.33, y) * (1 - smoothstep(upper - 0.1, upper + 0.012, y));
  // Gills behind the front wheel
  const gill = 0.055 * smoothstep(0.52, 0.9, x) * (1 - smoothstep(0.93, 1.0, x)) * smoothstep(0.2, 0.32, y) * (1 - smoothstep(0.6, 0.7, y));
  return planWidth(x) - lean - 0.15 * along * vertical - gill;
}

function noseSurface(y: number, az: number): number {
  const face = 2.335 - 0.36 * Math.pow(az / 0.93, 2.6) - 1.1 * Math.max(0, y - 0.32) ** 2 - 0.35 * Math.max(0, 0.24 - y);
  const outer = smoothstep(0.47, 0.52, az) * (1 - smoothstep(0.8, 0.86, az)) * smoothstep(0.125, 0.19, y) * (1 - smoothstep(0.35, 0.41, y));
  const centre = (1 - smoothstep(0.35, 0.4, az)) * smoothstep(0.15, 0.18, y) * (1 - smoothstep(0.265, 0.3, y));
  return face - 0.1 * outer - 0.09 * centre;
}

function tailSurface(y: number, az: number): number {
  const face = -2.24 + 0.16 * az * az + 0.5 * Math.max(0, 0.5 - y) + 0.12 * Math.max(0, 0.78 - y);
  const recess = smoothstep(0.42, 0.46, y) * (1 - smoothstep(0.665, 0.695, y)) * (1 - smoothstep(0.74, 0.8, az));
  return face + 0.075 * recess;
}

const underside = (x: number) => 0.105 + 0.26 * smoothstep(-1.75, -2.35, x) + 0.03 * smoothstep(1.9, 2.4, x);

function hull(x: number, y: number, az: number): number {
  let f = smax(y - topSurface(x, az), az - sideSurface(x, y), 0.085);
  f = smax(f, x - noseSurface(y, az), 0.05);
  f = smax(f, tailSurface(y, az) - x, 0.045);
  return smax(f, underside(x) - y, 0.03);
}

function cabin(x: number, y: number, az: number): number {
  const half = cabinWidth(x) - (y - 0.75) * 0.56;
  const top = roofLine(x) - 0.17 * az * az;
  const shape = smax((az - half) * 0.88, y - top, 0.13);
  // Keep the volume inside the hull below the shoulder line and ahead of the tail.
  return Math.max(shape, 0.6 - y, -2.05 - x);
}

/** Positive on the greenhouse, negative on the hull; separates glass from bodywork in the shader */
export const cabinMembership = (x: number, y: number, z: number) => hull(x, y, Math.abs(z)) - cabin(x, y, Math.abs(z));

export function field(x: number, y: number, z: number): number {
  const az = Math.sqrt(z * z + 1e-6);
  return smin(hull(x, y, az), cabin(x, y, az), 0.075);
}

export function fieldNormal(x: number, y: number, z: number, out: [number, number, number]): void {
  const e = 0.0025;
  const nx = field(x + e, y, z) - field(x - e, y, z);
  const ny = field(x, y + e, z) - field(x, y - e, z);
  const nz = field(x, y, z + e) - field(x, y, z - e);
  const l = Math.hypot(nx, ny, nz) || 1;
  out[0] = nx / l;
  out[1] = ny / l;
  out[2] = nz / l;
}

/** Distance along a unit ray from an interior point to the surface */
export function castFromInside(
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, guess = 0,
): number {
  const at = (r: number) => field(ox + dx * r, oy + dy * r, oz + dz * r);
  let lo = 0;
  let hi = clamp(guess, 0.05, 2);
  let fHi = at(hi);
  if (fHi < 0) {
    while (fHi < 0 && hi < 2.5) {
      lo = hi;
      hi += 0.035;
      fHi = at(hi);
    }
  } else {
    lo = hi;
    let fLo = fHi;
    while (fLo > 0 && lo > 0) {
      hi = lo;
      lo = Math.max(0, lo - 0.035);
      fLo = at(lo);
    }
  }
  for (let i = 0; i < 13; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Half width of the bodywork at a side-view position */
export const sideAt = (x: number, y: number) => castFromInside(x, y, 0, 0, 0, 1, 0.95);
/** Height of the bodywork seen from above */
export const topAt = (x: number, z: number) => castFromInside(x, 0.45, z, 0, 1, 0, 0.35) + 0.45;
/** Position of the front (dir = 1) or rear (dir = -1) face */
export const endAt = (y: number, z: number, dir: 1 | -1) => dir * (castFromInside(dir * 1.5, y, z, dir, 0, 0, 0.7) + 1.5);

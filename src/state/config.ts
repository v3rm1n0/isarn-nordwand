import { DEFAULT_VEHICLE, type CurveNode, type VehicleParams } from '../physics';

export type Finish = 'gloss' | 'matte' | 'metallic' | 'carbon';
export type RimDesign = 'gabel' | 'turbine' | 'monoblock' | 'aero';
export type LightMode = 'off' | 'drl' | 'low';

export interface CarLook {
  color: string;
  finish: Finish;
  carbonRoof: boolean;
  carbonHood: boolean;
  rim: RimDesign;
  rimColor: string;
  caliperColor: string;
  /** Offset from the design height in mm */
  rideMm: number;
  lights: LightMode;
}

export interface Config {
  look: CarLook;
  vehicle: VehicleParams;
}

export const DEFAULT_CONFIG: Config = {
  look: {
    color: '#0c5463',
    finish: 'metallic',
    carbonRoof: false,
    carbonHood: false,
    rim: 'gabel',
    rimColor: '#b9bec1',
    caliperColor: '#d99a1c',
    rideMm: 0,
    lights: 'drl',
  },
  vehicle: DEFAULT_VEHICLE,
};

/** Allowed ranges. Sliders and the import check both read from here. */
export const RANGES = {
  powerKw: [100, 1600],
  torqueNm: [150, 2400],
  maxRpm: [4000, 12000],
  massKg: [700, 2800],
  cd: [0.18, 0.6],
  frontalAreaM2: [1.4, 3],
  crr: [0.005, 0.03],
  cl: [-0.1, 2.5],
  finalDrive: [1.5, 6],
  mu: [0.5, 2],
  shiftTimeS: [0, 0.6],
  wing: [0, 1],
  gear: [0.4, 6],
  tireWidth: [225, 375],
  tireAspect: [25, 45],
  tireRim: [18, 22],
  rideMm: [-35, 60],
} as const satisfies Record<string, readonly [number, number]>;

const num = (v: unknown, [lo, hi]: readonly [number, number], fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T) =>
  options.includes(v as T) ? (v as T) : fallback;
const hex = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const obj = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

function sanitizeCurve(v: unknown): CurveNode[] {
  const fallback = DEFAULT_VEHICLE.torqueCurve;
  if (!Array.isArray(v) || v.length !== fallback.length) return structuredClone(fallback);
  return fallback.map((n, i) => ({ x: n.x, y: num(obj(v[i]).y, [0, 1], n.y) }));
}

/** Turns anything (old saves, edited files) into a valid configuration; bad fields fall back to defaults. */
export function sanitizeConfig(raw: unknown): Config {
  const l = obj(obj(raw).look);
  const v = obj(obj(raw).vehicle);
  const t = obj(v.tire);
  const dl = DEFAULT_CONFIG.look;
  const dv = DEFAULT_VEHICLE;
  const gears = Array.isArray(v.gears) && v.gears.length >= 1 && v.gears.length <= 10
    ? v.gears.map((g, i) => num(g, RANGES.gear, dv.gears[i] ?? 1))
    : [...dv.gears];
  return {
    look: {
      color: hex(l.color, dl.color),
      finish: pick(l.finish, ['gloss', 'matte', 'metallic', 'carbon'], dl.finish),
      carbonRoof: bool(l.carbonRoof, dl.carbonRoof),
      carbonHood: bool(l.carbonHood, dl.carbonHood),
      rim: pick(l.rim, ['gabel', 'turbine', 'monoblock', 'aero'], dl.rim),
      rimColor: hex(l.rimColor, dl.rimColor),
      caliperColor: hex(l.caliperColor, dl.caliperColor),
      rideMm: num(l.rideMm, RANGES.rideMm, dl.rideMm),
      lights: pick(l.lights, ['off', 'drl', 'low'], dl.lights),
    },
    vehicle: {
      powerKw: num(v.powerKw, RANGES.powerKw, dv.powerKw),
      torqueNm: num(v.torqueNm, RANGES.torqueNm, dv.torqueNm),
      torqueCurve: sanitizeCurve(v.torqueCurve),
      maxRpm: num(v.maxRpm, RANGES.maxRpm, dv.maxRpm),
      massKg: num(v.massKg, RANGES.massKg, dv.massKg),
      cd: num(v.cd, RANGES.cd, dv.cd),
      frontalAreaM2: num(v.frontalAreaM2, RANGES.frontalAreaM2, dv.frontalAreaM2),
      crr: num(v.crr, RANGES.crr, dv.crr),
      cl: num(v.cl, RANGES.cl, dv.cl),
      gears,
      finalDrive: num(v.finalDrive, RANGES.finalDrive, dv.finalDrive),
      tire: {
        widthMm: num(t.widthMm, RANGES.tireWidth, dv.tire.widthMm),
        aspectPct: num(t.aspectPct, RANGES.tireAspect, dv.tire.aspectPct),
        rimIn: num(t.rimIn, RANGES.tireRim, dv.tire.rimIn),
      },
      drivetrain: pick(v.drivetrain, ['rwd', 'fwd', 'awd'], dv.drivetrain),
      mu: num(v.mu, RANGES.mu, dv.mu),
      shiftTimeS: num(v.shiftTimeS, RANGES.shiftTimeS, dv.shiftTimeS),
      wing: num(v.wing, RANGES.wing, dv.wing),
    },
  };
}

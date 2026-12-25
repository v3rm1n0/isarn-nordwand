import { G } from './constants';
import { bestGear, downforce, effectiveMass, engineRpm, gripLimit, resistance, rpmAtSpeed, speedAtRpm, tractionForce, wheelForce } from './forces';
import type { RunSample, VehicleParams, VmaxResult } from './types';

export interface DriveState {
  v: number;
  s: number;
  gear: number;
  /** Remaining torque interruption in s */
  shifting: number;
}

export const initialState = (): DriveState => ({ v: 0, s: 0, gear: 1, shifting: 0 });

export interface DriveInput {
  throttle: number;
  brake: number;
}

function acceleration(p: VehicleParams, v: number, gear: number, shifting: boolean, input: DriveInput): number {
  const drive = shifting ? 0 : Math.min(wheelForce(p, v, gear) * input.throttle, gripLimit(p, v));
  if (input.brake > 0) {
    // All four tyres at their friction limit, scaled by the pedal.
    const grip = p.mu * (p.massKg * G + downforce(p, v));
    return -(input.brake * grip + resistance(p, v)) / p.massKg;
  }
  const net = drive - (v > 0 || drive > 0 ? resistance(p, v) : 0);
  return net / effectiveMass(p, gear);
}

function nextGear(p: VehicleParams, st: DriveState, input: DriveInput): number {
  const { v, gear } = st;
  const rpm = rpmAtSpeed(p, v, gear);
  if (gear < p.gears.length) {
    const atRedline = rpm >= p.maxRpm * 0.995;
    const upshiftPays = wheelForce(p, v, gear + 1) > wheelForce(p, v, gear);
    if (input.throttle > 0 && (atRedline || (upshiftPays && rpm > p.maxRpm * 0.5))) return gear + 1;
    if (input.throttle === 0 && input.brake === 0 && rpm > p.maxRpm * 0.6) return gear + 1;
  }
  // Hysteresis: only go down when the lower gear lands well below the redline.
  if (gear > 1) {
    const lower = rpmAtSpeed(p, v, gear - 1);
    if (input.brake > 0 && lower < p.maxRpm * 0.7) return gear - 1;
    if (input.throttle > 0 && lower < p.maxRpm * 0.8 && wheelForce(p, v, gear - 1) > wheelForce(p, v, gear) * 1.05) return gear - 1;
    if (input.throttle === 0 && lower < p.maxRpm * 0.35) return gear - 1;
  }
  return gear;
}

/** Advances the car by dt with classic Runge–Kutta (RK4). Mutates and returns the state. */
export function step(p: VehicleParams, st: DriveState, input: DriveInput, dt: number): number {
  if (st.shifting <= 0) {
    const g = nextGear(p, st, input);
    if (g !== st.gear) {
      st.gear = g;
      st.shifting = p.shiftTimeS;
    }
  }
  const shifting = st.shifting > 0;
  const f = (v: number) => acceleration(p, Math.max(0, v), st.gear, shifting, input);
  const k1 = f(st.v);
  const k2 = f(st.v + (dt / 2) * k1);
  const k3 = f(st.v + (dt / 2) * k2);
  const k4 = f(st.v + dt * k3);
  const a = (k1 + 2 * k2 + 2 * k3 + k4) / 6;
  const before = st.v;
  st.v = Math.max(0, st.v + a * dt);
  st.s += ((before + st.v) / 2) * dt;
  st.shifting = Math.max(0, st.shifting - dt);
  return (st.v - before) / dt;
}

export interface RunResult {
  samples: RunSample[];
  /** Seconds to each requested speed in km/h, null if the car never gets there */
  times: Record<number, number | null>;
  distances: Record<number, number | null>;
}

/** Full-throttle standing start until the target or until acceleration has died out. */
export function simulateRun(
  p: VehicleParams,
  targetsKmh: number[] = [100, 200, 300],
  { dt = 0.005, maxTime = 180, sampleEvery = 0.05 } = {},
): RunResult {
  const st = initialState();
  const input = { throttle: 1, brake: 0 };
  const samples: RunSample[] = [{ t: 0, v: 0, a: 0, s: 0, rpm: engineRpm(p, 0, 1), gear: 1 }];
  const times: RunResult['times'] = {};
  const distances: RunResult['distances'] = {};
  for (const k of targetsKmh) {
    times[k] = null;
    distances[k] = null;
  }
  let nextSample = sampleEvery;
  let stalled = 0;
  const n = Math.ceil(maxTime / dt);
  for (let i = 1; i <= n; i++) {
    const v0 = st.v;
    const s0 = st.s;
    const a = step(p, st, input, dt);
    const t = i * dt;
    for (const k of targetsKmh) {
      const target = k / 3.6;
      if (times[k] === null && st.v >= target) {
        const frac = (target - v0) / (st.v - v0 || 1);
        times[k] = t - dt + frac * dt;
        distances[k] = s0 + frac * (st.s - s0);
      }
    }
    if (t >= nextSample) {
      samples.push({ t, v: st.v, a, s: st.s, rpm: Math.min(engineRpm(p, st.v, st.gear), p.maxRpm), gear: st.gear });
      nextSample += sampleEvery;
    }
    stalled = st.shifting <= 0 && a < 0.02 ? stalled + dt : 0;
    if (stalled > 1) break;
  }
  return { samples, times, distances };
}

/** Highest speed at which some gear still balances the driving resistances (scan, then bisection). */
export function topSpeed(p: VehicleParams): VmaxResult {
  const redline = p.gears.map((_, i) => speedAtRpm(p, p.maxRpm, i + 1));
  const theoretical = Math.max(...redline);
  const surplus = (v: number) => tractionForce(p, v, bestGear(p, v)) - resistance(p, v);

  const steps = 600;
  let lo = 0;
  let hi = theoretical;
  let crossed = false;
  for (let i = 1; i <= steps; i++) {
    const v = (theoretical * i) / steps;
    if (surplus(v) < 0) {
      hi = v;
      crossed = true;
      break;
    }
    lo = v;
  }
  if (crossed) {
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      if (surplus(mid) >= 0) lo = mid;
      else hi = mid;
    }
  }
  const real = crossed ? lo : theoretical;
  const gear = bestGear(p, real);
  let limit: VmaxResult['limit'] = 'drag';
  if (!crossed) limit = 'gearing';
  else if (gripLimit(p, real) < wheelForce(p, real, gear) * 0.999) limit = 'traction';
  return { theoretical, real, gear, limit };
}

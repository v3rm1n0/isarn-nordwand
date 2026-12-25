import {
  KMH, availableEnginePower, dragForce, enginePeaks, enginePower, engineTorque, gripLimit, requiredEnginePower, resistance, rollingForce,
  simulateRun, speedAtRpm, topSpeed, wheelForce, type EnginePeaks, type RunResult, type VehicleParams, type VmaxResult,
} from '../physics';

export interface Results {
  vehicle: VehicleParams;
  vmax: VmaxResult;
  run: RunResult;
  peaks: EnginePeaks;
}

let cached: Results | null = null;

/** Everything the views show, computed once per parameter change */
export function computeResults(p: VehicleParams): Results {
  if (cached?.vehicle !== p) cached = { vehicle: p, vmax: topSpeed(p), run: simulateRun(p), peaks: enginePeaks(p) };
  return cached;
}

type Points = [number, number][];
const sweep = (max: number, n: number, f: (x: number) => number, min = 0): Points =>
  Array.from({ length: n + 1 }, (_, i) => {
    const x = min + ((max - min) * i) / n;
    return [x, f(x)];
  });

/** Upper end for speed axes: a little beyond the fastest gear, in km/h */
export const speedAxis = (r: Results) => Math.ceil((r.vmax.theoretical * KMH * 1.06) / 20) * 20;

export function curves(r: Results) {
  const p = r.vehicle;
  const vEnd = speedAxis(r);
  const ms = (kmh: number) => kmh / KMH;
  return {
    speedTime: r.run.samples.map((s): [number, number] => [s.t, s.v * KMH]),
    torque: sweep(p.maxRpm, 120, (n) => engineTorque(p, n), p.maxRpm * 0.1),
    power: sweep(p.maxRpm, 120, (n) => enginePower(p, n) / 1000, p.maxRpm * 0.1),
    gears: p.gears.map((_, i) => {
      const end = speedAtRpm(p, p.maxRpm, i + 1) * KMH;
      return sweep(end, 60, (v) => wheelForce(p, ms(v), i + 1) / 1000, i === 0 ? 0 : end * 0.15);
    }),
    grip: sweep(vEnd, 60, (v) => gripLimit(p, ms(v)) / 1000),
    resistance: sweep(vEnd, 80, (v) => resistance(p, ms(v)) / 1000),
    drag: sweep(vEnd, 80, (v) => dragForce(p, ms(v)) / 1000),
    rolling: sweep(vEnd, 80, (v) => rollingForce(p, ms(v)) / 1000),
    available: sweep(r.vmax.theoretical * KMH, 240, (v) => availableEnginePower(p, ms(v)) / 1000),
    required: sweep(vEnd, 80, (v) => requiredEnginePower(p, ms(v)) / 1000),
  };
}

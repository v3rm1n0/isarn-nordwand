import type { CurveNode, VehicleParams } from './types';

const toOmega = (rpm: number) => (rpm * Math.PI) / 30;

/** Monotone cubic (Fritsch–Carlson): passes through all nodes and never overshoots them. */
export function interpolateCurve(nodes: CurveNode[], x: number): number {
  const n = nodes.length;
  if (n === 0) return 0;
  if (x <= nodes[0].x) return nodes[0].y;
  if (x >= nodes[n - 1].x) return nodes[n - 1].y;
  let i = 0;
  while (x > nodes[i + 1].x) i++;

  const secant = (k: number) => (nodes[k + 1].y - nodes[k].y) / (nodes[k + 1].x - nodes[k].x);
  const tangent = (k: number) => {
    if (k === 0) return secant(0);
    if (k === n - 1) return secant(n - 2);
    const a = secant(k - 1);
    const b = secant(k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };

  const h = nodes[i + 1].x - nodes[i].x;
  const t = (x - nodes[i].x) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * nodes[i].y +
    (t3 - 2 * t2 + t) * h * tangent(i) +
    (-2 * t3 + 3 * t2) * nodes[i + 1].y +
    (t3 - t2) * h * tangent(i + 1)
  );
}

/** Full-load torque in Nm: shaped curve, capped by rated power (M <= P / omega). */
export function engineTorque(p: VehicleParams, rpm: number): number {
  if (rpm <= 0 || rpm > p.maxRpm * 1.0001) return 0;
  const shaped = p.torqueNm * interpolateCurve(p.torqueCurve, rpm / p.maxRpm);
  return Math.max(0, Math.min(shaped, (p.powerKw * 1000) / toOmega(rpm)));
}

/** Full-load power in W */
export const enginePower = (p: VehicleParams, rpm: number) => engineTorque(p, rpm) * toOmega(rpm);

export interface EnginePeaks {
  power: { rpm: number; value: number };
  torque: { rpm: number; value: number };
}

export function enginePeaks(p: VehicleParams): EnginePeaks {
  const peaks: EnginePeaks = { power: { rpm: 0, value: 0 }, torque: { rpm: 0, value: 0 } };
  const steps = 400;
  for (let i = 1; i <= steps; i++) {
    const rpm = (p.maxRpm * i) / steps;
    const m = engineTorque(p, rpm);
    const w = enginePower(p, rpm);
    if (m > peaks.torque.value + 1e-6) peaks.torque = { rpm, value: m };
    if (w > peaks.power.value + 1e-3) peaks.power = { rpm, value: w };
  }
  return peaks;
}

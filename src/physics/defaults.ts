import type { CurveNode, VehicleParams } from './types';

const xs = [0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 0.82, 0.92, 1];
const curve = (ys: number[]): CurveNode[] => ys.map((y, i) => ({ x: xs[i], y }));

export const CURVE_PRESETS: Record<string, { label: string; nodes: CurveNode[] }> = {
  biturbo: { label: 'Biturbo', nodes: curve([0.34, 0.6, 0.9, 1, 1, 0.99, 0.95, 0.86, 0.74]) },
  sauger: { label: 'Sauger', nodes: curve([0.48, 0.62, 0.74, 0.84, 0.93, 1, 0.99, 0.94, 0.86]) },
  hybrid: { label: 'Hybrid', nodes: curve([0.92, 0.98, 1, 1, 0.98, 0.95, 0.9, 0.82, 0.72]) },
};

export const DEFAULT_VEHICLE: VehicleParams = {
  powerKw: 880,
  torqueNm: 1280,
  torqueCurve: CURVE_PRESETS.biturbo.nodes,
  maxRpm: 8500,
  massKg: 1420,
  cd: 0.33,
  frontalAreaM2: 1.98,
  crr: 0.011,
  cl: 0.35,
  gears: [3.2, 2.2, 1.65, 1.31, 1.07, 0.89, 0.74],
  finalDrive: 3.4,
  tire: { widthMm: 345, aspectPct: 30, rimIn: 20 },
  drivetrain: 'awd',
  mu: 1.25,
  shiftTimeS: 0.05,
  wing: 0,
};

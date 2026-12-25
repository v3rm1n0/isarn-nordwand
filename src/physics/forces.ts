import {
  CG_HEIGHT, DRIVETRAIN_EFFICIENCY, FRONT_AERO_SHARE, FRONT_WEIGHT_SHARE, G,
  IDLE_RPM, J_ENGINE, J_WHEEL, LAUNCH_RPM_SHARE, RHO, WHEELBASE, WING_DCD, WING_DCL,
} from './constants';
import { engineTorque } from './engine';
import type { TireSize, VehicleParams } from './types';

/** Unloaded radius in m from the size printed on the sidewall, e.g. 345/30 R20 */
export const tireRadius = (t: TireSize) => (t.rimIn * 25.4) / 2000 + (t.widthMm * t.aspectPct) / 100000;

export const effectiveCd = (p: VehicleParams) => p.cd + WING_DCD * p.wing;
export const effectiveCl = (p: VehicleParams) => p.cl + WING_DCL * p.wing;

export const dragForce = (p: VehicleParams, v: number) => 0.5 * RHO * effectiveCd(p) * p.frontalAreaM2 * v * v;
export const downforce = (p: VehicleParams, v: number) => 0.5 * RHO * effectiveCl(p) * p.frontalAreaM2 * v * v;

/** Speed-dependent coefficient after Gillespie: f = f0 (1 + v / 160.9 km/h) */
export const rollingCoefficient = (p: VehicleParams, v: number) => p.crr * (1 + (v * 3.6) / 160.9);
export const rollingForce = (p: VehicleParams, v: number) =>
  rollingCoefficient(p, v) * (p.massKg * G + downforce(p, v));

export const resistance = (p: VehicleParams, v: number) => dragForce(p, v) + rollingForce(p, v);

export const totalRatio = (p: VehicleParams, gear: number) => p.gears[gear - 1] * p.finalDrive;

export const rpmAtSpeed = (p: VehicleParams, v: number, gear: number) =>
  ((v / tireRadius(p.tire)) * totalRatio(p, gear) * 30) / Math.PI;

export const speedAtRpm = (p: VehicleParams, rpm: number, gear: number) =>
  ((rpm * Math.PI) / 30 / totalRatio(p, gear)) * tireRadius(p.tire);

/** Engine speed including clutch slip while pulling away in first gear */
export function engineRpm(p: VehicleParams, v: number, gear: number): number {
  const wheelRpm = rpmAtSpeed(p, v, gear);
  return Math.max(wheelRpm, gear === 1 ? p.maxRpm * LAUNCH_RPM_SHARE : IDLE_RPM);
}

/** Tractive force at the wheel in N before the grip limit; zero beyond the redline */
export function wheelForce(p: VehicleParams, v: number, gear: number): number {
  if (rpmAtSpeed(p, v, gear) > p.maxRpm * 1.0001) return 0;
  const torque = engineTorque(p, engineRpm(p, v, gear));
  return (torque * totalRatio(p, gear) * DRIVETRAIN_EFFICIENCY[p.drivetrain]) / tireRadius(p.tire);
}

/**
 * Grip limit of the driven axle(s) in N.
 * Load transfer depends on the acceleration, which depends on the force itself. With
 * m*a = F - R that coupling is linear, so it is solved in closed form.
 */
export function gripLimit(p: VehicleParams, v: number): number {
  const weight = p.massKg * G;
  const aero = downforce(p, v);
  if (p.drivetrain === 'awd') return p.mu * (weight + aero);

  const k = (p.mu * CG_HEIGHT) / WHEELBASE;
  const r = resistance(p, v);
  if (p.drivetrain === 'rwd') {
    const load = weight * (1 - FRONT_WEIGHT_SHARE) + aero * (1 - FRONT_AERO_SHARE);
    const transferred = (p.mu * load - k * r) / (1 - k);
    // The rear axle can never carry more than the whole car.
    return Math.max(0, Math.min(transferred, p.mu * (weight + aero)));
  }
  const load = weight * FRONT_WEIGHT_SHARE + aero * FRONT_AERO_SHARE;
  return Math.max(0, (p.mu * load + k * r) / (1 + k));
}

export const tractionForce = (p: VehicleParams, v: number, gear: number) =>
  Math.min(wheelForce(p, v, gear), gripLimit(p, v));

/** Gear with the highest tractive force at a given speed */
export function bestGear(p: VehicleParams, v: number): number {
  let best = 1;
  let force = -1;
  for (let g = 1; g <= p.gears.length; g++) {
    const f = wheelForce(p, v, g);
    if (f > force + 1e-6) {
      best = g;
      force = f;
    }
  }
  return best;
}

/** Translational mass equivalent of car, wheels and engine: m + (4 J_wheel + J_engine * i^2) / r^2 */
export const effectiveMass = (p: VehicleParams, gear: number) =>
  p.massKg + (4 * J_WHEEL + J_ENGINE * totalRatio(p, gear) ** 2) / tireRadius(p.tire) ** 2;

/** Engine power in W needed to hold a constant speed */
export const requiredEnginePower = (p: VehicleParams, v: number) =>
  (resistance(p, v) * v) / DRIVETRAIN_EFFICIENCY[p.drivetrain];

/** Best full-load engine power in W available at a road speed across all gears */
export function availableEnginePower(p: VehicleParams, v: number): number {
  return (wheelForce(p, v, bestGear(p, v)) * v) / DRIVETRAIN_EFFICIENCY[p.drivetrain];
}

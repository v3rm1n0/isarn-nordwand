export type Drivetrain = 'rwd' | 'fwd' | 'awd';

export interface CurveNode {
  /** Fraction of maximum engine speed, 0..1 */
  x: number;
  /** Fraction of rated torque, 0..1 */
  y: number;
}

export interface TireSize {
  widthMm: number;
  aspectPct: number;
  rimIn: number;
}

/** All vehicle inputs. Units are part of the field name where they are not SI. */
export interface VehicleParams {
  powerKw: number;
  torqueNm: number;
  torqueCurve: CurveNode[];
  maxRpm: number;
  massKg: number;
  cd: number;
  frontalAreaM2: number;
  crr: number;
  /** Downforce coefficient (positive pushes the car down) */
  cl: number;
  gears: number[];
  finalDrive: number;
  tire: TireSize;
  drivetrain: Drivetrain;
  /** Peak tyre/road friction coefficient */
  mu: number;
  shiftTimeS: number;
  /** Rear wing deployment 0..1, adds drag and downforce */
  wing: number;
}

export interface RunSample {
  t: number;
  v: number;
  a: number;
  s: number;
  rpm: number;
  gear: number;
}

export type VmaxLimit = 'drag' | 'gearing' | 'traction';

export interface VmaxResult {
  /** Redline in the tallest gear, no resistances (m/s) */
  theoretical: number;
  /** Equilibrium of traction and driving resistances (m/s) */
  real: number;
  gear: number;
  limit: VmaxLimit;
}

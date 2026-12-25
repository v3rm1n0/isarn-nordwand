export const G = 9.81;
/** Dry air at 20 °C, 1013 hPa */
export const RHO = 1.204;
/** Wheelbase and centre-of-gravity height of the modelled car */
export const WHEELBASE = 2.72;
export const CG_HEIGHT = 0.43;
export const FRONT_WEIGHT_SHARE = 0.42;
/** Share of total downforce acting on the front axle */
export const FRONT_AERO_SHARE = 0.4;

/** Additional coefficients at full wing deployment */
export const WING_DCD = 0.05;
export const WING_DCL = 0.45;

/** Moments of inertia in kg m^2: one wheel with tyre and disc; crankshaft with clutch */
export const J_WHEEL = 1.2;
export const J_ENGINE = 0.12;

export const IDLE_RPM = 1000;
/** The clutch holds the engine at this share of max rpm until the gearbox catches up */
export const LAUNCH_RPM_SHARE = 0.45;

export const DRIVETRAIN_EFFICIENCY = { rwd: 0.92, fwd: 0.93, awd: 0.89 } as const;

export const KMH = 3.6;
export const PS_PER_KW = 1.35962;

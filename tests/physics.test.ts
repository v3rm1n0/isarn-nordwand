import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VEHICLE, DRIVETRAIN_EFFICIENCY, G, RHO, availableEnginePower, bestGear, downforce, dragForce,
  effectiveCd, effectiveMass, enginePeaks, enginePower, engineTorque, gripLimit, initialState, interpolateCurve,
  requiredEnginePower, resistance, rollingForce, rpmAtSpeed, simulateRun, speedAtRpm, step, tireRadius,
  topSpeed, tractionForce, wheelForce, type VehicleParams,
} from '../src/physics';

const car = (over: Partial<VehicleParams> = {}): VehicleParams => ({ ...structuredClone(DEFAULT_VEHICLE), ...over });
const flat = [{ x: 0.01, y: 1 }, { x: 1, y: 1 }];

describe('Motor', () => {
  it('trifft jeden Stützpunkt und schwingt nicht über', () => {
    const nodes = DEFAULT_VEHICLE.torqueCurve;
    for (const n of nodes) expect(interpolateCurve(nodes, n.x)).toBeCloseTo(n.y, 10);
    for (let x = 0; x <= 1; x += 0.001) expect(interpolateCurve(nodes, x)).toBeLessThanOrEqual(1 + 1e-9);
  });
  it('erfüllt P = M · ω', () => {
    const p = car();
    expect(enginePower(p, 5000)).toBeCloseTo((engineTorque(p, 5000) * 2 * Math.PI * 5000) / 60, 6);
  });
  it('überschreitet weder Nennleistung noch Nenndrehmoment', () => {
    const p = car();
    for (let n = 100; n <= p.maxRpm; n += 50) {
      expect(enginePower(p, n)).toBeLessThanOrEqual(p.powerKw * 1000 + 1e-6);
      expect(engineTorque(p, n)).toBeLessThanOrEqual(p.torqueNm + 1e-9);
    }
    expect(enginePeaks(p).power.value).toBeCloseTo(880000, 0);
  });
  it('liefert über der Höchstdrehzahl nichts', () => {
    expect(engineTorque(car(), 8600)).toBe(0);
  });
});

describe('Kräfte', () => {
  it('berechnet den Reifenradius aus der Größenangabe', () => {
    expect(tireRadius({ widthMm: 345, aspectPct: 30, rimIn: 20 })).toBeCloseTo(0.3575, 6);
  });
  it('Luftwiderstand entspricht ½ρ·cw·A·v² und wächst quadratisch', () => {
    const p = car();
    expect(dragForce(p, 50)).toBeCloseTo(0.5 * RHO * 0.33 * 1.98 * 2500, 8);
    expect(dragForce(p, 100) / dragForce(p, 50)).toBeCloseTo(4, 10);
  });
  it('Rollwiderstand im Stand ist f·m·g und steigt mit Abtrieb', () => {
    expect(rollingForce(car(), 0)).toBeCloseTo(0.011 * 1420 * G, 8);
    expect(rollingForce(car({ cl: 1 }), 80)).toBeGreaterThan(rollingForce(car({ cl: 0 }), 80));
  });
  it('Heckflügel erhöht Widerstand und Abtrieb', () => {
    expect(effectiveCd(car({ wing: 1 }))).toBeGreaterThan(effectiveCd(car()));
    expect(downforce(car({ wing: 1 }), 80)).toBeGreaterThan(downforce(car(), 80));
  });
  it('Drehzahl und Geschwindigkeit sind zueinander invers', () => {
    const p = car();
    for (let g = 1; g <= 7; g++) expect(speedAtRpm(p, rpmAtSpeed(p, 40, g), g)).toBeCloseTo(40, 10);
  });
  it('Zugkraft entspricht M·i·η/r', () => {
    const p = car();
    const v = speedAtRpm(p, 6000, 3);
    const expected = (engineTorque(p, 6000) * 1.65 * 3.4 * DRIVETRAIN_EFFICIENCY.awd) / 0.3575;
    expect(wheelForce(p, v, 3)).toBeCloseTo(expected, 4);
  });
  it('geschlossene Traktionslösung stimmt mit der Fixpunktiteration überein', () => {
    const p = car({ drivetrain: 'rwd' });
    const v = 20;
    let f = 0;
    for (let i = 0; i < 200; i++) {
      const load = p.massKg * G * 0.58 + downforce(p, v) * 0.6 + ((f - resistance(p, v)) * 0.43) / 2.72;
      f = p.mu * load;
    }
    expect(gripLimit(p, v)).toBeCloseTo(f, 3);
  });
  it('ordnet die Traktion Allrad > Heck > Front', () => {
    const [a, r, f] = (['awd', 'rwd', 'fwd'] as const).map((d) => gripLimit(car({ drivetrain: d }), 10));
    expect(a).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(f);
  });
});

describe('Höchstgeschwindigkeit', () => {
  it('ist ein Kräftegleichgewicht', () => {
    const p = car();
    const r = topSpeed(p);
    expect(r.limit).toBe('drag');
    expect(r.real).toBeLessThan(r.theoretical);
    expect(tractionForce(p, r.real, r.gear) / resistance(p, r.real)).toBeCloseTo(1, 4);
    expect(availableEnginePower(p, r.real) / requiredEnginePower(p, r.real)).toBeCloseTo(1, 4);
  });
  it('erkennt Begrenzung durch die Übersetzung', () => {
    const r = topSpeed(car({ finalDrive: 5.5 }));
    expect(r.limit).toBe('gearing');
    expect(r.real).toBeCloseTo(r.theoretical, 8);
  });
  it('stimmt ohne Rollwiderstand mit der kubischen Formel überein', () => {
    const p = car({ crr: 0, torqueCurve: flat, torqueNm: 5000, finalDrive: 3 });
    const analytic = Math.cbrt((2 * 880000 * 0.89) / (RHO * 0.33 * 1.98));
    expect(topSpeed(p).real).toBeCloseTo(analytic, 2);
  });
  it('sinkt mit höherem cw-Wert', () => {
    expect(topSpeed(car({ cd: 0.42 })).real).toBeLessThan(topSpeed(car()).real);
  });
});

describe('Beschleunigung', () => {
  it('stimmt bei konstanter Kraft mit v = a·t überein', () => {
    // No resistances and permanent wheelspin: traction force is exactly mu*m*g.
    const p = car({ crr: 0, cd: 0, cl: 0, mu: 0.5, torqueCurve: flat, torqueNm: 9000, powerKw: 9000, gears: [3], finalDrive: 3 });
    const a = (0.5 * p.massKg * G) / effectiveMass(p, 1);
    expect(simulateRun(p, [100]).times[100]).toBeCloseTo(100 / 3.6 / a, 3);
  });
  it('ist unabhängig von der Schrittweite', () => {
    const a = simulateRun(car(), [300], { dt: 0.005 }).times[300]!;
    const b = simulateRun(car(), [300], { dt: 0.001 }).times[300]!;
    expect(Math.abs(a - b)).toBeLessThan(0.05);
  });
  it('liefert plausible, aufsteigende Zeiten', () => {
    const { times } = simulateRun(car());
    expect(times[100]!).toBeGreaterThan(2);
    expect(times[100]!).toBeLessThan(3.5);
    expect(times[200]!).toBeGreaterThan(times[100]!);
    expect(times[300]!).toBeGreaterThan(times[200]!);
  });
  it('läuft gegen die stationär berechnete Höchstgeschwindigkeit', () => {
    const p = car();
    const last = simulateRun(p, [], { maxTime: 300 }).samples.at(-1)!;
    expect(last.v / topSpeed(p).real).toBeGreaterThan(0.98);
    expect(last.v / topSpeed(p).real).toBeLessThan(1.001);
  });
  it('meldet unerreichbare Geschwindigkeiten als null', () => {
    expect(simulateRun(car({ powerKw: 100, torqueNm: 200 })).times[300]).toBeNull();
  });
  it('mehr Masse und Frontantrieb kosten Zeit', () => {
    const base = simulateRun(car()).times[100]!;
    expect(simulateRun(car({ massKg: 2000 })).times[200]!).toBeGreaterThan(simulateRun(car()).times[200]!);
    expect(simulateRun(car({ drivetrain: 'fwd' })).times[100]!).toBeGreaterThan(base);
  });
  it('schaltet durch alle Gänge ohne die Höchstdrehzahl zu überschreiten', () => {
    const { samples } = simulateRun(car());
    expect(Math.max(...samples.map((s) => s.gear))).toBe(bestGear(car(), topSpeed(car()).real));
    expect(Math.max(...samples.map((s) => s.rpm))).toBeLessThanOrEqual(8500);
  });
  it('bremst bis zum Stillstand und bleibt stehen', () => {
    const p = car();
    const st = { ...initialState(), v: 100 / 3.6, gear: 3 };
    for (let i = 0; i < 2000; i++) step(p, st, { throttle: 0, brake: 1 }, 0.005);
    expect(st.v).toBe(0);
    expect(st.gear).toBe(1);
    expect(st.s).toBeGreaterThan(25);
    expect(st.s).toBeLessThan(36);
  });
});

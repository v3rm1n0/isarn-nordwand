import { describe, expect, it } from 'vitest';
import { DEFAULT_VEHICLE, simulateRun, topSpeed } from '../src/physics';
import { DEFAULT_CONFIG, RANGES, sanitizeConfig } from '../src/state/config';
import { parseExport, parseGarage, serializeExport } from '../src/state/storage';

describe('Konfiguration', () => {
  it('lässt gültige Werte unverändert', () => {
    expect(sanitizeConfig(structuredClone(DEFAULT_CONFIG))).toEqual(DEFAULT_CONFIG);
  });
  it('ersetzt Unsinn durch Standardwerte', () => {
    for (const bad of [null, 42, 'x', [], { look: 1, vehicle: [] }]) expect(sanitizeConfig(bad)).toEqual(DEFAULT_CONFIG);
  });
  it('begrenzt Werte und verwirft NaN', () => {
    const c = sanitizeConfig({ vehicle: { powerKw: 1e9, massKg: -5, cd: NaN, gears: [99, 'a'], drivetrain: '6x6' }, look: { color: 'red' } });
    expect(c.vehicle.powerKw).toBe(RANGES.powerKw[1]);
    expect(c.vehicle.massKg).toBe(RANGES.massKg[0]);
    expect(c.vehicle.cd).toBe(DEFAULT_VEHICLE.cd);
    expect(c.vehicle.gears).toEqual([RANGES.gear[1], DEFAULT_VEHICLE.gears[1]]);
    expect(c.vehicle.drivetrain).toBe('awd');
    expect(c.look.color).toBe(DEFAULT_CONFIG.look.color);
  });
  it('übersteht Export und Import', () => {
    const mine = { ...DEFAULT_CONFIG, look: { ...DEFAULT_CONFIG.look, color: '#123456' } };
    expect(parseExport(serializeExport('Test', mine))).toEqual({ name: 'Test', config: mine });
  });
  it('lehnt fremde Dateien ab', () => {
    expect(() => parseExport('{')).toThrow(/JSON/);
    expect(() => parseExport('{"a":1}')).toThrow(/Nordwand/);
    expect(() => parseExport('null')).toThrow(/Nordwand/);
  });
  it('überspringt defekte Einträge der Garage', () => {
    expect(parseGarage([{ id: 'a', name: 'ok', config: {} }, null, { id: 1 }])).toHaveLength(1);
    expect(parseGarage({})).toEqual([]);
  });
});

describe('Grenzen des Eingabebereichs', () => {
  it('liefert an jeder Bereichsgrenze endliche Ergebnisse', () => {
    const keys = ['powerKw', 'torqueNm', 'maxRpm', 'massKg', 'cd', 'frontalAreaM2', 'crr', 'cl', 'finalDrive', 'mu', 'shiftTimeS', 'wing'] as const;
    for (const drivetrain of ['awd', 'rwd', 'fwd'] as const) {
      for (const k of keys) {
        for (const v of RANGES[k]) {
          const p = { ...DEFAULT_VEHICLE, drivetrain, [k]: v };
          const r = topSpeed(p);
          expect(Number.isFinite(r.real) && r.real >= 0 && r.real <= r.theoretical).toBe(true);
          const last = simulateRun(p, [100], { dt: 0.02, maxTime: 40 }).samples.at(-1)!;
          expect(Number.isFinite(last.v) && last.v <= r.theoretical * 1.02).toBe(true);
        }
      }
    }
  });
});

import { CURVE_PRESETS, effectiveCd, effectiveCl, tireRadius, type Drivetrain, type VehicleParams } from '../physics';
import { RANGES } from '../state/config';
import { store } from '../state/store';
import { section, segmented, slider, type Control } from './controls';
import { fmt, h } from './dom';

export function buildEngineeringPanel(): HTMLElement {
  type NumKey = { [K in keyof VehicleParams]: VehicleParams[K] extends number ? K : never }[keyof VehicleParams];
  const bound: [NumKey, Control<number>][] = [];
  const param = (key: NumKey & keyof typeof RANGES, label: string, unit: string, step: number, digits = 0, extra: { scale?: number; hint?: string } = {}) => {
    const c = slider({ label, unit, range: RANGES[key], step, digits, ...extra, onInput: (v) => store.vehicle({ [key]: v }) });
    bound.push([key, c]);
    return c.el;
  };

  const drivetrain = segmented<Drivetrain>('Antriebsart', [['awd', 'Allrad'], ['rwd', 'Heck'], ['fwd', 'Front']], (v) => store.vehicle({ drivetrain: v }));
  const presets = h('div', { class: 'preset-row' }, h('span', {}, 'Kurvenform'), ...Object.values(CURVE_PRESETS).map((p) =>
    h('button', { type: 'button', class: 'chip', onclick: () => store.vehicle({ torqueCurve: structuredClone(p.nodes) }) }, p.label)));

  const gearList = h('div', { class: 'gears' });
  let gearControls: Control<number>[] = [];
  const buildGears = (count: number) => {
    gearControls = Array.from({ length: count }, (_, i) => slider({
      label: `${i + 1}. Gang`, unit: '', range: RANGES.gear, step: 0.01, digits: 2,
      onInput: (v) => store.vehicle({ gears: store.get().vehicle.gears.map((g, k) => (k === i ? v : g)) }),
    }));
    gearList.replaceChildren(...gearControls.map((c) => c.el));
  };
  const remove = h('button', { type: 'button', class: 'chip', onclick: () => store.vehicle({ gears: store.get().vehicle.gears.slice(0, -1) }) }, 'Gang entfernen');
  const add = h('button', { type: 'button', class: 'chip', onclick: () => {
    const g = store.get().vehicle.gears;
    store.vehicle({ gears: [...g, Math.max(RANGES.gear[0], +(g[g.length - 1] * 0.84).toFixed(2))] });
  } }, 'Gang hinzufügen');

  const tireControl = (key: 'widthMm' | 'aspectPct' | 'rimIn', label: string, unit: string, range: readonly [number, number], step: number) =>
    slider({ label, unit, range, step, onInput: (v) => store.vehicle({ tire: { ...store.get().vehicle.tire, [key]: v } }) });
  const width = tireControl('widthMm', 'Reifenbreite', 'mm', RANGES.tireWidth, 5);
  const aspect = tireControl('aspectPct', 'Querschnitt', '%', RANGES.tireAspect, 5);
  const rim = tireControl('rimIn', 'Felgengröße', 'Zoll', RANGES.tireRim, 1);
  const tireNote = h('p', { class: 'hint' });
  const aeroNote = h('p', { class: 'hint' });

  const el = h('div', { class: 'panel-body' },
    section('Motor', param('powerKw', 'Leistung', 'kW', 5), param('torqueNm', 'Drehmoment', 'Nm', 10), param('maxRpm', 'Höchstdrehzahl', '1/min', 100), presets,
      h('p', { class: 'hint' }, 'Im Drehmomentdiagramm lässt sich jeder Punkt der Kurve ziehen.')),
    section('Antriebsstrang', drivetrain.el, param('finalDrive', 'Achsübersetzung', '', 0.01, 2), param('shiftTimeS', 'Schaltzeit', 'ms', 5, 0, { scale: 1000 }), gearList, h('div', { class: 'preset-row' }, remove, add)),
    section('Karosserie', param('massKg', 'Fahrzeuggewicht', 'kg', 5), param('cd', 'Luftwiderstandsbeiwert', '', 0.005, 3), param('frontalAreaM2', 'Stirnfläche', 'm²', 0.01, 2),
      param('cl', 'Abtriebsbeiwert', '', 0.01, 2), param('wing', 'Heckflügel', '%', 1, 0, { scale: 100 }), aeroNote),
    section('Reifen', width.el, aspect.el, rim.el, tireNote, param('crr', 'Rollwiderstandsbeiwert', '', 0.0005, 4), param('mu', 'Haftbeiwert', '', 0.01, 2)));

  store.subscribe(({ vehicle: v }) => {
    for (const [k, c] of bound) c.set(v[k]);
    drivetrain.set(v.drivetrain);
    if (gearControls.length !== v.gears.length) buildGears(v.gears.length);
    v.gears.forEach((g, i) => gearControls[i].set(g));
    remove.disabled = v.gears.length <= 1;
    add.disabled = v.gears.length >= 10;
    width.set(v.tire.widthMm);
    aspect.set(v.tire.aspectPct);
    rim.set(v.tire.rimIn);
    tireNote.textContent = `${v.tire.widthMm}/${v.tire.aspectPct} ZR ${v.tire.rimIn} ergibt einen Radius von ${fmt(tireRadius(v.tire) * 1000)} mm`;
    aeroNote.textContent = `Mit Heckflügel wirksam: cw ${fmt(effectiveCd(v), 3)}, Abtriebsbeiwert ${fmt(effectiveCl(v), 2)}`;
  });

  return el;
}

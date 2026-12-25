import { RANGES, type Config, type Finish, type LightMode, type RimDesign } from '../state/config';
import { store } from '../state/store';
import { section, segmented, slider, swatches, toggle } from './controls';
import { h, svg } from './dom';

const PAINTS: [string, string][] = [
  ['#0c5463', 'Karsee'], ['#e4e6e3', 'Firn'], ['#8c9499', 'Kalkgrau'], ['#14181b', 'Schiefer'],
  ['#d39a16', 'Flechte'], ['#8f1d1b', 'Eisenrot'], ['#27418c', 'Enzian'], ['#4b5a3c', 'Latsche'],
];
const RIMS: [string, string][] = [['#b9bec1', 'Silber'], ['#23282b', 'Anthrazit'], ['#a58352', 'Bronze'], ['#e8eae8', 'Weiß']];
const CALIPERS: [string, string][] = [['#d99a1c', 'Ocker'], ['#a3221c', 'Rot'], ['#1d2225', 'Schwarz'], ['#2d6fa8', 'Blau']];

function rimIcon(design: RimDesign): SVGElement {
  const g = svg('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' });
  g.append(svg('circle', { cx: 24, cy: 24, r: 21 }), svg('circle', { cx: 24, cy: 24, r: 3.5 }));
  const at = (a: number, r: number) => `${(24 + Math.cos(a) * r).toFixed(2)} ${(24 + Math.sin(a) * r).toFixed(2)}`;
  const count = { gabel: 7, turbine: 16, monoblock: 5, aero: 9 }[design];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 - Math.PI / 2;
    if (design === 'gabel') g.append(svg('path', { d: `M${at(a - 0.21, 20)}L${at(a, 9)}L${at(a + 0.21, 20)}M${at(a, 9)}L${at(a, 5)}` }));
    if (design === 'turbine') g.append(svg('path', { d: `M${at(a, 6)}Q${at(a + 0.12, 13)} ${at(a + 0.42, 20)}`, 'stroke-width': 1.6 }));
    if (design === 'monoblock') g.append(svg('path', { d: `M${at(a - 0.32, 6)}L${at(a - 0.12, 20)}M${at(a + 0.32, 6)}L${at(a + 0.12, 20)}` }));
    if (design === 'aero') g.append(svg('path', { d: `M${at(a, 7)}L${at(a + 0.12, 20)}`, 'stroke-width': 1.3 }));
  }
  return svg('svg', { viewBox: '0 0 48 48', 'aria-hidden': 'true' }, g);
}

export function buildDesignPanel(): HTMLElement {
  const color = swatches('Lackfarbe', PAINTS, (c) => store.look({ color: c }));
  const finish = segmented<Finish>('Oberfläche', [['gloss', 'Glanz'], ['metallic', 'Metallic'], ['matte', 'Matt'], ['carbon', 'Carbon']], (f) => store.look({ finish: f }));
  const roof = toggle('Dach in Sichtcarbon', (v) => store.look({ carbonRoof: v }));
  const hood = toggle('Fronthaube in Sichtcarbon', (v) => store.look({ carbonHood: v }));

  const designs: [RimDesign, string][] = [['gabel', 'Gabel'], ['turbine', 'Turbine'], ['monoblock', 'Monoblock'], ['aero', 'Aero']];
  const rimInputs = new Map<RimDesign, HTMLInputElement>();
  const rims = h('fieldset', { class: 'rims' }, h('legend', {}, 'Felgendesign'), h('div', { class: 'rim-row' }, ...designs.map(([v, name]) => {
    const input = h('input', { type: 'radio', name: 'rim', value: v, onchange: () => store.look({ rim: v }) });
    rimInputs.set(v, input);
    return h('label', {}, input, rimIcon(v), h('span', {}, name));
  })));
  const rimColor = swatches('Felgenfarbe', RIMS, (c) => store.look({ rimColor: c }));
  const caliper = swatches('Bremssättel', CALIPERS, (c) => store.look({ caliperColor: c }));

  const ride = slider({ label: 'Fahrzeughöhe', unit: 'mm', range: RANGES.rideMm, step: 1, hint: 'Abweichung von der Konstruktionslage', onInput: (v) => store.look({ rideMm: v }) });
  const wing = slider({ label: 'Heckflügel', unit: '%', range: RANGES.wing, step: 1, scale: 100, hint: 'Ausgefahren steigen Abtrieb und Luftwiderstand', onInput: (v) => store.vehicle({ wing: v }) });
  const lights = segmented<LightMode>('Beleuchtung', [['off', 'Aus'], ['drl', 'Tagfahrlicht'], ['low', 'Abblendlicht']], (v) => store.look({ lights: v }));

  store.subscribe(({ look, vehicle }: Config) => {
    color.set(look.color);
    finish.set(look.finish);
    roof.set(look.carbonRoof);
    hood.set(look.carbonHood);
    rimInputs.get(look.rim)!.checked = true;
    rimColor.set(look.rimColor);
    caliper.set(look.caliperColor);
    ride.set(look.rideMm);
    wing.set(vehicle.wing);
    lights.set(look.lights);
  });

  return h('div', { class: 'panel-body' },
    section('Lack', color.el, finish.el, roof.el, hood.el),
    section('Räder', rims, rimColor.el, caliper.el),
    section('Fahrwerk und Aerodynamik', ride.el, wing.el),
    section('Licht', lights.el));
}

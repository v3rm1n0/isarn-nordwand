import { KMH, PS_PER_KW, bestGear, requiredEnginePower, resistance, speedAtRpm, totalRatio, tractionForce, wheelForce, availableEnginePower, type VehicleParams } from '../physics';
import { store } from '../state/store';
import { LineChart, niceStep } from './chart';
import { fmt, h, seconds, svg } from './dom';
import { computeResults, curves, speedAxis, type Results } from './results';

const A = 'var(--series-a)';
const B = 'var(--series-b)';
const roof = (max: number) => {
  const s = niceStep(max, 5);
  return Math.ceil((max * 1.04) / s) * s;
};
const maxY = (...sets: [number, number][][]) => Math.max(...sets.flat().map((p) => p[1]));

const LIMIT_TEXT = {
  drag: 'Fahrwiderstände und Zugkraft im Gleichgewicht',
  gearing: 'durch Drehzahl und Übersetzung begrenzt',
  traction: 'durch die Haftung der Antriebsräder begrenzt',
} as const;

/** Drag handles on the torque curve; also operable with the arrow keys */
function attachTorqueHandles(chart: LineChart): void {
  let active = -1;
  const setNode = (i: number, y: number) => {
    const curve = store.get().vehicle.torqueCurve.map((n, k) => (k === i ? { ...n, y: Math.min(1, Math.max(0.05, y)) } : n));
    store.vehicle({ torqueCurve: curve });
  };
  const handles = store.get().vehicle.torqueCurve.map((_, i) => {
    const c = svg('circle', { r: 7, class: 'handle', tabindex: 0, role: 'slider', 'aria-valuemin': 5, 'aria-valuemax': 100 });
    c.addEventListener('pointerdown', (e) => {
      active = i;
      c.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    c.addEventListener('pointermove', (e) => {
      if (active === i) setNode(i, chart.toY(e.clientY) / store.get().vehicle.torqueNm);
    });
    const end = () => (active = -1);
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('keydown', (e) => {
      const d = { ArrowUp: 0.02, ArrowDown: -0.02 }[e.key];
      if (d === undefined) return;
      e.preventDefault();
      setNode(i, store.get().vehicle.torqueCurve[i].y + d);
    });
    return c;
  });
  chart.overlay.append(...handles);
  chart.onLayout = () => {
    const { torqueCurve, maxRpm, torqueNm } = store.get().vehicle;
    torqueCurve.forEach((n, i) => {
      handles[i].setAttribute('cx', chart.px(n.x * maxRpm).toFixed(1));
      handles[i].setAttribute('cy', chart.py(n.y * torqueNm).toFixed(1));
      handles[i].setAttribute('aria-valuenow', String(Math.round(n.y * 100)));
      handles[i].setAttribute('aria-label', `Drehmoment bei ${fmt(n.x * maxRpm)} 1/min in Prozent`);
    });
  };
}

function gearTable(p: VehicleParams, r: Results): HTMLElement {
  const top = r.vmax.theoretical;
  return h('table', { class: 'data' },
    h('caption', {}, 'Geschwindigkeit und Zugkraft pro Gang'),
    h('thead', {}, h('tr', {}, ...['Gang', 'Gesamtübersetzung', 'bis', '', 'Zugkraft am Rad'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, ...p.gears.map((_, i) => {
      const g = i + 1;
      const v = speedAtRpm(p, p.maxRpm, g);
      let peak = 0;
      for (let k = 0; k <= 80; k++) peak = Math.max(peak, wheelForce(p, (v * k) / 80, g));
      return h('tr', {}, h('th', { scope: 'row' }, String(g)), h('td', {}, fmt(totalRatio(p, g), 2)), h('td', {}, `${fmt(v * KMH)} km/h`),
        h('td', { class: 'bar-cell' }, h('i', { style: `width:${(v / top) * 100}%` })), h('td', {}, `${fmt(peak / 1000, 1)} kN`));
    })));
}

function powerTable(p: VehicleParams): HTMLElement {
  return h('table', { class: 'data' },
    h('caption', {}, 'Leistungsbedarf bei konstanter Fahrt'),
    h('thead', {}, h('tr', {}, ...['Tempo', 'Bedarf', 'verfügbar', 'Überschuss am Rad'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, ...[50, 100, 150, 200, 250, 300, 350, 400].map((k) => {
      const v = k / KMH;
      const need = requiredEnginePower(p, v) / 1000;
      const have = availableEnginePower(p, v) / 1000;
      const spare = (tractionForce(p, v, bestGear(p, v)) - resistance(p, v)) / 1000;
      return h('tr', {}, h('th', { scope: 'row' }, `${k} km/h`), h('td', {}, `${fmt(need, need < 10 ? 1 : 0)} kW`), h('td', {}, have > 0 ? `${fmt(have)} kW` : '–'),
        h('td', {}, have > 0 ? `${fmt(spare, 1)} kN` : '–'));
    })));
}

export function buildAnalysis(): { el: HTMLElement; setActive: (on: boolean) => void } {
  const facts = h('dl', { class: 'facts' });
  const speed = new LineChart({ title: 'Geschwindigkeit über Zeit', xName: 'Zeit', xUnit: 's', yUnit: 'km/h', xDigits: 1 });
  const torque = new LineChart({ title: 'Drehmoment über Drehzahl', xName: 'Drehzahl', xUnit: '1/min', yUnit: 'Nm' });
  const power = new LineChart({ title: 'Leistung über Drehzahl', xName: 'Drehzahl', xUnit: '1/min', yUnit: 'kW' });
  const traction = new LineChart({ title: 'Zugkraft pro Gang', xName: 'Tempo', xUnit: 'km/h', yUnit: 'kN', yDigits: 1, legend: false, height: 300 });
  const drag = new LineChart({ title: 'Luft- und Rollwiderstand', xName: 'Tempo', xUnit: 'km/h', yUnit: 'kN', yDigits: 2 });
  const balance = new LineChart({ title: 'Verfügbare und benötigte Leistung', xName: 'Tempo', xUnit: 'km/h', yUnit: 'kW' });
  const gears = h('div', { class: 'wide' });
  const demand = h('div');
  attachTorqueHandles(torque);

  let active = false;
  let stale = true;
  const render = () => {
    stale = false;
    const p = store.get().vehicle;
    const r = computeResults(p);
    const c = curves(r);
    const vEnd = speedAxis(r);

    const fact = (label: string, value: string, note = '') => h('div', {}, h('dt', {}, label), h('dd', {}, value, note && h('small', {}, note)));
    facts.replaceChildren(
      fact('Höchstgeschwindigkeit', `${fmt(r.vmax.real * KMH)} km/h`, `im ${r.vmax.gear}. Gang, ${LIMIT_TEXT[r.vmax.limit]}`),
      fact('Theoretisch', `${fmt(r.vmax.theoretical * KMH)} km/h`, 'Höchstdrehzahl im längsten Gang, ohne Widerstände'),
      fact('0–100 km/h', seconds(r.run.times[100])), fact('0–200 km/h', seconds(r.run.times[200])), fact('0–300 km/h', seconds(r.run.times[300])),
      fact('Spitzenleistung', `${fmt(r.peaks.power.value / 1000)} kW`, `${fmt((r.peaks.power.value / 1000) * PS_PER_KW)} PS bei ${fmt(r.peaks.power.rpm)} 1/min`));

    const tEnd = Math.max(5, c.speedTime[c.speedTime.length - 1][0]);
    speed.update({ series: [{ name: 'Tempo', color: A, points: c.speedTime }], xMax: tEnd, yMax: roof(maxY(c.speedTime)) });
    torque.update({ series: [{ name: 'Drehmoment', color: A, points: c.torque }], xMax: p.maxRpm, yMax: roof(p.torqueNm) });
    power.update({ series: [{ name: 'Leistung', color: A, points: c.power }], xMax: p.maxRpm, yMax: roof(maxY(c.power)),
      marker: { x: r.peaks.power.rpm, y: r.peaks.power.value / 1000, label: `${fmt(r.peaks.power.value / 1000)} kW` } });
    const n = c.gears.length;
    traction.update({
      series: [
        ...c.gears.map((points, i) => ({ name: `${i + 1}. Gang`, color: `color-mix(in oklab, var(--ramp-from), var(--ramp-to) ${n > 1 ? (i / (n - 1)) * 100 : 0}%)`, points, tag: String(i + 1) })),
        { name: 'Haftgrenze', color: 'var(--muted)', points: c.grip, width: 1.5, tag: 'Haftgrenze', tagAt: 'end' as const },
        { name: 'Fahrwiderstand', color: B, points: c.resistance, tag: 'Fahrwiderstand', tagAt: 'end' as const },
      ],
      xMax: vEnd, yMax: roof(maxY(...c.gears, c.grip.slice(0, 20))),
    });
    drag.update({ series: [{ name: 'Luftwiderstand', color: A, points: c.drag }, { name: 'Rollwiderstand', color: B, points: c.rolling }], xMax: vEnd, yMax: roof(maxY(c.drag, c.rolling)) });
    const avail = maxY(c.available);
    balance.update({
      series: [{ name: 'Verfügbar', color: A, points: c.available }, { name: 'Benötigt', color: B, points: c.required }],
      xMax: vEnd, yMax: roof(Math.max(avail, requiredEnginePower(p, r.vmax.real) / 1000) * 1.12),
      marker: { x: r.vmax.real * KMH, y: requiredEnginePower(p, r.vmax.real) / 1000, label: `${fmt(r.vmax.real * KMH)} km/h` },
    });
    gears.replaceChildren(gearTable(p, r));
    demand.replaceChildren(powerTable(p));
  };

  store.subscribe(() => {
    stale = true;
    if (active) render();
  });

  return {
    el: h('div', { class: 'analysis' }, facts, h('div', { class: 'charts' }, speed.el, balance.el, torque.el, power.el, h('div', { class: 'wide' }, traction.el), drag.el, demand, gears)),
    setActive(on) {
      active = on;
      if (on && stale) render();
    },
  };
}

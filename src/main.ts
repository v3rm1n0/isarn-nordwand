import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { KMH, PS_PER_KW } from './physics';
import { store } from './state/store';
import type { Stage, ViewName } from './three/stage';
import { buildAnalysis } from './ui/analysis';
import { buildDesignPanel } from './ui/designPanel';
import { fmt, h, seconds } from './ui/dom';
import { DrivePanel } from './ui/drivePanel';
import { buildEngineeringPanel } from './ui/engineeringPanel';
import { buildGarage } from './ui/garage';
import { computeResults } from './ui/results';

type Mode = 'design' | 'engineering' | 'drive';
const MODES: [Mode, string][] = [['design', 'Gestalten'], ['engineering', 'Auslegen'], ['drive', 'Fahren']];
const VIEWS: [ViewName, string][] = [['front', 'Front'], ['side', 'Seite'], ['rear', 'Heck'], ['wheel', 'Rad'], ['top', 'Oben']];

const root = document.documentElement;
const app = document.querySelector<HTMLElement>('#app')!;
const canvas = h('canvas', { class: 'stage', 'aria-label': '3D-Modell des Isarn Nordwand. Ziehen dreht die Ansicht, Mausrad oder zwei Finger zoomen.' });
/** Empty area the car is framed in; laid out by CSS, measured by the camera */
const frame = h('div', { class: 'frame', 'aria-hidden': 'true' });

const garage = buildGarage();
const analysis = buildAnalysis();
const drive = new DrivePanel();
const designPanel = buildDesignPanel();
const engineeringPanel = buildEngineeringPanel();

let stage: Stage | null = null;
let mode: Mode = 'design';

const tabs = MODES.map(([m, label]) => h('button', { type: 'button', 'data-mode': m, onclick: () => setMode(m) }, label));
const ambience = h('button', { type: 'button', class: 'quiet', 'aria-pressed': 'false', onclick: () => setNight(root.dataset.theme !== 'night') }, 'Nacht');
const views = h('div', { class: 'views', role: 'group', 'aria-label': 'Kameraansicht' }, ...VIEWS.map(([v, label]) => h('button', { type: 'button', onclick: () => stage?.flyTo(v) }, label)));
const subTabs = h('div', { class: 'subtabs', role: 'group', 'aria-label': 'Auslegung' }, ...([['results', 'Ergebnisse'], ['params', 'Parameter']] as const).map(([v, label]) =>
  h('button', { type: 'button', 'data-sub': v, onclick: () => setSub(v) }, label)));
const summary = h('dl', { class: 'summary' });

app.append(canvas,
  h('header', { class: 'bar' },
    h('p', { class: 'wordmark' }, h('b', {}, 'Isarn'), ' Nordwand'),
    h('nav', { 'aria-label': 'Bereiche' }, ...tabs),
    h('div', { class: 'bar-actions' }, ambience, h('button', { type: 'button', class: 'quiet', onclick: () => garage.open() }, 'Garage'))),
  h('main', { class: 'layout' }, frame,
    h('div', { class: 'stage-foot' }, summary, views),
    subTabs,
    h('section', { class: 'results', 'aria-label': 'Berechnung' }, analysis.el),
    h('aside', { class: 'panel', 'aria-label': 'Einstellungen' }, designPanel, engineeringPanel),
    h('section', { class: 'cockpit', 'aria-label': 'Fahren' }, drive.el)),
  garage.el);

function syncFrame(instant = false): void {
  const r = frame.getBoundingClientRect();
  if (r.width > 0) stage?.setFrame({ x: r.left, y: r.top, w: r.width, h: r.height }, instant);
}

/** Phones show either results or parameters below the car; wide screens ignore this. */
function setSub(v: 'results' | 'params'): void {
  app.dataset.sub = v;
  for (const b of subTabs.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.sub === v));
}

function setMode(next: Mode): void {
  mode = next;
  app.dataset.mode = next;
  tabs.forEach((t) => (t.dataset.mode === next ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current')));
  designPanel.hidden = next !== 'design';
  engineeringPanel.hidden = next !== 'engineering';
  analysis.setActive(next === 'engineering');
  drive.setActive(next === 'drive');
  stage?.setDriving(next === 'drive');
  stage?.flyTo(next === 'drive' ? 'drive' : next === 'engineering' ? 'side' : 'front');
  if (next !== 'drive') stage?.setMotion(0, 0, 0);
  scrollTo(0, 0);
  syncFrame();
}

function setNight(on: boolean): void {
  root.dataset.theme = on ? 'night' : 'day';
  ambience.setAttribute('aria-pressed', String(on));
  ambience.textContent = on ? 'Tag' : 'Nacht';
  stage?.setAmbience(on ? 'night' : 'day');
  drive.tacho.refreshTheme();
}

store.subscribe((c) => {
  stage?.apply(c);
  const r = computeResults(c.vehicle);
  const item = (label: string, value: string) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
  summary.replaceChildren(
    item('Leistung', `${fmt((r.peaks.power.value / 1000) * PS_PER_KW)} PS`), item('0–100 km/h', seconds(r.run.times[100], 1)),
    item('0–300 km/h', seconds(r.run.times[300], 1)), item('Höchstgeschwindigkeit', `${fmt(r.vmax.real * KMH)} km/h`));
});

function loop(): void {
  let last = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (mode === 'drive') {
      const m = drive.tick(dt);
      stage?.setMotion(m.speed, m.brake, m.accel);
    }
    stage?.frame(dt);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function boot(): Promise<void> {
  setSub('results');
  setMode('design');
  setNight(false);
  const cover = document.querySelector('#boot');
  try {
    await Promise.all([document.fonts.load('700 40px "Archivo Variable"'), document.fonts.load('500 30px "Archivo Variable"')]);
    // Loaded separately so the interface paints before the heavy 3D code arrives.
    const { Stage } = await import('./three/stage');
    stage = new Stage(canvas);
    stage.resize();
    stage.apply(store.get());
    stage.setAmbience(root.dataset.theme === 'night' ? 'night' : 'day');
    syncFrame(true);
    new ResizeObserver(() => syncFrame()).observe(frame);
    addEventListener('resize', () => {
      stage?.resize();
      syncFrame(true);
    });
    if (import.meta.env.DEV) Object.assign(window, { stage, store, drive });
  } catch (e) {
    console.error(e);
    app.classList.add('no-stage');
    frame.after(h('p', { class: 'stage-error', role: 'alert' },
      'Das 3D-Modell braucht WebGL 2, und dieser Browser stellt es nicht bereit. Aktiviere die Hardwarebeschleunigung oder öffne die Seite in einem anderen Browser. Berechnung und Diagramme funktionieren trotzdem.'));
  }
  cover?.classList.add('is-done');
  setTimeout(() => cover?.remove(), 700);
  loop();
}

void boot();

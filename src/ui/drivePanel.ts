import { IDLE_RPM, KMH, engineRpm, initialState, step, topSpeed, type DriveState } from '../physics';
import { store } from '../state/store';
import { LineChart, niceStep } from './chart';
import { fmt, h } from './dom';
import { computeResults } from './results';
import { Tacho } from './tacho';

export interface Motion { speed: number; accel: number; brake: number }

const DT = 0.005;
const TARGETS = [100, 200, 300];

/** Real-time drive with the same integrator the results come from */
export class DrivePanel {
  readonly el: HTMLElement;
  readonly tacho = new Tacho();
  private state: DriveState = initialState();
  private held = { throttle: false, brake: false };
  private auto = false;
  private accumulator = 0;
  private clock = 0;
  private running = false;
  private accel = 0;
  private revs = IDLE_RPM;
  private active = false;
  private trace: [number, number][] = [[0, 0]];
  private traceAt = 0;
  private settled = 0;
  private splits: Record<number, number | null> = { 100: null, 200: null, 300: null };
  private readonly splitEls = new Map<number, HTMLElement>();
  private readonly distance = h('dd', {}, '0 m');
  private readonly accelEl = h('dd', {}, '0,00 g');
  private readonly launch: HTMLButtonElement;
  private readonly chart = new LineChart({ title: 'Messfahrt', xName: 'Zeit', xUnit: 's', yUnit: 'km/h', xDigits: 1, height: 170 });

  constructor() {
    this.launch = h('button', { type: 'button', class: 'primary', onclick: () => (this.auto ? this.stop() : this.start()) }, 'Messfahrt starten');
    const pedal = (key: 'throttle' | 'brake', label: string, hint: string) => {
      const b = h('button', { type: 'button', class: `pedal is-${key}`, 'data-pedal': key }, h('b', {}, label), h('span', {}, hint));
      const set = (on: boolean) => () => this.press(key, on);
      b.addEventListener('pointerdown', (e) => {
        b.setPointerCapture(e.pointerId);
        this.press(key, true);
      });
      for (const t of ['pointerup', 'pointercancel', 'blur']) b.addEventListener(t, set(false));
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      return b;
    };
    const split = (k: number) => {
      const dd = h('dd', {}, '–');
      this.splitEls.set(k, dd);
      return h('div', {}, h('dt', {}, `0–${k} km/h`), dd);
    };
    this.el = h('div', { class: 'drive' },
      h('div', { class: 'drive-cluster' }, this.tacho.el,
        h('div', { class: 'drive-actions' }, this.launch,
          h('button', { type: 'button', class: 'secondary', onclick: () => this.reset() }, 'Zurücksetzen'),
          pedal('brake', 'Bremse', 'Pfeil runter'), pedal('throttle', 'Gas', 'Pfeil hoch'))),
      h('div', { class: 'drive-log' }, h('dl', { class: 'splits' }, ...TARGETS.map(split),
        h('div', {}, h('dt', {}, 'Strecke'), this.distance), h('div', {}, h('dt', {}, 'Beschleunigung'), this.accelEl)), this.chart.el));

    const keys: Record<string, 'throttle' | 'brake'> = { ArrowUp: 'throttle', w: 'throttle', W: 'throttle', ArrowDown: 'brake', s: 'brake', S: 'brake' };
    addEventListener('keydown', (e) => {
      const k = keys[e.key];
      if (!this.active || !k || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      this.press(k, true);
    });
    addEventListener('keyup', (e) => {
      const k = keys[e.key];
      if (k) this.press(k, false);
    });
    addEventListener('blur', () => (this.held = { throttle: false, brake: false }));
    store.subscribe((c) => {
      this.tacho.setVehicle(c.vehicle);
      if (this.active) this.reset();
    });
  }

  setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    this.reset();
  }

  private press(key: 'throttle' | 'brake', on: boolean): void {
    if (this.held[key] === on) return;
    this.held[key] = on;
    // Touching a pedal hands control back to the driver.
    if (on && this.auto) this.stop();
    if (on && key === 'throttle' && this.state.v === 0) this.beginRun();
  }

  private beginRun(): void {
    this.state = initialState();
    this.clock = 0;
    this.running = true;
    this.trace = [[0, 0]];
    this.traceAt = 0;
    this.settled = 0;
    this.splits = { 100: null, 200: null, 300: null };
    for (const el of this.splitEls.values()) el.textContent = '–';
  }

  start(): void {
    this.beginRun();
    this.auto = true;
    this.launch.textContent = 'Messfahrt beenden';
  }

  private stop(): void {
    this.auto = false;
    this.launch.textContent = 'Messfahrt starten';
  }

  reset(): void {
    this.stop();
    this.beginRun();
    this.running = false;
    this.accel = 0;
    this.revs = IDLE_RPM;
    this.renderLog();
  }

  /** Advances the car in fixed steps and returns what the 3D scene needs */
  tick(dt: number): Motion {
    const p = store.get().vehicle;
    const input = { throttle: this.auto || this.held.throttle ? 1 : 0, brake: this.held.brake ? 1 : 0 };
    if (this.running) {
      this.accumulator += Math.min(dt, 0.1);
      while (this.accumulator >= DT) {
        this.accumulator -= DT;
        const before = this.state.v;
        this.accel = step(p, this.state, input, DT);
        this.clock += DT;
        // Gear changes also interrupt the pull, so only a lasting plateau counts as top speed.
        this.settled = this.accel < 0.03 && this.state.shifting <= 0 ? this.settled + DT : 0;
        for (const k of TARGETS) {
          const v = k / KMH;
          if (this.splits[k] === null && this.state.v >= v) {
            this.splits[k] = this.clock - DT * ((this.state.v - v) / (this.state.v - before || 1));
            this.splitEls.get(k)!.textContent = `${fmt(this.splits[k]!, 2)} s`;
          }
        }
      }
      if (this.clock - this.traceAt > 0.1) {
        this.traceAt = this.clock;
        this.trace.push([this.clock, this.state.v * KMH]);
        if (this.trace.length > 1500) this.trace.shift();
        this.renderLog();
      }
      if (this.state.v === 0 && !input.throttle) {
        this.running = false;
        this.accel = 0;
      }
      if (this.auto && this.settled > 1) this.stop();
    }
    const loaded = this.running && this.state.v > 0.3;
    const target = loaded || input.throttle ? Math.min(p.maxRpm, engineRpm(p, this.state.v, this.state.gear)) : IDLE_RPM;
    // Off throttle in first gear the clutch opens and the engine falls back to idle.
    const free = !input.throttle && this.state.gear === 1 ? IDLE_RPM + (target - IDLE_RPM) * Math.min(1, this.state.v / 12) : target;
    this.revs += (free - this.revs) * (1 - Math.exp(-22 * dt));
    this.tacho.update({ kmh: this.state.v * KMH, rpm: this.revs, gear: this.state.gear, shifting: this.state.shifting > 0 }, dt);
    this.accelEl.textContent = `${fmt(this.accel / 9.81, 2)} g`;
    return { speed: this.state.v, accel: this.accel, brake: input.brake };
  }

  private renderLog(): void {
    const s = this.state.s;
    this.distance.textContent = s < 1000 ? `${fmt(s)} m` : `${fmt(s / 1000, 2)} km`;
    const r = computeResults(store.get().vehicle);
    const plan = r.run.samples.map((q): [number, number] => [q.t, q.v * KMH]);
    const xMax = Math.max(20, Math.ceil(this.clock / 10) * 10);
    const top = topSpeed(store.get().vehicle).real * KMH;
    const yStep = niceStep(top, 5);
    this.chart.update({
      series: [
        { name: 'Berechnet', color: 'var(--series-b)', points: plan.filter(([t]) => t <= xMax), width: 1.5 },
        { name: 'Gefahren', color: 'var(--series-a)', points: this.trace, width: 2.5 },
      ],
      xMax, yMax: Math.ceil((top * 1.02) / yStep) * yStep,
    });
  }
}

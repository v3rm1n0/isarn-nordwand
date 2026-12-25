import { engineTorque, type VehicleParams } from '../physics';
import { h } from './dom';

export interface TachoState {
  kmh: number;
  rpm: number;
  gear: number;
  shifting: boolean;
}

/**
 * Rev counter whose bars are the torque curve of the configured engine: the driver sees not
 * only the engine speed but how much torque there is at it.
 */
export class Tacho {
  readonly el: HTMLElement;
  private readonly canvas = h('canvas', { class: 'tacho-band', 'aria-hidden': 'true' });
  private readonly speed = h('output', { class: 'tacho-speed' }, '0');
  private readonly gear = h('output', { class: 'tacho-gear' }, 'N');
  private readonly rpm = h('output', { class: 'tacho-rpm' }, '0');
  private bars: number[] = [];
  private maxRpm = 8500;
  private needle = 0;
  private colors = { on: '#000', off: '#000', hot: '#000', text: '#000' };
  private size = { w: 0, h: 0 };
  private last = '';

  constructor() {
    this.el = h('div', { class: 'tacho' },
      this.canvas,
      h('div', { class: 'tacho-read' },
        h('div', { class: 'tacho-side' }, this.gear, h('span', {}, 'Gang')),
        h('div', { class: 'tacho-main' }, this.speed, h('span', {}, 'km/h')),
        h('div', { class: 'tacho-side is-right' }, this.rpm, h('span', {}, '1/min'))));
    new ResizeObserver(([e]) => {
      this.size = { w: e.contentRect.width, h: e.contentRect.height };
      const dpr = Math.min(devicePixelRatio, 2);
      this.canvas.width = Math.round(this.size.w * dpr);
      this.canvas.height = Math.round(this.size.h * dpr);
      this.canvas.getContext('2d')!.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.refreshTheme();
    }).observe(this.canvas);
  }

  refreshTheme(): void {
    const s = getComputedStyle(document.documentElement);
    const v = (n: string) => s.getPropertyValue(n).trim();
    this.colors = { on: v('--ink'), off: v('--line-strong'), hot: v('--warn'), text: v('--muted') };
    this.last = '';
  }

  setVehicle(p: VehicleParams): void {
    this.maxRpm = p.maxRpm;
    const n = 88;
    this.bars = Array.from({ length: n }, (_, i) => engineTorque(p, (p.maxRpm * (i + 1)) / n) / p.torqueNm);
    this.last = '';
  }

  update(s: TachoState, dt: number): void {
    this.needle += (s.rpm - this.needle) * (1 - Math.exp(-28 * dt));
    this.speed.textContent = String(Math.round(s.kmh));
    this.gear.textContent = s.kmh < 0.5 && s.rpm < 1100 ? 'N' : String(s.gear);
    this.rpm.textContent = String(Math.round(this.needle / 50) * 50);
    this.el.classList.toggle('is-shifting', s.shifting);
    this.el.classList.toggle('is-hot', this.needle > this.maxRpm * 0.94);
    this.draw();
  }

  private draw(): void {
    const { w, h: ht } = this.size;
    const key = `${this.needle.toFixed(0)}|${w}|${ht}`;
    if (w === 0 || key === this.last) return;
    this.last = key;
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, w, ht);
    const n = this.bars.length;
    const pitch = w / n;
    const bar = Math.max(1.5, pitch * 0.56);
    const base = ht - 24;
    const lit = (this.needle / this.maxRpm) * n;
    this.bars.forEach((t, i) => {
      const height = 10 + t * (base - 14);
      const on = i < lit;
      const share = (i + 1) / n;
      g.fillStyle = on ? (share > 0.94 ? this.colors.hot : this.colors.on) : this.colors.off;
      const edge = Math.min(1, Math.max(0, lit - i));
      g.globalAlpha = on ? 0.35 + 0.65 * edge : share > 0.94 ? 0.9 : 0.6;
      if (!on && share > 0.94) g.fillStyle = this.colors.hot;
      if (!on && share > 0.94) g.globalAlpha = 0.35;
      g.fillRect(i * pitch, base - height, bar, height);
    });
    g.globalAlpha = 1;
    g.fillStyle = this.colors.text;
    g.font = '500 13px "Archivo Variable", sans-serif';
    for (let k = 0; k * 1000 <= this.maxRpm; k++) {
      const x = ((k * 1000) / this.maxRpm) * w;
      g.textAlign = k === 0 ? 'left' : x > w - 8 ? 'right' : 'center';
      if (w < 420 && k % 2) continue;
      g.fillText(String(k), x, ht - 6);
    }
  }
}

import { fmt, h, svg } from './dom';

export interface Series {
  name: string;
  /** CSS colour, usually a custom property so it follows the theme */
  color: string;
  points: [number, number][];
  width?: number;
  /** Short label drawn at the peak or the end of the line */
  tag?: string;
  tagAt?: 'peak' | 'end';
}

export interface ChartData {
  series: Series[];
  xMax: number;
  yMax: number;
  /** Highlighted point with a text label */
  marker?: { x: number; y: number; label: string };
}

export interface ChartOptions {
  title: string;
  xName: string;
  xUnit: string;
  yUnit: string;
  xDigits?: number;
  yDigits?: number;
  legend?: boolean;
  height?: number;
  /** x values listed in the table view */
  tableStep?: number;
}

export function niceStep(max: number, count: number): number {
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
}

/** Linear interpolation; null outside the range of the line */
export function valueAt(points: [number, number][], x: number): number | null {
  if (points.length === 0 || x < points[0][0] || x > points[points.length - 1][0]) return null;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid][0] <= x) lo = mid;
    else hi = mid;
  }
  const [x0, y0] = points[lo];
  const [x1, y1] = points[hi];
  return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

let clipCount = 0;
const M = { l: 52, r: 16, t: 14, b: 30 };

export class LineChart {
  readonly el: HTMLElement;
  /** Extra interactive content drawn on top, e.g. drag handles */
  readonly overlay = svg('g');
  onLayout: (() => void) | null = null;

  private readonly root = svg('svg', { class: 'plot', role: 'img' });
  private readonly grid = svg('g', { class: 'grid' });
  private readonly lines = svg('g');
  private readonly cursor = svg('g', { class: 'cursor' });
  private readonly tip = h('div', { class: 'tip' });
  private readonly legend = h('ul', { class: 'legend' });
  private readonly table = h('div', { class: 'chart-table', hidden: true });
  private readonly plot: HTMLElement;
  private data: ChartData = { series: [], xMax: 1, yMax: 1 };
  private width = 0;
  private readonly height: number;
  private readonly clipId = `clip${++clipCount}`;
  private hoverX: number | null = null;

  constructor(private readonly o: ChartOptions) {
    this.height = o.height ?? 230;
    this.root.append(this.grid, this.lines, this.cursor, this.overlay);
    this.root.setAttribute('aria-label', o.title);
    this.plot = h('div', { class: 'plot-wrap', style: `height:${this.height}px` }, this.root as unknown as Node, this.tip);
    const button = h('button', { type: 'button', class: 'quiet', 'aria-pressed': 'false', onclick: () => {
      const show = this.table.hidden;
      this.table.hidden = !show;
      this.plot.hidden = show;
      button.textContent = show ? 'Diagramm' : 'Tabelle';
      button.setAttribute('aria-pressed', String(show));
      if (show) this.renderTable();
    } }, 'Tabelle') as HTMLButtonElement;
    this.el = h('figure', { class: 'chart' },
      h('figcaption', {}, h('h3', {}, o.title), o.legend === false ? null : this.legend, button), this.plot, this.table);

    new ResizeObserver(([e]) => {
      this.width = e.contentRect.width;
      this.render();
    }).observe(this.plot);
    this.plot.addEventListener('pointermove', (e) => {
      const x = this.toX(e.clientX);
      this.hoverX = x >= 0 && x <= this.data.xMax ? x : null;
      this.renderCursor();
    });
    this.plot.addEventListener('pointerleave', () => {
      this.hoverX = null;
      this.renderCursor();
    });
  }

  update(data: ChartData): void {
    this.data = data;
    this.render();
    if (!this.table.hidden) this.renderTable();
  }

  px = (x: number) => M.l + (x / this.data.xMax) * (this.width - M.l - M.r);
  py = (y: number) => this.height - M.b - (y / this.data.yMax) * (this.height - M.t - M.b);
  toX = (clientX: number) => ((clientX - this.root.getBoundingClientRect().left - M.l) / (this.width - M.l - M.r)) * this.data.xMax;
  toY = (clientY: number) => ((this.height - M.b - (clientY - this.root.getBoundingClientRect().top)) / (this.height - M.t - M.b)) * this.data.yMax;

  private render(): void {
    const { width: w, height: ht, data: d } = this;
    if (w < 60) return;
    this.root.setAttribute('viewBox', `0 0 ${w} ${ht}`);
    const grid: Node[] = [];
    const ys = niceStep(d.yMax, 5);
    for (let y = 0; y <= d.yMax + 1e-9; y += ys) {
      const p = this.py(y);
      grid.push(svg('line', { x1: M.l, x2: w - M.r, y1: p, y2: p, class: y === 0 ? 'base' : null }));
      grid.push(svg('text', { x: M.l - 8, y: p + 4, 'text-anchor': 'end' }, fmt(y, ys < 1 ? 1 : 0)));
    }
    const xs = niceStep(d.xMax, w > 420 ? 7 : 4);
    for (let x = 0; x <= d.xMax + 1e-9; x += xs) {
      const p = this.px(x);
      grid.push(svg('line', { x1: p, x2: p, y1: ht - M.b, y2: ht - M.b + 4 }));
      // The unit sits at the right end of the axis; skip numbers that would run into it.
      if (p < w - M.r - 44) grid.push(svg('text', { x: p, y: ht - M.b + 18, 'text-anchor': 'middle' }, fmt(x, xs < 1 ? 1 : 0)));
    }
    grid.push(svg('text', { x: w - M.r, y: ht - M.b + 18, 'text-anchor': 'end' }, this.o.xUnit));
    grid.push(svg('text', { x: M.l + 4, y: 10, class: 'axis-unit' }, this.o.yUnit));
    this.grid.replaceChildren(...grid);

    const nodes: Node[] = [svg('clipPath', { id: this.clipId }, svg('rect', { x: M.l - 2, y: M.t - 2, width: w - M.l - M.r + 4, height: ht - M.t - M.b + 4 }))];
    for (const s of d.series) {
      if (s.points.length < 2) continue;
      const path = s.points.map(([x, y], i) => `${i ? 'L' : 'M'}${this.px(x).toFixed(1)} ${this.py(y).toFixed(1)}`).join('');
      nodes.push(svg('path', { d: path, fill: 'none', 'clip-path': `url(#${this.clipId})`, style: `stroke:${s.color}`, 'stroke-width': s.width ?? 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    }
    for (const s of d.series) {
      if (!s.tag || s.points.length < 2) continue;
      const at = s.tagAt === 'end' ? s.points[s.points.length - 1] : s.points.reduce((a, b) => (b[1] > a[1] ? b : a));
      nodes.push(svg('text', { x: Math.min(this.px(at[0]), w - M.r) + (s.tagAt === 'end' ? -4 : 0), y: this.py(Math.min(at[1], d.yMax)) - 6, 'text-anchor': s.tagAt === 'end' ? 'end' : 'middle', class: 'tag' }, s.tag));
    }
    if (d.marker) {
      const [x, y] = [this.px(d.marker.x), this.py(d.marker.y)];
      const left = x > w * 0.55;
      nodes.push(svg('line', { x1: x, x2: x, y1: y, y2: ht - M.b, class: 'marker-line' }));
      nodes.push(svg('circle', { cx: x, cy: y, r: 5, class: 'marker' }));
      nodes.push(svg('text', { x: x + (left ? -10 : 10), y: y + 20, 'text-anchor': left ? 'end' : 'start', class: 'tag' }, d.marker.label));
    }
    this.lines.replaceChildren(...nodes);
    this.legend.replaceChildren(...(d.series.length > 1 && this.o.legend !== false
      ? d.series.map((s) => h('li', {}, h('i', { style: `background:${s.color}` }), s.name)) : []));
    this.renderCursor();
    this.onLayout?.();
  }

  private renderCursor(): void {
    const x = this.hoverX;
    if (x === null) {
      this.cursor.replaceChildren();
      this.tip.classList.remove('is-visible');
      return;
    }
    const px = this.px(x);
    const rows = this.data.series.flatMap((s) => {
      const y = valueAt(s.points, x);
      return y === null ? [] : [{ s, y }];
    });
    this.cursor.replaceChildren(
      svg('line', { x1: px, x2: px, y1: M.t, y2: this.height - M.b }),
      ...rows.map(({ s, y }) => svg('circle', { cx: px, cy: this.py(Math.min(y, this.data.yMax)), r: 4, style: `fill:${s.color}` })));
    this.tip.replaceChildren(
      h('strong', {}, `${fmt(x, this.o.xDigits ?? 0)} ${this.o.xUnit}`),
      ...rows.map(({ s, y }) => h('span', {}, h('i', { style: `background:${s.color}` }), s.name, h('b', {}, `${fmt(y, this.o.yDigits ?? 0)} ${this.o.yUnit}`))));
    this.tip.classList.toggle('is-visible', rows.length > 0);
    const right = px > this.width / 2;
    this.tip.style.left = right ? '' : `${px + 12}px`;
    this.tip.style.right = right ? `${this.width - px + 12}px` : '';
  }

  private renderTable(): void {
    const { series, xMax } = this.data;
    const step = this.o.tableStep ?? niceStep(xMax, 10);
    const rows: HTMLElement[] = [];
    for (let x = 0; x <= xMax + 1e-9; x += step) {
      const cells = series.map((s) => valueAt(s.points, x));
      if (cells.every((c) => c === null)) continue;
      rows.push(h('tr', {}, h('th', { scope: 'row' }, fmt(x, this.o.xDigits ?? 0)), ...cells.map((c) => h('td', {}, c === null ? '–' : fmt(c, this.o.yDigits ?? 0)))));
    }
    this.table.replaceChildren(h('table', {},
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, `${this.o.xName} (${this.o.xUnit})`), ...series.map((s) => h('th', { scope: 'col' }, `${s.name} (${this.o.yUnit})`)))),
      h('tbody', {}, ...rows)));
  }
}

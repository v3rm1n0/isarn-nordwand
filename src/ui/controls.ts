import { h } from './dom';

let uid = 0;

export interface Control<T> {
  el: HTMLElement;
  /** Reflects external state without firing the change callback */
  set(v: T): void;
}

interface SliderOptions {
  label: string;
  unit: string;
  range: readonly [number, number];
  step: number;
  digits?: number;
  /** Factor between stored and shown value */
  scale?: number;
  hint?: string;
  onInput: (v: number) => void;
}

/** Slider with a number field, for quick sweeps and exact entries */
export function slider(o: SliderOptions): Control<number> {
  const id = `f${++uid}`;
  const scale = o.scale ?? 1;
  const digits = o.digits ?? 0;
  const [lo, hi] = [o.range[0] * scale, o.range[1] * scale];
  const range = h('input', { type: 'range', id, min: lo, max: hi, step: o.step });
  const field = h('input', { type: 'text', inputmode: 'decimal', class: 'num', 'aria-label': `${o.label} in ${o.unit || 'Einheiten'}`, autocomplete: 'off' });
  let value = lo;
  const show = () => {
    range.value = String(value);
    range.style.setProperty('--fill', `${((value - lo) / (hi - lo)) * 100}%`);
    if (document.activeElement !== field) field.value = value.toFixed(digits).replace('.', ',');
  };
  range.addEventListener('input', () => {
    value = Number(range.value);
    show();
    o.onInput(value / scale);
  });
  const commit = () => {
    const parsed = Number(field.value.trim().replace(',', '.'));
    if (field.value.trim() !== '' && Number.isFinite(parsed)) {
      value = Math.min(hi, Math.max(lo, parsed));
      o.onInput(value / scale);
    }
    field.value = value.toFixed(digits).replace('.', ',');
    show();
  };
  field.addEventListener('change', commit);
  field.addEventListener('focus', () => field.select());
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') field.blur();
  });
  const el = h('div', { class: 'slider' },
    h('label', { for: id }, o.label),
    h('span', { class: 'slider-value' }, field, o.unit && h('span', { class: 'unit' }, o.unit)),
    range,
    o.hint && h('p', { class: 'hint' }, o.hint));
  return {
    el,
    set(v) {
      value = v * scale;
      show();
    },
  };
}

export function segmented<T extends string>(label: string, options: [T, string][], onChange: (v: T) => void): Control<T> {
  const name = `s${++uid}`;
  const inputs = new Map<T, HTMLInputElement>();
  const el = h('fieldset', { class: 'segmented' }, h('legend', {}, label),
    h('div', { class: 'segmented-row' }, ...options.map(([v, text]) => {
      const input = h('input', { type: 'radio', name, value: v, onchange: () => onChange(v) });
      inputs.set(v, input);
      return h('label', {}, input, h('span', {}, text));
    })));
  return { el, set: (v) => void (inputs.get(v)!.checked = true) };
}

export function toggle(label: string, onChange: (v: boolean) => void): Control<boolean> {
  const input = h('input', { type: 'checkbox', role: 'switch', onchange: () => onChange(input.checked) }) as HTMLInputElement;
  return { el: h('label', { class: 'toggle' }, h('span', {}, label), input), set: (v) => void (input.checked = v) };
}

export function swatches(label: string, colors: [string, string][], onChange: (hex: string) => void): Control<string> {
  const name = `c${++uid}`;
  const current = h('span', { class: 'swatch-name' });
  const inputs = colors.map(([hex, title]) =>
    h('input', { type: 'radio', name, value: hex, 'aria-label': title, title, style: `--c:${hex}`, onchange: () => onChange(hex) }));
  const custom = h('input', { type: 'color', 'aria-label': `${label}: eigene Farbe wählen`, oninput: () => onChange(custom.value) }) as HTMLInputElement;
  const customWrap = h('label', { class: 'swatch-custom', title: 'Eigene Farbe' }, custom, h('span', {}, 'Eigene Farbe'));
  const el = h('fieldset', { class: 'swatches' }, h('legend', {}, label, current), h('div', { class: 'swatch-row' }, ...inputs, customWrap));
  return {
    el,
    set(v) {
      const hit = colors.findIndex(([c]) => c.toLowerCase() === v.toLowerCase());
      inputs.forEach((i, k) => (i.checked = k === hit));
      custom.value = v;
      customWrap.classList.toggle('is-active', hit < 0);
      customWrap.style.setProperty('--c', v);
      current.textContent = hit < 0 ? v.toUpperCase() : colors[hit][1];
    },
  };
}

export const section = (title: string, ...children: (Node | null)[]) => h('section', { class: 'group' }, h('h2', {}, title), ...children);

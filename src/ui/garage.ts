import { KMH, topSpeed } from '../physics';
import { DEFAULT_CONFIG } from '../state/config';
import { parseExport, readGarage, serializeExport, writeGarage, type SavedConfig } from '../state/storage';
import { store } from '../state/store';
import { fmt, h, toast } from './dom';

const FINISH = { gloss: 'Glanz', matte: 'Matt', metallic: 'Metallic', carbon: 'Carbon' } as const;

export function buildGarage(): { el: HTMLDialogElement; open: () => void } {
  let list = readGarage();
  const items = h('ul', { class: 'garage-list' });
  const name = h('input', { type: 'text', id: 'save-name', maxlength: 60, placeholder: 'z. B. Karsee mit Turbinenfelgen', autocomplete: 'off' });
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: () => void load() }) as HTMLInputElement;

  const persist = (next: SavedConfig[]): boolean => {
    if (!writeGarage(next)) {
      toast('Der Browser erlaubt kein Speichern. Exportiere die Konfiguration stattdessen als Datei.');
      return false;
    }
    list = next;
    render();
    return true;
  };
  const add = (title: string, config = store.get()) =>
    persist([{ id: crypto.randomUUID?.() ?? String(Date.now() + Math.random()), name: title, savedAt: Date.now(), config: structuredClone(config) }, ...list]);

  const load = async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    try {
      const { name: title, config } = parseExport(await f.text());
      store.replace(config);
      if (add(title, config)) toast(`„${title}“ importiert`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Die Datei konnte nicht gelesen werden.');
    }
  };

  const download = () => {
    const title = name.value.trim() || 'Nordwand';
    const url = URL.createObjectURL(new Blob([serializeExport(title, store.get())], { type: 'application/json' }));
    h('a', { href: url, download: `${title.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  function render(): void {
    items.replaceChildren(...(list.length ? list.map((s) => h('li', {},
      h('span', { class: 'garage-color', style: `background:${s.config.look.finish === 'carbon' ? '#1a1d1f' : s.config.look.color}` }),
      h('div', {}, h('strong', {}, s.name), h('span', {}, `${FINISH[s.config.look.finish]}, ${fmt(s.config.vehicle.powerKw)} kW, ${fmt(topSpeed(s.config.vehicle).real * KMH)} km/h, gespeichert am ${new Date(s.savedAt).toLocaleDateString('de-DE')}`)),
      h('button', { type: 'button', class: 'secondary', onclick: () => {
        store.replace(s.config);
        dialog.close();
        toast(`„${s.name}“ geladen`);
      } }, 'Laden'),
      h('button', { type: 'button', class: 'quiet', 'aria-label': `${s.name} löschen`, onclick: () => {
        const before = list;
        if (persist(list.filter((x) => x.id !== s.id))) {
          toast(`„${s.name}“ gelöscht`);
          undo.hidden = false;
          undo.onclick = () => {
            if (persist(before)) toast(`„${s.name}“ wiederhergestellt`);
            undo.hidden = true;
          };
        }
      } }, 'Löschen'))) : [h('li', { class: 'empty' }, 'Noch nichts gespeichert. Gib der aktuellen Konfiguration einen Namen und speichere sie.')]));
  }

  const undo = h('button', { type: 'button', class: 'quiet', hidden: true }, 'Löschen rückgängig machen') as HTMLButtonElement;
  const form = h('form', { class: 'save-form', onsubmit: (e: Event) => {
    e.preventDefault();
    const title = name.value.trim() || `Nordwand ${list.length + 1}`;
    if (add(title)) {
      name.value = '';
      toast(`„${title}“ gespeichert`);
    }
  } }, h('label', { for: 'save-name' }, 'Name der aktuellen Konfiguration'), h('div', {}, name, h('button', { type: 'submit', class: 'primary' }, 'Speichern')));

  const dialog = h('dialog', { class: 'garage', 'aria-labelledby': 'garage-title' },
    h('header', {}, h('h2', { id: 'garage-title' }, 'Garage'), h('button', { type: 'button', class: 'quiet', onclick: () => dialog.close() }, 'Schließen')),
    form, items, undo,
    h('footer', {},
      h('button', { type: 'button', class: 'secondary', onclick: download }, 'Als Datei exportieren'),
      h('button', { type: 'button', class: 'secondary', onclick: () => file.click() }, 'Datei importieren'), file,
      h('button', { type: 'button', class: 'quiet', onclick: () => {
        store.replace(DEFAULT_CONFIG);
        dialog.close();
        toast('Werkszustand geladen');
      } }, 'Werkszustand laden'))) as HTMLDialogElement;
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  return { el: dialog, open: () => {
    undo.hidden = true;
    render();
    dialog.showModal();
  } };
}

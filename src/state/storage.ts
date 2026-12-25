import { sanitizeConfig, type Config } from './config';

const CURRENT = 'isarn.current.v1';
const GARAGE = 'isarn.garage.v1';

export interface SavedConfig {
  id: string;
  name: string;
  savedAt: number;
  config: Config;
}

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

/** False when storage is full or blocked (private mode) */
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function readCurrent(): Config | null {
  const raw = read(CURRENT);
  return raw === null ? null : sanitizeConfig(raw);
}

export const writeCurrent = (c: Config) => write(CURRENT, c);

export function parseGarage(raw: unknown): SavedConfig[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((e): SavedConfig[] => {
    if (e === null || typeof e !== 'object' || typeof e.id !== 'string' || typeof e.name !== 'string') return [];
    return [{ id: e.id, name: e.name.slice(0, 60), savedAt: Number(e.savedAt) || 0, config: sanitizeConfig(e.config) }];
  });
}

export const readGarage = () => parseGarage(read(GARAGE));
export const writeGarage = (list: SavedConfig[]) => write(GARAGE, list);

/** Parses an exported file; throws with a message for the user when it is not one */
export function parseExport(text: string): { name: string; config: Config } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Die Datei enthält kein gültiges JSON.');
  }
  const d = data as { app?: unknown; name?: unknown; config?: unknown } | null;
  if (!d || d.app !== 'isarn-nordwand' || typeof d.config !== 'object') {
    throw new Error('Die Datei ist keine Nordwand-Konfiguration.');
  }
  return { name: typeof d.name === 'string' && d.name.trim() ? d.name.slice(0, 60) : 'Import', config: sanitizeConfig(d.config) };
}

export const serializeExport = (name: string, config: Config) =>
  JSON.stringify({ app: 'isarn-nordwand', version: 1, name, config }, null, 2);

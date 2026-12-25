import type { VehicleParams } from '../physics';
import { DEFAULT_CONFIG, sanitizeConfig, type CarLook, type Config } from './config';
import { readCurrent, writeCurrent } from './storage';

type Listener = (c: Config) => void;

/** Single source of truth. Listeners are called once per frame at most, however often a slider fires. */
class Store {
  private config: Config = readCurrent() ?? structuredClone(DEFAULT_CONFIG);
  private readonly listeners = new Set<Listener>();
  private queued = false;
  private saveTimer = 0;

  get(): Config {
    return this.config;
  }

  subscribe(fn: Listener): void {
    this.listeners.add(fn);
    fn(this.config);
  }

  look(patch: Partial<CarLook>): void {
    this.config = { ...this.config, look: { ...this.config.look, ...patch } };
    this.notify();
  }

  vehicle(patch: Partial<VehicleParams>): void {
    this.config = { ...this.config, vehicle: { ...this.config.vehicle, ...patch } };
    this.notify();
  }

  replace(raw: unknown): void {
    this.config = sanitizeConfig(raw);
    this.notify();
  }

  private notify(): void {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      for (const fn of this.listeners) fn(this.config);
      clearTimeout(this.saveTimer);
      this.saveTimer = window.setTimeout(() => writeCurrent(this.config), 300);
    });
  }
}

export const store = new Store();

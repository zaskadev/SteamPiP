// Settings kept in memory for the interface and saved through the backend.
import { PREVIOUS_PLUGIN_KEY, defaultSettings, fromPreviousPlugin, normalizeSettings, type Settings } from "./schema.ts";

export interface SettingsBackend {
  load(): Promise<unknown | null>;
  save(settings: Settings): Promise<boolean>;
}

const SAVE_DELAY_MS = 400;
// Reading can fail for a moment (the backend restarting): try again before
// giving up. Never save before reading succeeded, or defaults would replace
// what the user had saved.
const LOAD_RETRIES_MS = [250, 500, 1000, 2000, 4000];

export function createSettingsStore(
  backend: SettingsBackend,
  previous: () => string | null = () => null,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  let current = defaultSettings();
  let ready = false;
  let loaded = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let saving: Promise<void> = Promise.resolve();
  const changedBeforeLoad: Partial<Settings> = {};
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!loaded) return saving;
    const snapshot = current;
    saving = saving.then(async () => {
      if (!(await backend.save(snapshot))) console.warn("[Steam PiP] settings were not saved");
    });
    return saving;
  };

  return {
    /** Load saved settings; on the very first run, bring over the previous plugin's. */
    async start(): Promise<void> {
      let saved: unknown | null = null;
      for (let attempt = 0; ; attempt++) {
        try { saved = await backend.load(); break; } catch (error) {
          if (attempt >= LOAD_RETRIES_MS.length) {
            // Keep working with defaults for this session, without saving them.
            console.error("[Steam PiP] settings could not be read", error);
            ready = true;
            notify();
            return;
          }
          await wait(LOAD_RETRIES_MS[attempt]);
        }
      }
      loaded = true;
      if (saved) current = normalizeSettings({ ...saved as object, ...changedBeforeLoad });
      else {
        let migrated: Settings | null = null;
        try { migrated = fromPreviousPlugin(JSON.parse(previous() ?? "null")); } catch { /* ignore */ }
        current = normalizeSettings({ ...(migrated ?? defaultSettings()), ...changedBeforeLoad });
        await flush();
      }
      if (Object.keys(changedBeforeLoad).length) void flush();
      ready = true;
      notify();
    },
    get: (): Settings => current,
    isReady: () => ready,
    update(change: Partial<Settings> | ((settings: Settings) => Partial<Settings>)): void {
      const patch = typeof change === "function" ? change(current) : change;
      if (!loaded) Object.assign(changedBeforeLoad, patch);
      current = normalizeSettings({ ...current, ...patch });
      notify();
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, SAVE_DELAY_MS);
    },
    /** Write pending changes now (plugin unloading). */
    flush,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type SettingsStore = ReturnType<typeof createSettingsStore>;

export function readPreviousPluginSettings(): string | null {
  try { return window.localStorage.getItem(PREVIOUS_PLUGIN_KEY); } catch { return null; }
}

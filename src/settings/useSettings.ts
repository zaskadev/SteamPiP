import { useSyncExternalStore } from "react";
import type { Settings } from "./schema.ts";
import type { SettingsStore } from "./store.ts";

export function useSettings(store: SettingsStore): Settings {
  return useSyncExternalStore(store.subscribe, store.get);
}

// The interface's text in the chosen language (or Steam's, when automatic).
import { useSyncExternalStore } from "react";
import type { SettingsStore } from "../settings/store.ts";
import { useSettings } from "../settings/useSettings.ts";
import { resolveLanguage, translate, watchSteamLanguage, type Language } from "./index.ts";
import type { MessageKey } from "./messages.ts";

let steamLanguage: Language = "en";
const listeners = new Set<() => void>();
const store = {
  subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  get: () => steamLanguage,
};

/** Follows Steam's language through its change notification. Returns the stop. */
export function startLanguage(): () => void {
  return watchSteamLanguage((language) => {
    if (language === steamLanguage) return;
    steamLanguage = language;
    listeners.forEach((listener) => listener());
  });
}

export function useText(settings: SettingsStore) {
  const { language } = useSettings(settings);
  const steam = useSyncExternalStore(store.subscribe, store.get);
  const current = resolveLanguage(language, steam);
  return (key: MessageKey, values?: Record<string, string | number>) => translate(current, key, values);
}

/** The same, outside React (for dialogs and texts sent to web pages). */
export function textNow(settings: SettingsStore) {
  const current = resolveLanguage(settings.get().language, steamLanguage);
  return (key: MessageKey, values?: Record<string, string | number>) => translate(current, key, values);
}

/** The language the interface is shown in, outside React (for providers that answer in it). */
export const languageNow = (settings: SettingsStore): Language => resolveLanguage(settings.get().language, steamLanguage);
export const onSteamLanguage = store.subscribe;

// Interface language: the user's choice, or Steam's language when set to automatic.
import { de } from "./de.ts";
import { fr } from "./fr.ts";
import { en, es, type MessageKey } from "./messages.ts";
import { texts, type ExtraKey, type OwnKey } from "./own.ts";
import { pt } from "./pt.ts";
import type { LanguageChoice } from "../settings/schema.ts";

const MESSAGES = { es, en, de, fr, pt } satisfies Record<string, Record<MessageKey, string>>;
export type Language = keyof typeof MESSAGES;
export type TextKey = MessageKey | OwnKey | ExtraKey;
export const LANGUAGES = Object.keys(MESSAGES) as Language[];

/** Steam names its languages in English ("german"); web pages use codes ("de-DE"). */
const STEAM_NAMES: Record<string, Language> = {
  spanish: "es", latam: "es", english: "en", german: "de", french: "fr", brazilian: "pt", portuguese: "pt",
};

export function steamLanguageToPlugin(value: unknown): Language {
  const code = typeof value === "string" ? value.trim().toLowerCase().replace(/_/g, "-") : "";
  return STEAM_NAMES[code] ?? LANGUAGES.find((language) => code === language || code.startsWith(language + "-")) ?? "en";
}

export function resolveLanguage(choice: LanguageChoice, steam: Language): Language {
  return choice === "auto" ? steam : choice;
}

export function translate(language: Language, key: TextKey, values: Record<string, string | number> = {}): string {
  const text = MESSAGES[language][key as MessageKey] ?? texts[language][key as OwnKey] ?? key;
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in values ? String(values[name]) : match));
}

interface SteamSettingsApi {
  GetCurrentLanguage?: () => Promise<string> | string;
  RegisterForSettingsChanges?: (callback: () => void) => { unregister?: () => void } | undefined;
}

/** The language as Google's sites name it. */
export const googleLanguage = (language: Language) => (language === "pt" ? "pt-BR" : language);

/** Follow Steam's language through Steam's own change notification; no polling. */
export function watchSteamLanguage(onChange: (language: Language) => void): () => void {
  const api = (window as unknown as { SteamClient?: { Settings?: SteamSettingsApi } }).SteamClient?.Settings;
  let stopped = false;
  const read = async () => {
    try {
      const value = await api?.GetCurrentLanguage?.();
      if (!stopped && typeof value === "string" && value.trim()) onChange(steamLanguageToPlugin(value));
    } catch { /* keep the last known language */ }
  };
  onChange(steamLanguageToPlugin(document.documentElement?.lang));
  let registration: { unregister?: () => void } | undefined;
  try { registration = api?.RegisterForSettingsChanges?.(read); } catch { /* older Steam */ }
  void read();
  return () => {
    stopped = true;
    try { registration?.unregister?.(); } catch { /* already gone */ }
  };
}

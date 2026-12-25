// Tells the plugin's backend which language the interface is shown in and which country
// the console is in, so that the music services answer (and ask to sign in) accordingly.
import { call } from "@decky/api";
import type { Language } from "../i18n/index.ts";
import { languageNow, onSteamLanguage } from "../i18n/useText.ts";
import type { SettingsStore } from "../settings/store.ts";
import { memory } from "./memory.ts";

interface Region { language: Language; country: string }
let region: Region = { language: "en", country: "" };
export const currentRegion = () => region;

/** The country Steam sees the console in ("ES"), or "" while it does not know. */
async function steamCountry(): Promise<string> {
  try {
    const user = (window as unknown as { SteamClient?: { User?: { GetIPCountry?: () => Promise<string> | string } } }).SteamClient?.User;
    const country = await user?.GetIPCountry?.();
    return typeof country === "string" && /^[a-z]{2}$/i.test(country) ? country.toUpperCase() : "";
  } catch { return ""; }
}

let sent = "";
let latest = 0;
let send: () => Promise<void> = () => Promise.resolve();

/** Sends them if they changed, or if the last time could not be done. */
export const syncRegion = () => send();

/** Keeps the backend up to date. Returns the stop. */
export function followRegion(settings: SettingsStore): () => void {
  let stopped = false;
  send = async () => {
    // The saved choice is not known yet: it arrives as a change.
    if (stopped || !settings.isReady()) return;
    const turn = ++latest;
    const next = { language: languageNow(settings), country: (await steamCountry()) || region.country };
    const changed = next.language !== region.language || next.country !== region.country;
    if (stopped || turn !== latest) return;
    region = next;
    const value = `${next.language} ${next.country}`;
    if (value === sent) return;
    try {
      await call<[string, string], unknown>("set_region", next.language, next.country);
      sent = value;
      // The lists already on show were written for the previous one.
      if (changed) for (const key of [...memory.keys()]) if (/\.(featured|library)$/.test(key)) memory.delete(key);
    } catch { /* the backend is starting: sent when the menu opens */ }
  };
  let language = "";
  const check = () => {
    const now = settings.isReady() ? languageNow(settings) : "";
    if (now && now !== language) { language = now; void send(); }
  };
  const stops = [settings.subscribe(check), onSteamLanguage(check)];
  check();
  return () => { stopped = true; sent = ""; stops.forEach((stop) => stop()); };
}

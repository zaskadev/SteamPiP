// The music services' accounts, for their own screens and for the settings.
import { call } from "@decky/api";
import { Navigation } from "@decky/ui";
import { googleLanguage } from "../i18n/index.ts";
import { memory } from "./memory.ts";
import { currentRegion } from "./region.ts";
import { applemusic, applemusicCatalog } from "./applemusic.ts";
import { closePlayer, player, type MusicServiceId } from "./playback.ts";
import { signInInBrowser } from "../steam/signIn.ts";
import { spotify, spotifyCatalog } from "./spotify.ts";
import { youtubeCatalog, ytmusic } from "./youtube.ts";

export const MEMORY_KEYS: Record<MusicServiceId, string> = { youtube: "yt", spotify: "sp", apple: "am" };

export type SignIn = (refresh: () => void, failed: (error: unknown) => void) => void;
const YOUTUBE_SIGN_IN = "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F";

export const SIGN_IN: Record<MusicServiceId, SignIn> = {
  youtube(refresh) {
    ytmusic<{ url: string }>("sign_in").then(
      ({ url }) => signInInBrowser(url, "ytmusic_signed_in", refresh),
      () => Navigation.NavigateToExternalWeb(`${YOUTUBE_SIGN_IN}&hl=${googleLanguage(currentRegion().language)}`),
    );
  },
  spotify(refresh, failed) {
    spotify<{ url?: string; done?: boolean }>("sign_in").then((answer) => {
      if (answer.url) signInInBrowser(answer.url, "spotify_signed_in", refresh);
      else refresh();
    }, failed);
  },
  apple(refresh, failed) {
    applemusic<{ url: string }>("sign_in").then(({ url }) => signInInBrowser(url, "applemusic_signed_in", refresh), failed);
  },
};

const CATALOGS = { youtube: youtubeCatalog, spotify: spotifyCatalog, apple: applemusicCatalog };
export const isSignedIn = (service: MusicServiceId) => CATALOGS[service].status().then((status) => status.signed_in, () => false);

/** Forgets what a service's screen was showing: it belonged to the account. */
export function forgetScreen(service: MusicServiceId) {
  const prefix = MEMORY_KEYS[service] + ".";
  for (const key of [...memory.keys()]) if (key.startsWith(prefix)) memory.delete(key);
}

/** The backend's name for each service's account. */
export const ACCOUNT_IDS: Record<MusicServiceId, string> = { youtube: "ytmusic", spotify: "spotify", apple: "applemusic" };

/** Stops its music, signs out everywhere and forgets what its screen showed. */
export async function signOutMusic(service: MusicServiceId): Promise<boolean> {
  if (player.get().service === service) await closePlayer(0);
  const result = await call<[string], { ok: boolean }>("account_sign_out", ACCOUNT_IDS[service]);
  forgetScreen(service);
  return result?.ok === true;
}

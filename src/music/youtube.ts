// YouTube Music: the plugin's backend asks for the catalogue (backend/ytmusic.py), and the sound
// comes from its own web player, in a page of Steam's browser that is never shown, open while it
// plays (backend/ytmusic_player.py). Only the interface can make that page: this is where it is.
import { addEventListener } from "../api.ts";
import { signInInBrowser } from "../steam/signIn.ts";
import { createBrowserView, openSteamBrowser, type SteamBrowserView } from "../steam/steam.ts";
import { player, playTrack } from "./playback.ts";
import { backendCatalog, backendService, registerBackendEngine, type Request } from "./backendService.ts";

export const ytmusic = backendService("ytmusic");

export const youtubeCatalog = backendCatalog(ytmusic);

let page: { token: string; view: SteamBrowserView } | null = null;

function openPage(): string {
  if (page) return page.token;
  const view = createBrowserView("SteamPiPMusic");
  if (!view) throw new Error("failed");
  const token = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const browser = view.GetBrowser();
  browser.SetBounds(0, 0, 640, 400);
  browser.SetVisible(false);
  view.LoadURL(`about:blank#steampip-music-${token}`);
  page = { token, view };
  return token;
}

/** Emptied from here, which silences it at once, and destroyed a moment later: Steam is still leaving
 * what was there. It never waits for the backend, which may be gone: when the plugin is turned off, it goes first. */
function destroy(view: SteamBrowserView) {
  try { view.LoadURL("about:blank"); } catch { return; /* already gone */ }
  setTimeout(() => { try { view.Destroy(); } catch { /* already gone */ } }, 1000);
}

// Steam reloads its interface: nobody would be left to close the page.
globalThis.addEventListener?.("pagehide", () => {
  if (!page) return;
  try { page.view.LoadURL("about:blank"); page.view.Destroy(); } catch { /* already gone */ }
  page = null;
});

addEventListener<[{ kind: string; token?: string }]>("ytmusic_event", (note) => {
  if (note.kind !== "closed" || !page || page.token !== note.token) return;
  destroy(page.view);
  page = null;
});

// Signed in meanwhile: the page that is open still belongs to nobody.
let old = false;
addEventListener<[]>("ytmusic_signed_in", () => { old = page !== null; });

// What the user answered to Google's cookie notice, for the next time the page opens.
let cookies: boolean | null = null;
const again = () => { const { service, track, queue } = player.get(); return service === "youtube" && track ? playTrack("youtube", track, queue) : undefined; };

/** The answer to Google's cookie notice, and the song that was waiting for it. */
export function answerCookies(accept: boolean) { cookies = accept; void again(); }

/** Google's whole notice in Steam's browser, which closes once it is answered; then the song goes on. */
export function openCookieNotice() {
  const address = "https://music.youtube.com/";
  ytmusic<{ url: string }>("cookie_notice").then(
    ({ url }) => signInInBrowser(url, "ytmusic_cookies_answered", () => { if (player.get().error === "consent") void again(); }),
    () => openSteamBrowser(address));
}

const sound: Request = async <T>(action: string, ...args: unknown[]) => {
  if (action === "play" && old) { old = false; await sound("stop").catch(() => {}); }
  if (action === "play") {
    const answer = cookies;
    cookies = null;
    return ytmusic<T>(action, ...args, openPage(), answer);
  }
  if (action === "resume") return ytmusic<T>(action, ...args, openPage());
  if (action !== "stop") return ytmusic<T>(action, ...args);
  const last = page;
  page = null;
  if (last) destroy(last.view);
  return ytmusic<T>("stop", last?.token ?? "");
};

registerBackendEngine("youtube", sound, "ytmusic_event");

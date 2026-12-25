// The few Steam internals the PiP needs, in one place. Steam does not publish
// types for them, so each access is checked where it is used.
import { Navigation, Router } from "@decky/ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type SteamBrowser = {
  SetBounds(x: number, y: number, width: number, height: number): void;
  SetVisible(visible: boolean): void;
  SetWindowStackingOrder?(order: number): void;
  ReplaceURL(url: string): void;
  GoBack(): void;
  Reload(): void;
  AddHeader?(name: string, value: string, replace: boolean): void;
  on?(event: string, listener: (...args: any[]) => void): void;
  off?(event: string, listener: (...args: any[]) => void): void;
};
export type SteamBrowserView = { GetBrowser(): SteamBrowser; LoadURL(url: string): void; Destroy(): void };

/** Steam's own object for the Gaming Mode window. */
export function mainWindow(): any {
  return (Router as any)?.WindowStore?.GamepadUIMainWindowInstance ?? null;
}

/** The Gaming Mode window that PiP coordinates refer to. */
export function hostWindow(): Window {
  const root = mainWindow();
  return root?.BrowserWindow ?? root?.m_BrowserWindow ?? window;
}

export function createBrowserView(name: string): SteamBrowserView | null {
  const root = mainWindow();
  if (typeof root?.CreateBrowserView !== "function") return null;
  return root.CreateBrowserView(name) as SteamBrowserView;
}

export function viewportOf(host: Window = hostWindow()) {
  return { width: host.innerWidth || 1280, height: host.innerHeight || 800 };
}

/** Calls back when Steam's window changes size or scale. Event based. */
export function watchViewport(onChange: () => void): () => void {
  const host = hostWindow();
  host.addEventListener("resize", onChange);
  let query: MediaQueryList | null = null;
  const rescaled = () => { listen(); onChange(); };
  const listen = () => {
    query?.removeEventListener("change", rescaled);
    query = host.matchMedia?.(`(resolution: ${host.devicePixelRatio || 1}dppx)`) ?? null;
    query?.addEventListener("change", rescaled);
  };
  listen();
  return () => { host.removeEventListener("resize", onChange); query?.removeEventListener("change", rescaled); };
}

export function keyboardManager(): any {
  return mainWindow()?.m_VirtualKeyboardManager ?? null;
}

// Twitch and Kick live video need H.264 streaming, which Steam keeps locked
// until something asks for it (Steam does the same for its own broadcasts).
const H264 = 'video/mp4; codecs="avc1.42E01E"';
const h264Ready = () => { try { return window.MediaSource?.isTypeSupported?.(H264) === true; } catch { return false; } };
export async function ensureH264(): Promise<boolean> {
  if (h264Ready()) return true;
  const remotePlay = (window as any).SteamClient?.RemotePlay;
  if (typeof remotePlay?.UnlockH264 !== "function") return false;
  try { remotePlay.UnlockH264(); } catch { return false; }
  // Steam applies it within a few hundred milliseconds; bounded wait, once.
  for (let waited = 0; waited < 3000 && !h264Ready(); waited += 100) await new Promise((r) => setTimeout(r, 100));
  return h264Ready();
}

/** Opens Steam's own browser (the "external web" screen) on ``url``. */
export function openSteamBrowser(url: string): void {
  try { Navigation.CloseSideMenus(); } catch { /* menus already closed */ }
  Navigation.NavigateToExternalWeb(url);
}

/** Whether Steam is showing its browser screen right now. */
export function onSteamBrowser(): boolean {
  const path = mainWindow()?.m_history?.location?.pathname;
  return typeof path === "string" && /^\/(?:routes\/)?externalweb\/?$/.test(path);
}

/** Leaves Steam's browser screen, if it is the one showing. */
export function leaveSteamBrowser(): void {
  if (onSteamBrowser()) Navigation.NavigateBack();
}

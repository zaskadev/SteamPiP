// Signing in to a service (music or video) in Steam's browser. Once the service says the
// session is ready, the browser closes and the plugin's menu opens again where
// the user left it, instead of leaving a blank page behind.
import { addEventListener, removeEventListener } from "@decky/api";
import { Navigation, QuickAccessTab, Router } from "@decky/ui";
import { PLUGIN_NAME } from "../settings/decky.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const mainWindow = (): any => (Router as any)?.WindowStore?.GamepadUIMainWindowInstance ?? null;

let pending: (() => void) | null = null;

/** Opens ``url`` in Steam's browser and closes it when ``doneEvent`` arrives from the backend (at most 15 minutes). */
export function signInInBrowser(url: string, doneEvent: string, onDone?: () => void) {
  pending?.();
  const main = mainWindow();
  const origin: string | undefined = main?.m_locationPathname;
  let finished = false;
  const stop = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    removeEventListener(doneEvent, done);
    if (pending === stop) pending = null;
  };
  const done = () => {
    stop();
    onDone?.();
    const now = mainWindow();
    // Only leave the browser: never send the user back from a screen they moved to.
    if (!origin || origin === "/externalweb" || !now || now.m_locationPathname !== "/externalweb" || typeof now.NavigateBackToRoute !== "function") return;
    if (!Array.isArray(now.m_arrBackstack) || !now.m_arrBackstack.includes(origin)) return;
    now.NavigateBackToRoute(origin);
    (window as any).DeckyPluginLoader?.deckyState?.setActivePlugin?.(PLUGIN_NAME);
    Navigation.OpenQuickAccessMenu(QuickAccessTab.Decky);
  };
  const timer = setTimeout(stop, 15 * 60 * 1000);
  addEventListener(doneEvent, done);
  pending = stop;
  Navigation.NavigateToExternalWeb(url);
}

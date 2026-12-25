// Apple Music: catalogue and sound from Apple's own web player in a hidden
// Google Chrome, which the plugin's backend opens while Apple Music is in use
// (backend/applemusic.py), and the installation of that Chrome (backend/chrome.py).
import { addEventListener, call, removeEventListener, toaster } from "@decky/api";
import { useEffect, useSyncExternalStore } from "react";
import { backendCatalog, backendService, registerBackendEngine } from "./backendService.ts";

export const applemusic = backendService("applemusic");
export const applemusicCatalog = backendCatalog(applemusic);

registerBackendEngine("apple", applemusic, "applemusic_event");

// Google Chrome --------------------------------------------------------------------

export interface ChromeState { installed: boolean; busy: "" | "installing" | "removing"; problem: "" | "installing" | "removing" }

let chrome: ChromeState | null = null;
const listeners = new Set<() => void>();
const publish = (value: ChromeState) => { chrome = value; listeners.forEach((listener) => listener()); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const ask = (action: "status" | "install" | "uninstall") => call<[string], ChromeState>("chrome", action).then(publish);

type Outcome = "chrome.installed" | "chrome.removed" | "chrome.installFailed" | "chrome.removeFailed";
export const chromeOutcome = ({ installed, problem }: ChromeState): Outcome =>
  problem === "installing" ? "chrome.installFailed" : problem === "removing" ? "chrome.removeFailed" : installed ? "chrome.installed" : "chrome.removed";

/** Says how installing or removing it ended, even with the menu closed. Returns the stop. */
export function watchChrome(text: (key: Outcome) => string): () => void {
  const listener = (state: ChromeState) => {
    publish(state);
    toaster.toast({ title: "Steam PiP", body: text(chromeOutcome(state)) });
  };
  addEventListener<[ChromeState]>("chrome_event", listener);
  return () => { removeEventListener<[ChromeState]>("chrome_event", listener); };
}

export function useChrome(): ChromeState | null {
  useEffect(() => { void ask("status").catch(() => {}); }, []);
  return useSyncExternalStore(subscribe, () => chrome);
}
export const installChrome = () => ask("install");
export const uninstallChrome = () => ask("uninstall");

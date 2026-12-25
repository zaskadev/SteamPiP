// What GitHub says about new versions. Asked when the panel opens; the
// plugin's server asks GitHub at most once a day.
import { call } from "@decky/api";
import { useEffect, useSyncExternalStore } from "react";
import { PLUGIN_NAME } from "./decky.ts";

export interface Release { version: string; notes: string; artifact: string; hash: string }
export interface UpdateStatus { current: string; release: Release | null; notify: boolean; error: "none" | "failed" | null }

let status: UpdateStatus | null = null;
let pending: Promise<UpdateStatus | null> | null = null;
const listeners = new Set<() => void>();
const publish = (value: UpdateStatus | null) => { status = value; listeners.forEach((listener) => listener()); return value; };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function checkUpdates(force = false): Promise<UpdateStatus | null> {
  pending ??= call<[boolean], UpdateStatus>("updates_check", force)
    .then(publish, () => publish(status ? { ...status, error: "failed" } : null))
    .finally(() => { pending = null; });
  return pending;
}

export function useUpdates(): UpdateStatus | null {
  useEffect(() => { void checkUpdates(); }, []);
  return useSyncExternalStore(subscribe, () => status);
}

export async function ignoreUpdate(version: string): Promise<void> {
  publish(await call<[string], UpdateStatus>("updates_ignore", version));
}

/** Decky downloads it, checks its SHA-256, asks the user and reloads the plugin. */
export async function installUpdate(release: Release): Promise<void> {
  const backend = (window as unknown as { DeckyBackend?: { callable?: (route: string) => (...args: unknown[]) => Promise<unknown> } }).DeckyBackend;
  if (typeof backend?.callable !== "function") throw new Error("installer");
  await backend.callable("utilities/install_plugin")(release.artifact, PLUGIN_NAME, release.version, release.hash, 2);
}

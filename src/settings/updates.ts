// What GitHub says about new versions. Asked when the interface starts, and when the
// panel opens: then the server goes to GitHub at most once a day.
import { call } from "../api.ts";
import { useEffect, useSyncExternalStore } from "react";
import { untilAnswered } from "./retry.ts";

export interface Release { version: string; notes: string; artifact: string; hash: string }
export interface UpdateStatus { current: string; release: Release | null; notify: boolean; error: "none" | "failed" | null }

let status: UpdateStatus | null = null;
let pending: Promise<UpdateStatus | null> | null = null;
const listeners = new Set<() => void>();
const publish = (value: UpdateStatus | null) => { status = value; listeners.forEach((listener) => listener()); return value; };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function checkUpdates(force = false, started = false): Promise<UpdateStatus | null> {
  pending ??= call<[boolean, boolean], UpdateStatus>("updates_check", force, started)
    .then(publish, () => publish(status ? { ...status, error: "failed" } : null))
    .finally(() => { pending = null; });
  return pending;
}

/** The console, Steam or Decky has restarted: asks without waiting for the panel. Returns the stop. */
export const checkAtStart = (): () => void => untilAnswered(async () => {
  // The panel's own question is answered from what is already known: this one goes after it, never instead of it.
  while (pending) await pending;
  const answer = await checkUpdates(false, true);
  return !!answer && answer.error !== "failed";
});

export function useUpdates(): UpdateStatus | null {
  useEffect(() => { void checkUpdates(); }, []);
  return useSyncExternalStore(subscribe, () => status);
}

export async function ignoreUpdate(version: string): Promise<void> {
  publish(await call<[string], UpdateStatus>("updates_ignore", version));
}

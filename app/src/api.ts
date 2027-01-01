// This version's side of the shared src/api.ts: our own line with loader.py (see boot.ts), and our own notices.
import { showNotice } from "./notice.ts";
/* eslint-disable @typescript-eslint/no-explicit-any */
const line = () => (window as any).__steamPip;
export const call = (method: string, ...args: any[]) => line().call(method, args);
export const addEventListener = (name: string, listener: any) => {
  const all = line().listeners;
  if (!all.has(name)) all.set(name, new Set());
  all.get(name).add(listener);
  return listener;
};
export const removeEventListener = (name: string, listener: any) => { line().listeners.get(name)?.delete(listener); };
export const toaster = {
  toast({ title, body }: { title: unknown; body: unknown }) {
    const host = (window as any).SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow;
    if (host) showNotice(host, String(title), String(body));
  },
};

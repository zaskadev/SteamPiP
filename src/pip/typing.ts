// Typing into the PiP with Steam's on-screen keyboard. Steam loses keys when
// it types into a browser view ("hola" became "h", 2026-12-15), so while the
// keyboard writes into a field of the PiP, its keys go to the page through the
// backend, in order. Everything else stays with Steam. Active only while the
// keyboard is on screen over an open PiP.
import { call } from "@decky/api";
import { keyboardManager } from "../steam/steam.ts";
import { typedByPip } from "./keys.ts";

type Manager = {
  DispatchKeypress(key: string, ...rest: unknown[]): void;
  m_ActiveElementProps?: unknown;
  m_fnVROnTextEnteredOverride?: unknown;
  OnTextEntered?: { Dispatch?: (key: string) => void };
};

/** Starts when the keyboard appears; returns the stop for when it goes away. */
export function typeIntoPip(token: string): () => void {
  const manager = keyboardManager() as Manager | null;
  if (typeof manager?.DispatchKeypress !== "function") return () => {};
  let active = true, owned = false;
  let props: unknown = null;
  let queue: Promise<unknown> = Promise.resolve();
  const original = manager.DispatchKeypress;
  const hadOwn = Object.prototype.hasOwnProperty.call(manager, "DispatchKeypress");

  const wrapper = function (this: Manager, key: string, ...rest: unknown[]) {
    const current = this.m_ActiveElementProps;
    // Only the keyboard session that started over the PiP's field.
    if (!active || !owned || this.m_fnVROnTextEnteredOverride || !current || !typedByPip(key) || (props && props !== current)) {
      return original.call(this, key, ...rest);
    }
    props = current;
    this.OnTextEntered?.Dispatch?.(key);
    const native = () => { if (active) original.call(this, key, ...rest); };
    queue = queue.then(() => call<[string, string], { ok: boolean }>("pip_type_key", token, key))
      .then((result) => { if (!result?.ok) native(); }, native);
  };
  manager.DispatchKeypress = wrapper;

  void call<[string], { ok: boolean; field: boolean }>("pip_typing_begin", token).then((result) => {
    if (!active || !result?.field) return;
    owned = true;
    props = manager.m_ActiveElementProps ?? null;
  }, () => {});

  return () => {
    if (!active) return;
    active = false;
    if (manager.DispatchKeypress === wrapper) {
      if (hadOwn) manager.DispatchKeypress = original;
      else delete (manager as Partial<Manager>).DispatchKeypress;
    }
    // Let the last keys arrive before the field is released.
    if (owned) void queue.then(() => call("pip_typing_end", token), () => {});
  };
}

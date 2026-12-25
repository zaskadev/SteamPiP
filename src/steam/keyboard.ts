// Follows Steam's on-screen keyboard: shown or hidden, top or bottom, height.
// Only Steam's own "keyboard shown" signal is subscribed while idle; the
// keyboard element is observed only while the keyboard is on screen.
import { findAllModules } from "@decky/ui";
import type { Keyboard } from "../pip/geometry.ts";
import { hostWindow, keyboardManager } from "./steam.ts";

export interface KeyboardState extends Keyboard { duration: number }
export const NO_KEYBOARD: KeyboardState = { showing: false, top: false, height: 0, duration: 300 };

// Steam's keyboard stylesheet modules. Steam has more than one that names a
// VirtualKeyboardContainer (only one of them is the keyboard on screen; taking
// the first left the PiP in the keyboard's way). Looking them up walks every
// Steam module (~250 ms on the Legion Go), so it happens once, the first time
// it is needed.
let keyboardClasses: string[] | undefined;
function containerClasses(): string[] {
  if (keyboardClasses !== undefined) return keyboardClasses;
  keyboardClasses = [];
  try {
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    const isStyles = (value: any) => typeof value?.VirtualKeyboardContainer === "string";
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    const modules = findAllModules((module: any) => [module, ...Object.values(module || {})].some(isStyles));
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    const names = modules.map((module: any) => [module, ...Object.values(module || {})].find(isStyles)?.VirtualKeyboardContainer);
    keyboardClasses = [...new Set(names.filter((name: unknown): name is string => typeof name === "string"))];
  } catch { keyboardClasses = []; }
  return keyboardClasses;
}

// Used only if the keyboard element cannot be found (Steam's keyboard is
// about 239 px of a 785 px Gaming Mode window).
const ESTIMATED_SHARE = 0.31;

export function watchKeyboard(onChange: (state: KeyboardState) => void): () => void {
  const manager = keyboardManager();
  const signal = manager?.m_bIsVirtualKeyboardShowing;
  if (typeof signal?.Subscribe !== "function") return () => {};
  const host = hostWindow();
  let active = true;
  let showing: boolean | null = null;
  let current = NO_KEYBOARD;
  let element: Element | null = null;
  let mount: { disconnect(): void } | null = null;
  let watchers: Array<{ disconnect(): void }> = [];
  let containers: Array<HTMLCollectionOf<Element>> | null = null;

  const publish = (next: KeyboardState) => {
    if (next.showing === current.showing && next.top === current.top && next.height === current.height) return;
    current = next;
    onChange(next);
  };
  const atTop = () => /^(center-top|upper-left|upper-right)$/.test(manager.KeyboardLocation || "");
  const measure = () => {
    if (!active || !signal.Value || !element) return;
    const height = Math.round(element.getBoundingClientRect().height);
    if (height <= 0) return;
    const seconds = Number.parseFloat(host.getComputedStyle(element).animationDuration) || 0.3;
    publish({ showing: true, top: atTop(), height, duration: Math.min(1000, seconds * 1000) });
  };
  const unwatch = () => { watchers.forEach((o) => o.disconnect()); watchers = []; };
  const stopObserving = () => { unwatch(); mount?.disconnect(); mount = null; element = null; };
  const attach = () => {
    const next = containers?.map((list) => list[0]).find(Boolean) ?? null;
    if (!active || !signal.Value || next === element) return;
    unwatch();
    element = next;
    if (!element) return;
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const Resize = (host as any).ResizeObserver, Mutation = (host as any).MutationObserver;
    if (Resize) { const o = new Resize(measure); o.observe(element); watchers.push(o); }
    if (Mutation) { const o = new Mutation(measure); o.observe(element, { attributes: true, attributeFilter: ["style", "class"] }); watchers.push(o); }
    measure();
  };
  const update = () => {
    if (!active) return;
    const next = Boolean(signal.Value);
    if (next === showing) return; // Steam repeats the value while typing
    showing = next;
    stopObserving();
    if (!next) { publish({ ...current, showing: false }); return; }
    const estimate = () => publish({ showing: true, top: atTop(), height: Math.round(host.innerHeight * ESTIMATED_SHARE), duration: 300 });
    const names = containerClasses();
    if (!names.length) { estimate(); return; }
    containers ??= names.map((name) => host.document.getElementsByClassName(name));
    const Mutation = (host as any).MutationObserver;
    if (Mutation) {
      // While shown, follow the keyboard if Steam mounts or replaces it.
      mount = new Mutation(attach);
      (mount as any).observe(host.document.body, { childList: true, subtree: true });
    }
    attach();
    // Not found yet: move out of the way of a keyboard of the usual size.
    host.setTimeout(() => { if (active && showing && signal.Value && !element) estimate(); }, 500);
  };
  const registration = signal.Subscribe(update);
  update();
  return () => { active = false; registration?.Unsubscribe?.(); stopObserving(); };
}

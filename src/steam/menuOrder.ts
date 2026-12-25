// Steam's Quick Access menu: whether it is open, and its place above or below
// the PiP. Steam puts it over every other window each time it opens; this tells
// right when, so that the PiP can go back on top at once and is never seen
// behind the menu.
//
// Steam does not hand out the menu's view, so it is looked for, once, in its
// React tree. If a Steam update hides it nothing breaks: the plugin's own panel
// is used instead (see PipHost.tsx).

import type { Bounds } from "../pip/geometry.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Fiber = { return: Fiber | null; child: Fiber | null; sibling: Fiber | null; memoizedState: any; stateNode: any };
export interface MenuView {
  SetWindowStackingOrder(order: number): void;
  GetBounds?(): Bounds | Promise<Bounds>;
}
export interface Menu { view: MenuView; window: Window }

export const ON_TOP = 1; // Steam's window stacking order

const MAX_FIBERS = 50000;
const MAX_HOOKS = 60;

function rootFiber(page: Document): Fiber | null {
  for (const element of page.querySelectorAll("*")) {
    const key = Object.keys(element).find((name) => name.startsWith("__reactContainer$") || name.startsWith("__reactFiber$"));
    if (!key) continue;
    let fiber = (element as any)[key] as Fiber;
    while (fiber.return) fiber = fiber.return;
    return fiber.stateNode?.current ?? fiber;
  }
  return null;
}

function menuIn(value: any): Menu | null {
  if (!value || typeof value !== "object" || typeof value.GetBrowserView !== "function") return null;
  const window = value.GetViewWindow?.();
  if (!String(window?.name).startsWith("QuickAccess")) return null;
  const view = value.GetBrowserView();
  return typeof view?.SetWindowStackingOrder === "function" ? { view, window } : null;
}

export function findMenuIn(root: Fiber | null): Menu | null {
  const pending = [root];
  for (let seen = 0; pending.length && seen < MAX_FIBERS; seen++) {
    const fiber = pending.pop();
    if (!fiber) continue;
    let hook = fiber.memoizedState;
    for (let i = 0; i < MAX_HOOKS && hook && typeof hook === "object" && "next" in hook; i++, hook = hook.next) {
      const menu = menuIn(hook.memoizedState);
      if (menu) return menu;
    }
    pending.push(fiber.sibling, fiber.child);
  }
  return null;
}

/** Calls back right after Steam raises ``view``, until the returned function is called. */
export function afterRaise(view: MenuView, run: () => void): () => void {
  const original = view.SetWindowStackingOrder;
  let active = true;
  const wrapped = function (this: MenuView, order: number) {
    original.call(this, order);
    if (active) run();
  };
  view.SetWindowStackingOrder = wrapped;
  return () => {
    active = false; // somebody else may have wrapped it after us
    if (view.SetWindowStackingOrder === wrapped) view.SetWindowStackingOrder = original;
  };
}

export function findMenu(host: Window): Menu | null {
  try { return findMenuIn(rootFiber(host.document)); } catch (error) {
    console.error("[Steam PiP] looking for Steam's menu failed", error);
    return null;
  }
}

/**
 * Where the menu's window is inside Steam's. Asked to Steam and not worked out
 * from the page's screenX/screenY, which stay at 0,0 for a while after Steam
 * starts, with the menu already open at the right.
 */
export async function menuOrigin(view: MenuView | null, menu: Window, host: Window): Promise<{ x: number; y: number }> {
  try {
    const bounds = await view?.GetBounds?.();
    if (bounds && bounds.width > 0 && Number.isFinite(bounds.x) && Number.isFinite(bounds.y)) return { x: bounds.x, y: bounds.y };
  } catch { /* not in this version of Steam */ }
  return { x: menu.screenX - host.screenX, y: menu.screenY - host.screenY };
}

/** Steam hides the menu's page while the menu is closed. */
export const isMenuOpen = (menu: Menu | null): boolean => !!menu && !menu.window.document.hidden;
export function watchMenu(menu: Menu | null, onChange: () => void): () => void {
  const page = menu?.window.document;
  page?.addEventListener("visibilitychange", onChange);
  return () => page?.removeEventListener("visibilitychange", onChange);
}

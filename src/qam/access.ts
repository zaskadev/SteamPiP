// Steam PiP's own tab on the Quick Access menu's side rail, through Decky's
// tab registry. Nothing of Steam is patched; without the registry there is no
// shortcut and the switch stays off.
import { createElement, useEffect, type ReactNode } from "react";
import { arrangeTabs, redrawn, tabsIn, type RenderedTab } from "./arrange.ts";
import { closePositionEditor } from "./editor.ts";

export const QAM_TAB_ID = 1742302;

type Tab = { id: unknown };
interface Registry {
  add(tab: object): void;
  removeById(id: number): void;
}
// Up to Decky 3 the registry holds the tabs and draws them itself.
type ListRender = ((this: ListRegistry, existing: RenderedTab[], visible: boolean) => unknown) & { original?: ListRender };
interface ListRegistry extends Registry { tabs: Tab[]; render: ListRender }
// Since Decky 4 they are in a state drawn by a component inside the menu.
interface StateRegistry extends Registry { qamState: { publicState(): { tabs: Tab[] }; notifyUpdate(): void } }

function registry(): ListRegistry | StateRegistry | null {
  const hook = (window as unknown as { __TABS_HOOK_INSTANCE?: Partial<ListRegistry & StateRegistry> }).__TABS_HOOK_INSTANCE;
  if (typeof hook?.add !== "function" || typeof hook.removeById !== "function") return null;
  if (Array.isArray(hook.tabs) && typeof hook.render === "function") return hook as ListRegistry;
  return typeof hook.qamState?.notifyUpdate === "function" && typeof hook.qamState.publicState === "function"
    && Array.isArray(hook.qamState.publicState().tabs) ? hook as StateRegistry : null;
}

export const qamAccessAvailable = () => registry() !== null;

type OwnTab = { title: null; icon: ReactNode; content: ReactNode };
type Position = () => number | "last";

/** Adds the tab; ``position()`` is 1-based, or "last". Returns the removal. */
export function registerQamAccess(tab: OwnTab, position: Position): (() => void) | null {
  const hook = registry();
  if (!hook) return null;
  return "qamState" in hook ? registerInState(hook, tab, position) : registerInList(hook, tab, position);
}

function registerInList(hook: ListRegistry, tab: OwnTab, position: Position): (() => void) | null {
  if (hook.tabs.some((existing) => existing.id === QAM_TAB_ID)) return null;
  const original: ListRender = hook.render.original ?? hook.render;
  const render: ListRender = function (this: ListRegistry, existing, visible) {
    if (!visible) closePositionEditor();
    let result: unknown;
    arrangeTabs(existing, this.tabs.map((entry) => entry.id), QAM_TAB_ID, position, () => { result = original.call(this, existing, visible); });
    return result;
  };
  hook.render = render;
  try {
    hook.add({ ...tab, id: QAM_TAB_ID });
  } catch {
    if (hook.render === render) hook.render = original;
    return null;
  }
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    closePositionEditor();
    hook.removeById(QAM_TAB_ID);
    // Keep rebuilding until the next render takes the old tab off the rail.
    const cleanup: ListRender = function (this: ListRegistry, existing, visible) {
      const result = render.call(this, existing, visible);
      if (hook.render === cleanup) hook.render = original;
      return result;
    };
    cleanup.original = original;
    if (hook.render === render) hook.render = cleanup;
  };
}

type Render = (props: { children: unknown }) => unknown;
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type Fiber = any;

/** Decky's component inside the menu: the one right under its tab state. */
function deckyFibers(): Fiber[] {
  const root = document.getElementById("root");
  const key = root && Object.keys(root).find((name) => name.startsWith("__reactContainer$"));
  const found: Fiber[] = [];
  // React keeps two trees and swaps them: always read the one on screen.
  const container: Fiber = key ? (root as Fiber)[key] : null;
  const pending: Fiber[] = container ? [container.stateNode?.current ?? container] : [];
  for (let count = 0; pending.length && count < 200_000; count++) {
    const fiber = pending.pop();
    if (!fiber) continue;
    const state = fiber.return?.memoizedProps?.value;
    if (typeof fiber.elementType === "function" && typeof state?.addPatch === "function" && typeof state.removeById === "function") found.push(fiber);
    pending.push(fiber.sibling, fiber.child);
  }
  return found;
}

function registerInState(hook: StateRegistry, tab: OwnTab, position: Position): (() => void) | null {
  const tabs = () => hook.qamState.publicState().tabs;
  if (tabs().some((existing) => existing.id === QAM_TAB_ID)) return null;
  let removed = false;
  // Decky's component, wrapped where it is mounted, the way Decky itself
  // reaches a menu already drawn. ``elementType`` always keeps the original.
  const wrappers = new Map<Render, Render>();
  const wrap = (original: Render): Render => {
    const known = wrappers.get(original);
    if (known) return known;
    const render: Render = (props) => {
      const existing = tabsIn(props.children);
      if (!existing) return original(props);
      let result: unknown;
      const changed = arrangeTabs(existing, tabs().map((entry) => entry.id), QAM_TAB_ID, position, () => { result = original(props); });
      if (removed) setTimeout(detach);
      return changed && result === props.children ? redrawn(result, existing) : result;
    };
    wrappers.set(original, render);
    return render;
  };
  const each = (action: (fiber: Fiber) => boolean) => {
    let changed = false;
    for (const fiber of deckyFibers()) {
      for (const copy of [fiber, fiber.alternate]) if (copy && action(copy)) changed = true;
    }
    return changed;
  };
  const attach = () => each((fiber) => {
    const render = wrap(fiber.elementType);
    if (fiber.type === render) return false;
    fiber.type = render;
    return true;
  });
  const detach = () => void each((fiber) => {
    if (fiber.type !== wrappers.get(fiber.elementType)) return false;
    fiber.type = fiber.elementType;
    return true;
  });
  // Steam can mount the menu later, or again: our own icon notices it.
  function Icon() {
    // Decky listens for changes from an effect that runs after this one.
    useEffect(() => { if (!removed && attach()) queueMicrotask(() => hook.qamState.notifyUpdate()); }, []);
    return tab.icon;
  }
  try {
    attach();
    hook.add({ ...tab, icon: createElement(Icon), id: QAM_TAB_ID });
  } catch {
    detach();
    return null;
  }
  return () => {
    if (removed) return;
    removed = true;
    closePositionEditor();
    hook.removeById(QAM_TAB_ID);
  };
}

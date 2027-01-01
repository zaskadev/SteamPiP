// Steam PiP without Decky: puts its tab in Steam's quick menu and
// keeps its floating window mounted.
import { afterPatch, createReactTreePatcher, findInReactTree, findModuleScopeByVar, getReactRoot, QuickAccessTab } from "@decky/ui";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { layers, pip, start as startSteamPip } from "../../src/app.tsx";
import { redrawn, tabsIn } from "../../src/qam/menuTree.ts";
import { QAM_TAB_ID } from "../../src/qam/tabId.ts";
import { findMenu, isMenuOpen } from "../../src/steam/menuOrder.ts";
import { closeNotice } from "./notice.ts";
import { tellUpdated } from "./updated.ts";
import { dropTab, onTabChange, placeTab } from "./tab.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const w = window as any;
const line = w.__steamPip;
const gamingWindow = (): Window | null => w.SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow ?? null;

let clear = () => {};
/** Steam PiP's own components, until ``clear``. */
function Layers(): ReactNode {
  const [on, set] = useState(true);
  useEffect(() => { clear = () => set(false); }, []);
  return on ? <><layers.pip /><layers.tab /></> : null;
}

function mount(place: HTMLElement): (() => void) | string {
  const names = ["QuickAccessMenuBrowserView", "QuickAccessMenuEmbedded"];
  const isMenu = (e: any) => names.some((name) => e?.type?.toString?.()?.includes(name));
  const scope = findModuleScopeByVar((e: any) => e?.type?.toString?.()?.includes(names[0]));
  const menus: any[] = Object.values(scope ?? {}).filter(isMenu);
  if (!menus.length) return "Steam's quick menu was not found";
  let ended = false;
  const patcher = createReactTreePatcher(
    [(tree: any) => findInReactTree(tree, (node: any) => node?.props?.onFocusNavDeactivated)],
    (args: any[], ret: any) => {
      const tabs = tabsIn(ret) as any[] | null;
      if (!tabs) {
        line.problem = "the menu's tabs were not found";
        return ret;
      }
      const changed = placeTab(tabs, args[0]?.visible);
      if (ended) setTimeout(unpatch);
      return changed ? redrawn(ret, tabs) : ret;
    }, "SteamPiP");
  const patches = menus.map((menu) => afterPatch(menu, "type", (args: any[], ret: any) => {
    const tree = patcher(args, ret);
    if (ended) return tree;
    return <>{tree}{createPortal(<Layers />, place)}</>;
  }));
  // The menu is already on screen: swap the copy that is mounted.
  const node = findInReactTree(getReactRoot(document.getElementById("root") as any), (n: any) => menus.includes(n.elementType));
  const swap = () => { for (const copy of [node, node?.alternate]) if (copy) copy.type = copy.elementType.type; };
  swap();
  line.menuMounted = !!node;
  const redraw = () => {
    // The menu watches Steam's state through MobX: ringing that same bell draws it
    // again. Asking a component above is not enough, those in between stop it.
    for (let hook = node?.memoizedState; hook; hook = hook.next) {
      const watch = hook.memoizedState?.current;
      if (typeof watch?.onStoreChange !== "function" || typeof watch.stateVersion !== "symbol") continue;
      watch.stateVersion = Symbol();
      watch.onStoreChange();
      return;
    }
    let up = node;
    while (up && !(up.stateNode?.forceUpdate)) up = up.return;
    up?.stateNode?.forceUpdate?.();
  };
  let done = false;
  function unpatch() {
    if (done) return;
    done = true;
    patches.forEach((patch) => patch.unpatch());
    swap();
  }
  onTabChange(redraw);
  redraw();
  // Drawing the menu again takes the icon off, and the patch goes with it.
  return () => {
    ended = true;
    onTabChange(() => {});
    place.remove();
    dropTab();
    redraw();
  };
}

/** Restarted with the menu open on our tab: without it Steam went to another one, but
    keeps ours as the chosen one, so choosing it does nothing until it changes. */
function chooseAgain(screen: Window) {
  const menu = w.SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance?.MenuStore;
  if (menu?.GetQuickAccessTab?.() !== QAM_TAB_ID || !isMenuOpen(findMenu(screen))) return;
  menu.SetQuickAccessTab(QuickAccessTab.Settings);
  setTimeout(() => menu.SetQuickAccessTab(QAM_TAB_ID), 150);
}

function start() {
  const host = gamingWindow();
  if (!host) return { ok: false, retry: true, error: "Steam is not in Gaming Mode" };
  // Its own place in the Gaming Mode window, so Steam's routes are not touched.
  const place = host.document.createElement("div");
  place.id = "steam-pip-root";
  host.document.body.append(place);
  const unmount = mount(place);
  if (typeof unmount === "string") {
    place.remove();
    return { ok: false, error: unmount };
  }
  line.pip = pip; // notice.ts keeps clear of it
  const stopSteamPip = startSteamPip();
  chooseAgain(host);
  line.updated = (version: string, done: boolean) => void tellUpdated(host, version, done);
  line.healthy = () => place.isConnected && gamingWindow() === host;
  line.stop = () => {
    line.stop = null; // only once
    closeNotice();
    try { stopSteamPip(); clear(); } finally { unmount(); }
  };
  return { ok: true, menuMounted: line.menuMounted };
}
w.__steamPipStart = start;

// Always mounted. While a PiP is open it keeps Steam showing extra
// views during games and draws the window's shadow.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useText } from "../i18n/useText.ts";
import type { SettingsStore } from "../settings/store.ts";
import { useSettings } from "../settings/useSettings.ts";
import { keepLayerOverGame } from "../steam/composition.ts";
import { afterRaise, findMenu, isMenuOpen, ON_TOP, watchMenu } from "../steam/menuOrder.ts";
import { hostWindow, mainWindow, viewportOf } from "../steam/steam.ts";
import type { PipController } from "./controller.ts";
import { isDialogOpen, subscribeDialogs } from "./dialogs.ts";
import { marginOf, widthRange } from "./geometry.ts";
import { Handles } from "./Handles.tsx";
import { isPanelVisible, panelWindow, subscribePanelVisibility } from "./panelVisibility.ts";

function shadowFor(strength: number): string {
  const t = (Math.min(100, Math.max(20, strength)) - 20) / 80;
  return [
    `0 0 ${Math.round(16 + 32 * t)}px ${Math.round(1 + 5 * t)}px rgba(0, 0, 0, ${(0.25 + 0.35 * t).toFixed(2)})`,
    `0 0 ${Math.round(8 + 18 * t)}px ${Math.round(1 + 3 * t)}px rgba(0, 0, 0, ${(0.35 + 0.35 * t).toFixed(2)})`,
    `0 0 ${Math.round(4 + 8 * t)}px rgba(0, 0, 0, ${(0.45 + 0.35 * t).toFixed(2)})`,
  ].join(", ");
}

function OpenPip({ pip, settings }: { pip: PipController; settings: SettingsStore }) {
  useEffect(() => keepLayerOverGame(mainWindow()), []);
  const state = useSyncExternalStore(pip.subscribe, pip.get);
  const { shadow, shadowStrength, touchControls, overMenu: preferred } = useSettings(settings);
  const panelVisible = useSyncExternalStore(subscribePanelVisibility, isPanelVisible);
  const panelMenu = useSyncExternalStore(subscribePanelVisibility, panelWindow);
  const t = useText(settings);
  const shadowRef = useRef<HTMLDivElement>(null);
  const ready = state.phase === "ready";
  // Big, it would cover the whole menu.
  const overMenu = preferred && !state.controlling;
  const hidden = useSyncExternalStore(subscribeDialogs, isDialogOpen) || state.hidden;
  const win = ready && !hidden ? pip.window() : null;
  // The handles show while Steam's menu is open, on any of its tabs. Without the
  // menu's window, only with the plugin's own panel.
  const steamMenu = useMemo(() => (win ? findMenu(hostWindow()) : null), [win]);
  const menuOpen = useSyncExternalStore(
    useCallback((changed: () => void) => watchMenu(steamMenu, changed), [steamMenu]), () => isMenuOpen(steamMenu));
  const menu = menuOpen ? steamMenu!.window : panelMenu;

  // The shadow steps aside while a finger moves the window, and comes back
  // just after (as before).
  const [dragging, setDragging] = useState(false);
  const [shadowBack, setShadowBack] = useState(true);
  useEffect(() => {
    if (dragging) { setShadowBack(false); return; }
    const timer = setTimeout(() => setShadowBack(true), 100);
    return () => clearTimeout(timer);
  }, [dragging]);
  const limits = useCallback(() => {
    const { keepMargin } = settings.get();
    const range = widthRange(viewportOf(), keepMargin);
    return { margin: marginOf(keepMargin), minWidth: range.min, maxWidth: range.max };
  }, [settings]);

  // The shadow follows the window directly, frame by frame, without React.
  useEffect(() => {
    const win = pip.window();
    const element = shadowRef.current;
    if (!win || !element) return;
    const follow = (b: { x: number; y: number; width: number; height: number }) => {
      Object.assign(element.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.width}px`, height: `${b.height}px` });
    };
    if (win.bounds) follow(win.bounds);
    requestAnimationFrame(() => { element.style.opacity = "1"; });
    return win.onBounds(follow);
  }, [ready, shadow, hidden]);

  // Over Steam's menu or behind it, as the user prefers.
  useEffect(() => {
    if (!win || !steamMenu) return undefined;
    if (!overMenu) { steamMenu.view.SetWindowStackingOrder(ON_TOP); return undefined; }
    win.raise();
    return afterRaise(steamMenu.view, () => win.raise());
  }, [win, steamMenu, overMenu]);
  // In case that ever stops working: also when the menu shows and when its
  // window gets the focus.
  useEffect(() => {
    if (!win || !menu || !overMenu) return undefined;
    const raise = () => win.raise();
    raise();
    menu.addEventListener("focus", raise);
    return () => menu.removeEventListener("focus", raise);
  }, [win, menu, overMenu]);

  if (!win) return null;
  return (
    <>
      {shadow && <div ref={shadowRef} style={{ visibility: shadowBack ? "visible" : "hidden",
      position: "fixed", boxSizing: "border-box", pointerEvents: "none", borderRadius: 4, zIndex: 500,
      boxShadow: shadowFor(shadowStrength), opacity: 0,
      transition: "opacity 1.4s cubic-bezier(0.25, 0.1, 0.25, 1), box-shadow 0.2s ease",
      }} />}
      {touchControls && !state.controlling && (menuOpen || panelVisible) && (
        <Handles win={win} menu={menu === hostWindow() ? null : menu}
          menuView={menuOpen ? steamMenu!.view : null} limits={limits} onDragging={setDragging} onCommit={(b) => pip.commitBounds(b)}
          labels={{ move: t("pip.moveHandle"), resize: t("pip.resizeHandle") }} />
      )}
    </>
  );
}

export function PipHost({ pip, settings }: { pip: PipController; settings: SettingsStore }) {
  const { phase } = useSyncExternalStore(pip.subscribe, pip.get);
  return phase === "loading" || phase === "ready" ? <OpenPip pip={pip} settings={settings} /> : null;
}

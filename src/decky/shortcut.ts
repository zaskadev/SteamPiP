// Turning the menu shortcut on or off, from the settings screen.
import { Router } from "@decky/ui";
import { PLUGIN_NAME } from "./name.ts";
import { readQamPosition } from "../qam/editor.ts";
import { refreshQam } from "../qam/refresh.ts";
import { QAM_TAB_ID } from "../qam/tabId.ts";
import type { SettingsStore } from "../settings/store.ts";

const DECKY_TAB = 999;
const visibleToggle = (doc: Document) => [...doc.querySelectorAll<HTMLElement>('[data-pip-focus="settings-toggle-qam"]')]
  .find((node) => node.getBoundingClientRect().width > 0) ?? null;

/** False when the rail could not be redrawn now: it changes the next time the menu opens. */
export async function changeQamShortcut(doc: Document, settings: SettingsStore, enabled: boolean): Promise<boolean> {
  const view = doc.defaultView!;
  const frame = () => new Promise((resolve) => view.requestAnimationFrame(resolve));
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  const menu = (Router as any)?.WindowStore?.GamepadUIMainWindowInstance?.MenuStore;
  if (!enabled && menu?.GetQuickAccessTab?.() === QAM_TAB_ID) {
    // Removing the tab being shown would leave an empty menu: carry on in
    // Steam PiP's panel inside Decky's tab first.
    const decky = (window as unknown as { DeckyPluginLoader?: { deckyState?: { setActivePlugin?: (name: string) => void } } }).DeckyPluginLoader?.deckyState;
    if (typeof decky?.setActivePlugin !== "function" || typeof menu.SetQuickAccessTab !== "function") return false;
    decky.setActivePlugin(PLUGIN_NAME);
    menu.SetQuickAccessTab(DECKY_TAB);
    for (let i = 0; i < 32; i++) {
      await frame();
      if (i > 1 && visibleToggle(doc)) break;
    }
  }
  settings.update({ qamShortcut: enabled });
  // The tab is added or removed by an effect after the next render.
  await frame();
  await frame();
  const control = visibleToggle(doc);
  return control ? refreshQam(control, () => {
    let present = false;
    try { readQamPosition(doc); present = true; } catch { /* not on the rail */ }
    return present === enabled;
  }) : false;
}

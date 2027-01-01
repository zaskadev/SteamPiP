// Decky's side of src/host.ts. Everything that only the plugin needs is in this folder.
import { Navigation, QuickAccessTab } from "@decky/ui";
import type { Host } from "../host.ts";
import { PLUGIN_NAME } from "./name.ts";
import { replaceOldPanel, type DeckyState } from "./openPanel.ts";
import { moveFirstInDecky } from "./order.ts";
import { changeQamShortcut } from "./shortcut.ts";
import { qamAccessAvailable, registerQamAccess } from "./tab.ts";

interface DeckyWindow {
  DeckyPluginLoader?: { deckyState?: DeckyState };
  DeckyBackend?: { callable?: (route: string) => (...args: unknown[]) => Promise<unknown> };
}
const decky = window as unknown as DeckyWindow;

export const host: Host = {
  addTab: registerQamAccess,
  shortcut: { available: qamAccessAvailable, change: changeQamShortcut },
  moveFirst: moveFirstInDecky,
  openPanel() {
    decky.DeckyPluginLoader?.deckyState?.setActivePlugin?.(PLUGIN_NAME);
    Navigation.OpenQuickAccessMenu(QuickAccessTab.Decky);
  },
  /** Decky downloads it, checks its SHA-256, asks the user and reloads the plugin. */
  async installUpdate(release) {
    const backend = decky.DeckyBackend;
    if (typeof backend?.callable !== "function") throw new Error("installer");
    await backend.callable("utilities/install_plugin")(release.artifact, PLUGIN_NAME, release.version, release.hash, 2);
  },
  started: () => replaceOldPanel(decky.DeckyPluginLoader?.deckyState, PLUGIN_NAME),
};

// Steam PiP. SPDX-License-Identifier: GPL-3.0-only
// Decky entry point, only for the plugin. Steam PiP itself starts in app.tsx.
import { definePlugin, routerHook } from "@decky/api";
import { layers, panel, start } from "./app.tsx";
import { PLUGIN_NAME } from "./decky/name.ts";

export default definePlugin(() => {
  routerHook.addGlobalComponent(PLUGIN_NAME, layers.pip);
  routerHook.addGlobalComponent(PLUGIN_NAME + ":qam", layers.tab);
  const stop = start();
  return {
    name: PLUGIN_NAME,
    titleView: panel.title,
    content: panel.content,
    icon: panel.icon,
    onDismount() {
      stop();
      routerHook.removeGlobalComponent(PLUGIN_NAME + ":qam");
      routerHook.removeGlobalComponent(PLUGIN_NAME);
    },
  };
});

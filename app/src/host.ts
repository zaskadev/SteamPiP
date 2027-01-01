// This version's side of the shared src/host.ts: what the panel asks of whatever put it in Steam.
import { Navigation, type QuickAccessTab } from "@decky/ui";
import type { Host } from "../../src/host.ts";
import { QAM_TAB_ID } from "../../src/qam/tabId.ts";
import { call } from "./api.ts";
import { addTab } from "./tab.ts";

export const host: Host = {
  addTab,
  shortcut: null, // our icon is the only way in
  moveFirst: null,
  openPanel: () => Navigation.OpenQuickAccessMenu(QAM_TAB_ID as QuickAccessTab),
  installUpdate: (release) => call("update_install", release.version),
  started: () => () => {},
};

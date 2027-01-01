// Steam PiP's tab on the quick menu's rail. Decky's tabs, when Decky is there
// too, are never counted or moved.
import type { OwnTab, Position } from "../../src/host.ts";
import { closePositionEditor } from "../../src/qam/editor.ts";
import { QAM_TAB_ID } from "../../src/qam/tabId.ts";

interface Entry { key?: unknown }

let own: { entry: Entry; position: Position } | null = null;
let redraw = () => {};
export const onTabChange = (listener: () => void) => { redraw = listener; };

export function addTab({ title, icon, content }: OwnTab, position: Position): (() => void) | null {
  if (own) return null;
  const mine = own = { entry: { key: QAM_TAB_ID, title, tab: icon, panel: content } as Entry, position };
  redraw();
  return () => {
    if (own !== mine) return;
    own = null;
    closePositionEditor();
    redraw();
  };
}

/** The program is leaving: the next time the menu is drawn, our tab is not in it. */
export function dropTab(): void {
  own = null;
  closePositionEditor();
}

/** Puts our tab in its place in Steam's list, or takes it off. True when the list changed. */
export function placeTab(tabs: Entry[], visible: boolean): boolean {
  if (!visible) closePositionEditor();
  const before = [...tabs];
  const rest = tabs.filter((tab) => String(tab?.key) !== String(QAM_TAB_ID));
  if (own) {
    const wanted = own.position();
    rest.splice(wanted === "last" ? rest.length : Math.max(0, Math.min(wanted - 1, rest.length)), 0, own.entry);
  }
  if (rest.length === before.length && rest.every((tab, at) => tab === before[at])) return false;
  tabs.splice(0, tabs.length, ...rest);
  return true;
}

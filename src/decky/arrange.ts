// Puts Steam PiP's tab in its place in the list Decky draws on the menu's rail.

import type { RenderedTab } from "../qam/menuTree.ts";

/**
 * ``draw`` is Decky's own render over ``existing``. Decky compares only how
 * many tabs there are and then appends them all again, always at the end:
 * rebuild by key, keeping the panels already shown, and then move ours.
 * True when the list changed.
 */
export function arrangeTabs(
  existing: RenderedTab[], registeredIds: unknown[], own: unknown, position: () => number | "last", draw: () => void,
): boolean {
  const before = [...existing];
  const registered = new Set(registeredIds.map(String));
  const rendered = existing.filter((entry) => entry?.decky);
  const keys = new Set(rendered.map((entry) => String(entry.key)));
  if (rendered.length !== registered.size || keys.size !== registered.size || [...registered].some((key) => !keys.has(key))) {
    existing.splice(0, existing.length, ...existing.filter((entry) => !entry?.decky));
    draw();
    const previous = new Map(rendered.map((entry) => [String(entry.key), entry]));
    existing.forEach((entry, index) => { if (entry?.decky) existing[index] = previous.get(String(entry.key)) ?? entry; });
  }
  draw();
  const index = existing.findIndex((entry) => entry?.decky && String(entry.key) === String(own));
  if (index >= 0) {
    const wanted = position();
    const target = wanted === "last" ? existing.length - 1 : Math.min(wanted - 1, existing.length - 1);
    if (target !== index) existing.splice(target, 0, ...existing.splice(index, 1));
  }
  return existing.length !== before.length || existing.some((entry, at) => entry !== before[at]);
}

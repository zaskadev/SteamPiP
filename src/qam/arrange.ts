// Puts Steam PiP's tab in its place in the list Decky draws on the menu's rail.

export interface RenderedTab { decky?: boolean; key?: unknown }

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

interface Element { props?: { tabs?: RenderedTab[]; children?: unknown } }

/** The list inside the menu React is about to draw, or null. */
export function tabsIn(node: unknown, depth = 0): RenderedTab[] | null {
  if (!node || typeof node !== "object" || depth > 16) return null;
  if (Array.isArray(node)) {
    for (const child of node) { const found = tabsIn(child, depth + 1); if (found) return found; }
    return null;
  }
  const props = (node as Element).props;
  return Array.isArray(props?.tabs) ? props.tabs : tabsIn(props?.children, depth + 1);
}

/** The same menu with new objects down to the list, so React draws the change now. */
export function redrawn<T>(node: T, tabs: RenderedTab[]): T {
  if (Array.isArray(node)) return node.map((child) => (tabsIn(child) === tabs ? redrawn(child, tabs) : child)) as T;
  const element = node as Element;
  const props = element.props!;
  return { ...element, props: props.tabs === tabs ? { ...props, tabs: [...tabs] } : { ...props, children: redrawn(props.children, tabs) } } as T;
}

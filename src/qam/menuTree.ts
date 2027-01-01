// The list of tabs inside the quick menu, as React is about to draw it.

export interface RenderedTab { decky?: boolean; key?: unknown }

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

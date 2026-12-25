// Whether the plugin's panel is really on screen. Steam keeps inactive
// Quick Access tabs mounted and hides an ancestor with display:none, so a
// mounted panel is not necessarily a visible one. Ancestors are observed only
// while the Quick Access menu is open.
const visiblePanels = new Map<object, Window>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export const isPanelVisible = () => visiblePanels.size > 0;
/** Steam's window the visible panel is in, or null. */
export const panelWindow = (): Window | null => [...visiblePanels.values()].pop() ?? null;
export function subscribePanelVisibility(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Call while the Quick Access menu is open; returns the cleanup. */
export function observePanelVisibility(root: HTMLElement | null): () => void {
  if (!root) return () => {};
  const view = root.ownerDocument.defaultView!;
  const owner = {};
  const update = () => {
    let visible = root.isConnected && !root.ownerDocument.hidden;
    for (let element = root.parentElement; visible && element; element = element.parentElement) {
      const style = view.getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") visible = false;
    }
    const was = isPanelVisible();
    if (visible) visiblePanels.set(owner, view); else visiblePanels.delete(owner);
    if (was !== isPanelVisible()) notify();
  };
  const observer = new view.MutationObserver(update);
  for (let element = root.parentElement; element; element = element.parentElement) {
    observer.observe(element, { attributes: true, attributeFilter: ["class", "style", "hidden"] });
  }
  root.ownerDocument.addEventListener("visibilitychange", update);
  update();
  return () => {
    observer.disconnect();
    root.ownerDocument.removeEventListener("visibilitychange", update);
    if (visiblePanels.delete(owner) && !isPanelVisible()) notify();
  };
}

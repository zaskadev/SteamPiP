// The plugin's dialogs that can open over a PiP. Steam draws the PiP over its
// own pages, so while one of them is open the PiP steps aside, still playing.
const open = new Set<object>();
const listeners = new Set<() => void>();
const notify = () => { for (const listener of [...listeners]) listener(); };

export const isDialogOpen = () => open.size > 0;
export function subscribeDialogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
/**
 * The same for any dialog opened over one of ours, Steam's own included: Steam marks as
 * active only the one on top. ``inside`` is something drawn in ours. Returns the stop.
 */
export function watchCovered(inside: Element): () => void {
  const ours = inside.closest(".ModalOverlayContent");
  if (!ours) return () => undefined;
  let closed: null | (() => void) = null;
  const look = () => {
    if (ours.isConnected && !ours.classList.contains("active")) closed ??= dialogOpened();
    else { closed?.(); closed = null; }
  };
  const observer = new (ours.ownerDocument.defaultView as Window & typeof globalThis).MutationObserver(look);
  observer.observe(ours, { attributes: true, attributeFilter: ["class"] });
  return () => { observer.disconnect(); closed?.(); closed = null; };
}
/** Returns what to run when the dialog closes. */
export function dialogOpened(): () => void {
  const dialog = {};
  open.add(dialog);
  if (open.size === 1) notify();
  return () => { if (open.delete(dialog) && !open.size) notify(); };
}

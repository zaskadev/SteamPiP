// Where the gamepad starts and what it shows, as in the previous version.
import { quickAccessMenuClasses } from "@decky/ui";

/**
 * Puts the gamepad on ``element``. With a game running, the menu can be on
 * screen without having the system's focus: the browser then moves its own
 * focus but tells nobody, and Steam would stay on the previous option.
 */
export function takeFocus(element: HTMLElement | null | undefined): void {
  if (!element) return;
  element.focus({ preventScroll: true });
  const doc = element.ownerDocument;
  const view = doc.defaultView;
  if (!view || doc.hasFocus() || doc.activeElement !== element) return;
  element.dispatchEvent(new view.FocusEvent("focus"));
  element.dispatchEvent(new view.FocusEvent("focusin", { bubbles: true }));
}

/**
 * Each time the panel comes on screen, the gamepad starts on ``first()``.
 * Decky would leave it on its own back button, above the panel. Just passing
 * over this plugin on the menu's side rail does not enter it.
 */
export function attachEntryFocus(root: HTMLElement, first: () => HTMLElement | null): () => void {
  const view = root.ownerDocument.defaultView;
  if (!view) return () => {};
  let entered = false;
  let frame: number | null = null;
  const enter = () => {
    frame = null;
    if (entered || !root.isConnected || root.getBoundingClientRect().width === 0) return;
    entered = true;
    const doc = root.ownerDocument;
    const rail = quickAccessMenuClasses?.TabList ? doc.querySelector("." + quickAccessMenuClasses.TabList) : null;
    if (rail && (rail.contains(doc.activeElement) || rail.querySelector(".gpfocus"))) return;
    takeFocus(first());
  };
  const check = () => {
    if (root.getBoundingClientRect().width === 0) entered = false;
    else if (!entered && frame === null) frame = view.requestAnimationFrame(enter);
  };
  const observer = new view.ResizeObserver(check);
  observer.observe(root);
  check();
  return () => { observer.disconnect(); if (frame !== null) view.cancelAnimationFrame(frame); };
}

/**
 * Steam scrolls only until the chosen option touches the edge, so a group's
 * title and its card's border stayed under the header. The whole row is shown,
 * with its group title when it is the group's first option, and the first
 * option of all brings the page to the top.
 */
export function attachReveal(root: HTMLElement, header: () => Element | null): () => void {
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  if (!view) return () => {};
  let scroller: HTMLElement | null = null;
  for (let node = root.parentElement; node && !scroller; node = node.parentElement) {
    if (/auto|scroll/.test(view.getComputedStyle(node).overflowY)) scroller = node;
  }
  if (!scroller) return () => {};
  const box = scroller;
  let target: Element | null = null;
  let frames: number[] = [];
  const reveal = () => {
    const control = target?.closest("[data-pip-focus],.pip-glass-slider-row");
    if (!control || !root.contains(control)) return;
    const controls = [...root.querySelectorAll("[data-pip-focus]")];
    if (control === controls[0]) { box.scrollTop = 0; return; }
    const block = control.closest(".pip-settings-row,.pip-settings-shadow-slider") ?? control;
    const group = control.closest(".pip-settings-group");
    let { top, bottom } = block.getBoundingClientRect();
    if (group?.querySelector("[data-pip-focus]") === control) top = Math.min(top, group.querySelector("h3")?.getBoundingClientRect().top ?? top);
    const area = box.getBoundingClientRect();
    const visibleTop = Math.max(area.top, header()?.getBoundingClientRect().bottom ?? area.top) + 12;
    const visibleBottom = area.bottom - 12;
    if (bottom - top > visibleBottom - visibleTop) ({ top, bottom } = control.getBoundingClientRect());
    if (top < visibleTop) box.scrollTop -= visibleTop - top;
    else if (bottom > visibleBottom) box.scrollTop += bottom - visibleBottom;
  };
  const onFocus = (event: Event) => {
    target = event.target as Element;
    frames.forEach((id) => view.cancelAnimationFrame(id));
    reveal();
    // Steam scrolls too after a focus change: confirm over the next two frames.
    frames = [view.requestAnimationFrame(() => { reveal(); frames = [view.requestAnimationFrame(reveal)]; })];
  };
  root.addEventListener("focusin", onFocus);
  return () => { root.removeEventListener("focusin", onFocus); frames.forEach((id) => view.cancelAnimationFrame(id)); };
}

/**
 * When the chosen option disappears (a question answered, a list still
 * loading), Steam is left with nothing chosen and the gamepad stops answering,
 * B included. The option now in its place is chosen instead.
 */
export function attachFocusKeeper(root: HTMLElement): () => void {
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  if (!view) return () => {};
  const controls = () => [...root.querySelectorAll<HTMLElement>('[data-pip-focus]:not([aria-disabled="true"])')];
  let last: Element | null = doc.activeElement;
  let index = 0;
  const onFocus = (event: Event) => {
    last = event.target as Element;
    index = Math.max(0, controls().indexOf(last as HTMLElement));
  };
  const observer = new view.MutationObserver(() => {
    if (!last || last.isConnected || (doc.activeElement && doc.activeElement !== doc.body)) return;
    if (root.getBoundingClientRect().width === 0) return;
    const now = controls();
    // A page with nothing to choose yet starts on its first option.
    if (!now.length) { index = 0; return; }
    takeFocus(now[Math.min(index, now.length - 1)]);
  });
  // Steam's own event too: the browser's may not come (see takeFocus).
  const events = ["focusin", "vgp_onfocus"];
  events.forEach((name) => doc.addEventListener(name, onFocus, true));
  observer.observe(root, { childList: true, subtree: true });
  return () => { events.forEach((name) => doc.removeEventListener(name, onFocus, true)); observer.disconnect(); };
}

/** Runs ``shown`` each time the panel comes on screen (Decky keeps it mounted while hidden). */
export function onShown(root: HTMLElement, shown: () => void): () => void {
  const view = root.ownerDocument.defaultView;
  if (!view) return () => {};
  let visible = false;
  const observer = new view.ResizeObserver(() => {
    const now = root.getBoundingClientRect().width > 0;
    if (now && !visible) shown();
    visible = now;
  });
  observer.observe(root);
  return () => observer.disconnect();
}

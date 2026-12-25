// A copy of the rail laid exactly over Steam's, where Steam PiP's icon moves
// as the position changes (arrows or finger). The copy has no Steam
// navigation: only the editor's buttons take the gamepad.
import { quickAccessMenuClasses } from "@decky/ui";
import type { PositionDraft, RailItem } from "./editor.ts";

export interface LivePreview { close(): void; update(items: RailItem[]): void }

export function showLivePreview(draft: PositionDraft, onMove: (position: number) => void, onHidden: () => void): LivePreview | null {
  const { rail, tabs, own } = draft;
  const doc = rail.ownerDocument;
  const view = doc.defaultView;
  if (!view || !tabs.length) return null;
  const overlay = rail.cloneNode(true) as HTMLElement;
  const clones = [...overlay.querySelectorAll<HTMLElement>("." + quickAccessMenuClasses.Tab)];
  const originals = [rail, ...rail.querySelectorAll<HTMLElement>("*")];
  const copies = [overlay, ...overlay.querySelectorAll<HTMLElement>("*")];
  originals.forEach((element, i) => {
    const style = view.getComputedStyle(element);
    const copy = copies[i];
    for (const property of style) copy.style.setProperty(property, style.getPropertyValue(property));
    for (const attribute of ["id", "tabindex", "aria-controls", "aria-selected", "data-focused"]) copy.removeAttribute(attribute);
    copy.classList.remove("gpfocus", "gpfocuswithin");
    copy.style.animation = "none";
    copy.style.transition = "none";
  });
  let background = "rgb(14,20,27)";
  for (let element: HTMLElement | null = rail; element; element = element.parentElement) {
    const color = view.getComputedStyle(element).backgroundColor;
    if (color !== "transparent" && color !== "rgba(0, 0, 0, 0)") { background = color; break; }
  }
  Object.assign(overlay.style, { position: "fixed", zIndex: "2147483646", margin: "0", transform: "none", background, pointerEvents: "auto", boxSizing: "border-box", overflow: "visible" });
  const ownClone = clones[own];
  Object.assign(ownClone.style, {
    background: "radial-gradient(130% 150% at 25% 0%,rgba(157,213,255,.24),transparent 75%),rgba(69,132,177,.18)",
    boxShadow: "inset 0 1px 0 rgba(180,222,255,.2),inset 0 0 16px rgba(99,183,244,.14)",
    color: "#c4e5ff", border: "0", outline: "none", touchAction: "none", cursor: "grab",
  });
  let order = draft.items.map((item) => item.id);
  let frame: number | null = null;
  let closed = false;
  let pointer: number | null = null;
  const cleanups: (() => void)[] = [];
  const listen = <E extends Event>(target: EventTarget, type: string, callback: (event: E) => void, options?: boolean) => {
    target.addEventListener(type, callback as EventListener, options);
    cleanups.push(() => target.removeEventListener(type, callback as EventListener, options));
  };
  const close = () => {
    if (closed) return;
    closed = true;
    overlay.remove();
    if (frame !== null) view.cancelAnimationFrame(frame);
    cleanups.reverse().forEach((cleanup) => cleanup());
  };
  const place = () => {
    frame = null;
    if (closed) return;
    const box = rail.getBoundingClientRect();
    if (doc.hidden || !rail.isConnected || tabs.some((tab) => !tab.isConnected) || box.width < 1 || box.height < 1) { close(); onHidden(); return; }
    Object.assign(overlay.style, { left: box.left + "px", top: box.top + "px", width: box.width + "px", height: box.height + "px" });
    const edge = Number.parseFloat(view.getComputedStyle(rail.parentElement!, "::after").width);
    overlay.style.clipPath = `inset(0 ${Number.isFinite(edge) ? edge : 0}px 0 0)`;
    const slots = tabs.map((tab) => tab.getBoundingClientRect());
    order.forEach((id, slot) => {
      const rect = slots[slot];
      const clone = clones[id];
      const native = view.getComputedStyle(tabs[id]);
      Object.assign(clone.style, { position: "absolute", margin: "0", transform: native.transform, left: rect.left - box.left + "px", top: rect.top - box.top + "px", width: native.width, height: native.height, boxSizing: native.boxSizing });
      const svg = clone.querySelector<SVGElement>("svg");
      const nativeSvg = tabs[id].querySelector("svg");
      if (svg && nativeSvg) { const size = view.getComputedStyle(nativeSvg); svg.style.width = size.width; svg.style.height = size.height; }
      const placed = clone.getBoundingClientRect();
      for (const [axis, delta] of [["left", rect.left - placed.left], ["top", rect.top - placed.top]] as const) {
        if (Math.abs(delta) > 0.0001) clone.style[axis] = Number.parseFloat(clone.style[axis]) + delta + Math.sign(delta) * 0.0001 + "px";
      }
    });
  };
  const schedule = () => { if (!closed && frame === null) frame = view.requestAnimationFrame(place); };
  clones.forEach((clone, id) => listen<MouseEvent>(clone, "click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (id !== own) onMove(order.indexOf(id));
  }));
  listen<PointerEvent>(ownClone, "pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    pointer = event.pointerId;
    ownClone.setPointerCapture(pointer);
  });
  listen<PointerEvent>(ownClone, "pointermove", (event) => {
    if (event.pointerId !== pointer) return;
    event.preventDefault();
    event.stopPropagation();
    let target = 0;
    let distance = Number.POSITIVE_INFINITY;
    tabs.forEach((tab, i) => {
      const rect = tab.getBoundingClientRect();
      const d = Math.abs(event.clientY - rect.top - rect.height / 2);
      if (d < distance) { distance = d; target = i; }
    });
    if (target !== order.indexOf(own)) onMove(target);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) listen(ownClone, type, () => { pointer = null; });
  listen(view, "resize", schedule);
  listen(view, "scroll", schedule, true);
  listen(doc, "visibilitychange", () => { if (doc.hidden) { close(); onHidden(); } });
  const resize = new view.ResizeObserver(schedule);
  resize.observe(rail);
  tabs.forEach((tab) => resize.observe(tab));
  cleanups.push(() => resize.disconnect());
  const mutations = new view.MutationObserver(schedule);
  for (let element: HTMLElement | null = rail; element; element = element.parentElement) {
    mutations.observe(element, { attributes: true, attributeFilter: ["class", "style", "hidden"] });
  }
  mutations.observe(rail.parentElement!, { childList: true });
  cleanups.push(() => mutations.disconnect());
  doc.documentElement.append(overlay);
  place();
  return { close, update(items) { order = items.map((item) => item.id); place(); } };
}

// Touch handles outside the PiP window: a bar to move it and an L at the
// top-right corner to resize it. Shown only while Steam's Quick Access menu
// is open; they never cover the web page itself. Look ported unchanged.
//
// The Quick Access menu is a window of its own, above Steam's and below the
// PiP, so it would hide the handles of a PiP placed over it. They are therefore
// drawn twice, in both windows and at the same spot of the screen: each window
// shows the part that falls inside it, and both copies work the same.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { Bounds } from "./geometry.ts";
import { gestureBounds, type GestureLimits, type GestureMode } from "./gesture.ts";
import type { PipWindow } from "./nativeWindow.ts";
import { menuOrigin, type MenuView } from "../steam/menuOrder.ts";

const FRAME_MS = 1000 / 30;
const BAR_WIDTH = 148;
const ZONE = 44;
/** While nobody touches them; touched, they are fully opaque. */
const REST_OPACITY = 0.6;

interface Props {
  win: PipWindow;
  /** The Quick Access menu's window, when it is not the one this is drawn in. */
  menu: Window | null;
  /** Steam's view of that window, which knows where it is. */
  menuView: MenuView | null;
  limits: () => GestureLimits;
  onDragging: (dragging: boolean) => void;
  onCommit: (bounds: Bounds) => void;
  labels: { move: string; resize: string };
}

export function Handles({ win, menu, menuView, limits, onDragging, onCommit, labels }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const menuRoot = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = root.current!.ownerDocument.defaultView!;
    const copies = [root.current, menuRoot.current].filter((el) => el !== null).map((el) => {
      const [bar, corner] = Array.from(el.children) as HTMLElement[];
      return { view: el.ownerDocument.defaultView!, bar, corner, glass: bar.children[0] as HTMLElement,
        // Unknown for the menu until Steam answers: its copy stays hidden.
        origin: el === root.current ? { x: 0, y: 0 } : null as { x: number; y: number } | null };
    });
    const place = (b: Bounds) => {
      const above = b.y >= ZONE, below = host.innerHeight - b.y - b.height >= ZONE;
      for (const { origin, bar, corner, glass } of copies) {
        if (!origin) continue;
        const left = b.x - origin.x, top = b.y - origin.y;
        bar.style.left = `${left + (b.width - BAR_WIDTH) / 2}px`;
        bar.style.top = `${above ? top - ZONE : top + b.height}px`;
        bar.style.height = `${above || below ? ZONE : Math.max(0, host.innerHeight - b.y - b.height)}px`;
        glass.style.bottom = above ? "0" : "auto";
        glass.style.top = above ? "auto" : "0";
        glass.style.transform = above ? "none" : "rotate(180deg)";
        corner.style.left = `${left + b.width - ZONE}px`;
        corner.style.top = `${top - ZONE}px`;
      }
    };
    if (win.bounds) place(win.bounds);
    const stopFollowing = win.onBounds(place);
    const show = ({ view, bar, corner }: (typeof copies)[number]) => {
      // Fade in from the hidden first style.
      view.getComputedStyle(bar).opacity;
      for (const el of [bar, corner]) el.style.opacity = "1";
    };
    show(copies[0]);
    let gone = false;
    const locate = async () => {
      if (!menu || !copies[1]) return;
      const origin = await menuOrigin(menuView, menu, host);
      if (gone) return;
      copies[1].origin = origin;
      if (win.bounds) place(win.bounds);
      show(copies[1]);
    };
    void locate();
    const relocate = () => void locate();
    for (const view of [host, menu]) view?.addEventListener("resize", relocate);

    const glow = (mode: GestureMode, on: boolean) => {
      for (const copy of copies) {
        const el = mode === "move" ? copy.bar : copy.corner;
        (el.children[0] as HTMLElement).style.opacity = on ? "1" : String(REST_OPACITY);
        el.style.filter = `drop-shadow(0 0 3px rgba(220,235,255,${on ? ".7" : "0"}))`;
      }
    };
    let drag: { id: number; el: HTMLElement; mode: GestureMode; x: number; y: number; start: Bounds; last: Bounds } | null = null;
    let timer: number | null = null, pending: Bounds | null = null, lastApply = -Infinity;
    const flush = () => {
      timer = null;
      if (!drag || !pending) return;
      win.place(pending);
      drag.last = pending; pending = null; lastApply = host.performance.now();
    };
    const finish = (commit: boolean) => {
      if (!drag) return;
      const current = drag;
      drag = null;
      if (timer !== null) host.clearTimeout(timer);
      timer = null;
      if (commit && pending) { win.place(pending); current.last = pending; }
      pending = null;
      if (current.el.hasPointerCapture(current.id)) current.el.releasePointerCapture(current.id);
      glow(current.mode, false);
      if (!commit) win.place(current.start);
      onDragging(false);
      if (commit) onCommit(current.last);
    };
    const bind = (el: HTMLElement, mode: GestureMode) => {
      const down = (event: PointerEvent) => {
        // A second finger does not take over; a new touch ends one that was never closed.
        if (event.button !== 0 || !win.bounds || (drag && !event.isPrimary)) return;
        event.preventDefault(); event.stopPropagation();
        finish(true);
        el.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, el, mode, x: event.clientX, y: event.clientY, start: win.bounds, last: win.bounds };
        onDragging(true);
        glow(mode, true);
      };
      const move = (event: PointerEvent) => {
        if (!drag) { if (event.pointerType !== "touch") glow(mode, true); return; }
        if (drag.id !== event.pointerId) return;
        event.preventDefault(); event.stopPropagation();
        pending = gestureBounds(drag.mode, drag.start, event.clientX - drag.x, event.clientY - drag.y,
          { width: host.innerWidth, height: host.innerHeight }, limits());
        if (timer === null) timer = host.setTimeout(flush, Math.max(0, FRAME_MS - (host.performance.now() - lastApply)));
      };
      const up = (event: PointerEvent) => {
        if (!drag || drag.id !== event.pointerId || drag.el !== el) return;
        event.preventDefault(); event.stopPropagation();
        finish(true);
      };
      const leave = () => { if (!drag) glow(mode, false); };
      const cancel = (event: PointerEvent) => { if (drag?.id === event.pointerId && drag.el === el) finish(false); };
      el.addEventListener("pointerdown", down);
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointerleave", leave);
      el.addEventListener("pointercancel", cancel);
      el.addEventListener("lostpointercapture", up as EventListener);
      return () => {
        el.removeEventListener("pointerdown", down);
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointerleave", leave);
        el.removeEventListener("pointercancel", cancel);
        el.removeEventListener("lostpointercapture", up as EventListener);
      };
    };
    // The window losing the focus does not end a gesture: Steam can move the
    // focus between its windows while the finger is still dragging.
    const unbind = copies.flatMap(({ bar, corner }) => [bind(bar, "move"), bind(corner, "resize")]);
    return () => {
      // Hidden mid-gesture (panel closed): keep where the finger left it.
      finish(true);
      gone = true;
      for (const view of [host, menu]) view?.removeEventListener("resize", relocate);
      unbind.forEach((stop) => stop());
      stopFollowing();
    };
  }, [win, menu, menuView]);

  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const zone = (width: number, cursor: string): React.CSSProperties => ({
    position: "fixed", zIndex: 2147483647, width, height: ZONE, display: "flex", alignItems: "center",
    justifyContent: "center", touchAction: "none", userSelect: "none", opacity: 0, cursor, background: "transparent",
    filter: "drop-shadow(0 0 3px rgba(220,235,255,0))",
    transition: reduced ? "none" : "opacity 120ms ease-out, filter 80ms ease-out",
  });
  const glass: React.CSSProperties = {
    position: "absolute", boxSizing: "border-box", background: "#9ba0a6", border: 0, borderRadius: 0,
    boxShadow: "none", opacity: REST_OPACITY, transition: reduced ? "none" : "opacity 80ms ease-out", pointerEvents: "none",
  };
  const handles = (
    <>
      <div aria-label={labels.move} style={zone(BAR_WIDTH, "grab")}>
        <div style={{ ...glass, width: 108, height: 4, bottom: 0, left: 20,
          clipPath: 'path("M3 0H105Q108 0 108 3V4H0V3Q0 0 3 0Z")' }} />
      </div>
      <div aria-label={labels.resize} style={{ ...zone(88, "nesw-resize"), height: 88,
        clipPath: "polygon(0 0,100% 0,100% 100%,50% 100%,50% 50%,0 50%)" }}>
        <div style={{ ...glass, width: 24, height: 24, top: 40, left: 24,
          clipPath: 'path("M3 0H21Q24 0 24 3V21Q24 24 21 24H20V4H0V3Q0 0 3 0Z")' }} />
      </div>
    </>
  );
  return (
    <>
      <div ref={root}>{handles}</div>
      {menu && createPortal(<div ref={menuRoot}>{handles}</div>, menu.document.body)}
    </>
  );
}

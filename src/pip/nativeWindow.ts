// The only code that moves, sizes, shows or hides Steam's PiP view.
// Animations run on the Gaming Mode window's frames and stop when done.
import { sameBounds, type Bounds } from "./geometry.ts";
import { ON_TOP } from "../steam/menuOrder.ts";
import type { SteamBrowser } from "../steam/steam.ts";

const OPEN_MS = 220;
const OPEN_RISE_PX = 10;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

export type Motion = { kind: "instant" } | { kind: "open" } | { kind: "slide"; duration: number };

export class PipWindow {
  private applied: Bounds | null = null;
  private target: Bounds | null = null;
  private shown: boolean | null = null;
  private wanted = false;
  private aside = false;
  private frame: number | null = null;
  private listeners = new Set<(bounds: Bounds) => void>();
  private disposed = false;

  private browser: SteamBrowser;
  private host: Window;

  constructor(browser: SteamBrowser, host: Window) { this.browser = browser; this.host = host; }

  /** Bounds currently on screen (or being animated to). */
  get bounds(): Bounds | null { return this.target; }

  onBounds(listener: (bounds: Bounds) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /**
   * Render at full size without covering anything: Steam gives hidden views a
   * 1x1 viewport, so the page is laid out off screen at its real size instead.
   */
  stage(bounds: Bounds): void {
    this.stop();
    this.apply({ ...bounds, x: this.host.innerWidth + bounds.width + 64, y: 0 }, false);
    this.show(true);
  }

  /** Off the screen, already in its next size, while a picture of it takes its place. */
  leave(bounds: Bounds): void {
    this.target = null;
    this.stage(bounds);
  }

  place(bounds: Bounds, motion: Motion = { kind: "instant" }): void {
    if (this.disposed) return;
    const next = round(bounds);
    const reduced = this.host.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (sameBounds(this.target, next) && motion.kind !== "open") { this.show(true); return; }
    this.stop();
    this.target = next;
    if (reduced || motion.kind === "instant" || (motion.kind === "slide" && (motion.duration <= 0 || !this.applied))) {
      this.apply(next);
      this.show(true);
      return;
    }
    if (motion.kind === "open") {
      // Short rise into place. Only the position changes: resizing would make
      // the page lay itself out again mid-animation.
      this.apply({ ...next, y: next.y + OPEN_RISE_PX });
      this.show(true);
      this.animate(OPEN_MS, (t) => ({ ...next, y: next.y + Math.round(OPEN_RISE_PX * (1 - t)) }));
      return;
    }
    const from = this.applied!;
    this.animate(motion.duration, (t) => ({
      ...next,
      x: Math.round(from.x + (next.x - from.x) * t),
      y: Math.round(from.y + (next.y - from.y) * t),
    }));
  }

  /** Over Steam's other windows; Steam puts its menu on top each time it opens. */
  raise(): void {
    if (!this.disposed) this.browser.SetWindowStackingOrder?.(ON_TOP);
  }

  hide(): void { this.stop(); this.show(false); }

  /** Out of sight while a dialog is open, whatever is asked meanwhile. */
  stepAside(aside: boolean): void {
    this.aside = aside;
    if (!this.disposed && this.target) this.show(this.wanted);
  }

  dispose(): void {
    this.stop();
    this.disposed = true;
    this.listeners.clear();
  }

  private animate(duration: number, at: (t: number) => Bounds): void {
    const started = this.host.performance.now();
    const step = (now: number) => {
      this.frame = null;
      if (this.disposed) return;
      const t = Math.min(1, (now - started) / duration);
      this.apply(t >= 1 ? this.target! : at(easeOut(t)));
      if (t < 1) this.frame = this.host.requestAnimationFrame(step);
    };
    this.frame = this.host.requestAnimationFrame(step);
  }

  private stop(): void {
    if (this.frame !== null) this.host.cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  private apply(bounds: Bounds, announce = true): void {
    if (!sameBounds(this.applied, bounds)) {
      this.browser.SetBounds(bounds.x, bounds.y, bounds.width, bounds.height);
      this.applied = bounds;
    }
    if (announce) this.listeners.forEach((listener) => listener(bounds));
  }

  private show(wanted: boolean): void {
    this.wanted = wanted;
    // Staged off screen (no place yet) it covers nothing, and has to stay shown.
    const visible = wanted && !(this.aside && this.target);
    if (this.shown === visible) return;
    this.browser.SetVisible(visible);
    this.shown = visible;
  }
}

const round = (b: Bounds): Bounds => ({
  x: Math.round(b.x), y: Math.round(b.y),
  width: Math.max(1, Math.round(b.width)), height: Math.max(1, Math.round(b.height)),
});

// The gamepad's row of buttons in a little window of its own, over the PiP:
// the page keeps the whole screen and the row goes over it, see-through.
// Steam's window can only draw under the PiP, so the row is drawn there out of
// sight (GamepadControl.tsx) and what it drew is copied here. Put away, the row
// leaves a piece of itself on the bottom edge, which can be dragged along it.
import { addEventListener, call, removeEventListener } from "../../api.ts";
import { createBrowserView, hostWindow, viewportOf, type SteamBrowser, type SteamBrowserView } from "../../steam/steam.ts";
import { ON_TOP } from "../../steam/menuOrder.ts";
import { guideBoxBounds, guideBoxPlace, guideRowBounds, type Bounds } from "../geometry.ts";
import { PipWindow } from "../nativeWindow.ts";

export const SLIDE_MS = 240;
/** Row and box are the same window, with another size: it changes below the screen, and this is what it takes to draw itself again. */
const SETTLE_MS = 120;

export interface BarNote { token?: string; tap?: string; drag?: [number, number]; drop?: boolean; poke?: boolean }

function newToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Steam's drawings of the buttons, made part of the copy: the little window cannot load them by their address. */
const pictures = new Map<string, string | null>();
function inline(html: string, again: () => void): string {
  return html.replace(/src="(\/steaminputglyphs\/[a-z0-9_]+\.svg)"/g, (whole, url: string) => {
    const known = pictures.get(url);
    if (known) return `src="${known}"`;
    if (known === undefined) {
      pictures.set(url, null);
      void fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
        .then((svg) => { pictures.set(url, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`); again(); })
        .catch(() => pictures.delete(url));
    }
    return whole;
  });
}

export class GuideBarWindow {
  private view: SteamBrowserView;
  private browser: SteamBrowser;
  private win: PipWindow;
  private token = newToken();
  private ready = false;
  private html = "";
  private sent = "";
  private mode: "row" | "box" | "none" = "none";
  private dragFrom: Bounds | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopListening: () => void;

  /** Null if Steam does not let another window be made: the row then stays under the page. */
  static async open(onNote: (note: BarNote) => void): Promise<GuideBarWindow | null> {
    const view = createBrowserView("SteamPiPGuide");
    if (!view) return null;
    const bar = new GuideBarWindow(view, onNote);
    const answer = await call<[string], { ok: boolean }>("bar_open", bar.token).catch(() => null);
    if (!answer?.ok) { bar.dispose(); return null; }
    bar.ready = true;
    bar.flush();
    return bar;
  }

  private constructor(view: SteamBrowserView, onNote: (note: BarNote) => void) {
    this.view = view;
    this.browser = view.GetBrowser();
    this.win = new PipWindow(this.browser, hostWindow());
    const listener = (note: BarNote) => {
      if (note?.token !== this.token) return;
      if (note.drag && this.mode === "box") { this.drag(note.drag); return; }
      if (note.drop && this.mode === "box") { this.drop(); return; }
      // Touching the box may be to drag it: only a tap brings the row back.
      if (note.poke && !note.tap && this.mode === "box") return;
      onNote(note);
    };
    addEventListener("steampip_bar", listener);
    this.stopListening = () => removeEventListener("steampip_bar", listener);
    view.LoadURL(`about:blank#steampip-bar-${this.token}`);
    this.win.hide();
  }

  /** What the row looks like now (or the box): sent when it changes. */
  draw(html: string): void {
    this.html = html;
    this.flush();
  }

  private flush(): void {
    if (!this.ready) return;
    const html = inline(this.html, () => this.flush());
    if (html === this.sent) return;
    this.sent = html;
    void call("bar_show", this.token, html).catch(() => undefined);
  }

  /** The row along the bottom, rising into place. */
  showRow(): void {
    if (this.mode === "row") { this.raise(); return; }
    this.clearTimer();
    const viewport = viewportOf(), row = guideRowBounds(viewport);
    const swap = this.mode !== "none";
    this.mode = "row";
    if (swap) this.rise(row, viewport.height);
    else { this.win.place(row, { kind: "open" }); this.raise(); }
  }

  /** Takes its new size below the screen, where nobody sees it change, and comes up once it is drawn. */
  private rise(to: Bounds, below: number): void {
    this.win.place({ ...to, y: below });
    this.raise();
    this.timer = setTimeout(() => { this.timer = null; this.win.place(to, { kind: "slide", duration: SLIDE_MS }); }, SETTLE_MS);
  }

  /** The row slides down out of sight; then what is left of it comes up, where it was left. */
  showBox(place: { x: number; y: number } | null, drawBox: () => void): void {
    if (this.mode === "box") return;
    this.clearTimer();
    const viewport = viewportOf();
    const toBox = () => {
      this.mode = "box";
      drawBox();
      this.rise(guideBoxBounds(viewport, place), viewport.height);
    };
    if (this.mode !== "row") { toBox(); return; }
    this.mode = "box"; // already on its way
    this.win.place({ ...guideRowBounds(viewport), y: viewport.height }, { kind: "slide", duration: SLIDE_MS });
    this.timer = setTimeout(() => { this.timer = null; this.mode = "none"; toBox(); }, SLIDE_MS + 20);
  }

  /** Out of sight altogether (a dialog, Steam's keyboard or menu). */
  hide(): void {
    this.clearTimer();
    this.mode = "none";
    this.win.hide();
  }

  get showing(): "row" | "box" | "none" { return this.mode; }

  /** Over the PiP: Steam puts each window it raises on top. */
  raise(): void { try { this.browser.SetWindowStackingOrder?.(ON_TOP); } catch { /* gone */ } }

  /** Called back with the box's new place once it is dropped. */
  onDropped: ((place: { x: number; y: number }) => void) | null = null;

  private drag([dx]: [number, number]): void {
    const viewport = viewportOf();
    this.dragFrom ??= this.win.bounds;
    if (!this.dragFrom) return;
    const b = this.dragFrom;
    this.win.place({ ...b, x: Math.min(viewport.width - b.width, Math.max(0, b.x + dx)) });
  }

  private drop(): void {
    this.dragFrom = null;
    const bounds = this.win.bounds;
    if (bounds) this.onDropped?.(guideBoxPlace(viewportOf(), bounds));
  }

  private clearTimer(): void { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }

  dispose(): void {
    this.clearTimer();
    this.stopListening();
    void call("bar_close", this.token).catch(() => undefined);
    this.win.dispose();
    try { this.view.Destroy(); } catch { /* already gone */ }
  }
}

// One PiP at a time: opening, live changes from settings, and closing.
// Everything it watches (settings, screen size, keyboard) is watched only while
// a PiP exists.
import { addEventListener, call, removeEventListener, toaster } from "../api.ts";
import { textNow } from "../i18n/useText.ts";
import { fixedZoom, getService, type AnyServiceId } from "../services.ts";
import { engineOf, isSiteId } from "../sites.ts";
import type { Settings, WindowSettings } from "../settings/schema.ts";
import { defaultWindow } from "../settings/schema.ts";
import type { SettingsStore } from "../settings/store.ts";
import { NO_KEYBOARD, watchKeyboard, type KeyboardState } from "../steam/keyboard.ts";
import { createBrowserView, ensureH264, hostWindow, viewportOf, watchViewport, type SteamBrowser, type SteamBrowserView } from "../steam/steam.ts";
import { avoidKeyboard, besideKeyboard, boundsFor, controlBounds, controlRoom, settingsFor, type Bounds } from "./geometry.ts";
import { isDialogOpen, subscribeDialogs } from "./dialogs.ts";
import { coverWith, frames, type Cover } from "./cover.ts";
import { PipWindow } from "./nativeWindow.ts";
import { typeIntoPip } from "./typing.ts";

export type PipPhase = "closed" | "loading" | "ready" | "error";
export type PipError = "pip.noView" | "pip.prepareFailed" | "pip.notLoading";
export interface PipState {
  phase: PipPhase;
  serviceId: AnyServiceId | null;
  url: string;
  hidden: boolean;
  /** The page inside the PiP is in fullscreen (its zoom is then 100 %). */
  fullscreen: boolean;
  /** The page is all video, as in fullscreen (its zoom is then 100 %). */
  fills: boolean;
  /** The gamepad is using the page: big window, buttons over it. With ``hidden``, it comes back big. */
  controlling: boolean;
  error: PipError | null;
}

const CLOSED: PipState = { phase: "closed", serviceId: null, url: "", hidden: false, fullscreen: false, fills: false, controlling: false, error: null };
type Result = { filtered?: boolean; ok: boolean; ready?: boolean; error?: string; userAgent?: string | null; headers?: [string, string][] };

function newToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

interface Session {
  token: string;
  /** The catalog service the page is treated as (see engineOf in src/sites.ts). */
  engine: string;
  view: SteamBrowserView;
  browser: SteamBrowser;
  window: PipWindow;
  stopWatching: Array<() => void>;
  keyboard: KeyboardState;
  /** A picture stands for it while it changes between big and small. */
  resizing?: boolean;
  sent: { zoom: number; volume: number; dark: boolean; ads: boolean; fit?: string };
  timers: Record<string, ReturnType<typeof setTimeout>>;
  stopTyping?: () => void;
}

/** Where the video starts when the PiP takes over from Steam's browser. */
export interface Start {
  /** Whether there is a video to carry over (a channel page has none). */
  video: boolean;
  seconds: number | null;
  fullscreen: boolean;
  play: boolean;
  /**
   * Called once the PiP is ready at ``seconds`` but still hidden and silent:
   * the browser lets go here and may give a more recent second.
   */
  handover?: () => Promise<number | null | undefined>;
}


export function createPipController(settings: SettingsStore) {
  let state = CLOSED;
  let session: Session | null = null;
  const listeners = new Set<() => void>();
  const pokes = new Set<() => void>();
  /** While controlling: the row of buttons is over the page, in a window of its own; if not, the page leaves it room. */
  let guideOver = false;
  const set = (patch: Partial<PipState>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };

  const windowOf = (s: Settings, id: AnyServiceId | null): WindowSettings =>
    (id && s.windows[id]) || defaultWindow(id ?? "custom");

  const targetBounds = (): Bounds => {
    const s = settings.get();
    const viewport = viewportOf();
    if (state.controlling) return besideKeyboard(viewport, guideOver ? controlBounds(viewport) : controlRoom(viewport), session?.keyboard ?? NO_KEYBOARD);
    const normal = boundsFor(viewport, windowOf(s, state.serviceId), s.keepMargin);
    return avoidKeyboard(viewport, normal, session?.keyboard ?? NO_KEYBOARD);
  };

  const later = (key: string, ms: number, run: () => void) => {
    if (!session) return;
    clearTimeout(session.timers[key]);
    session.timers[key] = setTimeout(run, ms);
  };

  /**
   * Services laid out at a set width (Kick) learn the window's size, so the
   * backend can lay the page out wider or narrower and scale it to fit.
   */
  // Sent at once, one call at a time; a size that is overtaken before its turn
  // is skipped. Each promise settles once its own size is in the page.
  let fitting: Promise<unknown> | null = null;
  let fitTicket = 0;
  const fit = (current: Session, bounds: Bounds): Promise<unknown> | undefined => {
    if (!getService(current.engine)?.layoutWidth) return undefined;
    const key = `${bounds.width}x${bounds.height}${state.fullscreen ? " fullscreen" : ""}`;
    if (current.sent.fit === key) return fitting ?? undefined;
    current.sent.fit = key;
    const fullscreen = state.fullscreen, ticket = ++fitTicket;
    const run = () => ticket !== fitTicket ? undefined
      : call("pip_fit", current.token, bounds.width, bounds.height, fullscreen).catch(() => undefined);
    return (fitting = (fitting ?? Promise.resolve()).then(run));
  };

  /**
   * Moves the window. For a service laid out at a set width the window waits
   * for the page's new size, so both change together (no flicker while the
   * size slider is dragged).
   */
  let placeTicket = 0;
  const placeFitted = (current: Session, bounds: Bounds, motion?: Parameters<Session["window"]["place"]>[1]) => {
    const ticket = ++placeTicket;
    if (current.resizing) return; // it goes to its place at the end
    const pending = fit(current, bounds);
    if (!pending) { current.window.place(bounds, motion); return; }
    void pending.then(() => {
      if (ticket === placeTicket && session === current && !state.hidden) current.window.place(bounds, motion);
    });
  };

  /** Big, the page always shows at 100 %; the user's zoom is for the small window, and comes back with it. */
  const zoomTo = (current: Session, wait: number) => {
    const zoom = state.controlling || fixedZoom(state.serviceId) ? 100 : windowOf(settings.get(), state.serviceId).zoom;
    if (zoom === current.sent.zoom) return;
    current.sent.zoom = zoom;
    later("zoom", wait, () => void call("pip_set_zoom", current.token, zoom));
  };

  const picture = (current: Session): Promise<string | undefined> =>
    call<[string], { picture?: string }>("pip_picture", current.token).then((answer) => answer?.picture).catch(() => undefined);

  /** Between the small window and the big one, with a picture of the page in between. */
  let resizeTicket = 0;
  async function resize(current: Session, laidOut: () => void): Promise<void> {
    const host = hostWindow(), ticket = ++resizeTicket, mine = () => ticket === resizeTicket && session === current;
    const from = current.window.bounds;
    let cover: Cover | undefined;
    try {
      const still = host.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const before = from && !still ? await Promise.race([picture(current), new Promise<undefined>((done) => setTimeout(done, 450))]) : undefined;
      if (!mine()) return;
      if (before && from) {
        cover = await coverWith(host, before, from);
        if (!mine()) return;
        const to = targetBounds();
        current.resizing = true;
        current.window.leave(to);
        void fit(current, to);
        zoomTo(current, 0);
        const moved = cover.move(to);
        // Its new self, once it has laid itself out, faded in over the old one.
        await new Promise((done) => setTimeout(done, 60));
        laidOut();
        await new Promise((done) => setTimeout(done, 110));
        const after = await Promise.race([picture(current), new Promise<undefined>((done) => setTimeout(done, 450))]);
        if (after && mine()) await cover.turnInto(after);
        await moved;
      }
    } catch (error) {
      console.error("[Steam PiP] growing failed", error);
    } finally {
      if (mine()) {
        current.resizing = false;
        zoomTo(current, 0);
        if (!state.hidden) placeFitted(current, targetBounds());
        await frames(host, 3);
      }
      cover?.remove();
      laidOut();
    }
  }

  /** The experimental ad blocker could not start: the page opens, unfiltered. */
  const filterWarning = () => toaster.toast({ title: "Steam PiP", body: textNow(settings)("settings.adBlockError") });
  /** Brings the open PiP in line with the settings (position, size, zoom, volume, theme, ad blocker). */
  const sync = () => {
    const current = session;
    if (!current || state.phase !== "ready") return;
    const s = settings.get();
    // Its site was removed: without a card in the panel nobody could close it.
    if (isSiteId(state.serviceId) && !s.sites.some((site) => site.id === state.serviceId)) { close(); return; }
    if (!state.hidden) placeFitted(current, targetBounds());
    zoomTo(current, 120);
    if (s.volume !== current.sent.volume) {
      current.sent.volume = s.volume;
      later("volume", 60, () => void call("pip_set_volume", current.token, s.volume));
    }
    if (s.adBlockEnabled !== current.sent.ads) {
      current.sent.ads = s.adBlockEnabled;
      void call<[string, boolean], Result>("pip_set_adblock", current.token, current.sent.ads)
        .then((result) => { if (session === current && !result?.ok && current.sent.ads) filterWarning(); })
        .catch(() => { if (session === current) filterWarning(); });
    }
    if (s.darkMode !== current.sent.dark) {
      current.sent.dark = s.darkMode;
      void call("pip_set_dark", current.token, s.darkMode);
    }
  };

  let disposed = false;

  const teardown = () => {
    const current = session;
    session = null;
    if (!current) return;
    current.stopWatching.forEach((stop) => stop());
    current.stopTyping?.();
    Object.values(current.timers).forEach(clearTimeout);
    current.window.dispose();
    try { current.view.Destroy(); } catch { /* Steam may have destroyed it already */ }
    void call("pip_close", current.token);
  };

  const close = () => { teardown(); set(CLOSED); };

  /** Resolves true when the PiP is open and showing. */
  async function open(serviceId: AnyServiceId, url: string, start?: Start): Promise<boolean> {
    // A panel left over from an unloaded copy of the plugin must not open
    // windows nobody can manage any more.
    if (disposed) return false;
    try { return await opening(serviceId, url, start); } catch (error) {
      console.error("[Steam PiP] opening failed", error);
      teardown();
      set({ phase: "error", controlling: false, error: "pip.prepareFailed" });
      return false;
    }
  }

  async function opening(serviceId: AnyServiceId, url: string, start?: Start): Promise<boolean> {
    teardown();
    // Another website chosen while it is big opens big too; hidden, nobody is using it big.
    set({ phase: "loading", controlling: state.controlling && !state.hidden, serviceId, url, hidden: false, fullscreen: false, fills: false, error: null });
    const view = createBrowserView("steampip");
    if (!view) { set({ phase: "error", controlling: false, error: "pip.noView" }); return false; }
    const browser = view.GetBrowser();
    const s = settings.get();
    const token = newToken();
    const current: Session = {
      token, engine: engineOf(serviceId, url), view, browser, window: new PipWindow(browser, hostWindow()), stopWatching: [], keyboard: NO_KEYBOARD,
      sent: { zoom: state.controlling || fixedZoom(serviceId) ? 100 : windowOf(s, serviceId).zoom, volume: s.volume, dark: s.darkMode, ads: s.adBlockEnabled }, timers: {},
    };
    session = current;
    current.window.stepAside(isDialogOpen());
    current.stopWatching.push(subscribeDialogs(() => current.window.stepAside(isDialogOpen())));
    const stillCurrent = () => session === current;
    const fail = (error: PipError) => { if (stillCurrent()) { teardown(); set({ phase: "error", controlling: false, error }); } };

    current.window.stage(targetBounds());
    view.LoadURL(`about:blank#steampip-${token}`);
    await ensureH264();
    if (!stillCurrent()) return false;
    const prepared = await call<[string, string, boolean, number, number, boolean], Result>(
      "pip_prepare", token, current.engine, current.sent.dark, current.sent.zoom, current.sent.volume, current.sent.ads);
    if (!stillCurrent()) return false;
    if (!prepared?.ok) { fail("pip.prepareFailed"); return false; }
    // The page tells when it is all video (backend/site_scripts.py).
    const onPage = (note: { token?: string; fills?: boolean; gone?: boolean; poke?: boolean }) => {
      if (!stillCurrent() || note?.token !== token) return;
      // The page closed itself (a TV app quitting): nothing is left to show.
      if (note.gone) { close(); return; }
      // Touched or typed on: whoever waits for that (the gamepad's row of buttons).
      if (note.poke) { pokes.forEach((listener) => listener()); return; }
      if (typeof note.fills === "boolean") set({ fills: note.fills });
    };
    addEventListener("steampip_pip", onPage);
    current.stopWatching.push(() => removeEventListener("steampip_pip", onPage));
    await fit(current, targetBounds());
    if (!stillCurrent()) return false;
    // The page's identity also on the network (see backend/identity.py).
    if (current.sent.ads && !prepared.filtered) filterWarning();
    if (prepared.userAgent) {
      try { browser.AddHeader?.("User-Agent", prepared.userAgent, false); } catch { /* keep Steam's */ }
    }
    for (const [name, value] of prepared.headers ?? []) {
      try { browser.AddHeader?.(name, value, false); } catch { /* keep Steam's */ }
    }
    browser.ReplaceURL(url);
    const loaded = await call<[string], Result>("pip_wait_ready", token);
    if (!stillCurrent()) return false;
    if (!loaded?.ready) { fail("pip.notLoading"); return false; }
    if (start) {
      // Still hidden and silent: the video waits at its second, then takes over.
      if (start.video) {
        const presented = await call<[string, number | null, boolean], Result & { fullscreen?: boolean }>(
          "pip_present", token, start.seconds, start.fullscreen);
        if (!stillCurrent()) return false;
        // Steam says nothing of fullscreen entered while the window is hidden.
        if (presented?.fullscreen) { set({ fullscreen: true }); await fit(current, targetBounds()); }
      }
      const latest = start.handover ? await start.handover() : undefined;
      if (!stillCurrent()) return false;
      if (start.video) {
        await call<[string, number | null, boolean], Result>("pip_go", token, latest ?? start.seconds, start.play);
        if (!stillCurrent()) return false;
      }
    }

    // Steam tells when the page enters or leaves fullscreen.
    const onFullscreen = (on: unknown) => {
      if (!stillCurrent()) return;
      set({ fullscreen: Boolean(on) });
      fit(current, targetBounds());
    };
    browser.on?.("full-screen", onFullscreen);
    current.stopWatching.push(
      () => browser.off?.("full-screen", onFullscreen),
      settings.subscribe(sync),
      watchViewport(() => { if (!state.hidden) placeFitted(current, targetBounds()); }),
      watchKeyboard((keyboard) => {
        const wasShowing = current.keyboard.showing;
        current.keyboard = keyboard;
        // Over a dialog it writes in the dialog.
        if (keyboard.showing && !wasShowing && !isDialogOpen()) current.stopTyping = typeIntoPip(current.token);
        if (!keyboard.showing && wasShowing) { current.stopTyping?.(); current.stopTyping = undefined; }
        if (state.hidden) return;
        // Follow the keyboard as it rises; glide back when it goes away.
        placeFitted(current, targetBounds(), wasShowing && !keyboard.showing
          ? { kind: "slide", duration: keyboard.duration } : { kind: "instant" });
      }),
    );
    set({ phase: "ready" });
    current.window.place(targetBounds(), { kind: "open" });
    await call("pip_reveal", token);
    sync();
    return true;
  }

  return {
    get: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    open,
    close,
    setHidden(hidden: boolean) {
      if (!session || state.phase !== "ready" || hidden === state.hidden) return;
      set({ hidden });
      if (hidden) session.window.hide(); else placeFitted(session, targetBounds());
    },
    /** Resolves when the page is in its new size: anything drawn on it before would be in the picture of the old one. */
    setControlling(controlling: boolean): Promise<void> {
      if (!session || controlling === state.controlling) return Promise.resolve();
      // Left while the next website loads: it opens small.
      if (state.phase === "loading" && !controlling) set({ controlling });
      if (state.phase !== "ready") return Promise.resolve();
      set({ controlling });
      const current = session;
      if (state.hidden) { zoomTo(current, 0); return Promise.resolve(); }
      return new Promise((laidOut) => void resize(current, laidOut));
    },
    /** The page was touched, clicked or typed on. */
    onPoke(listener: () => void) { pokes.add(listener); return () => { pokes.delete(listener); }; },
    /** The row of buttons goes over the page (true) or under it, with room left (false). */
    setGuideOver(over: boolean) {
      if (over === guideOver) return;
      guideOver = over;
      if (session && state.phase === "ready" && state.controlling && !state.hidden) placeFitted(session, targetBounds());
    },
    /** The open PiP's token for the backend, or null. */
    token: () => (state.phase === "ready" ? session?.token ?? null : null),
    goBack() { try { session?.browser.GoBack(); } catch { /* nothing to go back to */ } },
    reload() { try { session?.browser.Reload(); } catch { /* view gone */ } },
    /** The live window, for the shadow and the touch handles. */
    window: () => (state.phase === "ready" ? session?.window ?? null : null),
    /** A touch gesture finished: keep the new place and size. */
    commitBounds(bounds: Bounds) {
      const id = state.serviceId;
      if (!id) return;
      const s = settings.get();
      const patch = settingsFor(viewportOf(), bounds, s.keepMargin);
      settings.update({ windows: { ...s.windows, [id]: { ...windowOf(s, id), ...patch } } });
    },
    dispose() { disposed = true; teardown(); state = CLOSED; listeners.clear(); },
  };
}

export type PipController = ReturnType<typeof createPipController>;

// One PiP at a time: opening, live changes from settings, and closing.
// Everything it watches (settings, screen size, keyboard) is watched only while
// a PiP exists.
import { addEventListener, call, removeEventListener } from "@decky/api";
import { getService, type AnyServiceId } from "../services.ts";
import type { Settings, WindowSettings } from "../settings/schema.ts";
import { defaultWindow } from "../settings/schema.ts";
import type { SettingsStore } from "../settings/store.ts";
import { NO_KEYBOARD, watchKeyboard, type KeyboardState } from "../steam/keyboard.ts";
import { createBrowserView, ensureH264, hostWindow, viewportOf, watchViewport, type SteamBrowser, type SteamBrowserView } from "../steam/steam.ts";
import { avoidKeyboard, boundsFor, settingsFor, type Bounds } from "./geometry.ts";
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
  error: PipError | null;
}

const CLOSED: PipState = { phase: "closed", serviceId: null, url: "", hidden: false, fullscreen: false, fills: false, error: null };
type Result = { ok: boolean; ready?: boolean; error?: string; userAgent?: string | null };

function newToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

interface Session {
  token: string;
  view: SteamBrowserView;
  browser: SteamBrowser;
  window: PipWindow;
  stopWatching: Array<() => void>;
  keyboard: KeyboardState;
  sent: { zoom: number; volume: number; dark: boolean; fit?: string };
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
  const set = (patch: Partial<PipState>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };

  const windowOf = (s: Settings, id: AnyServiceId | null): WindowSettings =>
    (id && s.windows[id]) || defaultWindow(id ?? "custom");

  const targetBounds = (): Bounds => {
    const s = settings.get();
    const viewport = viewportOf();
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
    if (!getService(state.serviceId)?.layoutWidth) return undefined;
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
    const pending = fit(current, bounds);
    if (!pending) { current.window.place(bounds, motion); return; }
    void pending.then(() => {
      if (ticket === placeTicket && session === current && !state.hidden) current.window.place(bounds, motion);
    });
  };

  /** Brings the open PiP in line with the settings (position, size, zoom, volume, theme). */
  const sync = () => {
    const current = session;
    if (!current || state.phase !== "ready") return;
    if (!state.hidden) placeFitted(current, targetBounds());
    const s = settings.get();
    const zoom = windowOf(s, state.serviceId).zoom;
    if (zoom !== current.sent.zoom) {
      current.sent.zoom = zoom;
      later("zoom", 120, () => void call("pip_set_zoom", current.token, zoom));
    }
    if (s.volume !== current.sent.volume) {
      current.sent.volume = s.volume;
      later("volume", 60, () => void call("pip_set_volume", current.token, s.volume));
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

  /** Resolves true when the PiP is open and showing. */
  async function open(serviceId: AnyServiceId, url: string, start?: Start): Promise<boolean> {
    // A panel left over from an unloaded copy of the plugin must not open
    // windows nobody can manage any more.
    if (disposed) return false;
    try { return await opening(serviceId, url, start); } catch (error) {
      console.error("[Steam PiP] opening failed", error);
      teardown();
      set({ phase: "error", error: "pip.prepareFailed" });
      return false;
    }
  }

  async function opening(serviceId: AnyServiceId, url: string, start?: Start): Promise<boolean> {
    teardown();
    set({ phase: "loading", serviceId, url, hidden: false, fullscreen: false, fills: false, error: null });
    const view = createBrowserView("steampip");
    if (!view) { set({ phase: "error", error: "pip.noView" }); return false; }
    const browser = view.GetBrowser();
    const s = settings.get();
    const token = newToken();
    const current: Session = {
      token, view, browser, window: new PipWindow(browser, hostWindow()), stopWatching: [], keyboard: NO_KEYBOARD,
      sent: { zoom: windowOf(s, serviceId).zoom, volume: s.volume, dark: s.darkMode }, timers: {},
    };
    session = current;
    const stillCurrent = () => session === current;
    const fail = (error: PipError) => { if (stillCurrent()) { teardown(); set({ phase: "error", error }); } };

    current.window.stage(targetBounds());
    view.LoadURL(`about:blank#steampip-${token}`);
    await ensureH264();
    if (!stillCurrent()) return false;
    const prepared = await call<[string, string, boolean, number, number], Result>(
      "pip_prepare", token, serviceId, current.sent.dark, current.sent.zoom, current.sent.volume);
    if (!stillCurrent()) return false;
    if (!prepared?.ok) { fail("pip.prepareFailed"); return false; }
    // The page tells when it is all video (backend/site_scripts.py).
    const onPage = (note: { token?: string; fills?: boolean }) => {
      if (stillCurrent() && note?.token === token) set({ fills: Boolean(note.fills) });
    };
    addEventListener("steampip_pip", onPage);
    current.stopWatching.push(() => removeEventListener("steampip_pip", onPage));
    await fit(current, targetBounds());
    if (!stillCurrent()) return false;
    // The page's identity also on the network (see backend/identity.py).
    if (prepared.userAgent) {
      try { browser.AddHeader?.("User-Agent", prepared.userAgent, false); } catch { /* keep Steam's */ }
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
        if (keyboard.showing && !wasShowing) current.stopTyping = typeIntoPip(current.token);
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
    close() { teardown(); set(CLOSED); },
    setHidden(hidden: boolean) {
      if (!session || state.phase !== "ready" || hidden === state.hidden) return;
      set({ hidden });
      if (hidden) session.window.hide(); else placeFitted(session, targetBounds());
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

// Using the page of the PiP with the gamepad.
// A dialog of Steam's takes the gamepad away from the game; what it draws is a
// dark screen with the PiP big on it and the buttons that do something now. The page part is backend/gamepad.py.
import { GROW_MS } from "../cover.ts";
import { Focusable, GamepadButton, ModalRoot, Navigation, showModal, type GamepadEvent } from "@decky/ui";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { call } from "../../api.ts";
import { textNow, useText } from "../../i18n/useText.ts";
import { NavBackIcon, NavCloseIcon } from "../../panel/icons.tsx";
import type { SettingsStore } from "../../settings/store.ts";
import { getService, type TvAction } from "../../services.ts";
import { NO_KEYBOARD, watchKeyboard, type KeyboardState } from "../../steam/keyboard.ts";
import { keepLayerOverGame, OVERLAY } from "../../steam/composition.ts";
import { hostWindow, keyboardManager, mainWindow } from "../../steam/steam.ts";
import type { PipController } from "../controller.ts";
import { isDialogOpen, subscribeDialogs, watchCovered } from "../dialogs.ts";
import { GUIDE_HEIGHT } from "../geometry.ts";
import { GuideBarWindow, type BarNote } from "./guideBar.ts";
import { findMenu, isMenuOpen, watchMenu } from "../../steam/menuOrder.ts";
import { closeFirstTime, showFirstTime } from "./FirstTime.tsx";
import { backButton, glyphs, type Button } from "./glyphs.ts";
import { watchRightStick } from "./rightStick.ts";

type Text = ReturnType<typeof useText>;
/** Said on the page itself. */
const SAID = ["noVideoButtons", "noSearch", "noBottomMenu", "backAgain"] as const;

interface Page { ok?: boolean; hand?: boolean; bar?: boolean; barred?: boolean; watching?: boolean; elsewhere?: boolean; pointer?: boolean; video?: boolean; live?: boolean; paused?: boolean | null; chosen?: string | null; exit?: boolean; writes?: boolean; menu?: boolean; more?: boolean; within?: boolean; player?: boolean; skip?: string | null; search?: boolean }

const DIRECTIONS: Partial<Record<GamepadButton, string>> = {
  [GamepadButton.DIR_UP]: "up", [GamepadButton.DIR_DOWN]: "down", [GamepadButton.DIR_LEFT]: "left", [GamepadButton.DIR_RIGHT]: "right",
};
// A stick is easily held half a second for a single step: repeating sooner skipped things.
const LONG_PRESS = 450; // held on a card: into it
const FIRST_REPEAT = 650, SLOWEST = 260, FASTEST = 120;

/** What touching each part of the guide does; what only a gamepad can do has none. */
type Tap = "ok" | "more" | "back" | "toggle" | "fullscreen" | "search" | "bar" | "controls" | "exit" | "quieter" | "louder" | "rewind" | "forward" | "home" | "prev" | "next" | "guideHide" | "guideShow" | "guideAuto";
interface Hint { keys: Button[]; text: string; tap?: Tap; hold?: boolean; /** One of a pair around a word, as − Volume +: the right one has its button after. */ side?: "left" | "right" }
const hint = (keys: Button | Button[], text: string, tap?: Tap, hold = false): Hint => ({ keys: Array.isArray(keys) ? keys : [keys], text, tap, hold });
const pair = (left: [Button, string, Tap], word: string, right: [Button, string, Tap]): Hint[] =>
  [{ ...hint(...left), side: "left" }, ...(word ? [hint([], word)] : []), { ...hint(...right), side: "right" }];
const SEEK = pair(["L1", "◀", "rewind"], "10 s", ["R1", "▶", "forward"]);

/** A TV version's buttons are a console's: X is YouTube's home, or play and pause where there is no home. */
const tvX = (has: (action: TvAction) => boolean): TvAction | null => (has("home") ? "home" : has("playpause") ? "playpause" : null);

/** Only what the TV version can do: each one gets the key its own remote or a console sends. */
function tvGuide(t: Text, has: (action: TvAction) => boolean): Hint[] {
  const x = tvX(has);
  return [hint("LSTICK", t("pad.move")), hint("A", t("pad.press"), "ok"), hint("B", t("pad.back"), "back"),
    ...(x === "home" ? [hint("X", t("pad.home"), "home")] : x === "playpause" ? [hint("X", t("pad.pause"), "toggle")] : []),
    ...(has("search") ? [hint("Y", t("pad.search"), "search")] : []),
    ...(has("prev") && has("next") ? pair(["L1", "◀", "prev"], t("pad.tvVideo"), ["R1", "▶", "next"]) : []),
    ...(has("rewind") && has("forward") ? pair(["L2", "◀◀", "rewind"], "", ["R2", "▶▶", "forward"]) : [])];
}

/** The action a TV version can do, of those the guide offers. */
const TV_TAP: Partial<Record<Tap, TvAction>> = { ok: "enter", back: "back", home: "home", toggle: "playpause", search: "search", prev: "prev", next: "next", rewind: "rewind", forward: "forward" };

/** What each button does now, in one row: moving and pressing, the video, and the rest. */
function guide(page: Page, t: Text): Hint[] {
  const VOLUME = [hint("L2", "−", "quieter"), hint([], t("pad.volume")), hint("R2", "+", "louder")];
  const play = page.paused ? t("pad.play") : t("pad.pause");
  if (page.watching) return [
    // With the cursor out, A presses what is under it, here too.
    ...(page.pointer ? [hint("RSTICK", t("pad.moveCursor")), hint("A", t("pad.press"), "ok")] : [hint("A", page.skip ?? play, "ok")]),
    ...(page.skip || page.pointer ? [hint("X", play, "toggle")] : []), ...(page.live || page.skip ? [] : [hint("DPAD", "◀ −10 s", "rewind"), hint([], "▶ +10 s", "forward")]),
    hint("DPAD", `▼  ${t("pad.videoButtons")}`, "controls"), ...VOLUME, hint("B", t("pad.exitFullscreen"), "back"),
  ];
  if (page.player) return [page.pointer ? hint("RSTICK", t("pad.moveCursor")) : hint("LSTICK", t("pad.move")), hint("A", t("pad.press"), "ok"), hint("X", play, "toggle"), ...VOLUME, hint("B", page.menu ? t("pad.closeMenu") : t("pad.toVideo"), "back")];
  // The buttons of the video are told on it. One within another website cannot be chosen: always.
  const onVideo = page.chosen === "video" && !page.pointer, video = !!page.video && !page.within && (onVideo || !!page.elsewhere);
  return [
    page.pointer ? hint("RSTICK", t("pad.moveCursor")) : hint("LSTICK", t("pad.move")),
    hint("A", page.pointer ? t("pad.press") : page.skip ? page.skip : onVideo ? t("pad.fullscreen") : page.chosen === "text" ? t("pad.write") : t("pad.open"), "ok"),
    ...(page.more ? [hint("A", t("pad.more"), "more", true)] : []),
    ...(video ? [hint("X", play, "toggle"), ...(onVideo && !page.skip ? [] : [hint("Y", t("pad.fullscreen"), "fullscreen")]), ...(page.live || page.skip || !onVideo ? [] : SEEK), ...VOLUME] : []),
    hint("B", page.menu ? t("pad.closeMenu") : page.barred ? t("panel.back") : page.within ? t("pad.leaveCard") : t("pad.back"), "back"),
    ...(page.search && !onVideo ? [hint("SELECT", t("pad.search"), "search")] : []), ...(page.bar && !onVideo && !page.pointer ? [hint("SELECT", t("pad.bottomMenu"), "bar", true)] : []), page.pointer ? hint("LSTICK", t("pad.toFrame")) : hint("RSTICK", t("pad.cursor")),
  ];
}

const GLYPH = 26;
const GAP = 20;
const EDGE = 12; // free at each side of the row
/** Nothing touched for this long, the row goes away by itself (``guideAuto``). */
const IDLE_MS = 4000;
const Chevron = () => <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" style={{ display: "block" }}><polyline points="6 9 12 15 18 9" /></svg>;
/** A screen with its row at the bottom: what the two sticks beside it act on. */
const rowIcon = (size: number) =>
  `<svg width="${size}" height="${Math.round(size * 17 / 22)}" viewBox="0 0 22 17" aria-hidden="true" style="display:block;flex-shrink:0"><rect x="1" y="1" width="20" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="3.4" y="10" width="15.2" height="3.8" rx="1" fill="currentColor"/></svg>`;
const RowIcon = () => <span dangerouslySetInnerHTML={{ __html: rowIcon(22) }} />;
/** Over the page: only a hint of it shows through, so that it reads well over a bright one. */
const ROW_OVER: CSSProperties = { background: "rgba(10,14,20,.9)", borderTop: "1px solid rgba(255,255,255,.12)", boxSizing: "border-box" };
const BOX_ICON = 24, BOX_GAP = 10;
/** What is left of the row when it is put away, as if the rest were under the screen: touched, the row comes back; dragged, it moves along the edge. */
const boxHtml = (r3: string) =>
  `<div data-drag="guideShow" style="height:100vh;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:${BOX_GAP}px;border-radius:10px 10px 0 0;` +
  `background:rgba(10,14,20,.92);border:1px solid rgba(255,255,255,.24);border-bottom:0;color:#dfe3e8;cursor:pointer">${rowIcon(BOX_ICON)}<img src="${r3}" width="${GLYPH}" height="${GLYPH}" alt="" draggable="false" style="display:block"></div>`;
const HINT: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 7, height: GUIDE_HEIGHT, padding: `0 ${GAP / 2}px`, boxSizing: "border-box", borderRadius: 10, color: "#dfe3e8", fontSize: 14, fontWeight: 500, whiteSpace: "nowrap" };

/** One that can be touched, all the height of the row. The gamepad's focus stays where it is. */
function Touch({ onTap, tap, tight, children }: { onTap: () => void; /** What the copy over the page says when touched. */ tap?: Tap; tight?: "left" | "right"; children: ReactNode }) {
  const [down, setDown] = useState(false);
  const up = () => setDown(false);
  return (
    <span role="button" data-tap={tap} onMouseDown={(event) => event.preventDefault()} onPointerDown={() => setDown(true)} onPointerUp={up} onPointerLeave={up} onPointerCancel={up}
      onClick={(event) => { event.stopPropagation(); onTap(); }}
      style={{ ...HINT, cursor: "pointer", background: down ? "rgba(255,255,255,.14)" : "transparent", ...(tight === "left" ? { paddingRight: 5 } : tight === "right" ? { paddingLeft: 5 } : {}) }}>
      {children}
    </span>
  );
}

const tightOf = (tap?: Tap) => (tap === "quieter" ? "left" : tap === "louder" ? "right" : undefined);

/** A button being held, and since when: its ring fills. */
interface Holding { key: Button; at: number }
const RING = GLYPH + 8, RING_R = RING / 2 - 1.5, RING_LONG = 2 * Math.PI * RING_R;
/** The ring's filling, a rule of its own so that it goes with the copy over the page. */
const RING_STYLE = `@keyframes steampip-ring{from{stroke-dashoffset:${RING_LONG}}to{stroke-dashoffset:0}}`;

/** A button to hold, as games show it: a faint ring around it always, filling while it is held. */
function Ring({ children, holding }: { children: ReactNode; holding: Holding | null }) {
  // Drawn again meanwhile, the filling goes on from where it was, not from the start.
  const fill: CSSProperties = holding ? { animation: `steampip-ring ${LONG_PRESS}ms linear ${-Math.round(performance.now() - holding.at)}ms forwards` } : {};
  return (
    <span style={{ position: "relative", width: RING, height: RING, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`} style={{ position: "absolute", inset: 0 }} aria-hidden="true">
        <circle cx={RING / 2} cy={RING / 2} r={RING_R} fill="none" stroke="rgba(255,255,255,.28)" strokeWidth={2} />
        <circle cx={RING / 2} cy={RING / 2} r={RING_R} fill="none" stroke="#fff" strokeWidth={2.5} strokeLinecap="round" strokeDasharray={RING_LONG} strokeDashoffset={RING_LONG}
          transform={`rotate(-90 ${RING / 2} ${RING / 2})`} style={fill} />
      </svg>
      {children}
    </span>
  );
}

function Hints({ group, images, holding, onTap }: { holding: Holding | null; group: Hint[]; images: Record<Button, string>; onTap: (tap: Tap) => void }) {
  return <>
    {group.map(({ keys, text, tap, hold, side: given }) => {
      const side = given ?? tightOf(tap);
      const glyphsOf = keys.map((key) => {
        const glyph = <img key={key} src={images[key]} width={GLYPH} height={GLYPH} alt="" draggable={false} style={{ display: "block" }} />;
        return hold ? <Ring key={key} holding={holding?.key === key ? holding : null}>{glyph}</Ring> : glyph;
      });
      const inside = <>
        {side === "right" ? null : glyphsOf}
        {text}
        {side === "right" ? glyphsOf : null}
      </>;
      const key = keys.join() + text;
      return tap ? <Touch key={key} tap={tap} onTap={() => onTap(tap)} tight={side}>{inside}</Touch>
        : <span key={key} style={{ ...HINT, ...(keys.length ? {} : { padding: 0 }) }}>{inside}</span>;
    })}
  </>;
}

/** With a finger or the mouse the page is touched itself: only what it has no button for. */
function HandHints({ t, onTap }: { t: Text; onTap: (tap: Tap) => void }) {
  const sign: CSSProperties = { fontSize: 22, lineHeight: 1, width: 22, textAlign: "center" };
  return <>
    <Touch tap="back" onTap={() => onTap("back")}><NavBackIcon />{t("pad.back")}</Touch>
    <span style={{ width: GAP }} />
    <Touch tap="quieter" onTap={() => onTap("quieter")}><span style={sign}>−</span></Touch>
    <span style={{ ...HINT, padding: 0 }}>{t("pip.volume")}</span>
    <Touch tap="louder" onTap={() => onTap("louder")}><span style={sign}>+</span></Touch>
  </>;
}

export function Guide({ t, page, loading = false, tv, over = false, auto = true, holding = null, keyboard, onTap, onDraw }: { t: Text; /** A button being held for its second use. */ holding?: Holding | null; page: Page; loading?: boolean; /** A TV version: what it can do. */ tv?: (action: TvAction) => boolean; /** Shown over the page, in a window of its own: here it is only drawn, out of sight, to be copied. */ over?: boolean; /** It goes away by itself. */ auto?: boolean; keyboard: KeyboardState; onTap: (tap: Tap) => void; onDraw?: (html: string) => void }): ReactNode {
  const back = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    // Steam goes dark while the page grows, not all at once.
    if (!hostWindow().matchMedia?.("(prefers-reduced-motion: reduce)").matches) back.current?.animate([{ background: "rgba(7,10,14,0)" }, { background: "#070a0e" }], { duration: GROW_MS, easing: "ease-out" });
  }, []);
  const row = useRef<HTMLDivElement | null>(null);
  const strip = useRef<HTMLDivElement | null>(null);
  const place = useRef<HTMLDivElement | null>(null);
  const badge = useRef<HTMLSpanElement | null>(null);
  const side = useRef<HTMLSpanElement | null>(null);
  // In the middle of the screen while it fits there; if not, nearer the left, where there is room.
  // A long language or a small screen: then the whole row gets smaller, nothing is cut.
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    el.style.zoom = "1";
    const all = strip.current?.clientWidth ?? 0, width = el.scrollWidth;
    const left = EDGE + (badge.current ? badge.current.offsetWidth + EDGE : 0), right = all - EDGE - (side.current?.offsetWidth ?? 0), room = right - left;
    const scale = room > 0 && width > room ? Math.floor(room / width * 1000) / 1000 : 1;
    if (scale < 1) el.style.zoom = String(scale);
    if (place.current) place.current.style.left = `${Math.max(left, Math.min((all - width * scale) / 2, right - width * scale))}px`;
  });
  // What it looks like now, for the window over the page.
  useLayoutEffect(() => { if (over && strip.current) onDraw?.(strip.current.outerHTML); });
  // A dialog comes out under this too: all of it steps aside with the PiP.
  if (useSyncExternalStore(subscribeDialogs, isDialogOpen)) return null;
  // Steam's keyboard comes out under this: it is left its place, and it says its own buttons.
  if (keyboard.showing) return <div id="steam-pip-guide" style={{ position: "fixed", left: 0, right: 0, top: keyboard.top ? keyboard.height : 0, bottom: keyboard.top ? 0 : keyboard.height, zIndex: 499, background: "#070a0e" }} />;
  return (
    <div id="steam-pip-guide" ref={back} style={{ position: "fixed", inset: 0, zIndex: 499, background: "#070a0e" }}>
      {loading && <div role="status" style={{ position: "absolute", inset: `0 0 ${GUIDE_HEIGHT}px`, display: "flex", alignItems: "center", justifyContent: "center", color: "#b8c0c9", fontSize: 16 }}>{t("panel.loadingPage")}…</div>}
      <div style={{ position: "absolute", inset: 0, visibility: over ? "hidden" : "visible", pointerEvents: over ? "none" : "auto" }}>
      <div ref={strip} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: GUIDE_HEIGHT, display: "flex", alignItems: "center", justifyContent: "center", userSelect: "none", ...(over ? ROW_OVER : {}) }}>
        <style>{RING_STYLE}</style>
        {!page.hand && <span ref={badge} style={{ position: "absolute", left: EDGE, fontSize: 10, fontWeight: 700, letterSpacing: "0.6px", lineHeight: "16px", padding: "0 5px", borderRadius: 4, border: "1px solid rgba(255,255,255,.28)", color: "#b8c0c9" }}>BETA</span>}
        <div ref={place} style={{ position: "absolute", top: 0, bottom: 0, display: "flex", alignItems: "center" }}>
          <div ref={row} style={{ display: "flex", alignItems: "center", flexShrink: 0, width: "max-content" }}>
            {page.hand ? <HandHints t={t} onTap={onTap} />
              : <Hints group={loading ? [] : tv ? tvGuide(t, tv) : guide(page, t)} images={glyphs()} holding={holding} onTap={onTap} />}
          </div>
        </div>
        {/* Always in the same place: the way out is the last one. */}
        <span ref={side} style={{ position: "absolute", right: EDGE / 2, top: 0, display: "flex" }}>
          {over && <span style={{ display: "flex", alignItems: "center", paddingLeft: GAP / 2, color: "#dfe3e8" }}>
            {/* These two are about the row itself, not about the page. */}
            <RowIcon />
            <Touch tap="guideAuto" onTap={() => onTap("guideAuto")}><img src={glyphs().L3} width={GLYPH} height={GLYPH} alt="" draggable={false} style={{ display: "block" }} />{auto ? t("pad.autoOn") : t("pad.autoOff")}</Touch>
            <Touch tap="guideHide" onTap={() => onTap("guideHide")}><img src={glyphs().R3} width={GLYPH} height={GLYPH} alt="" draggable={false} style={{ display: "block" }} /><Chevron /></Touch>
          </span>}
          <Touch tap="exit" onTap={() => onTap("exit")}>{page.hand ? <NavCloseIcon /> : <img src={glyphs().START} width={GLYPH} height={GLYPH} alt="" draggable={false} style={{ display: "block" }} />}{page.hand ? t("pad.exit") : t("pad.toPip")}</Touch>
        </span>
      </div>
      </div>
    </div>
  );
}

/** Ends the control that is open. */
let stop: null | (() => void) = null;
let byHand = false; // how the last one was opened
let turn = 0; // one opened over another: only the last one puts things back
export const stopGamepadControl = (): void => { closeFirstTime(); stop?.(); };

/** The guide lives in a box of our own: if anything takes it off the screen,
 * React still finds what it drew when closing. Drawn straight on Steam's page, that broke the whole interface. */
function useBox(): HTMLElement {
  const [box] = useState(() => hostWindow().document.createElement("div"));
  useEffect(() => { hostWindow().document.body.appendChild(box); return () => box.remove(); }, [box]);
  return box;
}

function Control({ pip, settings, hand, closeModal }: { pip: PipController; settings: SettingsStore; hand: boolean; closeModal?: () => void }) {
  const [page, setPage] = useState<Page>({ hand });
  const box = useBox();
  const t = useText(settings);
  const [keyboard, setKeyboard] = useState<KeyboardState>(NO_KEYBOARD);
  useEffect(() => watchKeyboard(setKeyboard), []);
  const phase = useSyncExternalStore(pip.subscribe, () => pip.get().phase);
  const hidden = useSyncExternalStore(pip.subscribe, () => pip.get().hidden);
  const token = useSyncExternalStore(pip.subscribe, pip.token);
  // A TV version (YouTube TV, Twitch TV) gets keys, not the frame and cursor of backend/gamepad.py.
  const tv = useSyncExternalStore(pip.subscribe, () => getService(pip.get().serviceId)?.variant === "tv");
  const tvNow = useRef(tv);
  tvNow.current = tv;
  const has = (action: TvAction) => getService(pip.get().serviceId)?.tvKeys?.[action] !== undefined;
  const pageNow = useRef(page);
  pageNow.current = page;
  const ended = useRef(false);
  const end = () => { if (!ended.current) { ended.current = true; stop = null; closeModal?.(); } };
  useEffect(() => { stop?.(); stop = end; }, []);

  // In order, one at a time. A repeat of a held button is dropped if the page is still busy; a press never is.
  const line = useRef({ last: Promise.resolve() as Promise<unknown>, waiting: 0 });
  const send = (action: string, ...args: unknown[]): Promise<Page> => {
    const token = pip.token();
    if (!token) return Promise.resolve({});
    line.current.waiting += 1;
    const answer = line.current.last.then(() => call<unknown[], Page>("pip_pad", token, action, ...args)).catch(() => ({} as Page)).then((result) => {
      line.current.waiting -= 1;
      if (!ended.current && token === pip.token() && result?.ok && "watching" in result) setPage(result);
      return result ?? {};
    });
    line.current.last = answer;
    return answer;
  };

  // Hidden from the panel, the gamepad goes back to Steam or the game.
  useEffect(() => { if (phase === "closed" || phase === "error" || hidden) end(); }, [phase, hidden]);
  useEffect(() => keepLayerOverGame(mainWindow(), OVERLAY), []);
  useEffect(() => {
    const mine = ++turn;
    byHand = hand;
    // The row goes over the page from the start: the page grows once, to the whole screen. Changing its size again
    // while it grows, Steam missed it and the page stayed small. Without the window of the row, it gets its room back.
    pip.setGuideOver(true);
    line.current.last = pip.setControlling(true);
    // The page changes on its own too: it is asked now and then, and says which buttons do something.
    const timer = setInterval(() => { if (!line.current.waiting && !tvNow.current) void send("look"); }, 350);
    return () => {
      clearInterval(timer);
      if (mine !== turn) return;
      const token = pip.token();
      if (token && !tvNow.current) void line.current.last.then(() => call("pip_pad", token, "end")).catch(() => undefined);
      if (!pip.get().hidden) void pip.setControlling(false); // hidden big, it comes back big
    };
  }, []);

  // Each website chosen from the panel meanwhile is a page of its own.
  useEffect(() => {
    if (!token) { release(); setPage({ hand }); return; }
    if (tvNow.current) { setPage({ hand }); return; }
    const now = textNow(settings);
    void send("begin", hand, Object.fromEntries(SAID.map((key) => [key, now(`pad.${key}`, { button: backButton() })])));
  }, [token]);

  useEffect(() => watchRightStick((x, y) => {
    if (isDialogOpen() || !pip.token() || tvNow.current) return;
    const still = !x && !y;
    if (!still && line.current.waiting > 1) return; // the next one says it better
    void send("stick", x, y);
    if (!still && !pageNow.current.pointer) setPage((p) => ({ ...p, pointer: true }));
  }), []);

  const volume = (by: number) => {
    const next = Math.min(100, Math.max(0, Math.round((settings.get().volume + by) / 5) * 5));
    settings.update({ volume: next });
    if (!tvNow.current) void send("say", `${textNow(settings)("pip.volume")} ${next} %`);
  };
  const direction = (dir: string) => {
    if (pageNow.current.watching && (dir === "up" || dir === "down")) void press("enter");
    else void send("move", dir);
  };
  const press = async (action = "press") => {
    const answer = await send(action);
    if (!answer.writes) return;
    // Steam shows its keyboard by itself when the page gets the focus; if not, it is asked to.
    setTimeout(() => {
      const manager = keyboardManager();
      if (!ended.current && !manager?.m_bIsVirtualKeyboardShowing?.Value) manager?.SetVirtualKeyboardVisible?.();
    }, 350);
  };

  // Held buttons repeat, faster and faster.
  const held = useRef<{ button: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const release = (button?: number) => { if (held.current && (button === undefined || held.current.button === button)) { clearTimeout(held.current.timer); held.current = null; } };
  useEffect(() => () => release(), []);
  const hold = (button: number, run: () => void) => {
    release();
    let wait = SLOWEST;
    const again = () => {
      if (line.current.waiting < 1) run();
      held.current = { button, timer: setTimeout(again, wait) };
      wait = Math.max(FASTEST, wait * .86);
    };
    run();
    held.current = { button, timer: setTimeout(again, FIRST_REPEAT) };
  };

  // Only a card with buttons of its own waits to see if the press is a long one.
  const long = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (long.current) clearTimeout(long.current); }, []);
  // Its ring on the row fills meanwhile.
  const [holding, setHolding] = useState<Holding | null>(null);
  const okDown = () => {
    if (!pageNow.current.more || pageNow.current.pointer) { void press(); return; }
    setHolding({ key: "A", at: performance.now() });
    long.current = setTimeout(() => { long.current = null; setHolding(null); void press("enter"); }, LONG_PRESS);
  };
  // Short, the search; held, the bar at the bottom of the page. Without a search, either of them is the bar.
  const longSelect = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (longSelect.current) clearTimeout(longSelect.current); }, []);
  const selectDown = () => {
    if (!pageNow.current.bar && !pageNow.current.barred) { void press("search"); return; }
    setHolding({ key: "SELECT", at: performance.now() });
    longSelect.current = setTimeout(() => { longSelect.current = null; setHolding(null); void send("bar"); }, LONG_PRESS);
  };
  const selectUp = () => { if (longSelect.current) { clearTimeout(longSelect.current); longSelect.current = null; setHolding(null); if (pageNow.current.search) void press("search"); else void send("bar"); } };
  const okUp = () => { if (long.current) { clearTimeout(long.current); long.current = null; setHolding(null); void press(); } };

  const down = (event: GamepadEvent) => {
    const { button, is_repeat: repeat } = event.detail;
    if (button === GamepadButton.STEAM_GUIDE || button === GamepadButton.STEAM_QUICK_MENU) return;
    event.preventDefault(); event.stopPropagation();
    if (repeat) return;
    // R3 puts the row away or brings it back; L3 makes it go away by itself, or not.
    if (button === GamepadButton.RSTICK_CLICK) { showRow(!shownNow.current); return; }
    if (button === GamepadButton.LSTICK_CLICK) { switchAuto(); return; }
    activity();
    const dir = DIRECTIONS[button];
    if (tvNow.current) {
      // The volume stays in the panel: the triggers are the TV's rewind and fast forward.
      const x = tvX(has);
      const action: TvAction | null = dir ? dir as TvAction : ({
        [GamepadButton.OK]: "enter", [GamepadButton.CANCEL]: "back", [GamepadButton.SECONDARY]: x, [GamepadButton.OPTIONS]: "search",
        [GamepadButton.BUMPER_LEFT]: "prev", [GamepadButton.BUMPER_RIGHT]: "next", [GamepadButton.TRIGGER_LEFT]: "rewind", [GamepadButton.TRIGGER_RIGHT]: "forward",
      } as Partial<Record<number, TvAction | null>>)[button] ?? null;
      if (button === GamepadButton.START) end();
      else if (action && has(action)) {
        if (dir || action === "rewind" || action === "forward") hold(button, () => void send("key", action));
        else void send("key", action);
      }
      return;
    }
    if (dir) { hold(button, () => direction(dir)); return; }
    switch (button) {
      case GamepadButton.OK: okDown(); break;
      case GamepadButton.CANCEL: void send("back").then((answer) => { if (answer.exit) end(); }); break;
      case GamepadButton.SECONDARY: void send("toggle"); break;
      case GamepadButton.OPTIONS: void send("fullscreen"); break;
      case GamepadButton.BUMPER_LEFT: hold(button, () => void send("seek", -10)); break;
      case GamepadButton.BUMPER_RIGHT: hold(button, () => void send("seek", 10)); break;
      case GamepadButton.TRIGGER_LEFT: hold(button, () => volume(-5)); break;
      case GamepadButton.TRIGGER_RIGHT: hold(button, () => volume(5)); break;
      case GamepadButton.SELECT: selectDown(); break;
      case GamepadButton.START: end(); break;
      default:
    }
  };
  // Touched on the guide, each one does what its button does now.
  const tapped = (tap: Tap) => {
    if (tap === "guideHide" || tap === "guideShow") { showRow(tap === "guideShow"); return; }
    if (tap === "guideAuto") { switchAuto(); return; }
    activity();
    if (tvNow.current) { const action = TV_TAP[tap]; if (action && has(action)) void send("key", action); else if (tap === "exit") end(); return; }
    switch (tap) {
      case "ok": void press(); break;
      case "more": case "controls": void press("enter"); break;
      case "search": void press("search"); break;
      case "back": void send("back").then((answer) => { if (answer.exit) end(); }); break;
      case "quieter": volume(-5); break;
      case "louder": volume(5); break;
      case "rewind": void send("seek", -10); break;
      case "forward": void send("seek", 10); break;
      case "exit": end(); break;
      default: void send(tap);
    }
  };
  // The row of buttons over the page, in a window of its own (guideBar.ts); without it, under the page as before.
  const [bar, setBar] = useState<GuideBarWindow | null>(null);
  const [shown, setShown] = useState(true); // the row, or the little box
  const shownNow = useRef(shown);
  shownNow.current = shown;
  const auto = useSyncExternalStore(settings.subscribe, () => settings.get().guideAuto);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rowHtml = useRef("");
  const stopIdle = () => { if (idle.current) { clearTimeout(idle.current); idle.current = null; } };
  const startIdle = () => { stopIdle(); if (settings.get().guideAuto) idle.current = setTimeout(() => { idle.current = null; setShown(false); }, IDLE_MS); };
  /** Something was touched: going away by itself, the row comes back for a while. */
  const activity = () => { if (!settings.get().guideAuto) return; setShown(true); startIdle(); };
  const showRow = (show: boolean) => { setShown(show); if (show) startIdle(); else stopIdle(); };
  const switchAuto = () => { settings.update({ guideAuto: !settings.get().guideAuto }); setShown(true); startIdle(); };
  useEffect(() => stopIdle, []);
  const noteNow = useRef((note: BarNote) => void note);
  noteNow.current = (note: BarNote) => {
    if (note.tap) tapped(note.tap as Tap);
    else if (note.poke) activity();
  };
  useEffect(() => {
    let alive = true, made: GuideBarWindow | null = null;
    void GuideBarWindow.open((note) => noteNow.current(note)).then((opened) => {
      if (!alive) { opened?.dispose(); return; }
      if (!opened) { pip.setGuideOver(false); return; }
      made = opened;
      opened.onDropped = (place) => settings.update({ guideBox: place });
      setBar(opened);
      startIdle();
    });
    return () => { alive = false; made?.dispose(); pip.setGuideOver(false); };
  }, []);
  useEffect(() => pip.onPoke(() => activity()), []);
  const drawn = (html: string) => { rowHtml.current = html; if (shownNow.current && bar?.showing !== "box") bar?.draw(html); };
  // Steam's menu over everything: the row steps aside meanwhile.
  const [steamMenu] = useState(() => findMenu(hostWindow()));
  const menuOpen = useSyncExternalStore((change) => watchMenu(steamMenu, change), () => isMenuOpen(steamMenu));
  const dialog = useSyncExternalStore(subscribeDialogs, isDialogOpen);
  useEffect(() => {
    if (!bar) return;
    if (dialog || menuOpen || keyboard.showing || hidden || phase === "closed" || phase === "error") { bar.hide(); return; }
    if (shown) { bar.draw(rowHtml.current); bar.showRow(); }
    else bar.showBox(settings.get().guideBox, () => bar.draw(boxHtml(glyphs().R3)));
  }, [bar, shown, dialog, menuOpen, keyboard.showing, hidden, phase]);
  const inside = useRef<HTMLSpanElement | null>(null);
  useEffect(() => (inside.current ? watchCovered(inside.current) : undefined), []);
  const swallow = (event: GamepadEvent) => { event?.preventDefault?.(); event?.stopPropagation?.(); return true; };

  return (
    <ModalRoot bDisableBackgroundDismiss bHideCloseIcon onCancel={() => undefined}>
      <Focusable noFocusRing style={{ width: 10, height: 10 }} {...({ focusable: true, preferredFocus: true } as object)}
        onButtonDown={down} onButtonUp={(event: GamepadEvent) => { if (event.detail.button === GamepadButton.OK) okUp(); if (event.detail.button === GamepadButton.SELECT) selectUp(); release(event.detail.button); }}
        onOKButton={swallow} onCancelButton={swallow} onSecondaryButton={swallow} onOptionsButton={swallow} onMenuButton={swallow} onGamepadDirection={swallow}
        onGamepadBlur={() => { release(); if (long.current) { clearTimeout(long.current); long.current = null; } if (longSelect.current) { clearTimeout(longSelect.current); longSelect.current = null; } setHolding(null); }}><span ref={inside} /></Focusable>
      {createPortal(<Guide t={t} page={page} loading={phase === "loading"} tv={tv ? has : undefined} over={!!bar} auto={auto} holding={holding} keyboard={keyboard} onTap={tapped} onDraw={drawn} />, box)}
    </ModalRoot>
  );
}

/** Closes the menu and makes the open PiP big: for the gamepad or, by hand, for a finger or the mouse. */
export function startGamepadControl(pip: PipController, settings: SettingsStore, hand = false): void {
  try { Navigation.CloseSideMenus(); } catch { /* already closed */ }
  if (!pip.get().controlling) pip.setHidden(false); // big, it waits for its background
  const show = () => { pip.setHidden(false); showModal(<Control pip={pip} settings={settings} hand={hand} />, hostWindow()); };
  // The notice is about websites: a TV version is made for a gamepad.
  const tv = getService(pip.get().serviceId)?.variant === "tv";
  setTimeout(() => (hand || tv || settings.get().gamepadNotice ? show() : showFirstTime(settings, () => setTimeout(show, 250))), 250);
}

/** The panel's button to hide the PiP and bring it back as it was, small or big. */
export function toggleHidden(pip: PipController, settings: SettingsStore): void {
  const { hidden, controlling } = pip.get();
  if (hidden && controlling) startGamepadControl(pip, settings, byHand);
  else pip.setHidden(!hidden);
}

/** The panel's buttons to use it big: the same one that opened it takes it back to small. */
export function toggleGamepadControl(pip: PipController, settings: SettingsStore, hand = false): void {
  const { hidden, controlling } = pip.get();
  if (stop && controlling && !hidden && byHand === hand) stopGamepadControl();
  else startGamepadControl(pip, settings, hand);
}

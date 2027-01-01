// The player over the open service's card: what is playing, pause and ten seconds back or forward.
import { DialogButton, Focusable, quickAccessMenuClasses } from "@decky/ui";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { useText } from "../i18n/useText.ts";
import type { PipController } from "../pip/controller.ts";
import { clock, useMedia } from "../pip/media.ts";
import { isPanelVisible, subscribePanelVisibility } from "../pip/panelVisibility.ts";
import { fit } from "./fit.ts";
import { takeFocus } from "./focus.ts";

type Text = ReturnType<typeof useText>;

const GAP = 36; // between the end of a long title and its start again
const PACE = 28; // px per second
const MOVE_MS = 320;
const styles = `
@keyframes pip-title-run { 0%, 14% { transform: translateX(0) } 100% { transform: translateX(calc(-1 * var(--pip-title-run))) } }
.pip-title-moving { animation: pip-title-run var(--pip-title-time) linear infinite }
.pip-title-box[data-long="true"] { -webkit-mask-image: linear-gradient(90deg, #000 88%, transparent); mask-image: linear-gradient(90deg, #000 88%, transparent) }
@keyframes pip-player-room { from { grid-template-rows: 0fr } to { grid-template-rows: 1fr } }
@keyframes pip-player-rise { from { opacity: 0; transform: translateY(16px) scale(.96) } to { opacity: 1; transform: none } }
.pip-player-room { display: grid; grid-template-rows: 1fr }
.pip-player-room > div { min-height: 0; min-width: 0 }
.pip-player-room[data-move] > div { overflow: hidden }
.pip-player-room[data-move="in"] { animation: pip-player-room ${MOVE_MS}ms cubic-bezier(0.16, 1, 0.3, 1) both }
.pip-player-room[data-move="in"] .pip-now-playing { transform-origin: bottom center; animation: pip-player-rise ${MOVE_MS}ms cubic-bezier(0.16, 1, 0.3, 1) both }
.pip-player-room[data-move="out"] { pointer-events: none; animation: pip-player-room ${MOVE_MS}ms ease reverse both }
.pip-player-room[data-move="out"] .pip-now-playing { transform-origin: bottom center; animation: pip-player-rise ${MOVE_MS}ms ease reverse both }
@media (prefers-reduced-motion: reduce) { .pip-title-moving, .pip-player-room[data-move], .pip-player-room[data-move] .pip-now-playing { animation: none !important } }`;

/** One that does not fit goes by, waits at its start and goes by again. */
function Title({ text }: { text: string }) {
  const box = useRef<HTMLDivElement | null>(null), words = useRef<HTMLSpanElement | null>(null);
  const [run, setRun] = useState(0);
  // Also when its room changes: a live broadcast has fewer buttons beside it.
  useLayoutEffect(() => {
    const wide = words.current?.offsetWidth ?? 0, room = box.current?.clientWidth ?? 0;
    setRun(room > 0 && wide > room + 1 ? wide + GAP : 0);
  });
  return (
    <div ref={box} className="pip-title-box" data-long={run > 0} style={{ overflow: "hidden", whiteSpace: "nowrap", fontSize: 13, fontWeight: 600, lineHeight: "18px", color: "#ffffff" }}>
      <span key={text} className={run ? "pip-title-moving" : undefined}
        style={{ display: "inline-block", "--pip-title-run": `${run}px`, "--pip-title-time": `${(run / PACE / 0.86).toFixed(1)}s` } as CSSProperties}>
        <span ref={words} style={{ display: "inline-block" }}>{text}</span>
        {run ? <span aria-hidden style={{ display: "inline-block", marginLeft: GAP }}>{text}</span> : null}
      </span>
    </div>
  );
}

/**
 * With something playing, the gamepad starts on its pause: the menu's button, then A. Steam would go
 * back to the last option used, where A could change the website. Never after the first press.
 */
let opened = 0;
subscribePanelVisibility(() => { if (isPanelVisible()) opened = Date.now(); });
function attachStart(pause: HTMLElement): () => void {
  const doc = pause.ownerDocument;
  const railClass = quickAccessMenuClasses?.TabList;
  const inRail = (node: Element | null) => !!railClass && !!node?.closest(`.${railClass}`);
  const elsewhere = (node: Element | null) => !!node && node !== doc.body && !pause.contains(node) && !inRail(node);
  let last: Element | null = doc.activeElement;
  let frame: number | undefined;
  const view = doc.defaultView!;
  // Never while Steam is still choosing: it would end with two options chosen.
  const go = () => {
    view.cancelAnimationFrame(frame!);
    frame = view.requestAnimationFrame(() => { frame = view.requestAnimationFrame(() => { if (elsewhere(doc.activeElement)) takeFocus(pause); }); });
  };
  // A finger or the mouse says where it goes.
  const pressed = (event: Event) => { opened = 0; view.cancelAnimationFrame(frame!); if (event.type === "pointerdown") last = null; };
  const start = () => Date.now() - opened < 1200;
  const onFocus = (event: Event) => {
    const now = event.target as Element, before = last;
    if (now === before) return;
    last = now;
    if (elsewhere(now) && (start() || inRail(before))) go();
  };
  // The option left when the menu closed may still be chosen, with nothing said of it.
  if (start()) go();
  const stop = subscribePanelVisibility(() => { if (isPanelVisible()) go(); });
  const focus = ["focusin", "vgp_onfocus"], press = ["vgp_onbuttondown", "keydown", "pointerdown"];
  focus.forEach((name) => doc.addEventListener(name, onFocus, true));
  press.forEach((name) => doc.addEventListener(name, pressed, true));
  return () => { stop(); view.cancelAnimationFrame(frame!); focus.forEach((name) => doc.removeEventListener(name, onFocus, true)); press.forEach((name) => doc.removeEventListener(name, pressed, true)); };
}

/** Ten seconds each: the label says it, a number inside was too much at this size. */
const Jump = ({ forward }: { forward?: boolean }) => (
  <svg width={21} height={21} style={{ display: "block" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d={forward ? "M20 4.5v5h-5M19.4 9.5a8.2 8.2 0 1 0 .6 4.2" : "M4 4.5v5h5M4.6 9.5a8.2 8.2 0 1 1-.6 4.2"} />
  </svg>
);
const PlayPause = ({ paused }: { paused: boolean }) => (
  <svg width={25} height={25} style={{ display: "block" }} viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round">
    {paused ? <path d="M8 5.2v13.6L18.6 12z" /> : <path d="M6.8 5.2h3v13.6h-3zM14.2 5.2h3v13.6h-3z" />}
  </svg>
);

const button: CSSProperties = {
  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, margin: 0, padding: 0, color: "#ffffff",
  width: 30, minWidth: 30, height: 32, borderRadius: 10, background: "transparent", border: "1px solid transparent", boxShadow: "none",
};
/** Bigger and with nothing behind it: the white circle is only for when the gamepad is on it. */
const main: CSSProperties = { ...button, width: 38, minWidth: 38, height: 38, borderRadius: 19 };

/** `tint`: the card's color; `name`: for a page that gives its video none. */
export function NowPlaying({ t, pip, tint, name, onMedia }: { t: Text; pip: PipController; tint: string; name: string; onMedia: (some: boolean) => void }) {
  const { media: now, toggle, seek } = useMedia(pip);
  const some = !!now;
  // It comes out of the card when something can be played and goes back into it when nothing can.
  // Already there when the panel opens, it does not move.
  const [move, setMove] = useState<"in" | "out" | undefined>();
  const last = useRef(now), before = useRef(some);
  if (now) last.current = now;
  const moving = before.current === some ? move : some ? "in" : "out";
  const media = now ?? (moving === "out" ? last.current : null);
  const room = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (before.current === some) return undefined;
    before.current = some;
    setMove(some ? "in" : "out");
    // Steam would be left with nothing chosen.
    const doc = room.current?.ownerDocument;
    if (!some && room.current?.contains(doc?.activeElement ?? null)) takeFocus(room.current.parentElement?.querySelector<HTMLElement>(".pip-gamepad-btn"));
    const timer = setTimeout(() => setMove(undefined), MOVE_MS);
    return () => clearTimeout(timer);
  }, [some]);
  useEffect(() => { onMedia(some); }, [some]);
  const pause = useRef<HTMLDivElement | null>(null);
  useEffect(() => (some && pause.current ? attachStart(pause.current) : undefined), [some]);
  const jumps = media && media.time !== null && media.length !== null;
  const jump = (by: number, label: string) => (
    <DialogButton className="pip-nav-btn pip-media-btn" aria-label={label} onClick={() => seek(by)} onOKButton={() => seek(by)} style={button}>
      <Jump forward={by > 0} />
    </DialogButton>
  );
  if (!media) return null;
  return (
    <div ref={room} className="pip-player-room" data-move={moving}><div>
    <div className="pip-now-playing" style={{
      display: "flex", alignItems: "center", gap: 6, width: "100%", boxSizing: "border-box", minHeight: fit(58, 50), padding: `${fit(9, 5)} 12px`, marginBottom: fit(10, 5), borderRadius: 16,
      background: `radial-gradient(130% 180% at 20% 0%, ${tint} 0%, transparent 75%), rgba(255, 255, 255, 0.03)`,
      border: "1px solid rgba(255, 255, 255, 0.16)", boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 3px 10px rgba(0, 0, 0, 0.2)",
    }}>
      <style>{styles}</style>
      <div style={{ flex: "1 1 0", minWidth: 0 }}>
          <Title text={media.title || name} />
          <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 1, fontSize: 11, lineHeight: "15px", color: "#aeb8c5", whiteSpace: "nowrap", overflow: "hidden", fontVariantNumeric: "tabular-nums" }}>
            {media.ad ? t("pip.advert") : media.live ? <>
              <span style={{ width: 6, height: 6, borderRadius: 3, background: "#ff4b4b", flexShrink: 0 }} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{t("pip.live")}{media.artist ? ` · ${media.artist}` : ""}</span>
            </> : media.time === null ? null : media.length === null ? clock(media.time) : `${clock(media.time)} / ${clock(media.length)}`}
          </div>
      </div>
        <Focusable flow-children="row" style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          {jumps ? jump(-10, t("pip.rewind")) : null}
          <DialogButton ref={pause} className="pip-nav-btn pip-media-btn pip-media-main" aria-label={media.paused ? t("pad.play") : t("pad.pause")} preferredFocus onClick={toggle} onOKButton={toggle} style={main}>
            <PlayPause paused={media.paused} />
          </DialogButton>
          {jumps ? jump(10, t("pip.forward")) : null}
        </Focusable>
    </div>
    </div></div>
  );
}

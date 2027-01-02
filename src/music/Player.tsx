// The mini player, drawn and handled exactly as in the previous version:
// cover and title, the round controls, the time bar and the volume bar.
// The time bar is adjusted with A, then left/right or the bumpers (5 s), and
// B cancels; it can also be dragged by touch.
import { Focusable, GamepadButton } from "@decky/ui";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { isPanelVisible, subscribePanelVisibility } from "../pip/panelVisibility.ts";
import { SmartSpinner, formatDuration, type MusicService } from "./parts.tsx";
import {
  closePlayer, player, positionNow, seek, setVolume, skip, togglePlay, toggleRepeat, toggleShuffle,
} from "./playback.ts";

export const PLAYER_CLOSE_MS = 280;
type Text = (key: "music.close" | "music.shuffle" | "music.previous" | "music.next" | "music.repeat" | "music.play" | "music.pause"
  | "music.adjustTime" | "music.adjustVolume" | "panel.confirm" | "settings.cancel" | "panel.exit" | "music.untitled" | "music.unknown" | "pip.advert") => string;
type Pad = { detail?: { button?: number } };

const isLeft = (button?: number) => button === 11 || button === GamepadButton.DIR_LEFT;
const isRight = (button?: number) => button === 12 || button === GamepadButton.DIR_RIGHT;
const isBumperLeft = (button?: number) => button === 5 || button === GamepadButton.BUMPER_LEFT;
const isBumperRight = (button?: number) => button === 6 || button === GamepadButton.BUMPER_RIGHT;

/** Repaints once a second while the song plays and the panel is on screen. */
function useClock(running: boolean) {
  const [, paint] = useState(0);
  const [visible, setVisible] = useState(isPanelVisible());
  useEffect(() => subscribePanelVisibility(() => setVisible(isPanelVisible())), []);
  useEffect(() => {
    if (!running || !visible) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      paint((value) => value + 1);
      const position = positionNow();
      timer = setTimeout(tick, Math.max(50, (1 - (position % 1)) * 1000 + 20));
    };
    tick();
    return () => clearTimeout(timer);
  }, [running, visible]);
}

/** Where a press lands on a bar with 6 px of padding on each side. */
const ratioAt = (clientX: number, element: HTMLElement) => {
  const rect = element.getBoundingClientRect();
  const inner = rect.width - 12;
  return inner > 0 ? Math.max(0, Math.min(1, (clientX - (rect.left + 6)) / inner)) : null;
};

function Round({ className, size, background, border, color, label, onPress, children, preferred = false }: {
  className: string; size: number; background: string; border: string; color: string; label: string;
  onPress: () => void; children: ReactNode; preferred?: boolean;
}) {
  return (
    <Focusable className={className} {...({ focusable: true, preferredFocus: preferred, onOKActionDescription: label, "aria-label": label } as object)}
      onActivate={onPress} onOKButton={onPress} {...({ onClick: onPress } as object)}
      style={{
        width: size, height: size, minWidth: size, borderRadius: "50%", background, border, cursor: "pointer",
        display: "flex", alignItems: "center", justifyContent: "center", color, transition: "all 0.15s ease", padding: 0,
        boxSizing: "border-box",
      }}>
      {children}
    </Focusable>
  );
}

export function Player({ service, t }: { service: MusicService; t: Text }) {
  const state = useSyncExternalStore(player.subscribe, player.get);
  const mine = state.service === service.id && state.track;
  const running = !!mine && state.playing && !state.loading && !state.buffering;
  useClock(running);

  const [timeActive, setTimeActive] = useState(false);
  const [volumeActive, setVolumeActive] = useState(false);
  const [preview, setPreview] = useState<number | null>(null);
  const manual = useRef({ active: false, changed: false });
  const target = useRef<number | null>(null);
  const pointer = useRef<number | null>(null);
  const quietClicks = useRef(0);
  const playing = useRef(false);

  // A new song, or an advert, ends any adjustment that was under way.
  useEffect(() => {
    manual.current = { active: false, changed: false };
    target.current = null;
    if (pointer.current !== null) quietClicks.current = Date.now() + 500;
    pointer.current = null;
    setPreview(null);
    setTimeActive(false);
  }, [state.track?.id, state.advert]);

  if (!mine || !state.track) return null;
  const track = state.track;
  const closing = state.closing;
  const advert = state.advert; // its time is shown, but it cannot be moved
  const duration = state.duration || 0;
  const position = preview ?? positionNow(state);
  const volume = Math.max(0, Math.min(100, Math.round(state.volume)));
  const percent = duration > 0 ? Math.min(100, Math.max(0, (position / duration) * 100)) : 0;
  const color = service.color;

  // Choosing a point only previews it; the song moves once, at the end.
  const move = (value: number) => { target.current = value; setPreview(value); };
  const finish = () => { const value = target.current; target.current = null; setPreview(null); if (value !== null) seek(value); };
  const cancelTime = () => { manual.current = { active: false, changed: false }; target.current = null; setPreview(null); setTimeActive(false); };
  const toggleTime = () => {
    if (advert) return;
    if (manual.current.active) {
      if (manual.current.changed) finish(); else { target.current = null; setPreview(null); }
      manual.current = { active: false, changed: false };
      setTimeActive(false);
    } else {
      manual.current = { active: true, changed: false };
      move(positionNow(state));
      setTimeActive(true);
    }
  };
  const stepTime = (delta: number) => {
    manual.current.changed = true;
    move(Math.max(0, Math.min(duration, (target.current ?? position) + delta)));
  };
  const dragTime = (clientX: number, element: HTMLElement) => {
    const ratio = duration > 0 ? ratioAt(clientX, element) : null;
    if (ratio !== null) move(ratio * duration);
  };
  const dragVolume = (clientX: number, element: HTMLElement) => {
    const ratio = ratioAt(clientX, element);
    if (ratio !== null) setVolume(ratio * 100);
  };
  const stepVolume = (delta: number) => setVolume(volume + delta);

  // Click, touch and the A button may all report the same press.
  const pressPlay = () => {
    if (closing || playing.current) return;
    playing.current = true;
    void togglePlay().finally(() => setTimeout(() => { playing.current = false; }, 250));
  };
  const close = () => { setTimeActive(false); setVolumeActive(false); void closePlayer(PLAYER_CLOSE_MS); };
  const Icon = service.icon;
  const subButton = (on: boolean) => ({ background: on ? `rgba(${service.rgb}, ${service.id === "apple" ? 0.18 : 0.15})` : "transparent", border: "none", color: on ? color : "#8fa398" });

  return (
    <div className="pip-music-player-collapse" style={{ display: "grid", gridTemplateRows: closing ? "0fr" : "1fr", transition: `grid-template-rows ${PLAYER_CLOSE_MS}ms ease` }}>
      <div style={{ minHeight: 0, overflow: "hidden" }}>
        <div className={`pip-miniplayer-card pip-${service.key}-player-card`} {...({ inert: closing ? "" : undefined } as object)}
          style={{
            marginBottom: 12,
            background: `radial-gradient(160% 180% at 40% -20%, rgba(${service.rgb}, 0.25) 0%, rgba(20, 28, 38, 0.94) 60%, rgba(13, 17, 23, 0.98) 100%)`,
            border: "1px solid rgba(255, 255, 255, 0.09)", borderRadius: 20, padding: "12px 13px 11px 13px", display: "flex", flexDirection: "column", gap: 11,
            boxShadow: "0 12px 40px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.12)", boxSizing: "border-box", width: "100%",
            transformOrigin: "top center", transform: closing ? "translateY(-8px) scale(0.90)" : "none", opacity: closing ? 0 : 1,
            pointerEvents: closing ? "none" : undefined, transition: `transform ${PLAYER_CLOSE_MS}ms ease, opacity ${PLAYER_CLOSE_MS}ms ease`,
          }}>
          {/* Row 1: cover, title and close */}
          <div style={{ display: "flex", alignItems: "center", width: "100%", minWidth: 0, gap: 12, boxSizing: "border-box" }}>
            <div style={{ width: 44, height: 44, minWidth: 44, borderRadius: 10, overflow: "hidden", background: "#111", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.5)", flexShrink: 0 }}>
              {track.cover ? <img src={track.cover} alt={track.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon size={22} style={{ color }} />}
            </div>
            <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, overflow: "hidden" }}>
              <div style={{ color: "#ffffff", fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", lineHeight: "18px", letterSpacing: "-0.2px" }}>
                {track.name || t("music.untitled")}
              </div>
              <div role={advert ? "status" : undefined} style={{ color: advert ? "#ffffff" : service.sub, fontSize: 11.5, fontWeight: advert ? 700 : 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 2 }}>
                {advert ? t("pip.advert") : track.artist || t("music.unknown")}
              </div>
            </div>
            <Focusable className="pip-player-close-btn" {...({ focusClassName: "pip-player-close-focused", focusable: !closing, title: t("music.close"), "aria-label": t("music.close"), onOKActionDescription: t("music.close"), onClick: close } as object)}
              onActivate={close} onOKButton={close}
              style={{
                alignSelf: "flex-start", width: 24, height: 24, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center",
                background: "rgba(255,255,255,0.04)", color: "#c8cdd4", border: "1px solid rgba(255,255,255,0.10)", cursor: "pointer", flexShrink: 0, minWidth: 24, boxSizing: "border-box",
                transition: "background 0.12s ease, color 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease",
              }}>
              <svg width={12} height={12} viewBox="0 0 16 16" fill="none" aria-hidden><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" /></svg>
            </Focusable>
          </div>

          {/* Row 2: the controls */}
          <Focusable flow-children="row" {...({ navEntryPreferPosition: 4, resetNavOnEntry: true, childFocusDisabled: closing } as object)}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", gap: 12, padding: "2px 0", boxSizing: "border-box" }}>
            <Round className={`pip-player-sub-btn pip-${service.key}-sub-btn`} size={32} label={t("music.shuffle")} onPress={toggleShuffle} {...subButton(state.shuffle)}>
              <svg width={16} height={16} viewBox="0 0 24 24" fill={state.shuffle ? color : "#8fa398"} style={{ display: "block" }}><path d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z" /></svg>
            </Round>
            <Round className={`pip-player-step-btn pip-${service.key}-step-btn`} size={36} label={t("music.previous")} onPress={() => skip(-1)}
              background="rgba(255, 255, 255, 0.06)" border="1px solid rgba(255, 255, 255, 0.08)" color="#ffffff">
              <svg width={16} height={16} viewBox="0 0 24 24" fill="#ffffff" style={{ display: "block" }}><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" /></svg>
            </Round>
            <Focusable className={`pip-music-hero-play-btn pip-${service.key}-hero-play-btn`}
              {...({ focusable: true, preferredFocus: true, onClick: pressPlay, onOKActionDescription: state.playing ? t("music.pause") : t("music.play"), "aria-label": state.playing ? t("music.pause") : t("music.play") } as object)}
              onActivate={pressPlay} onOKButton={pressPlay}
              style={{
                width: 44, height: 44, minWidth: 44, maxWidth: 44, borderRadius: "50%", background: service.hero,
                ...({ "--pip-player-accent": color, "--pip-player-glow": color + "cc" } as object),
                border: `2px solid ${color}`, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
                boxShadow: `0 3px 12px rgba(0, 0, 0, 0.45), 0 0 10px ${color}66, inset 0 1px 1px rgba(255, 255, 255, 0.15)`,
                padding: 0, margin: 0, boxSizing: "border-box", transition: "all 0.15s ease",
              }}>
              {state.loading ? <SmartSpinner size={26} color="#ffffff" />
                : state.playing ? <svg width={16} height={16} viewBox="0 0 24 24" fill="#ffffff" style={{ display: "block" }}><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" /></svg>
                  : <svg width={16} height={16} viewBox="0 0 24 24" fill="#ffffff" style={{ display: "block" }}><path d="M7 5.2a.8.8 0 0 0-1.1.7v12.2a.8.8 0 0 0 1.1.7l10.5-6.1a.8.8 0 0 0 0-1.4L7 5.2z" /></svg>}
            </Focusable>
            <Round className={`pip-player-step-btn pip-${service.key}-step-btn`} size={36} label={t("music.next")} onPress={() => skip(1)}
              background="rgba(255, 255, 255, 0.06)" border="1px solid rgba(255, 255, 255, 0.08)" color="#ffffff">
              <svg width={16} height={16} viewBox="0 0 24 24" fill="#ffffff" style={{ display: "block" }}><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" /></svg>
            </Round>
            <Round className={`pip-player-sub-btn pip-${service.key}-sub-btn`} size={32} label={t("music.repeat")} onPress={toggleRepeat} {...subButton(state.repeat)}>
              <svg width={16} height={16} viewBox="0 0 24 24" fill={state.repeat ? color : "#8fa398"} style={{ display: "block" }}><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z" /></svg>
            </Round>
          </Focusable>

          {/* Row 3: the time bar */}
          <div style={{ display: "flex", alignItems: "center", width: "100%", gap: 8, boxSizing: "border-box" }}>
            <span style={{ color, fontSize: 10.5, fontWeight: timeActive ? 700 : 600, fontFamily: "monospace, sans-serif", letterSpacing: 0.3, minWidth: 32, textAlign: "left", flexShrink: 0, transition: "color 0.15s ease" }}>
              {formatDuration(position)}
            </span>
            <Focusable className={`pip-music-progress-bar pip-${service.key}-progress-bar${timeActive ? " pip-slider-active" : ""}`}
              {...({
                focusable: !closing, noFocusRing: false,
                onOKActionDescription: timeActive ? t("panel.confirm") : t("music.adjustTime"),
                onCancelActionDescription: timeActive ? t("settings.cancel") : undefined,
                onCancelButton: () => { if (!timeActive) return false; cancelTime(); return true; },
                onGamepadBlur: cancelTime,
                onGamepadDirection: (event: Pad) => {
                  if (!timeActive) return false;
                  const button = event?.detail?.button;
                  if (isLeft(button)) { stepTime(-5); return true; }
                  if (isRight(button)) { stepTime(5); return true; }
                  cancelTime();
                  return false;
                },
                onButtonDown: (event: Pad) => {
                  const button = event?.detail?.button;
                  if (isLeft(button) || isRight(button) || !timeActive) return false;
                  if (isBumperLeft(button)) { stepTime(-5); return true; }
                  if (isBumperRight(button)) { stepTime(5); return true; }
                  return false;
                },
                onKeyDown: (event: KeyboardEvent) => {
                  if (event.key === "Enter" || event.key === " ") { event.stopPropagation(); event.preventDefault(); if (!event.repeat) toggleTime(); }
                  else if (event.key === "Escape" && timeActive) { event.stopPropagation(); event.preventDefault(); cancelTime(); }
                  else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && timeActive) { event.stopPropagation(); event.preventDefault(); stepTime(event.key === "ArrowLeft" ? -5 : 5); }
                },
                onPointerDown: (event: PointerEvent) => {
                  const element = event.currentTarget as HTMLElement;
                  cancelTime();
                  if (advert) return;
                  pointer.current = event.pointerId;
                  element.setPointerCapture?.(event.pointerId);
                  setTimeActive(true);
                  dragTime(event.clientX, element);
                },
                onPointerMove: (event: PointerEvent) => {
                  const element = event.currentTarget as HTMLElement;
                  if (pointer.current === event.pointerId && (event.buttons === 1 || element.hasPointerCapture?.(event.pointerId))) dragTime(event.clientX, element);
                },
                onPointerUp: (event: PointerEvent) => {
                  const element = event.currentTarget as HTMLElement;
                  if (pointer.current !== event.pointerId) return;
                  pointer.current = null;
                  dragTime(event.clientX, element);
                  finish();
                  quietClicks.current = Date.now() + 500;
                  if (element.hasPointerCapture?.(event.pointerId)) element.releasePointerCapture(event.pointerId);
                  setTimeActive(false);
                },
                onPointerCancel: (event: PointerEvent) => {
                  const element = event.currentTarget as HTMLElement;
                  pointer.current = null;
                  cancelTime();
                  if (element.hasPointerCapture?.(event.pointerId)) element.releasePointerCapture(event.pointerId);
                },
                onClick: (event: MouseEvent) => {
                  if (advert || event.detail === 0 || Date.now() < quietClicks.current) return;
                  dragTime(event.clientX, event.currentTarget as HTMLElement);
                  finish();
                  setTimeActive(false);
                },
              } as object)}
              onOKButton={toggleTime}
              style={{ flex: 1, height: 18, padding: "0 6px", display: "flex", alignItems: "center", cursor: "pointer", position: "relative", boxSizing: "border-box", touchAction: "none", userSelect: "none", WebkitUserSelect: "none" }}>
              <div className="pip-progress-track" style={{ width: "100%", height: 4, background: "rgba(255, 255, 255, 0.16)", borderRadius: 2, position: "relative" }}>
                <div className="pip-progress-fill" style={{ height: "100%", width: `${percent}%`, background: color, borderRadius: 2, transition: "background 0.15s ease" }} />
                <div className="pip-progress-thumb" style={{ position: "absolute", left: `calc(${percent}% - ${(percent * 0.11).toFixed(2)}px)`, top: -3.5, width: 11, height: 11, borderRadius: "50%", background: "#ffffff", boxShadow: "0 1px 4px rgba(0,0,0,0.5)", transition: "transform 0.15s ease, box-shadow 0.15s ease" }} />
              </div>
            </Focusable>
            <span style={{ color: "#a0aab6", fontSize: 10.5, fontWeight: 600, fontFamily: "monospace, sans-serif", letterSpacing: 0.3, minWidth: 32, textAlign: "right", flexShrink: 0 }}>
              {formatDuration(duration)}
            </span>
          </div>

          {/* Row 4: the volume */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", gap: 10, paddingTop: 2, boxSizing: "border-box" }}>
            <svg width={14} height={14} viewBox="0 0 24 24" fill={color} style={{ flexShrink: 0, opacity: 0.85, transition: "fill 0.15s ease" }}><path d="M3 9v6h4l5 5V4L7 9H3z" /></svg>
            <Focusable className={`pip-music-volume-slider pip-${service.key}-volume-slider${volumeActive ? " pip-slider-active" : ""}`}
              {...({
                focusable: !closing, noFocusRing: false,
                onOKActionDescription: volumeActive ? t("panel.confirm") : t("music.adjustVolume"),
                onCancelActionDescription: volumeActive ? t("panel.exit") : undefined,
                onCancelButton: () => { if (!volumeActive) return false; setVolumeActive(false); return true; },
                onGamepadBlur: () => setVolumeActive(false),
                onGamepadDirection: (event: Pad) => {
                  if (!volumeActive) return false;
                  const button = event?.detail?.button;
                  if (isLeft(button)) { stepVolume(-5); return true; }
                  if (isRight(button)) { stepVolume(5); return true; }
                  setVolumeActive(false);
                  return false;
                },
                onButtonDown: (event: Pad) => {
                  if (!volumeActive) return false;
                  const button = event?.detail?.button;
                  if (isBumperLeft(button)) { stepVolume(-5); return true; }
                  if (isBumperRight(button)) { stepVolume(5); return true; }
                  return false;
                },
                onKeyDown: (event: KeyboardEvent) => {
                  if (event.key === "Enter" || event.key === " ") { event.stopPropagation(); event.preventDefault(); setVolumeActive((value) => !value); }
                  else if (event.key === "Escape") { event.stopPropagation(); event.preventDefault(); setVolumeActive(false); }
                  else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && volumeActive) { event.stopPropagation(); event.preventDefault(); stepVolume(event.key === "ArrowLeft" ? -5 : 5); }
                },
                onPointerDown: (event: PointerEvent) => {
                  const element = event.currentTarget as HTMLElement;
                  element.setPointerCapture?.(event.pointerId);
                  setVolumeActive(true);
                  dragVolume(event.clientX, element);
                },
                onPointerMove: (event: PointerEvent) => {
                  const element = event.currentTarget as HTMLElement;
                  if (event.buttons === 1 || element.hasPointerCapture?.(event.pointerId)) dragVolume(event.clientX, element);
                },
                onPointerUp: (event: PointerEvent) => {
                  const element = event.currentTarget as HTMLElement;
                  if (element.hasPointerCapture?.(event.pointerId)) element.releasePointerCapture(event.pointerId);
                  setVolumeActive(false);
                },
                onPointerCancel: (event: PointerEvent) => {
                  const element = event.currentTarget as HTMLElement;
                  if (element.hasPointerCapture?.(event.pointerId)) element.releasePointerCapture(event.pointerId);
                  setVolumeActive(false);
                },
                onClick: (event: MouseEvent) => { dragVolume(event.clientX, event.currentTarget as HTMLElement); setVolumeActive(false); },
              } as object)}
              onOKButton={() => setVolumeActive((value) => !value)}
              style={{ width: "72%", maxWidth: 220, height: 18, padding: "0 6px", display: "flex", alignItems: "center", cursor: "pointer", position: "relative", boxSizing: "border-box", touchAction: "none", userSelect: "none", WebkitUserSelect: "none" }}>
              {volumeActive ? (
                <div style={{ position: "absolute", left: `calc(${volume}% - ${(volume * 0.14 + 7).toFixed(1)}px)`, top: -20, background: color, color: service.badgeText, fontSize: 9, fontWeight: 800, borderRadius: 4, padding: "1px 5px", boxShadow: "0 2px 6px rgba(0,0,0,0.6)", pointerEvents: "none", whiteSpace: "nowrap", zIndex: 10 }}>
                  {`${volume}%`}
                </div>
              ) : null}
              <div className="pip-volume-track" style={{ width: "100%", height: 4, background: "rgba(255, 255, 255, 0.16)", borderRadius: 2, position: "relative" }}>
                <div className="pip-volume-fill" style={{ height: "100%", width: `${volume}%`, background: color, borderRadius: 2, transition: "background 0.15s ease" }} />
                <div className="pip-volume-thumb" style={{ position: "absolute", left: `calc(${volume}% - ${(volume * 0.11).toFixed(2)}px)`, top: -3.5, width: 11, height: 11, borderRadius: "50%", background: "#ffffff", boxShadow: "0 1px 4px rgba(0,0,0,0.5)", transition: "transform 0.15s ease, box-shadow 0.15s ease" }} />
              </div>
            </Focusable>
            <svg width={16} height={16} viewBox="0 0 24 24" fill={color} style={{ flexShrink: 0, transition: "fill 0.15s ease" }}><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" /></svg>
          </div>
        </div>
      </div>
    </div>
  );
}

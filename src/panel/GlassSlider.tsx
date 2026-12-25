// The panel's glass slider, as in the previous version: OK enters adjust mode,
// left/right move (faster while held), the bumpers jump by 10, and touch drags.
import { fit } from "./fit.ts";
import { Focusable, GamepadButton } from "@decky/ui";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  displayValue?: string;
  disabled?: boolean;
  onChange?: (value: number) => void;
  confirmText: string;
  exitText: string;
  adjustText: string;
}

type DirectionEvent = { detail?: { button?: number } };

export function GlassSlider({ label, value, min, max, step = 1, displayValue, disabled = false, onChange, confirmText, exitText, adjustText }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const hold = useRef({ count: 0, dir: "", time: 0 });

  const current = Math.min(max, Math.max(min, Number(value) || 0));
  const range = max - min;
  const percent = range > 0 ? Math.min(100, Math.max(0, ((current - min) / range) * 100)) : 0;
  const set = (next: number) => onChange?.(Math.max(min, Math.min(max, next)));

  const accelerated = (dir: "left" | "right") => {
    const now = Date.now();
    const h = hold.current;
    h.count = h.dir === dir && now - h.time < 350 ? h.count + 1 : 1;
    h.dir = dir;
    h.time = now;
    if (h.count > 16) return Math.max(step * 6, 8);
    if (h.count > 8) return Math.max(step * 3, 4);
    if (h.count > 3) return Math.max(step * 2, 2);
    return step;
  };
  const resetHold = () => { hold.current = { count: 0, dir: "", time: 0 }; };
  const toggle = () => { if (disabled) return; if (active) resetHold(); setActive(!active); };

  const dragTo = (clientX: number) => {
    if (disabled || !onChange || !track.current) return;
    const rect = track.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    set(Math.round((ratio * range) / step) * step + min);
  };
  const release = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    setActive(false);
  };
  const isLeft = (button?: number) => button === GamepadButton.DIR_LEFT;
  const isRight = (button?: number) => button === GamepadButton.DIR_RIGHT;

  return (
    <Focusable
      className={active ? "pip-glass-slider-row pip-glass-slider-active" : "pip-glass-slider-row"}
      {...({ focusable: !disabled } as object)}
      noFocusRing
      onOKActionDescription={active ? confirmText : adjustText}
      onCancelActionDescription={active ? exitText : undefined}
      onOKButton={toggle}
      onCancelButton={() => {
        // false lets B go back from the page; anything else would swallow it.
        if (!active) return false;
        setActive(false); resetHold();
        return true;
      }}
      onGamepadBlur={() => { setActive(false); resetHold(); }}
      onGamepadDirection={(event: DirectionEvent) => {
        if (disabled || !active) return false;
        const button = event?.detail?.button;
        if (isLeft(button)) { set(current - accelerated("left")); return true; }
        if (isRight(button)) { set(current + accelerated("right")); return true; }
        return button === GamepadButton.DIR_UP || button === GamepadButton.DIR_DOWN;
      }}
      onButtonDown={(event: DirectionEvent) => {
        if (disabled || !active) return false;
        const button = event?.detail?.button;
        if (button === GamepadButton.BUMPER_LEFT) { set(current - Math.max(step * 5, 10)); return true; }
        if (button === GamepadButton.BUMPER_RIGHT) { set(current + Math.max(step * 5, 10)); return true; }
        return false;
      }}
      onKeyDown={(event) => {
        if (disabled) return;
        const handled = event.key === "Enter" || event.key === " " || (active && ["Escape", "ArrowLeft", "ArrowRight"].includes(event.key));
        if (!handled) return;
        event.stopPropagation();
        event.preventDefault();
        if (event.key === "Enter" || event.key === " ") toggle();
        else if (event.key === "Escape") { setActive(false); resetHold(); }
        else set(current + (event.key === "ArrowLeft" ? -accelerated("left") : accelerated("right")));
      }}
      onPointerDown={(event) => {
        if (disabled) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        setActive(true);
        dragTo(event.clientX);
      }}
      onPointerMove={(event) => {
        if (!disabled && (event.buttons === 1 || event.currentTarget.hasPointerCapture?.(event.pointerId))) dragTo(event.clientX);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onClick={(event) => dragTo(event.clientX)}
      style={{
        width: "100%", boxSizing: "border-box", padding: `${fit(8, 5)} 10px`, margin: `${fit(3, 1)} 0`, borderRadius: 13,
        cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.45 : 1, outline: "none",
        border: "1px solid transparent", touchAction: "none", userSelect: "none", WebkitUserSelect: "none",
        transition: "all 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: fit(6, 5), fontSize: 12, fontWeight: 500, color: "#e2e8f0" }}>
        <span className="pip-slider-label">{label}</span>
        <span className="pip-slider-val" style={{ fontSize: 12, fontWeight: 700, color: "#ffffff" }}>
          {displayValue ?? `${Math.round(current)}%`}
        </span>
      </div>
      <div ref={track} className="pip-glass-track" style={{
        width: "100%", height: 5, background: "rgba(255, 255, 255, 0.12)", borderRadius: 3,
        position: "relative", boxSizing: "border-box", touchAction: "none",
      }}>
        <div className="pip-glass-fill" style={{ height: "100%", width: `${percent}%`, background: "#ffffff", borderRadius: 3, boxShadow: "none", transition: "none" }} />
        <div className="pip-glass-thumb" style={{
          position: "absolute", left: `${percent}%`, top: "50%",
          transform: active ? "translate(-50%, -50%) scale(1.15)" : "translate(-50%, -50%)",
          width: 14, height: 14, borderRadius: "50%", background: "#ffffff",
          boxShadow: "0 2px 5px rgba(0, 0, 0, 0.45)", transition: "transform 0.15s ease, box-shadow 0.15s ease",
        }} />
      </div>
    </Focusable>
  );
}

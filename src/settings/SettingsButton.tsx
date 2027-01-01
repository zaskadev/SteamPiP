// The same focusable surface as the PiP controls, without Steam's button layers.
import { Focusable } from "@decky/ui";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";

export function SettingsButton({ onPress, className = "", style, children, focusId, role = "button", disabled = false, ...rest }: {
  onPress: () => void; className?: string; style?: CSSProperties; children?: ReactNode; focusId?: string; role?: string; disabled?: boolean;
  "aria-label"?: string; "aria-checked"?: boolean; "aria-expanded"?: boolean; "aria-selected"?: boolean; "aria-pressed"?: boolean;
  /** What Steam writes beside the A button at the bottom of the screen. */
  onOKActionDescription?: string;
  /** Steam's navigation hooks (onMoveUp…): true keeps the focus where it is. */
  [hook: `onMove${string}`]: (() => boolean) | undefined;
  [data: `data-${string}`]: string | undefined;
}) {
  const [focused, setFocused] = useState(false);
  const busy = useRef(false);
  // OK, click and activate can all arrive for one press: act once.
  const press = () => {
    if (busy.current || disabled) return;
    busy.current = true;
    try { onPress(); } finally { void Promise.resolve().then(() => { busy.current = false; }); }
  };
  return (
    <Focusable className={className} role={role} noFocusRing data-focused={focused} data-pip-focus={focusId} style={style}
      aria-disabled={disabled || undefined} {...({ focusable: !disabled, ...rest } as object)}
      onClick={press} onActivate={press} onOKButton={press}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)}>
      {children}
    </Focusable>
  );
}


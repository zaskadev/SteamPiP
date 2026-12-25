// The choice dialogs of the trip to and from Steam's browser, looking exactly
// as in the previous version (title with the service's badge, one button per
// option, a quieter cancel button at the bottom).
import { Focusable, ModalRoot } from "@decky/ui";
import { useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { FaGoogle, FaTwitch, FaYoutube, SiKick, type IconProps } from "../panel/icons.tsx";

type Brand = { icon: ComponentType<IconProps>; color: string; tint: string };
const BRANDS: Record<string, Brand> = {
  youtube: { icon: FaYoutube, color: "#ff0000", tint: "rgba(239,68,68,.22)" },
  twitch: { icon: FaTwitch, color: "#a855f7", tint: "rgba(168,85,247,.22)" },
  kick: { icon: SiKick, color: "#53fc18", tint: "rgba(74,222,128,.22)" },
  google: { icon: FaGoogle, color: "#4285f4", tint: "rgba(96,165,250,.22)" },
};

/** The brand of a service id ("youtube_mobile" → "youtube"), or "". */
export const brandOf = (serviceId: string | null | undefined) =>
  Object.keys(BRANDS).find((brand) => (serviceId ?? "").startsWith(brand)) ?? "";

const styles = `
.pip-choice-root[class] {box-sizing:border-box;width:min(460px,calc(100vw - 48px));min-width:0;max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);overflow:auto;padding:24px!important;border:1px solid #ffffff22;border-radius:20px!important;background:radial-gradient(ellipse at 0% 0%,#ffffff09,transparent 75%),linear-gradient(145deg,#182027,#0e151b)!important;box-shadow:inset 0 1px 0 #ffffff18,0 20px 65px #0009!important;color:#eef2f6;}
.pip-choice-content {display:flex;flex-direction:column;gap:20px;min-width:0}
.pip-choice-heading {display:flex;align-items:center;gap:12px;min-width:0}
.pip-choice-heading h2 {margin:0;font-size:22px;font-weight:700;line-height:1.25;letter-spacing:-.3px;overflow-wrap:break-word}
.pip-choice-description {margin:8px 0 0;color:#aebbc8;font-size:14px;line-height:1.5}
.pip-choice-brand {display:flex;align-items:center;justify-content:center;flex:0 0 42px;height:42px;border-radius:13px;border:1px solid #ffffff20;background:radial-gradient(130% 180% at 20% 0%,var(--pip-choice-tint),transparent 70%);box-shadow:inset 0 1px 0 #ffffff18}
.pip-choice-brand svg {width:23px;height:23px;color:var(--pip-choice-accent)}
.pip-choice-options {display:flex;flex-direction:column;gap:10px;padding:2px}
.pip-choice-button {position:relative;display:flex;align-items:center;justify-content:center;gap:12px;box-sizing:border-box;flex-shrink:0;width:100%;min-height:48px;padding:10px 16px;border:1px solid rgba(255,255,255,.13);border-radius:14px;background:radial-gradient(130% 180% at 20% 0%,var(--pip-choice-tint,rgba(255,255,255,.12)) 0%,transparent 70%);box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 3px 10px rgba(0,0,0,.2);;color:#fff;font-size:15px;font-weight:600;line-height:1.4;text-align:center;cursor:pointer;transition:background .18s,color .18s,box-shadow .18s}
.pip-choice-button svg {width:22px;height:22px;flex:0 0 22px;color:var(--pip-choice-accent,#dce7f1)}
.pip-choice-button:is(.gpfocus,:focus,:focus-visible,:hover,[data-focused="true"]) {background:#fff!important;color:#1a1f26!important;border-color:#fff!important;outline:2px solid #fff!important;outline-offset:-2px;box-shadow:0 0 14px rgba(255,255,255,.65)!important}
.pip-choice-button:is(.gpfocus,:focus,:focus-visible,:hover,[data-focused="true"]) svg {color:#1a1f26!important}
.pip-choice-footer {padding:16px 2px 2px;border-top:1px solid #ffffff12}
.pip-choice-footer .pip-choice-button {min-height:42px;font-size:13px;background:linear-gradient(135deg,rgba(255,255,255,.06),rgba(255,255,255,.015));border-radius:10px;color:#c6d0da}
@media(max-height:540px) {.pip-choice-root[class]{padding:18px!important}.pip-choice-content{gap:14px}.pip-choice-heading h2{font-size:20px}.pip-choice-options{gap:8px}.pip-choice-button{min-height:42px}.pip-choice-footer{padding-top:12px}}
@media(prefers-reduced-motion:reduce) {.pip-choice-button{transition:none}}
`;

/** Steam's focus props that its typings leave out. */
const focusProps = (props: Record<string, unknown>) => props as object;

export function ChoiceButton({ brand = "", icon, onClick, preferredFocus, children }: {
  brand?: string; icon?: ComponentType<IconProps>; onClick: () => void; preferredFocus?: boolean; children: ReactNode;
}) {
  const [focused, setFocused] = useState(false);
  // One activation per press: Steam may report the same press more than once.
  const activating = useRef(false);
  const activate = () => {
    if (activating.current) return;
    activating.current = true;
    try { onClick(); } finally { void Promise.resolve().then(() => { activating.current = false; }); }
  };
  const identity = BRANDS[brand];
  const Icon = icon ?? identity?.icon;
  return (
    <Focusable {...focusProps({ role: "button", noFocusRing: true, focusable: true, "data-focused": focused, preferredFocus })}
      className="pip-choice-button" onClick={activate} onActivate={activate} onOKButton={activate}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)}
      style={{ "--pip-choice-tint": identity?.tint, "--pip-choice-accent": identity?.color } as CSSProperties}>
      {Icon ? <Icon /> : null}
      <span>{children}</span>
    </Focusable>
  );
}

export function ChoiceModal({ title, description, brand = "", cancelText, onCancel, children }: {
  title: string; description?: string; brand?: string; cancelText: string; onCancel: () => void; children: ReactNode;
}) {
  const identity = BRANDS[brand];
  return (
    <ModalRoot className="pip-choice-root" onCancel={onCancel}>
      <style>{styles}</style>
      <Focusable className="pip-choice-content" flow-children="column">
        <header>
          <div className="pip-choice-heading">
            {identity ? (
              <span className="pip-choice-brand" aria-hidden="true"
                style={{ "--pip-choice-tint": identity.tint, "--pip-choice-accent": identity.color } as CSSProperties}>
                <identity.icon />
              </span>
            ) : null}
            <h2>{title}</h2>
          </div>
          {description ? <p className="pip-choice-description">{description}</p> : null}
        </header>
        <Focusable className="pip-choice-options" flow-children="column" {...focusProps({ preferredFocus: true })}>{children}</Focusable>
        <footer className="pip-choice-footer">
          <ChoiceButton onClick={onCancel}>{cancelText}</ChoiceButton>
        </footer>
      </Focusable>
    </ModalRoot>
  );
}

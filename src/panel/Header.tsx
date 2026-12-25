// The plugin's title bar, as in the previous version: the name and a settings
// button (a back button while the settings are open).
import { Focusable, quickAccessMenuClasses } from "@decky/ui";
import { useState, type CSSProperties, type ReactNode } from "react";
import { CleanCogIcon } from "./icons.tsx";

import { settingsRoute } from "../settings/route.ts";

const headerStyles = `
.pip-plugin-header-title-bar .pip-header-settings-btn {width:32px!important;min-width:32px!important;max-width:32px!important;flex:0 0 32px!important}
.pip-plugin-header-title-bar .pip-header-settings-btn {background:rgba(255,255,255,.055)!important;border:1px solid rgba(255,255,255,.16)!important;color:#e2e7eb;box-shadow:none!important;filter:none!important;opacity:1!important}
.pip-plugin-header-title-bar .pip-header-settings-btn.pip-has-update:not(.gpfocus,:focus,:hover,[data-focused="true"]) {background:radial-gradient(160% 160% at 20% 0%,rgba(96,165,250,.34) 0%,rgba(96,165,250,.08) 75%)!important}
.pip-plugin-header-title-bar .pip-header-settings-btn::before,.pip-plugin-header-title-bar .pip-header-settings-btn::after {display:none!important;content:none!important}
.Panel:has(> .pip-settings-header) {padding-left:16px!important;padding-right:16px!important;box-shadow:none!important;background:#0e141b!important}
.Panel:has(> .pip-settings-header) > button {display:none!important}
.pip-plugin-header-title-bar .pip-header-settings-btn:focus,.pip-plugin-header-title-bar .pip-header-settings-btn.gpfocus,.pip-plugin-header-title-bar .pip-header-settings-btn:hover,.pip-plugin-header-title-bar .pip-header-settings-btn[data-focused="true"] {background:#fff!important;color:#1a1f26!important;outline:2px solid #ffffff;outline-offset:-2px;border-color:#fff!important;box-shadow:0 0 12px rgba(255,255,255,.55)!important}
.pip-settings-header > span {justify-content:center!important;width:100%;text-align:center;box-shadow:none!important;background:transparent!important;position:static!important}
`;

const buttonStyle: CSSProperties = {
  display: "flex", position: "relative", alignItems: "center", justifyContent: "center", flexShrink: 0,
  width: 32, height: 32, minWidth: 32, padding: 0, borderRadius: 8, background: "#20272e",
  border: "1px solid rgba(255, 255, 255, 0.13)", boxShadow: "none", cursor: "pointer", boxSizing: "border-box",
};

/** A plain focusable button without Steam's DialogButton layers, as before. */
function HeaderButton({ label, onPress, onCancel, children, tinted = false }: { label: string; onPress: () => void; onCancel?: () => void; children: ReactNode; tinted?: boolean }) {
  const [focused, setFocused] = useState(false);
  return (
    <Focusable className={"pip-header-settings-btn" + (tinted ? " pip-has-update" : "")} role="button" aria-label={label} noFocusRing data-focused={focused}
      onClick={onPress} onActivate={onPress} onOKButton={onPress} onCancelButton={onCancel}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)} style={buttonStyle}>
      {children}
    </Focusable>
  );
}

export function Header({ settingsOpen, title, settingsLabel, backLabel, inQam = false, update = false }: {
  settingsOpen: boolean; title: string; settingsLabel: string; backLabel: string; inQam?: boolean;
  /** A new version waits: a blue dot and a blue tint; the menu shows where. */
  update?: boolean;
}) {
  return (
    <div className={"pip-plugin-header-title-bar" + (settingsOpen ? " pip-settings-header" : "")} style={{
      display: settingsOpen ? "grid" : "flex", gridTemplateColumns: settingsOpen ? "32px minmax(0, 1fr) 32px" : undefined,
      alignItems: "center", justifyContent: "space-between", width: "100%", flex: "1 1 auto", boxSizing: "border-box",
      minWidth: 0, gap: 8, paddingRight: settingsOpen || inQam ? 0 : "6px",
    }}>
      <style>{headerStyles}</style>
      {settingsOpen ? (
        <HeaderButton label={backLabel} onPress={() => settingsRoute.back()} onCancel={() => settingsRoute.back()}>
          <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M19 12H5m7-7-7 7 7 7" />
          </svg>
        </HeaderButton>
      ) : null}
      <span className={quickAccessMenuClasses.Title} style={{ margin: 0, padding: 0, ...(settingsOpen ? { minWidth: 0, textAlign: "center", justifySelf: "stretch" } : {}),
        ...(inQam ? { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } : {}) }}>
        {title}
      </span>
      {settingsOpen ? <div aria-hidden style={{ width: 32 }} /> : (
        <HeaderButton label={settingsLabel} tinted={update} onPress={() => settingsRoute.set("menu")}>
          <CleanCogIcon size={15} style={{ color: "#ffffff" }} />
          {update ? <span aria-hidden style={{ position: "absolute", right: 2, top: 2, width: 7, height: 7, borderRadius: "50%", background: "#69baff", boxShadow: "0 0 5px rgba(105,186,255,.45)" }} /> : null}
        </HeaderButton>
      )}
    </div>
  );
}

// The first time the page is used with the gamepad: what to expect of websites,
// and what to do when one of them does not answer. It has to be accepted, once.
import { useEffect, useState, type ReactNode } from "react";
import { showModal } from "@decky/ui";
import { ChoiceButton, ModalActions, PluginModal } from "../../browser/ChoiceModal.tsx";
import { textNow } from "../../i18n/useText.ts";
import type { SettingsStore } from "../../settings/store.ts";
import { keepLayerOverGame, OVERLAY } from "../../steam/composition.ts";
import { hostWindow, mainWindow } from "../../steam/steam.ts";
import { glyphs, okButton } from "./glyphs.ts";

/** Seconds before it can be accepted: long enough to read it. */
const READ_S = 5;

const Warning = ({ title, children }: { title: string; children: ReactNode }) => (
  <div style={{ padding: "12px 16px", borderRadius: 12, border: "1px solid #fbbf2480", background: "#fbbf241f" }}>
    <div style={{ color: "#fcd34d", fontSize: 18, fontWeight: 700, lineHeight: 1.3 }}>{title}</div>
    <div style={{ marginTop: 5, color: "#eef2f6", fontSize: 15, lineHeight: 1.45 }}>{children}</div>
  </div>
);

let close: null | (() => void) = null;
export const closeFirstTime = (): void => close?.();

export function FirstTime({ settings, onAccept, onClosed, closeModal }: { settings: SettingsStore; onClosed?: () => void; /** None when read again from the settings: no wait, and nothing starts. */ onAccept?: () => void; closeModal?: () => void }) {
  const t = textNow(settings);
  useEffect(() => keepLayerOverGame(mainWindow(), OVERLAY), []);
  useEffect(() => () => onClosed?.(), []);
  // Steam can report one press twice: a second one takes the place of the first.
  useEffect(() => {
    const mine = () => closeModal?.();
    close?.(); close = mine;
    return () => { if (close === mine) close = null; };
  }, []);
  const [left, setLeft] = useState(onAccept ? READ_S : 0);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  const accept = () => { if (onAccept) settings.update({ gamepadNotice: true }); closeModal?.(); onAccept?.(); };
  return (
    <PluginModal overPip wide title={t("pad.firstTitle")} onCancel={() => { if (!onAccept) closeModal?.(); }}
      footer={<ModalActions preferredFocus><ChoiceButton main preferredFocus waiting={left > 0} onClick={accept}>{t("pad.firstAccept")}{left > 0 ? ` (${left})` : ""}</ChoiceButton></ModalActions>}>
      {/* First and biggest: what people will try, and will take for a fault of ours. */}
      <Warning title={t("pad.firstProtected")}>{t("pad.firstProtectedWhy")}</Warning>
      <Warning title={t("pad.firstWebs")}>{t("pad.firstWebsWhy")}</Warning>
      <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 14, lineHeight: 1.5 }}>
        <img src={glyphs().RSTICK} width={32} height={32} alt="" draggable={false} style={{ flex: "0 0 32px" }} />
        <span><b>{t("pad.firstTip")}</b> {t("pad.firstCursor", { button: okButton() })}</span>
      </div>
    </PluginModal>
  );
}

export const showFirstTime = (settings: SettingsStore, onAccept?: () => void, onClosed?: () => void): void => { showModal(<FirstTime settings={settings} onAccept={onAccept} onClosed={onClosed} />, hostWindow()); };

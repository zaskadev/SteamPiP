// "What's new": a card with the version's video, until it is closed or the video has been opened.
import { Focusable } from "@decky/ui";
import { useRef } from "react";
import type { useText } from "../i18n/useText.ts";
import type { PipController } from "../pip/controller.ts";
import { SettingsButton } from "../settings/SettingsButton.tsx";
import type { SettingsStore } from "../settings/store.ts";
import { useSettings } from "../settings/useSettings.ts";
import { fit } from "./fit.ts";
import { takeFocus } from "./focus.ts";
import { NavCloseIcon } from "./icons.tsx";
import { NEWS, newsAddress, newsPending, newsPicture } from "./news.ts";

const ON = ':is(.gpfocus,:focus,:hover,[data-focused="true"])';
const styles = `
.pip-news {margin:0 0 ${fit(16, 10)};padding:10px 12px 12px;border:1px solid rgba(96,165,250,.35);border-radius:14px;background:radial-gradient(130% 120% at 20% 0%,rgba(96,165,250,.22) 0%,transparent 70%),linear-gradient(145deg,#182027,#0e151b);box-sizing:border-box}
.pip-news-top {display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.pip-news-top strong {min-width:0;font-size:14px;font-weight:600;color:#fff}
.pip-news-close {display:flex;align-items:center;justify-content:center;flex:0 0 28px;width:28px;height:28px;margin-right:-4px;border-radius:8px;color:#e2e8f0;cursor:pointer}
.pip-news-picture {position:relative;aspect-ratio:16/9;border-radius:9px;background:#0b1117 center/cover no-repeat;cursor:pointer}
.pip-news-picture span {position:absolute;inset:0;margin:auto;width:46px;height:46px;border-radius:50%;background:rgba(0,0,0,.66);display:flex;align-items:center;justify-content:center}
.pip-news-watch {margin-top:10px;min-height:36px;display:flex;align-items:center;justify-content:center;border-radius:10px;font-size:13px;font-weight:600;color:#fff;background:rgba(96,165,250,.24);border:1px solid rgba(96,165,250,.4);box-sizing:border-box;cursor:pointer}
.pip-news-close${ON},.pip-news-watch${ON} {background:#fff;color:#1a1f26;outline:none}
`;

export function NewsCard({ t, pip, settings }: { t: ReturnType<typeof useText>; pip: PipController; settings: SettingsStore }) {
  const value = useSettings(settings);
  const root = useRef<HTMLDivElement>(null);
  // Before the settings are read nobody knows whether it was seen.
  if (!settings.isReady() || !newsPending(value)) return null;
  const seen = () => settings.update({ newsSeen: NEWS.version });
  const close = () => {
    const next = root.current?.ownerDocument.querySelector<HTMLElement>(".pip-panel-layout .pip-mode-btn");
    seen();
    if (next) takeFocus(next);
  };
  const watch = () => {
    settings.update({ activeService: "youtube" });
    // Without a connection it stays, to try again.
    void pip.open("youtube", newsAddress()).then((opened) => { if (opened) seen(); });
  };
  return (
    <div ref={root}>
      <style>{styles}</style>
      <Focusable className="pip-news" flow-children="column">
        <div className="pip-news-top">
          <strong>{t("news.title", { version: NEWS.version })}</strong>
          <SettingsButton className="pip-news-close" focusId="news-close" aria-label={t("browser.close")} onPress={close}><NavCloseIcon /></SettingsButton>
        </div>
        {/* For a finger or the mouse; the gamepad has the button. */}
        <div className="pip-news-picture" aria-hidden onClick={watch} style={{ backgroundImage: `url("${newsPicture()}")` }}>
          <span><svg width={22} height={22} viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z" /></svg></span>
        </div>
        <SettingsButton className="pip-news-watch" focusId="news-watch" onPress={watch}>{t("news.watch")}</SettingsButton>
      </Focusable>
    </div>
  );
}

// The Quick Access panel, looking and moving exactly as in the previous version:
// PiP/Music switch, browser button, Web/Mobile/TV tabs, one card per service and,
// for the open one, its controls and sliders.
import { DialogButton, Focusable, GamepadButton, PanelSection, PanelSectionRow } from "@decky/ui";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { CUSTOM, fixedZoom, getService, type AnyServiceId } from "../services.ts";
import { MAX_SITES, tintOf, type Site } from "../sites.ts";
import type { PipController } from "../pip/controller.ts";
import type { BrowserTrip } from "../browser/trip.tsx";
import { defaultWindow, type WindowSettings } from "../settings/schema.ts";
import type { SettingsStore } from "../settings/store.ts";
import { tabOrder } from "../settings/order.ts";
import { useSettings } from "../settings/useSettings.ts";
import { useText } from "../i18n/useText.ts";
import { GlassSlider } from "./GlassSlider.tsx";
import { LoadingIndicator } from "./Loading.tsx";
import { CustomUrlButton } from "./CustomUrl.tsx";
import { addCurrentSite, addSite } from "./SiteModal.tsx";
import { toggleGamepadControl, toggleHidden } from "../pip/gamepad/GamepadControl.tsx";
import { NewsCard } from "./NewsCard.tsx";
import { NowPlaying } from "./NowPlaying.tsx";
import { SaveSite } from "./SaveSite.tsx";
import { isSiteId } from "../sites.ts";
import { SiteIcon, focusedLogoStyles } from "./SiteIcon.tsx";
import { PanelFooter } from "./Footer.tsx";
import { fit } from "./fit.ts";
import { attachPanelLayout } from "./layout.ts";
import { panelStyles } from "./styles.ts";
import { usePanelMemory } from "./memory.ts";
import { MusicScreen } from "../music/MusicScreen.tsx";
import {
  CleanExternalWindowIcon, FaDesktop, FaGlobe, FaGoogle, FaMobileAlt, FaTwitch, FaYoutube,
  EnlargeIcon, NavBackIcon, NavGamepadIcon, NavCloseIcon, NavMinimizeIcon, NavRestoreIcon, PipModeIcon, SiKick, SpeakerIcon, TvIcon,
} from "./icons.tsx";

type Text = ReturnType<typeof useText>;
type DirectionEvent = { detail?: { button?: number } };
/** Steam's DialogButton passes keyboard events through; its typings leave them out. */
const keyDown = (handler: (key: string) => void) => ({ onKeyDown: (event: { key: string }) => handler(event.key) }) as object;
const LEFT = (b?: number) => b === GamepadButton.DIR_LEFT;
const RIGHT = (b?: number) => b === GamepadButton.DIR_RIGHT;

const BRAND_FADE: Record<string, string> = {
  youtube: "rgba(239, 68, 68, 0.22)", twitch: "rgba(168, 85, 247, 0.22)",
  kick: "rgba(74, 222, 128, 0.22)", google: "rgba(96, 165, 250, 0.22)",
};
const brandOf = (id: string) => ["youtube", "twitch", "kick", "google"].find((brand) => id.startsWith(brand)) ?? "custom";
/** `color`: the one the user chose for a site of their own. */
const fadeOf = (id: string, color?: string) => (color ? tintOf(color) : BRAND_FADE[brandOf(id)] ?? "rgba(255, 255, 255, 0.12)");
/** A button of the panel: a service of the catalog or a site of the user's. */
interface Entry { id: AnyServiceId; label: string; url: string; site?: Site }

const serviceButtonStyle = (id: string, color?: string): CSSProperties => ({
  position: "relative",
  background: `radial-gradient(130% 180% at 20% 0%, ${fadeOf(id, color)} 0%, transparent 70%)`,
  border: "1px solid rgba(255, 255, 255, 0.13)",
  boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 3px 10px rgba(0, 0, 0, 0.20)",
  borderRadius: 14, height: fit(42, 33), minHeight: 0, paddingTop: fit(10, 3), paddingBottom: fit(10, 3), color: "#ffffff", cursor: "pointer",
  backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)",
  transition: "all 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
});
const activeCardStyle = (id: string, color?: string): CSSProperties => ({
  width: "100%", boxSizing: "border-box",
  background: `radial-gradient(120% 85% at 20% 0%, ${fadeOf(id, color)} 0%, transparent 70%)`,
  border: "1px solid rgba(255, 255, 255, 0.16)", borderRadius: 16, padding: `${fit(14, 8)} 14px`,
  boxShadow: "0 6px 22px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.20)",
  backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", position: "relative", overflow: "hidden",
  marginBottom: fit(10, 4), marginTop: 0, transition: "all 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
});
const navButtonStyle: CSSProperties = {
  width: 38, minWidth: 38, height: 40, padding: 0, display: "flex", alignItems: "center", justifyContent: "center",
  borderRadius: 10, background: "rgba(255, 255, 255, 0.06)", border: "1px solid rgba(255, 255, 255, 0.09)",
  boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.08)", color: "#cbd5e1", cursor: "pointer",
};
// Four of them beside the name, in one piece.
const cardButtonSize = { width: 32, minWidth: 32, height: 30, borderRadius: 9, margin: 0 };
const cardButtonStyle: CSSProperties = { ...navButtonStyle, ...cardButtonSize, background: "transparent", border: "none", boxShadow: "none" };
const cardButtonsStyle: CSSProperties = {
  display: "flex", alignItems: "center", flexShrink: 0, padding: 1, borderRadius: 11, border: "1px solid rgba(255, 255, 255, 0.14)", boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.14)",
  background: "radial-gradient(130% 180% at 20% 0%, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.04) 100%)",
};
const Between = () => <span style={{ width: 1, height: 16, flexShrink: 0, background: "rgba(255, 255, 255, 0.14)" }} />;
const minimizedButtonStyle: CSSProperties = {
  ...navButtonStyle,
  background: "radial-gradient(130% 180% at 20% 0%, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.05) 100%)",
  border: "1px solid rgba(255, 255, 255, 0.32)",
  boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 0 10px rgba(255, 255, 255, 0.18)",
  color: "#ffffff", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", transition: "all 0.2s ease",
};
const headerTextStyle: CSSProperties = { fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", letterSpacing: "0.2px" };
/** Over the services: one button to Steam's browser or, with a PiP open, two. */
const headerButtonStyle = (open: boolean): CSSProperties => ({
  flex: "1 1 0", width: "auto", minWidth: 0, height: fit(36, 32), display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "0 10px", borderRadius: 10,
  background: open ? "radial-gradient(130% 180% at 20% 0%, rgba(255, 255, 255, 0.16) 0%, transparent 75%)" : "radial-gradient(130% 180% at 20% 0%, rgba(255, 255, 255, 0.09) 0%, transparent 75%)",
  color: "#ffffff",
  border: open ? "1px solid rgba(255, 255, 255, 0.32)" : "1px solid rgba(255, 255, 255, 0.13)",
  boxShadow: open ? "inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 0 10px rgba(255, 255, 255, 0.15)" : "inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 3px 8px rgba(0, 0, 0, 0.2)",
  backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", cursor: "pointer", transition: "all 0.2s ease", boxSizing: "border-box",
});
const capsuleStyle = (height: string, radius: number): CSSProperties => ({
  position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 0,
  background: "rgba(255, 255, 255, 0.04)", padding: 2, borderRadius: radius, height, minHeight: height, maxHeight: height,
  boxSizing: "border-box", border: "1px solid rgba(255, 255, 255, 0.08)",
  backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)",
});
const thumbStyle = (index: number, count: number, radius: number): CSSProperties => ({
  position: "absolute", top: 2, bottom: 2, left: 2, width: `calc((100% - 4px) / ${count})`, borderRadius: radius,
  background: "radial-gradient(130% 180% at 20% 0%, rgba(255, 255, 255, 0.16) 0%, transparent 75%)",
  border: "1px solid rgba(255, 255, 255, 0.28)",
  boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 2px 6px rgba(0, 0, 0, 0.2)",
  backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)",
  transform: `translateX(${index * 100}%)`,
  transition: "transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)", pointerEvents: "none", zIndex: 1, boxSizing: "border-box",
});
const capsuleButtonStyle = (selected: boolean, height: string, radius: number): CSSProperties => ({
  position: "relative", zIndex: 2, flex: 1, minWidth: 0, height, margin: 0, display: "flex", alignItems: "center",
  justifyContent: "center", gap: 7, padding: "0 8px", borderRadius: radius, background: "transparent",
  color: selected ? "#ffffff" : "#8e99a8", fontWeight: selected ? "600" : "normal", fontSize: 13, cursor: "pointer",
  boxShadow: "none", border: "none", transition: "color 0.2s ease", boxSizing: "border-box",
});
const capsuleIconColor = (selected: boolean): CSSProperties => ({ color: selected ? "#ffffff" : "#8e99a8", transition: "color 0.2s ease" });

function ServiceIcon({ id, site }: { id: string; site?: Site }) {
  if (site) return <SiteIcon site={site} size={20} style={{ marginRight: 8, flexShrink: 0 }} />;
  const style = (tone: string, fontSize: number): CSSProperties => ({ color: tone, marginRight: 8, fontSize, flexShrink: 0 });
  switch (brandOf(id)) {
    case "youtube": return <FaYoutube style={style("#ff0000", 18)} />;
    case "twitch": return <FaTwitch style={style("#a855f7", 18)} />;
    case "kick": return <SiKick style={style("#4ade80", 16)} />;
    case "google": return <FaGoogle style={style("#60a5fa", 16)} />;
    default: return <FaGlobe style={style("#cbd5e1", 16)} />;
  }
}

/** A switch of two or three (PiP/Music; Web/Mobile/TV): d-pad, bumpers and arrows move it one step. */
function Capsule<T extends string>({ value, options, onSelect, height, radius, buttonHeight, buttonRadius, className, buttonClassName, preferred }: {
  value: T; options: { id: T; icon: ReactNode; label: string }[];
  onSelect: (id: T) => void; height: string; radius: number; buttonHeight: string; buttonRadius: number;
  className?: string; buttonClassName: string; /** The one the gamepad starts on. */ preferred?: T;
}) {
  const at = Math.max(0, options.findIndex((option) => option.id === value));
  const step = (from: number, by: number) => { const next = from + by; if (next >= 0 && next < options.length) onSelect(options[next].id); };
  const button = (option: (typeof options)[number], index: number) => (
    <DialogButton
      key={option.id}
      className={buttonClassName}
      preferredFocus={preferred === option.id}
      onClick={() => onSelect(option.id)} onOKButton={() => onSelect(option.id)}
      onGamepadDirection={(event: DirectionEvent) => { const b = event?.detail?.button; if (LEFT(b)) step(index, -1); else if (RIGHT(b)) step(index, 1); return false; }}
      {...keyDown((key) => { if (key === "ArrowLeft") step(index, -1); else if (key === "ArrowRight") step(index, 1); })}
      style={capsuleButtonStyle(value === option.id, buttonHeight, buttonRadius)}
    >
      {option.icon}
      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", transition: "color 0.2s ease" }}>{option.label}</span>
    </DialogButton>
  );
  return (
    <Focusable
      flow-children="row"
      className={className}
      navEntryPreferPosition={4}
      onButtonDown={(event: DirectionEvent) => { const b = event?.detail?.button; if (b === GamepadButton.BUMPER_LEFT) step(at, -1); else if (b === GamepadButton.BUMPER_RIGHT) step(at, 1); return false; }}
      style={capsuleStyle(height, radius)}
    >
      <div className={buttonClassName.replace(/-btn$/, "-sliding-thumb")} style={thumbStyle(at, options.length, radius - 2)} />
      {options.map(button)}
    </Focusable>
  );
}

function Sliders({ t, volume, win, fullscreen, big, tv, onVolume, onWindow }: {
  t: Text; volume: number; win: WindowSettings; fullscreen: boolean; /** Enlarged: it has a place, a size and a zoom of its own. */ big: boolean;
  /** A TV version: always at 100 % (see fixedZoom). */ tv: boolean;
  onVolume: (value: number) => void; onWindow: (patch: Partial<WindowSettings>) => void;
}) {
  const zoomMin = 30;
  const zoom = Math.min(150, Math.max(zoomMin, win.zoom));
  const common = (label: string) => ({ label, confirmText: t("panel.confirm"), exitText: t("panel.exit"), adjustText: t("panel.adjust", { label }) });
  // What is saved for the small window stays in sight, but waits.
  const place = (text: string) => ({ disabled: big, displayValue: big ? t("pip.locked") : text });
  const third = (value: number, low: string, high: string) => (value <= 33 ? t(low as never) : value >= 67 ? t(high as never) : t("panel.center"));
  return (
    <div className="pip-sliders-embedded" style={{ width: "100%", boxSizing: "border-box", paddingTop: fit(8, 5), borderTop: "1px solid rgba(255, 255, 255, 0.07)", marginTop: fit(6, 3) }}>
      <GlassSlider {...common(t("pip.volume"))} value={volume} min={0} max={100} displayValue={`${Math.round(volume)}%`} onChange={onVolume} />
      <GlassSlider {...common(t("pip.positionX"))} value={win.positionX} min={0} max={100}
        {...place(third(win.positionX, "panel.left", "panel.right"))} onChange={(positionX) => onWindow({ positionX })} />
      <GlassSlider {...common(t("pip.positionY"))} value={win.positionY} min={0} max={100}
        {...place(third(win.positionY, "panel.top", "panel.bottom"))} onChange={(positionY) => onWindow({ positionY })} />
      <GlassSlider {...common(t("pip.size"))} value={win.size} min={20} max={100} {...place(`${Math.round(win.size)}%`)} onChange={(size) => onWindow({ size })} />
      {/* In fullscreen the page shows at 100 % whatever the zoom: the slider says so and waits. */}
      <GlassSlider {...common(t("pip.zoom"))} value={fullscreen || big || tv ? 100 : zoom} min={zoomMin} max={150} disabled={fullscreen || big || tv}
        displayValue={big ? t("pip.locked") : fullscreen ? t("pip.zoomFullscreen") : tv ? t("pip.zoomTv") : `${Math.round(zoom)}%`} onChange={(value) => onWindow({ zoom: value })} />
    </div>
  );
}

export function Panel({ pip, settings, trip }: { pip: PipController; settings: SettingsStore; trip: BrowserTrip }) {
  const state = useSyncExternalStore(pip.subscribe, pip.get);
  const browserService = useSyncExternalStore(trip.subscribe, trip.openService);
  const value = useSettings(settings);
  const t = useText(settings);
  const root = useRef<HTMLDivElement>(null);
  const isOpen = state.phase !== "closed";
  const openId = isOpen ? state.serviceId : null;
  const openTab = getService(openId)?.variant ?? value.sites.find((site) => site.id === openId)?.tab;
  const [memory, remember] = usePanelMemory(openTab ?? "web");
  const canMaximize = state.phase === "ready";
  const [playing, setPlaying] = useState(false);

  useEffect(() => (root.current ? attachPanelLayout(root.current) : undefined), []);
  // Opening a service from elsewhere shows its tab.
  useEffect(() => { if (openTab) remember({ tab: openTab }); }, [openId, openTab]);

  const windowOf = (id: string) => value.windows[id] ?? defaultWindow(id);
  const updateWindow = (id: string, patch: Partial<WindowSettings>) =>
    settings.update((s) => ({ windows: { ...s.windows, [id]: { ...(s.windows[id] ?? defaultWindow(id)), ...patch } } }));
  const toggleService = (id: AnyServiceId, url: string) => {
    if (isOpen && state.phase !== "error" && openId === id) { pip.close(); return; }
    settings.update({ activeService: id });
    void pip.open(id, url);
  };

  const canWander = (id: string | null) => id === "google" || id === CUSTOM;
  const activeCard = (id: string, title: ReactNode, name: string, color?: string) => (
    <>
    <NowPlaying t={t} pip={pip} tint={fadeOf(id, color)} name={name} onMedia={setPlaying} />
    <div className="pip-active-unified-card" style={activeCardStyle(id, color)}>
      <Focusable flow-children="row" style={{ display: "flex", alignItems: "center", gap: 4, width: "100%", marginBottom: fit(8, 5) }}>
        <div className="pip-service-active-title" style={{
          flex: "1 1 auto", minWidth: 0, height: 40, display: "flex", alignItems: "center", justifyContent: "flex-start",
          padding: "0 2px 0 0", background: "transparent", border: "none", boxShadow: "none", color: "#ffffff", userSelect: "none", pointerEvents: "none",
        }}>
          <div style={{ display: "flex", alignItems: "center", width: "100%", minWidth: 0, overflow: isSiteId(id) ? "visible" : "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", gap: id === CUSTOM ? 8 : undefined }}>
            {title}
          </div>
        </div>
        <div style={cardButtonsStyle}>
        <DialogButton className="pip-nav-btn pip-gamepad-btn" aria-label={t("panel.gamepad")} onClick={() => toggleGamepadControl(pip, settings)} onOKButton={() => toggleGamepadControl(pip, settings)} style={cardButtonStyle}>
          <NavGamepadIcon />
        </DialogButton>
        <Between />
        <DialogButton className="pip-nav-btn pip-nav-back-btn" preferredFocus={!playing} onClick={() => pip.goBack()} onOKButton={() => pip.goBack()} style={cardButtonStyle}>
          <NavBackIcon />
        </DialogButton>
        <Between />
        <DialogButton className={`pip-nav-btn pip-nav-minimize-btn ${state.hidden ? "pip-minimized-active" : ""}`}
          onClick={() => toggleHidden(pip, settings)} onOKButton={() => toggleHidden(pip, settings)}
          style={state.hidden ? { ...minimizedButtonStyle, ...cardButtonSize } : { ...cardButtonStyle, transition: "all 0.2s ease" }}>
          {state.hidden ? <NavRestoreIcon /> : <NavMinimizeIcon />}
        </DialogButton>
        <Between />
        <DialogButton className="pip-nav-btn pip-nav-close-btn" onClick={() => pip.close()} onOKButton={() => pip.close()} style={cardButtonStyle}>
          <NavCloseIcon />
        </DialogButton>
        </div>
      </Focusable>
      {canWander(id) ? <SaveSite t={t} settings={settings} trip={trip} marginBottom={fit(10, 6)} /> : null}
      <Sliders t={t} volume={value.volume} win={windowOf(id)} fullscreen={state.fullscreen || state.fills} big={state.controlling} tv={fixedZoom(id)}
        onVolume={(volume) => settings.update({ volume })} onWindow={(patch) => updateWindow(id, patch)} />
    </div>
    </>
  );

  const titleText = (text: string): ReactNode => (
    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 600, fontSize: 13.5, letterSpacing: "0.2px", color: "#ffffff" }}>{text}</span>
  );

  // Beside the card's four buttons a longer name of the user's gets smaller, in up to two lines.
  const siteTitle = (name: string): ReactNode => ([...name].length < 10 ? titleText(name) : (
    <span style={{ flex: "1 1 0", minWidth: 0, marginRight: -6, overflow: "hidden", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2,
      whiteSpace: "normal", overflowWrap: "anywhere", fontWeight: 600, fontSize: 12, lineHeight: 1.25, color: "#ffffff" }}>{name}</span>
  ));

  const serviceEntry = (service: Entry) => {
    const selected = isOpen && openId === service.id;
    if (selected && state.phase === "ready") {
      return <Fragment key={service.id}>{activeCard(service.id, <><ServiceIcon id={service.id} site={service.site} />{service.site ? siteTitle(service.label) : titleText(service.label)}</>, service.label, service.site?.color)}</Fragment>;
    }
    return (
      <div key={service.id} style={{ marginBottom: fit(10, 4), marginTop: 0 }}>
        <PanelSectionRow>
          <DialogButton className={`pip-service-btn pip-btn-${brandOf(service.id)}`} aria-busy={selected && state.phase === "loading"}
            onClick={() => toggleService(service.id, service.url)} onOKButton={() => toggleService(service.id, service.url)}
            style={serviceButtonStyle(service.id, service.site?.color)}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minWidth: 0 }}>
              <ServiceIcon id={service.id} site={service.site} />
              <span style={{ fontSize: 13.5, fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{service.label}</span>
            </div>
            {selected && state.phase === "loading" ? <LoadingIndicator label={t("panel.loadingPage")} /> : null}
          </DialogButton>
          {state.phase === "error" && state.serviceId === service.id
            ? <div role="alert" style={{ fontSize: 11, color: "#ffb4aa", marginTop: 6 }}>{t(state.error ?? "panel.loadFailed")}</div> : null}
        </PanelSectionRow>
      </div>
    );
  };

  // One hidden while its PiP is open keeps its card: without it nobody could close the PiP.
  const shown = tabOrder(value, memory.tab).filter((id) => !value.hiddenServices.includes(id) || (isOpen && openId === id));
  const customOpen = openId === CUSTOM;
  const customEntry = () => (
    <Fragment key={CUSTOM}>
      {customOpen && state.phase === "ready"
        ? activeCard(CUSTOM, <><FaGlobe style={{ color: "#cbd5e1", fontSize: 16 }} />{titleText(t("panel.customUrl"))}</>, t("panel.customUrl"))
        : <CustomUrlButton t={t} loading={customOpen && state.phase === "loading"} failed={customOpen && state.phase === "error"}
            error={state.error} buttonStyle={serviceButtonStyle(CUSTOM)}
            onToggle={() => toggleService(CUSTOM, state.url || value.customUrl)} isOpen={customOpen}
            onOpen={(url) => { settings.update({ customUrl: url }); toggleService(CUSTOM, url); }}
            onSave={value.sites.length < MAX_SITES ? (typed) => (typed.trim() ? addSite(settings, typed) : void addCurrentSite(settings, trip)) : undefined} />}
    </Fragment>
  );
  const entry = (id: AnyServiceId) => {
    if (id === CUSTOM) return customEntry();
    const site = value.sites.find((other) => other.id === id);
    if (site) return serviceEntry({ id, label: site.name, url: site.url, site });
    const service = getService(id);
    return service ? serviceEntry({ id, label: service.label, url: service.home }) : null;
  };
  // From Google or a typed address the user can be anywhere: that place can be saved. In
  // the PiP the star goes in its card; in Steam's browser, under the browser button.
  const saveFromBrowser = canWander(browserService) && !canMaximize;

  return (
    <div ref={root} className="pip-panel-layout">
      <style>{panelStyles + focusedLogoStyles(".pip-service-btn")}</style>
      <PanelSection>
        <PanelSectionRow style={{ margin: 0, padding: 0 }}>
          <Capsule value={memory.mode} onSelect={(mode) => remember({ mode })} height={fit(36, 32)} radius={14} buttonHeight={fit(32, 28)} buttonRadius={12}
            buttonClassName="pip-mode-btn" options={[
              { id: "pip", label: t("panel.video"), icon: <PipModeIcon size={14} style={{ ...capsuleIconColor(memory.mode === "pip"), flexShrink: 0 }} /> },
              { id: "music", label: t("panel.music"), icon: <SpeakerIcon style={{ fontSize: 13, ...capsuleIconColor(memory.mode === "music"), flexShrink: 0 }} /> },
            ]} />
        </PanelSectionRow>
      </PanelSection>
      {memory.mode === "music" ? (
        <MusicScreen settings={settings} />
      ) : (
        <PanelSection>
          <NewsCard t={t} pip={pip} settings={settings} />
          <PanelSectionRow className="pip-actions-row" style={{ margin: `0 0 ${fit(14, 8)} 0`, padding: 0 }}>
            <Focusable flow-children="row" className="pip-section-actions"
              style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", margin: "0 0 14px 0", marginBottom: "14px", boxSizing: "border-box" }}>
              {canMaximize ? (
                <DialogButton className="pip-header-btn pip-header-enlarge-btn" onClick={() => toggleGamepadControl(pip, settings, true)} onOKButton={() => toggleGamepadControl(pip, settings, true)}
                  style={headerButtonStyle(true)}>
                  <EnlargeIcon size={14} style={{ color: "#ffffff", flexShrink: 0 }} />
                  <span style={headerTextStyle}>{t("panel.enlarge")}</span>
                </DialogButton>
              ) : null}
              <DialogButton className="pip-header-btn pip-header-browser-btn" disabled={state.phase === "loading"}
                onClick={() => void trip.toBrowser()} style={headerButtonStyle(canMaximize)}>
                <CleanExternalWindowIcon size={14} style={{ color: canMaximize ? "#ffffff" : "#cbd5e1", flexShrink: 0 }} />
                <span style={headerTextStyle}>
                  {canMaximize ? t("panel.maximize") : state.phase === "loading" ? t("pip.loading") : t("panel.openBrowser")}
                </span>
              </DialogButton>
            </Focusable>
          </PanelSectionRow>
          {saveFromBrowser ? <PanelSectionRow><SaveSite t={t} settings={settings} trip={trip} marginBottom={fit(14, 8)} /></PanelSectionRow> : null}
          <PanelSectionRow className="pip-tabs-row" style={{ margin: `0 0 ${fit(14, 8)} 0`, padding: 0 }}>
            <Capsule value={memory.tab} onSelect={(tab) => remember({ tab })} height={fit(40, 34)} radius={24} buttonHeight={fit(36, 30)} buttonRadius={22}
              className="pip-section-capsule-tabs" buttonClassName="pip-tab-btn" preferred={isOpen ? undefined : memory.tab} options={[
                { id: "web", label: "Web", icon: <FaDesktop style={{ fontSize: 13, flexShrink: 0, ...capsuleIconColor(memory.tab === "web") }} /> },
                { id: "mobile", label: t("variant.mobile"), icon: <FaMobileAlt style={{ fontSize: 13, flexShrink: 0, ...capsuleIconColor(memory.tab === "mobile") }} /> },
                { id: "tv", label: t("variant.tv"), icon: <TvIcon style={{ fontSize: 14, flexShrink: 0, ...capsuleIconColor(memory.tab === "tv") }} /> },
              ]} />
          </PanelSectionRow>
          {shown.map(entry)}
          {memory.tab === "tv" ? <div className="pip-tv-note"><NavGamepadIcon />{t("panel.tvNote")}</div> : null}
        </PanelSection>
      )}
      <PanelFooter />
    </div>
  );
}

// The Quick Access panel, looking and moving exactly as in the previous version:
// PiP/Music switch, browser button, Web/Mobile tabs, one card per service and,
// for the open one, its controls and sliders.
import { DialogButton, Focusable, GamepadButton, PanelSection, PanelSectionRow } from "@decky/ui";
import { Fragment, useEffect, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { CUSTOM, SERVICES, type AnyServiceId, type Service } from "../services.ts";
import type { PipController } from "../pip/controller.ts";
import type { BrowserTrip } from "../browser/trip.tsx";
import { defaultWindow, type WindowSettings } from "../settings/schema.ts";
import type { SettingsStore } from "../settings/store.ts";
import { useSettings } from "../settings/useSettings.ts";
import { useText } from "../i18n/useText.ts";
import { GlassSlider } from "./GlassSlider.tsx";
import { LoadingIndicator } from "./Loading.tsx";
import { CustomUrlButton } from "./CustomUrl.tsx";
import { PanelFooter } from "./Footer.tsx";
import { fit } from "./fit.ts";
import { attachPanelLayout } from "./layout.ts";
import { panelStyles } from "./styles.ts";
import { usePanelMemory } from "./memory.ts";
import { MusicScreen } from "../music/MusicScreen.tsx";
import {
  CleanExternalWindowIcon, FaDesktop, FaGlobe, FaGoogle, FaMobileAlt, FaTwitch, FaYoutube,
  NavBackIcon, NavCloseIcon, NavMinimizeIcon, NavRestoreIcon, PipModeIcon, SiKick, SpeakerIcon,
} from "./icons.tsx";

type Text = ReturnType<typeof useText>;
type DirectionEvent = { detail?: { button?: number } };
/** Steam's DialogButton passes keyboard events through; its typings leave them out. */
const keyDown = (handler: (key: string) => void) => ({ onKeyDown: (event: { key: string }) => handler(event.key) }) as object;
const LEFT = (b?: number) => b === GamepadButton.DIR_LEFT;
const RIGHT = (b?: number) => b === GamepadButton.DIR_RIGHT;
const LEFT_OR_BUMPER = (b?: number) => LEFT(b) || b === GamepadButton.BUMPER_LEFT;
const RIGHT_OR_BUMPER = (b?: number) => RIGHT(b) || b === GamepadButton.BUMPER_RIGHT;

const BRAND_FADE: Record<string, string> = {
  youtube: "rgba(239, 68, 68, 0.22)", twitch: "rgba(168, 85, 247, 0.22)",
  kick: "rgba(74, 222, 128, 0.22)", google: "rgba(96, 165, 250, 0.22)",
};
const brandOf = (id: string) => ["youtube", "twitch", "kick", "google"].find((brand) => id.startsWith(brand)) ?? "custom";
const fadeOf = (id: string) => BRAND_FADE[brandOf(id)] ?? "rgba(255, 255, 255, 0.12)";
/** Kick web and mobile are the same site: either one counts as the other. */
const sameService = (a: string | null, b: string) => a === b || (a?.startsWith("kick_") === true && b.startsWith("kick_"));

const serviceButtonStyle = (id: string): CSSProperties => ({
  position: "relative",
  background: `radial-gradient(130% 180% at 20% 0%, ${fadeOf(id)} 0%, transparent 70%)`,
  border: "1px solid rgba(255, 255, 255, 0.13)",
  boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 3px 10px rgba(0, 0, 0, 0.20)",
  borderRadius: 14, height: fit(42, 33), minHeight: 0, paddingTop: fit(10, 3), paddingBottom: fit(10, 3), color: "#ffffff", cursor: "pointer",
  backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)",
  transition: "all 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
});
const activeCardStyle = (id: string): CSSProperties => ({
  width: "100%", boxSizing: "border-box",
  background: `radial-gradient(120% 85% at 20% 0%, ${fadeOf(id)} 0%, transparent 70%)`,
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
const minimizedButtonStyle: CSSProperties = {
  ...navButtonStyle,
  background: "radial-gradient(130% 180% at 20% 0%, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.05) 100%)",
  border: "1px solid rgba(255, 255, 255, 0.32)",
  boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 0 10px rgba(255, 255, 255, 0.18)",
  color: "#ffffff", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", transition: "all 0.2s ease",
};
const capsuleStyle = (height: string, radius: number): CSSProperties => ({
  position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 0,
  background: "rgba(255, 255, 255, 0.04)", padding: 2, borderRadius: radius, height, minHeight: height, maxHeight: height,
  boxSizing: "border-box", border: "1px solid rgba(255, 255, 255, 0.08)",
  backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)",
});
const thumbStyle = (second: boolean, radius: number): CSSProperties => ({
  position: "absolute", top: 2, bottom: 2, left: 2, width: "calc(50% - 2px)", borderRadius: radius,
  background: "radial-gradient(130% 180% at 20% 0%, rgba(255, 255, 255, 0.16) 0%, transparent 75%)",
  border: "1px solid rgba(255, 255, 255, 0.28)",
  boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 2px 6px rgba(0, 0, 0, 0.2)",
  backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)",
  transform: second ? "translateX(100%)" : "translateX(0%)",
  transition: "transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)", pointerEvents: "none", zIndex: 1, boxSizing: "border-box",
});
const capsuleButtonStyle = (selected: boolean, height: string, radius: number): CSSProperties => ({
  position: "relative", zIndex: 2, flex: 1, minWidth: 0, height, margin: 0, display: "flex", alignItems: "center",
  justifyContent: "center", gap: 7, padding: "0 12px", borderRadius: radius, background: "transparent",
  color: selected ? "#ffffff" : "#8e99a8", fontWeight: selected ? "600" : "normal", fontSize: 13, cursor: "pointer",
  boxShadow: "none", border: "none", transition: "color 0.2s ease", boxSizing: "border-box",
});
const capsuleIconColor = (selected: boolean): CSSProperties => ({ color: selected ? "#ffffff" : "#8e99a8", transition: "color 0.2s ease" });

function ServiceIcon({ id }: { id: string }) {
  const style = (color: string, fontSize: number): CSSProperties => ({ color, marginRight: 8, fontSize });
  switch (brandOf(id)) {
    case "youtube": return <FaYoutube style={style("#ff0000", 18)} />;
    case "twitch": return <FaTwitch style={style("#a855f7", 18)} />;
    case "kick": return <SiKick style={style("#4ade80", 16)} />;
    case "google": return <FaGoogle style={style("#60a5fa", 16)} />;
    default: return <FaGlobe style={style("#cbd5e1", 16)} />;
  }
}

/** A two-way switch (PiP/Music, Web/Mobile): d-pad, bumpers and arrows move it. */
function Capsule<T extends string>({ value, options, onSelect, height, radius, buttonHeight, buttonRadius, className, buttonClassName, preferFirst, preferSecond }: {
  value: T; options: [{ id: T; icon: ReactNode; label: string }, { id: T; icon: ReactNode; label: string }];
  onSelect: (id: T) => void; height: string; radius: number; buttonHeight: string; buttonRadius: number;
  className?: string; buttonClassName: string; preferFirst?: boolean; preferSecond?: boolean;
}) {
  const [first, second] = options;
  const pick = (left: boolean) => onSelect(left ? first.id : second.id);
  const button = (option: typeof first, left: boolean, preferred: boolean | undefined) => (
    <DialogButton
      className={buttonClassName}
      preferredFocus={preferred}
      onClick={() => pick(left)} onOKButton={() => pick(left)}
      onGamepadDirection={(event: DirectionEvent) => { const b = event?.detail?.button; if (left ? RIGHT(b) : LEFT(b)) pick(!left); return false; }}
      onButtonDown={(event: DirectionEvent) => { const b = event?.detail?.button; if (left ? RIGHT_OR_BUMPER(b) : LEFT_OR_BUMPER(b)) pick(!left); return false; }}
      {...keyDown((key) => { if (key === (left ? "ArrowRight" : "ArrowLeft")) pick(!left); })}
      style={capsuleButtonStyle(value === option.id, buttonHeight, buttonRadius)}
    >
      {option.icon}
      <span style={{ whiteSpace: "nowrap", transition: "color 0.2s ease" }}>{option.label}</span>
    </DialogButton>
  );
  return (
    <Focusable
      flow-children="row"
      className={className}
      navEntryPreferPosition={4}
      onGamepadDirection={(event: DirectionEvent) => { const b = event?.detail?.button; if (LEFT(b)) pick(true); else if (RIGHT(b)) pick(false); return false; }}
      onButtonDown={(event: DirectionEvent) => { const b = event?.detail?.button; if (LEFT_OR_BUMPER(b)) pick(true); else if (RIGHT_OR_BUMPER(b)) pick(false); return false; }}
      onKeyDown={(event) => { if (event.key === "ArrowLeft") pick(true); else if (event.key === "ArrowRight") pick(false); }}
      style={capsuleStyle(height, radius)}
    >
      <div className={buttonClassName.replace(/-btn$/, "-sliding-thumb")} style={thumbStyle(value === second.id, radius - 2)} />
      {button(first, true, preferFirst)}
      {button(second, false, preferSecond)}
    </Focusable>
  );
}

function Sliders({ t, volume, win, fullscreen, onVolume, onWindow }: {
  t: Text; volume: number; win: WindowSettings; fullscreen: boolean;
  onVolume: (value: number) => void; onWindow: (patch: Partial<WindowSettings>) => void;
}) {
  const zoomMin = 30;
  const zoom = Math.min(150, Math.max(zoomMin, win.zoom));
  const common = (label: string) => ({ label, confirmText: t("panel.confirm"), exitText: t("panel.exit"), adjustText: t("panel.adjust", { label }) });
  const third = (value: number, low: string, high: string) => (value <= 33 ? t(low as never) : value >= 67 ? t(high as never) : t("panel.center"));
  return (
    <div className="pip-sliders-embedded" style={{ width: "100%", boxSizing: "border-box", paddingTop: fit(8, 5), borderTop: "1px solid rgba(255, 255, 255, 0.07)", marginTop: fit(6, 3) }}>
      <GlassSlider {...common(t("pip.volume"))} value={volume} min={0} max={100} displayValue={`${Math.round(volume)}%`} onChange={onVolume} />
      <GlassSlider {...common(t("pip.positionX"))} value={win.positionX} min={0} max={100}
        displayValue={third(win.positionX, "panel.left", "panel.right")} onChange={(positionX) => onWindow({ positionX })} />
      <GlassSlider {...common(t("pip.positionY"))} value={win.positionY} min={0} max={100}
        displayValue={third(win.positionY, "panel.top", "panel.bottom")} onChange={(positionY) => onWindow({ positionY })} />
      <GlassSlider {...common(t("pip.size"))} value={win.size} min={20} max={100} displayValue={`${Math.round(win.size)}%`} onChange={(size) => onWindow({ size })} />
      {/* In fullscreen the page shows at 100 % whatever the zoom: the slider says so and waits. */}
      <GlassSlider {...common(t("pip.zoom"))} value={fullscreen ? 100 : zoom} min={zoomMin} max={150} disabled={fullscreen}
        displayValue={fullscreen ? t("pip.zoomFullscreen") : `${Math.round(zoom)}%`} onChange={(value) => onWindow({ zoom: value })} />
    </div>
  );
}

export function Panel({ pip, settings, trip }: { pip: PipController; settings: SettingsStore; trip: BrowserTrip }) {
  const state = useSyncExternalStore(pip.subscribe, pip.get);
  const value = useSettings(settings);
  const t = useText(settings);
  const root = useRef<HTMLDivElement>(null);
  const isOpen = state.phase !== "closed";
  const openId = isOpen ? state.serviceId : null;
  const openService = SERVICES.find((service) => service.id === openId);
  const [memory, remember] = usePanelMemory(openService?.variant ?? "web");
  const canMaximize = state.phase === "ready";

  useEffect(() => (root.current ? attachPanelLayout(root.current) : undefined), []);
  // Opening a service from elsewhere shows its tab.
  useEffect(() => { if (openService) remember({ tab: openService.variant }); }, [openService?.id]);

  const windowOf = (id: string) => value.windows[id] ?? defaultWindow(id);
  const updateWindow = (id: string, patch: Partial<WindowSettings>) =>
    settings.update((s) => ({ windows: { ...s.windows, [id]: { ...(s.windows[id] ?? defaultWindow(id)), ...patch } } }));
  const toggleService = (id: AnyServiceId, url: string) => {
    if (isOpen && state.phase !== "error" && sameService(openId, id)) { pip.close(); return; }
    settings.update({ activeService: id });
    void pip.open(id, url);
  };

  const activeCard = (id: string, title: ReactNode) => (
    <div className="pip-active-unified-card" style={activeCardStyle(id)}>
      <Focusable flow-children="row" style={{ display: "flex", alignItems: "center", gap: 6, width: "100%", marginBottom: fit(8, 5) }}>
        <div className="pip-service-active-title" style={{
          flex: "1 1 auto", minWidth: 0, height: 40, display: "flex", alignItems: "center", justifyContent: "flex-start",
          padding: "0 6px", background: "transparent", border: "none", boxShadow: "none", color: "#ffffff", userSelect: "none", pointerEvents: "none",
        }}>
          <div style={{ display: "flex", alignItems: "center", width: "100%", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", gap: id === CUSTOM ? 8 : undefined }}>
            {title}
          </div>
        </div>
        <DialogButton className="pip-nav-btn pip-nav-back-btn" preferredFocus onClick={() => pip.goBack()} onOKButton={() => pip.goBack()} style={navButtonStyle}>
          <NavBackIcon />
        </DialogButton>
        <DialogButton className={`pip-nav-btn pip-nav-minimize-btn ${state.hidden ? "pip-minimized-active" : ""}`}
          onClick={() => pip.setHidden(!state.hidden)} onOKButton={() => pip.setHidden(!state.hidden)}
          style={state.hidden ? minimizedButtonStyle : { ...navButtonStyle, transition: "all 0.2s ease" }}>
          {state.hidden ? <NavRestoreIcon /> : <NavMinimizeIcon />}
        </DialogButton>
        <DialogButton className="pip-nav-btn pip-nav-close-btn" onClick={() => pip.close()} onOKButton={() => pip.close()} style={navButtonStyle}>
          <NavCloseIcon />
        </DialogButton>
      </Focusable>
      <Sliders t={t} volume={value.volume} win={windowOf(id)} fullscreen={state.fullscreen || state.fills}
        onVolume={(volume) => settings.update({ volume })} onWindow={(patch) => updateWindow(id, patch)} />
    </div>
  );

  const titleText = (text: string): ReactNode => (
    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 600, fontSize: 13.5, letterSpacing: "0.2px", color: "#ffffff" }}>{text}</span>
  );

  const serviceEntry = (service: Service) => {
    const selected = isOpen && sameService(openId, service.id);
    if (selected && state.phase === "ready") {
      return <Fragment key={service.id}>{activeCard(service.id, <><ServiceIcon id={service.id} />{titleText(service.label)}</>)}</Fragment>;
    }
    return (
      <div key={service.id} style={{ marginBottom: fit(10, 4), marginTop: 0 }}>
        <PanelSectionRow>
          <DialogButton className={`pip-service-btn pip-btn-${brandOf(service.id)}`} aria-busy={selected && state.phase === "loading"}
            onClick={() => toggleService(service.id, service.home)} onOKButton={() => toggleService(service.id, service.home)}
            style={serviceButtonStyle(service.id)}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
              <ServiceIcon id={service.id} />
              <span style={{ fontSize: 13.5, fontWeight: 600 }}>{service.label}</span>
            </div>
            {selected && state.phase === "loading" ? <LoadingIndicator label={t("panel.loadingPage")} /> : null}
          </DialogButton>
          {state.phase === "error" && sameService(state.serviceId, service.id)
            ? <div role="alert" style={{ fontSize: 11, color: "#ffb4aa", marginTop: 6 }}>{t(state.error ?? "panel.loadFailed")}</div> : null}
        </PanelSectionRow>
      </div>
    );
  };

  const services = SERVICES.filter((service) => service.variant === memory.tab && !value.hiddenServices.includes(service.id));
  const customOpen = openId === CUSTOM;

  return (
    <div ref={root} className="pip-panel-layout">
      <style>{panelStyles}</style>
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
          <PanelSectionRow className="pip-actions-row" style={{ margin: `0 0 ${fit(14, 8)} 0`, padding: 0 }}>
            <Focusable flow-children="row" className="pip-section-actions"
              style={{ display: "flex", alignItems: "center", width: "100%", margin: "0 0 14px 0", marginBottom: "14px", boxSizing: "border-box" }}>
              <DialogButton className="pip-header-btn pip-header-browser-btn" disabled={state.phase === "loading"}
                onClick={() => void trip.toBrowser()} style={{
                width: "100%", height: fit(36, 32), display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "0 10px", borderRadius: 10,
                background: canMaximize ? "radial-gradient(130% 180% at 20% 0%, rgba(255, 255, 255, 0.16) 0%, transparent 75%)" : "radial-gradient(130% 180% at 20% 0%, rgba(255, 255, 255, 0.09) 0%, transparent 75%)",
                color: "#ffffff",
                border: canMaximize ? "1px solid rgba(255, 255, 255, 0.32)" : "1px solid rgba(255, 255, 255, 0.13)",
                boxShadow: canMaximize ? "inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 0 10px rgba(255, 255, 255, 0.15)" : "inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 3px 8px rgba(0, 0, 0, 0.2)",
                backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", cursor: "pointer", transition: "all 0.2s ease", boxSizing: "border-box",
              }}>
                <CleanExternalWindowIcon size={14} style={{ color: canMaximize ? "#ffffff" : "#cbd5e1", flexShrink: 0 }} />
                <span style={{ fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", letterSpacing: "0.2px" }}>
                  {canMaximize ? t("panel.maximize") : state.phase === "loading" ? t("pip.loading") : t("panel.openBrowser")}
                </span>
              </DialogButton>
            </Focusable>
          </PanelSectionRow>
          <PanelSectionRow className="pip-tabs-row" style={{ margin: `0 0 ${fit(14, 8)} 0`, padding: 0 }}>
            <Capsule value={memory.tab} onSelect={(tab) => remember({ tab })} height={fit(40, 34)} radius={24} buttonHeight={fit(36, 30)} buttonRadius={22}
              className="pip-section-capsule-tabs" buttonClassName="pip-tab-btn"
              preferFirst={!isOpen && memory.tab === "web"} preferSecond={!isOpen && memory.tab === "mobile"} options={[
                { id: "web", label: "Web", icon: <FaDesktop style={{ fontSize: 13, ...capsuleIconColor(memory.tab === "web") }} /> },
                { id: "mobile", label: t("variant.mobile"), icon: <FaMobileAlt style={{ fontSize: 13, ...capsuleIconColor(memory.tab === "mobile") }} /> },
              ]} />
          </PanelSectionRow>
          {services.map(serviceEntry)}
          {memory.tab === "web" && !value.hiddenServices.includes(CUSTOM) ? (
            customOpen && state.phase === "ready"
              ? activeCard(CUSTOM, <><FaGlobe style={{ color: "#cbd5e1", fontSize: 16 }} />{titleText(t("panel.customUrl"))}</>)
              : <CustomUrlButton t={t} loading={customOpen && state.phase === "loading"} failed={customOpen && state.phase === "error"}
                  error={state.error} buttonStyle={serviceButtonStyle(CUSTOM)}
                  onToggle={() => toggleService(CUSTOM, state.url || value.customUrl)} isOpen={customOpen}
                  onOpen={(url) => { settings.update({ customUrl: url }); toggleService(CUSTOM, url); }} />
          ) : null}
        </PanelSection>
      )}
      <PanelFooter />
    </div>
  );
}

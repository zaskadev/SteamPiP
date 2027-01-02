// Steam PiP itself: its panel, its floating window and what runs behind them. index.tsx gives it to Decky.
import { stopGamepadControl } from "./pip/gamepad/GamepadControl.tsx";
import { call } from "./api.ts";
import { stopAll as stopMusic } from "./music/playback.ts";
import { watchChrome } from "./music/chrome.ts";
import { followRegion, syncRegion } from "./music/region.ts";
import { useQuickAccessVisible } from "@decky/ui";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { observePanelVisibility } from "./pip/panelVisibility.ts";
import { createPipController } from "./pip/controller.ts";
import { PipHost } from "./pip/PipHost.tsx";
import { attachEntryFocus } from "./panel/focus.ts";
import { onShown } from "./panel/shown.ts";
import { createBrowserTrip } from "./browser/trip.tsx";
import { fit } from "./panel/fit.ts";
import { Header } from "./panel/Header.tsx";
import { Panel } from "./panel/Panel.tsx";
import { findLogo, keepLogo, loadLogos, logoOf } from "./logos.ts";
import { startLanguage, textNow, useText } from "./i18n/useText.ts";
import type { Settings } from "./settings/schema.ts";
import { settingsRoute } from "./settings/route.ts";
import { host } from "./host.ts";
import { checkAtStart, checkUpdates, useUpdates } from "./settings/updates.ts";
import { useSettings } from "./settings/useSettings.ts";
import { closePositionEditor } from "./qam/editor.ts";
import { SettingsScreen, sectionTitle } from "./settings/SettingsScreen.tsx";
import { createSettingsStore, readPreviousPluginSettings } from "./settings/store.ts";

export const settings = createSettingsStore({
  load: async () => (await call<[], { settings: unknown | null }>("get_settings")).settings,
  save: async (value: Settings) => (await call<[Settings], { ok: boolean }>("save_settings", value)).ok,
}, readPreviousPluginSettings);

export const pip = createPipController(settings);
const trip = createBrowserTrip(pip, settings);

/** A site saved by its address alone may give its logo only to a browser: asked again, once, when it opens in the PiP. */
const asked = new Set<string>();
function completeLogo() {
  const { phase, serviceId, url } = pip.get();
  const token = pip.token();
  const site = settings.get().sites.find((other) => other.id === serviceId);
  if (phase !== "ready" || !token || !site || site.icon !== "logo" || logoOf(site.id) || asked.has(site.id)) return;
  asked.add(site.id);
  void findLogo(url, { where: "pip", token }).then((image) => {
    if (image && settings.get().sites.some((other) => other.id === site.id && other.url === site.url)) keepLogo(site.id, image);
  });
}

function Content() {
  const root = useRef<HTMLDivElement>(null);
  const qamOpen = useQuickAccessVisible();
  const settingsOpen = useSyncExternalStore(settingsRoute.subscribe, settingsRoute.get) !== "closed";
  useEffect(() => { if (qamOpen) void syncRegion(); }, [qamOpen]);
  useEffect(() => (qamOpen ? observePanelVisibility(root.current) : closePositionEditor()), [qamOpen]);
  // The gamepad starts on what is playing, or on the panel's first switch; back from the settings,
  // on the settings button it left from.
  // Asks again each time the panel opens; the server goes to GitHub at most once a day.
  useEffect(() => (root.current ? onShown(root.current, () => void checkUpdates()) : undefined), []);
  const wasSettings = useRef(false);
  useEffect(() => {
    const node = root.current;
    const fromSettings = wasSettings.current;
    wasSettings.current = settingsOpen;
    if (!node || settingsOpen) return undefined;
    const gear = () => [...node.ownerDocument.querySelectorAll<HTMLElement>(".pip-header-settings-btn")]
      .find((element) => element.getBoundingClientRect().width > 0) ?? null;
    return attachEntryFocus(node, () => (fromSettings ? gear() : null) ?? node.querySelector<HTMLElement>(".pip-media-main") ?? node.querySelector<HTMLElement>(".pip-mode-btn"));
  }, [settingsOpen]);
  return (
    <div ref={root}>
      {settingsOpen ? <SettingsScreen settings={settings} trip={trip} /> : <Panel pip={pip} settings={settings} trip={trip} />}
    </div>
  );
}

function TitleView({ inQam = false }: { inQam?: boolean }) {
  const t = useText(settings);
  const route = useSyncExternalStore(settingsRoute.subscribe, settingsRoute.get);
  const settingsOpen = route !== "closed";
  const update = useUpdates()?.notify === true;
  return <Header settingsOpen={settingsOpen} title={settingsOpen ? sectionTitle(t, route) : "Steam PiP"}
    settingsLabel={t(update ? "updates.settingsWithUpdate" : "panel.settings")} backLabel={t("panel.back")} inQam={inQam} update={update} />;
}

function PipIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
      <path d="M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 1.98 2 1.98h18c1.1 0 2-.88 2-1.98V5c0-1.1-.9-2-2-2zm0 16.01H3V4.98h18v14.03z" />
    </svg>
  );
}

/** The panel as its own tab on the menu's side rail, when the shortcut is on. */
function QamAccess() {
  const shown = useSettings(settings).qamShortcut || !host.shortcut;
  useEffect(() => {
    if (!shown) return undefined;
    const remove = host.addTab({
      title: null,
      icon: <PipIcon />,
      content: (
        <div className="pip-qam-content" style={{ width: "100%", minHeight: 0, boxSizing: "border-box" }}>
          <div style={{ display: "flex", flex: "0 0 auto", padding: `${fit(16, 8)} 16px ${fit(16, 6)}`, boxSizing: "border-box" }}><TitleView inQam /></div>
          <Content />
        </div>
      ),
    }, () => settings.get().qamPosition);
    if (!remove) console.warn("[Steam PiP] the Quick Access shortcut is not available here");
    return remove ?? undefined;
  }, [shown]);
  return null;
}

/** What has to be always mounted in Gaming Mode, whatever is open. */
export const layers = { pip: () => <PipHost pip={pip} settings={settings} />, tab: QamAccess };
export const panel = { title: <TitleView />, content: <Content />, icon: <PipIcon /> };

/** Returns the stop. */
export function start(): () => void {
  const stopLanguage = startLanguage();
  const stopRegion = followRegion(settings);
  const stopChromeNotices = watchChrome((key) => textNow(settings)(key));
  void loadLogos().catch(() => undefined);
  const stopLogos = pip.subscribe(completeLogo);
  const stopHost = host.started();
  void settings.start().catch((error) => console.error("[Steam PiP] settings could not load", error));
  const stopUpdates = checkAtStart();
  return () => {
    stopUpdates();
    stopLanguage();
    stopLogos();
    stopHost();
    stopRegion();
    stopChromeNotices();
    stopMusic();
    settingsRoute.set("closed");
    trip.dispose();
    stopGamepadControl(); pip.dispose();
    void settings.flush();
  };
}

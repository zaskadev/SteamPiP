// Steam PiP. SPDX-License-Identifier: GPL-3.0-only
import { call, definePlugin, routerHook } from "@decky/api";
import { stopAll as stopMusic } from "./music/playback.ts";
import { watchChrome } from "./music/applemusic.ts";
import { followRegion, syncRegion } from "./music/region.ts";
import { useQuickAccessVisible } from "@decky/ui";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { observePanelVisibility } from "./pip/panelVisibility.ts";
import { createPipController } from "./pip/controller.ts";
import { PipHost } from "./pip/PipHost.tsx";
import { attachEntryFocus, onShown } from "./panel/focus.ts";
import { createBrowserTrip } from "./browser/trip.tsx";
import { fit } from "./panel/fit.ts";
import { Header } from "./panel/Header.tsx";
import { Panel } from "./panel/Panel.tsx";
import { startLanguage, textNow, useText } from "./i18n/useText.ts";
import type { Settings } from "./settings/schema.ts";
import { settingsRoute } from "./settings/route.ts";
import { PLUGIN_NAME } from "./settings/decky.ts";
import { checkUpdates, useUpdates } from "./settings/updates.ts";
import { useSettings } from "./settings/useSettings.ts";
import { registerQamAccess } from "./qam/access.ts";
import { closePositionEditor } from "./qam/editor.ts";
import { SettingsScreen, sectionTitle } from "./settings/SettingsScreen.tsx";
import { createSettingsStore, readPreviousPluginSettings } from "./settings/store.ts";

const settings = createSettingsStore({
  load: async () => (await call<[], { settings: unknown | null }>("get_settings")).settings,
  save: async (value: Settings) => (await call<[Settings], { ok: boolean }>("save_settings", value)).ok,
}, readPreviousPluginSettings);

const pip = createPipController(settings);
const trip = createBrowserTrip(pip, settings);

function Content() {
  const root = useRef<HTMLDivElement>(null);
  const qamOpen = useQuickAccessVisible();
  const settingsOpen = useSyncExternalStore(settingsRoute.subscribe, settingsRoute.get) !== "closed";
  useEffect(() => { if (qamOpen) void syncRegion(); }, [qamOpen]);
  useEffect(() => (qamOpen ? observePanelVisibility(root.current) : closePositionEditor()), [qamOpen]);
  // The gamepad starts on the panel's first switch; back from the settings,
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
    return attachEntryFocus(node, () => (fromSettings ? gear() : null) ?? node.querySelector<HTMLElement>(".pip-mode-btn"));
  }, [settingsOpen]);
  return (
    <div ref={root}>
      {settingsOpen ? <SettingsScreen settings={settings} /> : <Panel pip={pip} settings={settings} trip={trip} />}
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
  const { qamShortcut } = useSettings(settings);
  useEffect(() => {
    if (!qamShortcut) return undefined;
    const remove = registerQamAccess({
      title: null,
      icon: <PipIcon />,
      content: (
        <div className="pip-qam-content" style={{ width: "100%", minHeight: 0, boxSizing: "border-box" }}>
          <div style={{ display: "flex", flex: "0 0 auto", padding: `${fit(16, 8)} 16px ${fit(16, 6)}`, boxSizing: "border-box" }}><TitleView inQam /></div>
          <Content />
        </div>
      ),
    }, () => settings.get().qamPosition);
    if (!remove) console.warn("[Steam PiP] the Quick Access shortcut is not available in this Decky version");
    return remove ?? undefined;
  }, [qamShortcut]);
  return null;
}

export default definePlugin(() => {
  const stopLanguage = startLanguage();
  const stopRegion = followRegion(settings);
  const stopChromeNotices = watchChrome((key) => textNow(settings)(key));
  routerHook.addGlobalComponent(PLUGIN_NAME, () => <PipHost pip={pip} settings={settings} />);
  routerHook.addGlobalComponent(PLUGIN_NAME + ":qam", QamAccess);
  void settings.start().catch((error) => console.error("[Steam PiP] settings could not load", error));
  return {
    name: PLUGIN_NAME,
    titleView: <TitleView />,
    content: <Content />,
    icon: <PipIcon />,
    onDismount() {
      stopLanguage();
      stopRegion();
      stopChromeNotices();
      stopMusic();
      settingsRoute.set("closed");
      trip.dispose();
      pip.dispose();
      routerHook.removeGlobalComponent(PLUGIN_NAME + ":qam");
      routerHook.removeGlobalComponent(PLUGIN_NAME);
      void settings.flush();
    },
  };
});

// The settings screen: a menu of sections and each section's options. Look,
// texts and entry movement as in the previous version of the plugin.
import { Focusable, Navigation, findModuleChild } from "@decky/ui";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties, type ReactNode, type Ref } from "react";
import { GlassSlider } from "../panel/GlassSlider.tsx";
import { SettingsButton } from "./SettingsButton.tsx";
import { call, toaster } from "../api.ts";
import { host } from "../host.ts";
import { readQamPosition, type PositionDraft } from "../qam/editor.ts";
import { PositionEditor } from "../qam/PositionEditor.tsx";
import { refreshQam } from "../qam/refresh.ts";
import { installChrome, uninstallChrome, useChrome, type ChromeState } from "../music/chrome.ts";
import { ACCOUNT_IDS, connections, forgetScreen, isSignedIn, SIGN_IN, signOutMusic } from "../music/accounts.ts";
import { signInInBrowser } from "../steam/signIn.ts";
import { MUSIC_SERVICES } from "../music/parts.tsx";
import type { MusicServiceId } from "../music/playback.ts";
import { checkUpdates, ignoreUpdate, useUpdates } from "./updates.ts";
import { DoneIcon, FaGlobe, FaGoogle, FaTwitch, FaYoutube, MoveIcon, OrderIcon, PencilIcon, PlusIcon, SiKick } from "../panel/icons.tsx";
import { CUSTOM, SERVICES, type AnyServiceId, type Variant } from "../services.ts";
import { MAX_SITES } from "../sites.ts";
import { SiteIcon } from "../panel/SiteIcon.tsx";
import type { BrowserTrip } from "../browser/trip.tsx";
import { addCurrentSite, editSite } from "../panel/SiteModal.tsx";
import { attachEntryFocus, attachFocusKeeper, attachReveal, takeFocus } from "../panel/focus.ts";
import { onShown } from "../panel/shown.ts";
import { panelStyles } from "../panel/styles.ts";
import { googleLanguage } from "../i18n/index.ts";
import { languageNow, useText } from "../i18n/useText.ts";
import { currentRegion } from "../music/region.ts";
import type { MessageKey } from "../i18n/messages.ts";
import { notesToShow } from "./releaseNotes.ts";
import { LANGUAGE_CHOICES, type ResumeChoice } from "./schema.ts";
import { liftRow, type Lift } from "./lift.ts";
import { moved, tabOrder } from "./order.ts";
import type { SettingsStore } from "./store.ts";
import { useSettings } from "./useSettings.ts";
import { showFirstTime } from "../pip/gamepad/FirstTime.tsx";
import { SECTIONS, settingsRoute, type Section, type SettingsRoute } from "./route.ts";
import { settingsStyles } from "./styles.ts";

type Text = ReturnType<typeof useText>;

/* eslint-disable @typescript-eslint/no-explicit-any */
let sounds: { player: any; codes: any } | null | undefined;
/** Steam's own toggle sound; without it the switch still works, silently. */
function playToggleSound(on: boolean): void {
  try {
    sounds ??= findModuleChild((module: any) => {
      if (!module || typeof module !== "object") return undefined;
      const values = Object.values(module) as any[];
      const player = values.find((value) => typeof value?.PlayNavSound === "function");
      const codes = values.find((value) => typeof value?.ToggleOn === "number" && typeof value?.ToggleOff === "number");
      return player && codes ? { player, codes } : undefined;
    }) ?? null;
    sounds?.player.PlayNavSound(on ? sounds.codes.ToggleOn : sounds.codes.ToggleOff);
  } catch { /* no sound */ }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function Switch({ value, onChange, label, focusId, disabled }: { value: boolean; onChange: (value: boolean) => void; label: string; focusId: string; disabled?: boolean }) {
  return (
    <SettingsButton className="pip-settings-switch" role="switch" aria-checked={value} aria-label={label} focusId={focusId} disabled={disabled}
      onPress={() => { playToggleSound(!value); onChange(!value); }}>
      <i aria-hidden />
    </SettingsButton>
  );
}

function Select<T extends string>({ id, label, description, value, options, onChange }: {
  id: string; label: string; description: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // The focus returns to the button first: the option it is on disappears.
  const close = () => {
    takeFocus(root.current?.querySelector<HTMLElement>(".pip-settings-select-trigger"));
    setOpen(false);
  };
  return (
    <Focusable ref={root} className="pip-settings-select" flow-children="column"
      // false lets B go back from the page; anything else would swallow it.
      onCancelButton={() => { if (!open) return false; close(); return true; }}>
      <div className="pip-settings-select-label">{label}</div>
      <SettingsButton className="pip-settings-action pip-settings-select-trigger" aria-label={label} aria-expanded={open}
        focusId={"settings-" + id} onPress={() => setOpen(!open)}>
        <span>{options.find((option) => option.value === value)?.label}</span><span aria-hidden>⌄</span>
      </SettingsButton>
      {open ? (
        <div role="listbox" aria-label={label} className="pip-settings-select-options">
          {options.map((option) => (
            <SettingsButton key={option.value} className="pip-settings-action" role="option" aria-selected={option.value === value}
              focusId={`settings-${id}-${option.value}`} onPress={() => { onChange(option.value); close(); }}>
              {option.label}
            </SettingsButton>
          ))}
        </div>
      ) : null}
      <small>{description}</small>
    </Focusable>
  );
}

/** `action`: a button at the right of the title. */
const Group = ({ title, children, place, action }: { title: string; children: ReactNode; place?: Ref<HTMLElement>; action?: ReactNode }) => (
  <section ref={place} className="pip-settings-group">{action ? <div className="pip-settings-group-head"><h3>{title}</h3>{action}</div> : <h3>{title}</h3>}<div className="pip-settings-card">{children}</div></section>
);

const Row = ({ title, description, children, className = "" }: { title: ReactNode; description?: string; children: ReactNode; className?: string }) => (
  <div className={"pip-settings-row " + className}>
    <div className="pip-settings-label"><strong>{title}</strong>{description ? <small>{description}</small> : null}</div>
    {children}
  </div>
);

const Toggle = ({ id, title, label, description, value, onChange, disabled }: {
  id: string; title: ReactNode; label?: string; description?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean;
}) => (
  <Row title={title} description={description}>
    <Switch value={value} onChange={onChange} label={label ?? String(title)} focusId={"settings-toggle-" + id} disabled={disabled} />
  </Row>
);

const menuButton: CSSProperties = {
  width: "100%", textAlign: "left", marginBottom: 10, padding: "14px 12px",
  background: "linear-gradient(135deg,rgba(255,255,255,.06),rgba(255,255,255,.015))", border: "1px solid rgba(255,255,255,.13)",
};

export function sectionTitle(t: Text, route: SettingsRoute): string {
  return route === "closed" || route === "menu" ? t("panel.settings") : t(`settings.${route}` as MessageKey);
}

/** Same blue as the Google button: a new version waits. */
const UPDATE_TINT = "radial-gradient(130% 180% at 20% 0%, rgba(96, 165, 250, 0.22) 0%, transparent 70%)";

function Menu({ t }: { t: Text }) {
  const updates = useUpdates();
  return (
    <div className="pip-settings-menu">
      <p className="pip-settings-intro">{t("settings.intro")}</p>
      {SECTIONS.map((section: Section) => (
        <SettingsButton key={section} className={"pip-settings-action" + (section === "updates" && updates?.notify ? " pip-has-update" : "")}
          style={section === "updates" && updates?.notify ? { ...menuButton, background: UPDATE_TINT } : menuButton} focusId={"settings-section-" + section}
          onPress={() => settingsRoute.set(section)}>
          <div className="pip-settings-menu-label">
            <div>
              <strong>{t(`settings.${section}` as MessageKey)}</strong>
              {section === "updates" && updates?.notify ? <span className="pip-settings-dot" aria-label={t("updates.dot")} /> : null}
              <small>{t(`settings.${section}.about` as MessageKey)}</small>
            </div>
            <span aria-hidden>›</span>
          </div>
        </SettingsButton>
      ))}
    </div>
  );
}

const notify = (body: string) => { toaster.toast({ title: "Steam PiP", body }); };

/** The icon on the menu's rail and its place, and Steam PiP's place among other plugins. */
function Access({ settings, t }: { settings: SettingsStore; t: Text }) {
  const { shortcut, moveFirst } = host;
  const qamShortcut = useSettings(settings).qamShortcut || !shortcut;
  const place = useRef<HTMLElement>(null);
  const busy = useRef(false);
  const [draft, setDraft] = useState<PositionDraft | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [back, setBack] = useState(0);
  const doc = () => place.current?.ownerDocument ?? null;
  const once = async (action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try { await action(); } catch { notify(t("settings.failed")); } finally { busy.current = false; }
  };
  useEffect(() => { setDraft(null); }, [qamShortcut]);
  // Back from the editor, on "Change"; after saving, the rail redraws too.
  useEffect(() => {
    if (!back) return undefined;
    const control = place.current?.querySelector<HTMLElement>('[data-pip-focus="settings-qam-position"]');
    takeFocus(control);
    const position = saved;
    setSaved(null);
    if (position === null || !control) return undefined;
    let cancelled = false;
    void refreshQam(control, () => readQamPosition(control.ownerDocument).position === position - 1).then((updated) => {
      if (!updated && !cancelled) notify(t("settings.qamReopen"));
    });
    return () => { cancelled = true; };
  }, [back]); // eslint-disable-line react-hooks/exhaustive-deps
  const finish = () => { setDraft(null); setBack((count) => count + 1); };
  const edit = () => {
    const current = doc();
    try { if (current) setDraft(readQamPosition(current)); } catch { notify(t("settings.qamOpen")); }
  };
  return (
    <Group title={t("settings.access")} place={place}>
      {shortcut ? (
        <Toggle id="qam" title={t("settings.qamShortcut")} value={qamShortcut} disabled={!shortcut.available()}
          onChange={(enabled) => void once(async () => {
            const current = doc();
            if (current && !(await shortcut.change(current, settings, enabled))) notify(t("settings.qamReopen"));
          })} />
      ) : null}
      {qamShortcut ? (
        <div className="pip-settings-row pip-settings-qam-position">
          <div className="pip-settings-label"><strong>{t("settings.qamPosition")}</strong><small>{t("settings.qamPositionAbout")}</small></div>
          <SettingsButton className="pip-settings-action" focusId="settings-qam-position" disabled={!!draft} onPress={edit}
            style={{ flex: "0 0 auto", width: "auto", whiteSpace: "nowrap", padding: "7px 10px", minHeight: 32 }}>
            {t("settings.change")}
          </SettingsButton>
          {draft ? (
            <PositionEditor initial={draft} onCancel={finish}
              onSave={(position) => { settings.update({ qamPosition: position }); setSaved(position); finish(); }}
              labels={{ up: t("settings.qamUp"), down: t("settings.qamDown"), save: t("settings.save"), cancel: t("settings.cancel") }} />
          ) : null}
        </div>
      ) : null}
      {moveFirst ? (
        <Row title={t("settings.moveFirst")} description={t("settings.moveFirstAbout")}>
          <SettingsButton className="pip-settings-action" focusId="settings-priority"
            onPress={() => void once(async () => notify(t((await moveFirst()) ? "settings.movedFirst" : "settings.moveFirstFailed")))}>
            {t("settings.moveFirstButton")}
          </SettingsButton>
        </Row>
      ) : null}
    </Group>
  );
}

/** Google Chrome, which Spotify and Apple Music need. How it ends is told by a notice. */
function Applications({ t }: { t: Text }) {
  const chrome = useChrome();
  const [asking, setAsking] = useState(false);
  const busy = !chrome || chrome.busy !== "";
  const run = (action: () => Promise<void>) => { setAsking(false); void action().catch(() => notify(t("settings.failed"))); };
  const button = (id: string, label: ReactNode, onPress: () => void) => (
    <SettingsButton className="pip-settings-action" focusId={"settings-chrome-" + id} disabled={busy} onPress={onPress}>{label}</SettingsButton>
  );
  const working = (label: string) => <><span className="pip-settings-chrome-spinner" aria-hidden />{label}</>;
  return (
    <Group title={t("settings.applications")}>
      <div className="pip-settings-row pip-settings-chrome">
        <div className="pip-settings-label">
          <strong>Google Chrome</strong>
          <small>{!chrome ? t("chrome.checking") : chrome.installed ? t("chrome.ready") : t("chrome.needed")}</small>
        </div>
        {chrome && !asking ? (
          <Focusable className="pip-settings-chrome-actions" flow-children="row">
            {chrome.busy === "installing" ? button("install", working(t("chrome.installing")), () => {})
              : chrome.busy === "removing" ? button("remove", working(t("chrome.removing")), () => {})
                : chrome.installed ? button("remove", t("chrome.uninstall"), () => setAsking(true))
                  : button("install", t("chrome.install"), () => run(installChrome))}
          </Focusable>
        ) : null}
        {asking ? (
          <div className="pip-settings-chrome-confirm">
            <p>{t("chrome.warning")}</p>
            <Focusable className="pip-settings-chrome-actions" flow-children="row">
              {button("confirm", t("chrome.confirm"), () => run(uninstallChrome))}
              {button("cancel", t("settings.cancel"), () => setAsking(false))}
            </Focusable>
          </div>
        ) : null}
        {chrome?.problem && !chrome.busy ? (
          <p role="status" className="pip-settings-chrome-message">{t(chrome.problem === "installing" ? "chrome.installFailed" : "chrome.removeFailed")}</p>
        ) : null}
      </div>
    </Group>
  );
}

/** The option a dialog was opened from: Steam may hide the menu a moment as it closes, and the screen would start again at the top. */
let cameFrom: HTMLElement | null = null;
function showNotice(settings: SettingsStore, button: HTMLElement | null): void {
  cameFrom = button;
  showFirstTime(settings, undefined, () => setTimeout(() => {
    if (button?.isConnected) takeFocus(button);
    setTimeout(() => { if (cameFrom === button) cameFrom = null; }, 1000);
  }, 50));
}

function General({ settings, t }: { settings: SettingsStore; t: Text }) {
  const value = useSettings(settings);
  const notice = useRef<HTMLDivElement | null>(null);
  const resumes: ResumeChoice[] = ["ask", "mobile", "web"];
  const slider = (label: string) => ({ label, confirmText: t("panel.confirm"), exitText: t("panel.exit"), adjustText: t("panel.adjust", { label }) });
  return (
    <>
      <Group title={t("settings.language")}>
        <div className="pip-settings-row pip-settings-stacked">
          <Select id="language" label={t("settings.language")} description={t("settings.languageAbout")} value={value.language}
            options={LANGUAGE_CHOICES.map((data) => ({ value: data, label: t(`language.${data}`) }))}
            onChange={(language) => settings.update({ language })} />
        </div>
      </Group>
      <Access settings={settings} t={t} />
      <Group title={t("settings.behavior")}>
        <Toggle id="pip-margin" title={t("settings.keepMargin")} description={t("settings.keepMarginAbout")}
          value={value.keepMargin} onChange={(keepMargin) => settings.update({ keepMargin })} />
        <Toggle id="pip-controls" title={t("settings.touchControls")} description={t("settings.touchControlsAbout")}
          value={value.touchControls} onChange={(touchControls) => settings.update({ touchControls })} />
        <Toggle id="pip-over-menu" title={t("settings.overMenu")} description={t("settings.overMenuAbout")}
          value={value.overMenu} onChange={(overMenu) => settings.update({ overMenu })} />
        <div className="pip-settings-row pip-settings-stacked">
          <Select id="resume" label={t("settings.resume")} description={t("settings.resumeAbout")} value={value.resume}
            options={resumes.map((data) => ({ value: data, label: t(`settings.resume.${data}`) }))}
            onChange={(resume) => settings.update({ resume })} />
        </div>
        <div ref={notice}>
          <Row title={t("settings.padNotice")}>
            <SettingsButton className="pip-settings-action" focusId="settings-pad-notice" style={{ textAlign: "center" }} onPress={() => showNotice(settings, notice.current?.querySelector<HTMLElement>('[data-pip-focus="settings-pad-notice"]') ?? null)}>{t("settings.padNoticeShow")}</SettingsButton>
          </Row>
        </div>
      </Group>
      <Group title={t("settings.appearance")}>
        <Toggle id="dark" title={t("settings.darkMode")} description={t("settings.darkModeAbout")}
          value={value.darkMode} onChange={(darkMode) => settings.update({ darkMode })} />
        <Toggle id="shadow" title={t("settings.shadow")} description={t("settings.shadowAbout")}
          value={value.shadow} onChange={(shadow) => settings.update({ shadow })} />
        {value.shadow ? (
          <div className="pip-settings-shadow-slider">
            <GlassSlider {...slider(t("settings.shadowStrength"))} value={value.shadowStrength} min={20} max={100} step={5}
              onChange={(shadowStrength) => settings.update({ shadowStrength })} />
          </div>
        ) : null}
      </Group>
      <Group title={t("settings.experimental")}>
        <Toggle id="adblock" title={t("settings.adBlock")} description={t("settings.adBlockAbout")}
          value={value.adBlockEnabled} onChange={(adBlockEnabled) => settings.update({ adBlockEnabled })} />
      </Group>
      <Applications t={t} />
    </>
  );
}

const BRANDS: Record<string, [ComponentType, string]> = {
  youtube: [FaYoutube, "#ff0000"], twitch: [FaTwitch, "#9146ff"], kick: [SiKick, "#53fc18"], google: [FaGoogle, "#dadfe5"],
};

function Identity({ name, family }: { name: string; family: string }) {
  const [Icon, color] = BRANDS[family] ?? [FaGlobe, "#a6b5c4"];
  return (
    <span className="pip-settings-identity">
      <span className="pip-settings-logo" aria-hidden style={{ color }}><Icon /></span><span>{name}</span>
    </span>
  );
}

/** One tab's buttons, in the panel's order. With a finger, the arrows at the left drag a row at any
 * time. With the gamepad, the button beside the title turns the rows into things to move: A lifts one,
 * up and down move it, A leaves it and B puts it back; B again, or the same button, ends it. */
function OrderedServices({ settings, trip, tab, title, t }: { settings: SettingsStore; trip: BrowserTrip; tab: Variant; title: string; t: Text }) {
  const value = useSettings(settings);
  const { hiddenServices, sites } = value;
  const root = useRef<HTMLDivElement>(null);
  const lift = useRef<Lift | null>(null);
  const [held, setHeld] = useState<{ from: number; to: number } | null>(null);
  const full = sites.length >= MAX_SITES;
  const [arranging, setArranging] = useState(false);
  const list = tabOrder(value, tab);
  const arrange = (on: boolean) => {
    putDown(false);
    // The switches go: the gamepad waits on the button, which stays.
    if (!on) takeFocus(root.current?.querySelector<HTMLElement>(`[data-pip-focus="settings-order-${tab}"]`));
    setArranging(on);
  };
  // Straight to the first row: that is what the user came to move.
  useLayoutEffect(() => { if (arranging) takeFocus(root.current?.querySelector<HTMLElement>(".pip-settings-lift")); }, [arranging]);
  const rows = () => [...(root.current?.querySelectorAll<HTMLElement>(".pip-settings-service") ?? [])];

  const pick = (index: number, y?: number) => {
    lift.current = liftRow(rows(), index, () => rows()[0]?.ownerDocument.querySelector(".pip-settings-header") ?? null, (to) => setHeld({ from: index, to }), y);
    setHeld({ from: index, to: index });
  };
  const landing = useRef<{ place: number; gap: number; focus: string } | null>(null);
  const putDown = (keep: boolean) => {
    const current = lift.current;
    if (!current) return;
    lift.current = null;
    const place = keep ? current.to : current.from;
    const order = keep ? moved(settings.get(), tab, list[current.from], current.to - current.from) : null;
    // The gamepad stays on the control it was on, now in the row's new place.
    const doc = root.current?.ownerDocument;
    const chosen = doc?.activeElement && rows()[current.from]?.contains(doc.activeElement) ? (doc.activeElement as HTMLElement).dataset.pipFocus : undefined;
    const gap = current.clear();
    landing.current = { place, gap: keep ? gap : 0, focus: chosen ?? "" };
    if (order) settings.update({ order });
    setHeld(null);
  };
  useLayoutEffect(() => {
    const land = landing.current;
    if (!land || held) return;
    landing.current = null;
    const row = rows()[land.place];
    if (land.focus) takeFocus(row?.querySelector<HTMLElement>(`[data-pip-focus="${land.focus}"]`));
    if (Math.abs(land.gap) > 1) row?.animate([{ transform: `translateY(${land.gap}px)` }, { transform: "none" }], { duration: 140, easing: "ease-out" });
  });
  useEffect(() => () => { lift.current?.clear(); lift.current = null; }, []);

  const show = (id: AnyServiceId, shown: boolean) =>
    settings.update({ hiddenServices: shown ? hiddenServices.filter((hidden) => hidden !== id) : [...hiddenServices, id] });
  // true keeps the gamepad on the row while it is being moved.
  const steer = (step: number) => () => {
    const current = lift.current;
    if (!current) return false;
    const to = current.to + step;
    if (step && to >= 0 && to < list.length) current.step(to);
    return true;
  };
  const hooks = { onMoveUp: steer(-1), onMoveDown: steer(1), onMoveLeft: steer(0), onMoveRight: steer(0) };
  return (
    <Focusable ref={root} flow-children="column" className={held ? "pip-settings-moving" : undefined}
      // false lets B go back from the page; anything else would swallow it.
      onCancelButton={() => { if (lift.current) putDown(false); else if (arranging) arrange(false); else return false; return true; }}>
      <Group title={title} action={(
        <SettingsButton className="pip-settings-action pip-settings-icon pip-settings-order" focusId={"settings-order-" + tab} aria-pressed={arranging}
          aria-label={t(arranging ? "order.finish" : "order.start")} onOKActionDescription={t(arranging ? "order.finish" : "order.start")}
          onPress={() => arrange(!arranging)}>
          {arranging ? <DoneIcon size={17} /> : <OrderIcon size={17} />}
        </SettingsButton>
      )}>
        {list.map((id, index) => {
          const site = sites.find((other) => other.id === id);
          const service = SERVICES.find((other) => other.id === id);
          const name = site?.name ?? service?.label ?? t("panel.customUrl");
          const holding = held?.from === index;
          return (
            // The rows stay and their contents change, so that Steam's gamepad order is always the one on screen.
            <Focusable key={index} className={"pip-settings-row pip-settings-service" + (holding ? " pip-settings-held" : "")}
              flow-children="row" navEntryPreferPosition={1}/* the last one: the switch, not the pencil */>
              {arranging ? (
                // Over the whole row. Only the gamepad's A: a finger drags the arrows.
                <Focusable key="lift" className="pip-settings-lift" noFocusRing role="button" aria-label={`${t(holding ? "order.done" : "order.move")}: ${name}`}
                  {...({ "data-pip-focus": "settings-move-" + id, focusable: true, ...hooks } as object)}
                  onOKActionDescription={t(holding ? "order.done" : "order.move")}
                  onCancelActionDescription={t(holding ? "settings.cancel" : "order.finish")}
                  onOKButton={() => { if (lift.current) putDown(true); else pick(index); }}>{null}</Focusable>
              ) : null}
              <div className="pip-settings-grip" aria-hidden
                onPointerDown={(event) => {
                  if (event.button) return;
                  putDown(false);
                  event.preventDefault();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  pick(index, event.clientY);
                }}
                onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) lift.current?.follow(event.clientY); }}
                onPointerUp={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) putDown(true); }}
                onPointerCancel={() => putDown(false)}>
                <MoveIcon size={18} />
              </div>
              <div className="pip-settings-label"><strong>
                {site ? <span className="pip-settings-identity"><SiteIcon site={site} size={20} /><span>{name}</span></span> : <Identity name={name} family={service?.family ?? CUSTOM} />}
              </strong></div>
              {site && !arranging ? (
                <SettingsButton key="edit" className="pip-settings-action pip-settings-icon" focusId={"settings-edit-" + id}
                  aria-label={`${t("sites.edit")}: ${name}`} onPress={() => editSite(settings, site)}><PencilIcon size={15} /></SettingsButton>
              ) : null}
              {arranging ? null : <Switch key="switch" value={!hiddenServices.includes(id)} onChange={(shown) => show(id, shown)} label={name} focusId={"settings-toggle-" + id} />}
              {holding ? <span className="pip-settings-place" aria-live="polite">{held.to + 1}<i>/{list.length}</i></span> : null}
            </Focusable>
          );
        })}
        {/* The TV tab is for the catalog's TV versions only (src/sites.ts). */}
        {arranging || tab === "tv" ? null : full ? (
          <div className="pip-settings-row pip-settings-full"><small>{t("sites.full", { count: MAX_SITES })}</small></div>
        ) : (
          <SettingsButton className="pip-settings-row pip-settings-add" focusId={"settings-add-site-" + tab} onPress={() => void addCurrentSite(settings, trip, tab)}>
            <PlusIcon size={20} /><span>{t("sites.add")}</span>
          </SettingsButton>
        )}
      </Group>
    </Focusable>
  );
}

function Services({ settings, trip, t }: { settings: SettingsStore; trip: BrowserTrip; t: Text }) {
  return (
    <>
      <OrderedServices settings={settings} trip={trip} tab="web" title={t("settings.webVersions")} t={t} />
      <OrderedServices settings={settings} trip={trip} tab="mobile" title={t("settings.mobileVersions")} t={t} />
      <OrderedServices settings={settings} trip={trip} tab="tv" title={t("settings.tvVersions")} t={t} />
    </>
  );
}

/** Sign-in pages: opened in Steam's browser, whose session the PiP shares. */
const ACCOUNTS = [
  { id: "youtube", name: "YouTube", family: "youtube", signIn: "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2F" },
  { id: "twitch", name: "Twitch", family: "twitch", signIn: "https://www.twitch.tv/login" },
  { id: "kick", name: "Kick", family: "kick", signIn: "https://id.kick.com/login" },
  { id: "google", name: "Google", family: "google", signIn: "https://accounts.google.com/" },
] as const;

type SignedIn = Record<string, boolean>;
/** The last answer, to draw at once the next time. */
let lastSignedIn: SignedIn | null = null;
/** Where Google Chrome was last offered: its installation goes on with the menu closed. */
let lastOffered: MusicServiceId | null = null;

/** One account: its name, whether it is signed in, and the one button that applies.
 * ``open``: null while not known yet, undefined when it could not be known (both buttons). */
function AccountRow({ id, identity, open, connecting = false, t, onSignIn, onSignOut }: {
  id: string; identity: ReactNode; open: boolean | null | undefined; connecting?: boolean; t: Text; onSignIn: () => void; onSignOut: () => void;
}) {
  const button = (signedIn: boolean, key: string) => (
    <SettingsButton key={key} className="pip-settings-action" focusId={(signedIn ? "settings-logout-" : "settings-login-") + id}
      data-account-action={signedIn ? "logout" : "login"} onPress={signedIn ? onSignOut : onSignIn}>
      {t(signedIn ? "settings.signOut" : "settings.signIn")}
    </SettingsButton>
  );
  return (
    <div className="pip-settings-row pip-settings-account">
      <div className="pip-settings-label">{identity}{connecting ? <small className="pip-settings-session" role="status">{t("music.connecting")}</small> : open ? <small className="pip-settings-session">{t("settings.sessionOpen")}</small> : null}</div>
      <div className="pip-settings-account-actions">
        {/* The same button turns from one into the other, so the gamepad's focus stays on it. */}
        {connecting ? <span className="pip-settings-chrome-spinner" aria-hidden /> : open === undefined ? [button(false, "one"), button(true, "other")] : open === null ? null : button(open, "one")}
      </div>
    </div>
  );
}

/** Under the account of a service that needs Google Chrome while it is missing: the same offer as on its music screen. */
function ChromeOffer({ t, service, chrome, onInstall, onCancel }: { t: Text; service: string; chrome: ChromeState; onInstall: () => void; onCancel: () => void }) {
  const busy = chrome.busy !== "";
  return (
    <div className="pip-settings-row pip-settings-chrome">
      <div className="pip-settings-label"><strong>Google Chrome</strong><small>{t("chrome.neededToPlay", { service })}</small></div>
      <Focusable className="pip-settings-chrome-actions" flow-children="row">
        <SettingsButton key="install" className="pip-settings-action" focusId="settings-offer-install" disabled={busy} onPress={onInstall}>
          {busy ? <><span className="pip-settings-chrome-spinner" aria-hidden />{t("chrome.installing")}</> : t("chrome.install")}
        </SettingsButton>
        {busy ? null : <SettingsButton key="cancel" className="pip-settings-action" focusId="settings-offer-cancel" onPress={onCancel}>{t("settings.cancel")}</SettingsButton>}
      </Focusable>
      {chrome.problem === "installing" && !busy ? <p role="status" className="pip-settings-chrome-message">{t("chrome.installFailed")}</p> : null}
    </div>
  );
}

function Accounts({ t }: { t: Text }) {
  const busy = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const [signedIn, setSignedIn] = useState(lastSignedIn);
  const [unknown, setUnknown] = useState(false);
  const refresh = () => call<[], SignedIn>("accounts_signed_in").then((answer) => {
    lastSignedIn = answer;
    setSignedIn(answer);
    setUnknown(false);
  }, () => setUnknown(true));
  useEffect(() => (root.current ? onShown(root.current, () => void refresh()) : undefined), []);
  const connecting = useSyncExternalStore(connections.subscribe, () => MUSIC_SERVICES.filter(({ id }) => connections.has(id)).map(({ id }) => id).join());
  const chrome = useChrome();
  const [offering, setOffering] = useState<MusicServiceId | null>(null);
  const offered = offering ?? (chrome?.busy === "installing" ? lastOffered : null);
  const offer = !!chrome && !chrome.installed && chrome.busy !== "removing" && offered !== null;
  const focusOn = (id: string) => takeFocus(root.current?.querySelector<HTMLElement>(`[data-pip-focus="${id}"]`));
  const asked = useRef<MusicServiceId | null>(null);
  useLayoutEffect(() => {
    // To the offer when it is asked for; back to its account when it goes, cancelled or installed.
    const now = offer ? offering : null;
    if (now && now !== asked.current) focusOn("settings-offer-install");
    if (!offer && asked.current) { setOffering(null); focusOn("settings-login-music-" + asked.current); }
    asked.current = now;
  }, [offer, offering]);
  const connected = useRef(connecting);
  useLayoutEffect(() => {
    // While it connects there is no button, and the gamepad falls on the next account's "sign out": bring it back.
    const done = connected.current.split(",").find((id) => id && !connecting.split(",").includes(id));
    connected.current = connecting;
    if (done) focusOn("settings-logout-music-" + done);
  }, [connecting]);
  const openOf = (id: string) => (unknown ? undefined : signedIn?.[id] ?? null);
  const signOut = async (name: string, action: () => Promise<boolean>) => {
    if (busy.current) return;
    busy.current = true;
    const done = await action().catch(() => false);
    busy.current = false;
    void refresh();
    notify(done ? t("settings.signedOut", { name }) : t("settings.signOutFailed"));
  };
  const signInVideo = ({ id, name, signIn: page }: (typeof ACCOUNTS)[number]) => {
    // Google is told the language; Twitch and Kick follow the one Steam's browser asks for.
    const signIn = page.startsWith("https://accounts.google.com/")
      ? `${page}${page.includes("?") ? "&" : "?"}hl=${googleLanguage(currentRegion().language)}` : page;
    const unfollowed = () => Navigation.NavigateToExternalWeb(signIn);
    call<[string, string], { url?: string }>("account_sign_in", id, signIn).then(({ url }) => {
      if (!url) { unfollowed(); return; }
      signInInBrowser(url, "account_signed_in", () => { void refresh(); notify(t("settings.signedIn", { name })); });
    }, unfollowed);
  };
  const signInMusic = (service: MusicServiceId, name: string) => {
    if (service !== "youtube" && chrome && !chrome.installed) { setOffering(lastOffered = service); return; }
    SIGN_IN[service](
      () => isSignedIn(service).then(async (done) => { await refresh(); notify(done ? t("settings.signedIn", { name }) : t("settings.signInFailed")); }),
      () => notify(t("settings.signInFailed")),
    );
  };
  return (
    <div ref={root}>
      <Group title={t("settings.videoAccounts")}>
        {ACCOUNTS.map((account) => (
          <AccountRow key={account.id} id={account.id} open={openOf(account.id)} identity={<Identity name={account.name} family={account.family} />} t={t}
            onSignIn={() => signInVideo(account)}
            onSignOut={() => void signOut(account.name, async () => {
              const result = await call<[string], { ok: boolean }>("account_sign_out", account.id);
              if (account.family === "google" || account.family === "youtube") forgetScreen("youtube");
              return result?.ok === true;
            })} />
        ))}
      </Group>
      <Group title={t("panel.music")}>
        {MUSIC_SERVICES.map(({ id, title, color, icon: Icon }) => (
          <Fragment key={id}>
          <AccountRow id={"music-" + id} open={openOf(ACCOUNT_IDS[id])} connecting={connecting.split(",").includes(id)} t={t}
            identity={(
              <span className="pip-settings-identity">
                <span className="pip-settings-logo" aria-hidden style={{ color }}><Icon size={20} /></span><span>{title}</span>
              </span>
            )}
            onSignIn={() => signInMusic(id, title)} onSignOut={() => void signOut(title, () => signOutMusic(id))} />
          {id === offered && offer ? (
            <ChromeOffer t={t} service={title} chrome={chrome} onCancel={() => setOffering(null)}
              onInstall={() => void installChrome().catch(() => notify(t("chrome.installFailed")))} />
          ) : null}
          </Fragment>
        ))}
      </Group>
      <p className="pip-settings-accounts-note">{t("settings.accountsNote")}</p>
    </div>
  );
}

function Updates({ settings, t }: { settings: SettingsStore; t: Text }) {
  const status = useUpdates();
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const run = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try { await action(); } catch { setMessage(t("settings.failed")); } finally { lock.current = false; setBusy(false); }
  };
  const button = (id: string, label: string, action: () => Promise<void> | void, disabled = false, extra = "") => (
    <SettingsButton className={"pip-settings-action " + extra} focusId={"updates-" + id} disabled={busy || disabled}
      onPress={() => void run(async () => { await action(); })} style={{ width: "100%", minHeight: 36 }}>
      {label}
    </SettingsButton>
  );
  const release = status?.release;
  const state = !status ? t("updates.checking") : status.error === "none" ? t("updates.none")
    : status.error ? t("updates.failed") : t("updates.upToDate");
  return (
    <div className="pip-updates">
      <div className={"pip-settings-card pip-updates-versions" + (release ? " pip-has-update" : "")}>
        <div className="pip-updates-version">
          <small>{t("updates.current")}</small>
          <strong>{status?.current ?? "…"}</strong>
        </div>
        {release ? (
          <>
            <span className="pip-updates-arrow" aria-hidden>→</span>
            <div className="pip-updates-version pip-updates-new">
              <small>{t("updates.new")}</small>
              <strong>{release.version}</strong>
            </div>
          </>
        ) : null}
      </div>
      {release ? (
        <>
          <div className="pip-settings-group">
            <h3>{t("updates.whatsNew")}</h3>
            <div className="pip-settings-card pip-updates-notes"><Notes text={notesToShow(release.notes, languageNow(settings)) || t("updates.defaultNotes")} /></div>
          </div>
          {button("install", asked ? t("updates.confirmOpen") : t("updates.install"), async () => {
            try { await host.installUpdate(release); } catch { setMessage(t("updates.noInstaller")); return; }
            setAsked(true);
            setMessage(t("updates.finish"));
          }, asked, "pip-updates-install")}
          <div className="pip-updates-pair">
            {button("later", t("updates.later"), () => settingsRoute.set("closed"))}
            {button("ignore", t("updates.ignore"), () => ignoreUpdate(release.version))}
          </div>
          <p className="pip-updates-hint">{t("updates.about")}</p>
        </>
      ) : <p className="pip-updates-state">{state}</p>}
      {button("check", busy ? t("updates.checking") : t("updates.check"), async () => { await checkUpdates(true); })}
      {message ? <p role="status" className="pip-updates-message">{message}</p> : null}
    </div>
  );
}

/** The release notes: "- " or "* " lines become points, "#" lines titles, the rest paragraphs. */
function Notes({ text }: { text: string }) {
  const lines = text.replace(/\r/g, "").split("\n").map((line) => line.trim()).filter(Boolean);
  return (
    <>
      {lines.map((line, index) => {
        const point = /^[-*•]\s+/.exec(line);
        const title = /^#+\s*/.exec(line);
        if (point) return <div key={index} className="pip-updates-point">{line.slice(point[0].length)}</div>;
        if (title) return <strong key={index} className="pip-updates-title">{line.slice(title[0].length)}</strong>;
        return <p key={index}>{line}</p>;
      })}
    </>
  );
}

/** Same movement and curve as before: a short slide, sideways. */
function animateEntry(scroller: HTMLElement, previous: SettingsRoute | null, route: SettingsRoute): (() => void) | undefined {
  const view = scroller.ownerDocument.defaultView;
  if (view?.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !scroller.animate) return undefined;
  const distance = previous !== null && route === "menu" ? -10 : 10;
  const frames = [{ opacity: 0, transform: `translateX(${distance}px)` }, { opacity: 1, transform: "translateX(0)" }];
  const options = { duration: 210, easing: "cubic-bezier(.2,.7,.2,1)" };
  const animations = [scroller.animate(frames, options)];
  // The title enters only when the settings open; between sections it stays.
  if (previous === null) {
    const header = [...scroller.ownerDocument.querySelectorAll<HTMLElement>(".pip-settings-header")]
      .find((node) => node.getBoundingClientRect().width > 0);
    if (header?.animate) animations.push(header.animate(frames, options));
  }
  return () => animations.forEach((animation) => animation.cancel());
}

export function SettingsScreen({ settings, trip }: { settings: SettingsStore; trip: BrowserTrip }) {
  const t = useText(settings);
  const route = useSyncExternalStore(settingsRoute.subscribe, settingsRoute.get);
  const scroller = useRef<HTMLDivElement>(null);
  const previous = useRef<SettingsRoute | null>(null);

  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return undefined;
    const from = previous.current;
    previous.current = route;
    // Each page starts on its first option; back on the menu, on the section
    // it came from.
    const target = node.querySelector<HTMLElement>(`[data-pip-focus="settings-section-${from}"]`)
      ?? node.querySelector<HTMLElement>("[data-pip-focus]");
    takeFocus(target);
    return animateEntry(node, from, route);
  }, [route]);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return undefined;
    const visible = (selector: string) => [...node.ownerDocument.querySelectorAll<HTMLElement>(selector)]
      .find((element) => element.getBoundingClientRect().width > 0) ?? null;
    const stopEntry = attachEntryFocus(node, () => (cameFrom && node.contains(cameFrom) ? cameFrom : node.querySelector<HTMLElement>("[data-pip-focus]")));
    const stopReveal = attachReveal(node, () => visible(".pip-settings-header"));
    const stopKeeper = attachFocusKeeper(node);
    return () => { stopEntry(); stopReveal(); stopKeeper(); };
  }, []);

  return (
    <Focusable className="pip-settings-inline" flow-children="column" style={{ width: "100%", minWidth: 0, boxSizing: "border-box", padding: "0 2px" }}
      onCancelButton={(event: { stopPropagation?: () => void }) => { event?.stopPropagation?.(); settingsRoute.back(); }}>
      <style>{panelStyles + settingsStyles}</style>
      <div ref={scroller} className="pip-settings-scroll" data-pip-scroll={"settings-" + route}>
        {route === "general" ? <General settings={settings} t={t} />
          : route === "services" ? <Services settings={settings} trip={trip} t={t} />
            : route === "accounts" ? <Accounts t={t} />
              : route === "updates" ? <Updates settings={settings} t={t} /> : <Menu t={t} />}
      </div>
    </Focusable>
  );
}

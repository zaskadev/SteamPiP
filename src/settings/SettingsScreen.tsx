// The settings screen: a menu of sections and each section's options. Look,
// texts and entry movement as in the previous version of the plugin.
import { Focusable, Navigation, findModuleChild } from "@decky/ui";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties, type ReactNode, type Ref } from "react";
import { GlassSlider } from "../panel/GlassSlider.tsx";
import { SettingsButton } from "./SettingsButton.tsx";
import { call, toaster } from "@decky/api";
import { qamAccessAvailable } from "../qam/access.ts";
import { readQamPosition, type PositionDraft } from "../qam/editor.ts";
import { PositionEditor } from "../qam/PositionEditor.tsx";
import { refreshQam } from "../qam/refresh.ts";
import { changeQamShortcut } from "../qam/shortcut.ts";
import { moveFirstInDecky } from "./decky.ts";
import { installChrome, uninstallChrome, useChrome } from "../music/applemusic.ts";
import { ACCOUNT_IDS, forgetScreen, isSignedIn, SIGN_IN, signOutMusic } from "../music/accounts.ts";
import { signInInBrowser } from "../steam/signIn.ts";
import { MUSIC_SERVICES } from "../music/parts.tsx";
import type { MusicServiceId } from "../music/playback.ts";
import { checkUpdates, ignoreUpdate, installUpdate, useUpdates } from "./updates.ts";
import { FaGlobe, FaGoogle, FaTwitch, FaYoutube, SiKick } from "../panel/icons.tsx";
import { CUSTOM, SERVICES, type AnyServiceId, type Variant } from "../services.ts";
import { attachEntryFocus, attachFocusKeeper, attachReveal, onShown, takeFocus } from "../panel/focus.ts";
import { panelStyles } from "../panel/styles.ts";
import { googleLanguage } from "../i18n/index.ts";
import { useText } from "../i18n/useText.ts";
import { currentRegion } from "../music/region.ts";
import type { MessageKey } from "../i18n/messages.ts";
import { LANGUAGE_CHOICES, type ResumeChoice } from "./schema.ts";
import type { SettingsStore } from "./store.ts";
import { useSettings } from "./useSettings.ts";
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

const Group = ({ title, children, place }: { title: string; children: ReactNode; place?: Ref<HTMLElement> }) => (
  <section ref={place} className="pip-settings-group"><h3>{title}</h3><div className="pip-settings-card">{children}</div></section>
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

/** The menu shortcut, its place on the rail and Steam PiP's place in Decky. */
function Access({ settings, t }: { settings: SettingsStore; t: Text }) {
  const { qamShortcut } = useSettings(settings);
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
      <Toggle id="qam" title={t("settings.qamShortcut")} value={qamShortcut} disabled={!qamAccessAvailable()}
        onChange={(enabled) => void once(async () => {
          const current = doc();
          if (current && !(await changeQamShortcut(current, settings, enabled))) notify(t("settings.qamReopen"));
        })} />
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
      <Row title={t("settings.moveFirst")} description={t("settings.moveFirstAbout")}>
        <SettingsButton className="pip-settings-action" focusId="settings-priority"
          onPress={() => void once(async () => notify(t((await moveFirstInDecky()) ? "settings.movedFirst" : "settings.moveFirstFailed")))}>
          {t("settings.moveFirstButton")}
        </SettingsButton>
      </Row>
    </Group>
  );
}

/** Google Chrome, which Apple Music needs. How it ends is told by a notice. */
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

function General({ settings, t }: { settings: SettingsStore; t: Text }) {
  const value = useSettings(settings);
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

function Services({ settings, t }: { settings: SettingsStore; t: Text }) {
  const { hiddenServices } = useSettings(settings);
  const visibility = (id: AnyServiceId, name: string, family: string) => (
    <Toggle key={id} id={id} title={<Identity name={name} family={family} />} label={name} value={!hiddenServices.includes(id)}
      onChange={(shown) => settings.update({ hiddenServices: shown ? hiddenServices.filter((hidden) => hidden !== id) : [...hiddenServices, id] })} />
  );
  const of = (variant: Variant) => SERVICES.filter((service) => service.variant === variant)
    .map((service) => visibility(service.id, service.label, service.family));
  return (
    <>
      <Group title={t("settings.webVersions")}>{of("web")}{visibility(CUSTOM, t("panel.customUrl"), CUSTOM)}</Group>
      <Group title={t("settings.mobileVersions")}>{of("mobile")}</Group>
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

/** One account: its name, whether it is signed in, and the one button that applies.
 * ``open``: null while not known yet, undefined when it could not be known (both buttons). */
function AccountRow({ id, identity, open, t, onSignIn, onSignOut }: {
  id: string; identity: ReactNode; open: boolean | null | undefined; t: Text; onSignIn: () => void; onSignOut: () => void;
}) {
  const button = (signedIn: boolean, key: string) => (
    <SettingsButton key={key} className="pip-settings-action" focusId={(signedIn ? "settings-logout-" : "settings-login-") + id}
      data-account-action={signedIn ? "logout" : "login"} onPress={signedIn ? onSignOut : onSignIn}>
      {t(signedIn ? "settings.signOut" : "settings.signIn")}
    </SettingsButton>
  );
  return (
    <div className="pip-settings-row pip-settings-account">
      <div className="pip-settings-label">{identity}{open ? <small className="pip-settings-session">{t("settings.sessionOpen")}</small> : null}</div>
      <div className="pip-settings-account-actions">
        {/* The same button turns from one into the other, so the gamepad's focus stays on it. */}
        {open === undefined ? [button(false, "one"), button(true, "other")] : open === null ? null : button(open, "one")}
      </div>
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
  const signInMusic = (service: MusicServiceId, name: string) => SIGN_IN[service](
    () => void isSignedIn(service).then((done) => { void refresh(); notify(done ? t("settings.signedIn", { name }) : t("settings.signInFailed")); }),
    (error) => notify(error instanceof Error && error.message === "no_chrome" ? t("settings.chromeFirst") : t("settings.signInFailed")),
  );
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
          <AccountRow key={id} id={"music-" + id} open={openOf(ACCOUNT_IDS[id])} t={t}
            identity={(
              <span className="pip-settings-identity">
                <span className="pip-settings-logo" aria-hidden style={{ color }}><Icon size={20} /></span><span>{title}</span>
              </span>
            )}
            onSignIn={() => signInMusic(id, title)} onSignOut={() => void signOut(title, () => signOutMusic(id))} />
        ))}
      </Group>
      <p className="pip-settings-accounts-note">{t("settings.accountsNote")}</p>
    </div>
  );
}

function Updates({ t }: { t: Text }) {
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
            <div className="pip-settings-card pip-updates-notes"><Notes text={release.notes || t("updates.defaultNotes")} /></div>
          </div>
          {button("install", asked ? t("updates.confirmOpen") : t("updates.install"), async () => {
            try { await installUpdate(release); } catch { setMessage(t("updates.noInstaller")); return; }
            setAsked(true);
            setMessage(t("updates.finishInDecky"));
          }, asked, "pip-updates-install")}
          <div className="pip-updates-pair">
            {button("later", t("updates.later"), () => settingsRoute.set("closed"))}
            {button("ignore", t("updates.ignore"), () => ignoreUpdate(release.version))}
          </div>
          <p className="pip-updates-hint">{t("updates.deckyAsks")}</p>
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

export function SettingsScreen({ settings }: { settings: SettingsStore }) {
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
    const stopEntry = attachEntryFocus(node, () => node.querySelector<HTMLElement>("[data-pip-focus]"));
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
          : route === "services" ? <Services settings={settings} t={t} />
            : route === "accounts" ? <Accounts t={t} />
              : route === "updates" ? <Updates t={t} /> : <Menu t={t} />}
      </div>
    </Focusable>
  );
}

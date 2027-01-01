// The trip between the PiP and Steam's browser, both ways.
//
// To the browser: the PiP closes and Steam's browser opens straight on a black
// curtain. The site loads behind it (web version, same colour preference, at
// the second the PiP was at, in fullscreen if it was), and the curtain fades out
// only once the video shows exactly as it must (playing, or paused if it was).
//
// Back: the floating «Restore in PiP» button does the same in reverse (the PiP
// prepares hidden while the browser keeps playing). Leaving the browser any
// other way (B) offers to continue in the PiP from where it was.
//
// Only while a browser is being followed does the interface listen for its
// notes (one event); nothing runs otherwise.
import { addEventListener, call, removeEventListener } from "../api.ts";
import { showModal } from "@decky/ui";
import type { ReactElement } from "react";
import { CUSTOM, getService, serviceForUrl, type AnyServiceId, type Variant } from "../services.ts";
import { tabOrder } from "../settings/order.ts";
import { belongsTo, engineOf, type Site } from "../sites.ts";
import type { PipController, Start } from "../pip/controller.ts";
import type { ResumeChoice } from "../settings/schema.ts";
import type { SettingsStore } from "../settings/store.ts";
import { textNow } from "../i18n/useText.ts";
import { leaveSteamBrowser, onSteamBrowser, openSteamBrowser } from "../steam/steam.ts";
import type { PageSource } from "../logos.ts";
import { SiteIcon, focusedLogoStyles } from "../panel/SiteIcon.tsx";
import { FaDesktop, FaMobileAlt } from "../panel/icons.tsx";
import { brandOf, ChoiceButton, ChoiceModal } from "./ChoiceModal.tsx";

const EVENT = "steampip_browser";

/** What the page says about its video. */
export interface PageState {
  url?: string;
  time?: number | null;
  paused?: boolean | null;
  live?: boolean;
  fullscreen?: boolean;
  video?: boolean;
}
/** The page the user is looking at, to save it as a site. */
export interface CurrentPage { url: string; name: string; source?: PageSource }
interface Note { token: string; kind: "restore" | "hidden" | "closed"; state: PageState }
type Ok = { ok: boolean };
type Target = { service: AnyServiceId; url: string };

interface Trip {
  token: string;
  /** The PiP service it came from: decides the version offered on return. */
  serviceId: AnyServiceId;
  phase: "going" | "open" | "returning";
}

function newToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Shows a dialog and resolves with its answer (null: cancelled). */
function ask<T>(render: (answer: (value: T | null) => void) => ReactElement): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false;
    let modal: { Close(): void } | undefined;
    const answer = (value: T | null) => {
      if (settled) return;
      settled = true;
      modal?.Close();
      resolve(value);
    };
    modal = showModal(render(answer));
  });
}

export function createBrowserTrip(pip: PipController, settings: SettingsStore) {
  let trip: Trip | null = null;
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((listener) => listener());

  const listener = (note: Note) => { void onNote(note); };

  function follow(token: string, serviceId: AnyServiceId): Trip {
    end();
    trip = { token, serviceId, phase: "going" };
    addEventListener(EVENT, listener);
    return trip;
  }

  /** Stops following the browser and frees its page. */
  function end(): void {
    const current = trip;
    if (!current) return;
    trip = null;
    changed();
    removeEventListener(EVENT, listener);
    void call<[string], Ok>("browser_release", current.token);
  }

  function setPhase(current: Trip, phase: Trip["phase"]): void {
    current.phase = phase;
    changed();
  }

  const live = (current: Trip) => trip === current;

  /** Opens Steam's browser prepared for ``target``; false if it could not. */
  async function openBrowser(current: Trip, target: Target, curtain: string | null = null, closePip = false): Promise<boolean> {
    const t = textNow(settings);
    const s = settings.get();
    const first = await call<[string, string, string | null], Ok & { url?: string }>("browser_page", current.token, target.url, curtain);
    if (!live(current) || !first?.ok || !first.url) return false;
    openSteamBrowser(first.url);
    if (closePip) pip.close();
    const opened = await call<[string, string, string, boolean, number, string, string, string | null, boolean], Ok>(
      "browser_open", current.token, target.service, target.url, s.darkMode, s.volume, t("browser.restore"), t("browser.restoring"), curtain, s.adBlockEnabled);
    return live(current) && opened?.ok === true;
  }

  /** The panel's browser button. */
  async function toBrowser(): Promise<void> {
    if (trip?.phase === "going") return;
    const pipToken = pip.token();
    if (!pipToken) { await pickPlatform(); return; }
    const { serviceId, url: pipUrl } = pip.get();
    const snapshot = (await call<[string], Ok & { state?: PageState }>("pip_snapshot", pipToken))?.state ?? null;
    const from = snapshot?.url?.startsWith("http") ? snapshot.url : pipUrl;
    const video = snapshot?.video === true;
    const target = await call<[string, string, number | null], Target>(
      "handoff_browser_target", from, engineOf(serviceId ?? CUSTOM, from), video ? snapshot?.time ?? null : null);
    const current = follow(newToken(), serviceId ?? "custom");
    const curtain = textNow(settings)("browser.opening");
    if (!await openBrowser(current, target, curtain, true)) {
      if (live(current)) { end(); leaveSteamBrowser(); }
      return;
    }
    let fullscreen = false;
    if (video) {
      const shown = await call<[string, number | null, boolean], Ok & { fullscreen?: boolean }>(
        "browser_present", current.token, snapshot?.time ?? null, snapshot?.fullscreen === true);
      if (!live(current)) return;
      fullscreen = shown?.fullscreen === true;
    }
    const playing = video ? snapshot?.paused !== true : null;
    await call<[string, number | null, boolean | null], Ok>("browser_go", current.token, video ? snapshot?.time ?? null : null, playing);
    if (!live(current)) return;
    setPhase(current, "open");
    await call<[string, boolean, boolean | null], Ok>("browser_uncurtain", current.token, fullscreen, playing);
  }

  /** No PiP open: choose what to open in the browser. */
  async function pickPlatform(): Promise<void> {
    const t = textNow(settings);
    const { sites, order, hiddenServices } = settings.get();
    // In the panel's order; of the catalog, only the web versions, hidden or not.
    const choices: { id: AnyServiceId; label: string; url: string; site?: Site }[] = [
      ...tabOrder({ sites, order }, "web"), ...tabOrder({ sites, order }, "mobile"),
    ].flatMap((id) => {
      const service = getService(id), site = sites.find((other) => other.id === id);
      if (service) return service.variant === "web" ? [{ id, label: service.label, url: service.home }] : [];
      return site && !hiddenServices.includes(id) ? [{ id, label: site.name, url: site.url, site }] : [];
    });
    const chosen = await ask<AnyServiceId>((answer) => (
      <ChoiceModal title={t("browser.pickTitle")} cancelText={t("browser.close")} onCancel={() => answer(null)}>
        <style>{focusedLogoStyles(".pip-choice-button")}</style>
        {choices.map((service, index) => (
          <ChoiceButton key={service.id} brand={brandOf(service.id)} color={service.site?.color}
            icon={service.site ? () => <SiteIcon site={service.site!} size={22} /> : undefined} preferredFocus={index === 0}
            onClick={() => answer(service.id)}>
            {service.label}
          </ChoiceButton>
        ))}
      </ChoiceModal>
    ));
    const service = choices.find((choice) => choice.id === chosen);
    if (!service) return;
    const current = follow(newToken(), service.id);
    if (!await openBrowser(current, { service: engineOf(service.id, service.url) as AnyServiceId, url: service.url })) {
      if (live(current)) { end(); leaveSteamBrowser(); }
      return;
    }
    await call<[string, null, null], Ok>("browser_go", current.token, null, null);
    if (live(current)) setPhase(current, "open");
  }

  /** Where the PiP goes on return; a site of the user's keeps its button while the page is still in it. */
  async function pipTarget(url: string, serviceId: AnyServiceId, variant: Variant): Promise<Target> {
    const target = await call<[string, string, Variant], Target>("handoff_pip_target", url, serviceId, variant);
    const site = settings.get().sites.find((other) => other.id === serviceId);
    return site && belongsTo(site, target.url) ? { ...target, service: site.id } : target;
  }

  async function onNote(note: Note): Promise<void> {
    const current = trip;
    if (!current || !note || note.token !== current.token) return;
    if (note.kind === "restore") {
      if (current.phase === "open") await restore(current, note.state ?? {});
      return;
    }
    // Hidden while Steam still shows the browser (screen off…): nothing to do.
    if (note.kind === "hidden" && onSteamBrowser()) return;
    if (current.phase === "returning") return;
    if (current.phase === "going") { end(); return; }
    end();
    await offerReturn(current.serviceId, note.state ?? {});
  }

  /** «Restore in PiP» was pressed: the PiP takes over without a cut. */
  async function restore(current: Trip, state: PageState): Promise<void> {
    setPhase(current, "returning");
    const variant = await chooseVersion(current.serviceId, false);
    if (!live(current)) return;
    if (!variant || !state.url) {
      setPhase(current, "open");
      void call<[string], Ok>("browser_reset_button", current.token);
      return;
    }
    const target = await pipTarget(state.url, current.serviceId, variant);
    if (!live(current)) return;
    settings.update({ activeService: target.service });
    const opened = await pip.open(target.service, target.url, {
      ...startOf(state),
      handover: async () => {
        if (!live(current)) return undefined;
        const held = await call<[string], Ok & { state?: PageState }>("browser_hold", current.token);
        if (live(current)) { leaveSteamBrowser(); end(); }
        return held?.state?.time ?? undefined;
      },
    });
    if (!opened && live(current)) {
      setPhase(current, "open");
      void call<[string], Ok>("browser_reset_button", current.token);
    }
  }

  /** The browser was left without the button: offer to continue in the PiP. */
  async function offerReturn(serviceId: AnyServiceId, state: PageState): Promise<void> {
    if (!state.url?.startsWith("http")) return;
    const variant = await chooseVersion(serviceId, true);
    if (!variant) return;
    const target = await pipTarget(state.url, serviceId, variant);
    settings.update({ activeService: target.service });
    await pip.open(target.service, target.url, startOf(state));
  }

  /**
   * Web or mobile for the PiP, following the «resume» setting; ``confirm``
   * asks first even when the version is fixed. Null: the user said no.
   */
  async function chooseVersion(serviceId: AnyServiceId, confirm: boolean): Promise<Variant | null> {
    const t = textNow(settings);
    const twoVersions = !!getService(serviceId)?.counterpart;
    const preference: ResumeChoice = settings.get().resume;
    const brand = brandOf(serviceId);
    if (twoVersions && preference === "ask") {
      return ask<Variant>((answer) => (
        <ChoiceModal title={t("resume.chooseTitle")} description={t("resume.chooseText")} brand={brand}
          cancelText={t("resume.cancel")} onCancel={() => answer(null)}>
          <ChoiceButton brand={brand} icon={FaMobileAlt} preferredFocus onClick={() => answer("mobile")}>{t("resume.mobile")}</ChoiceButton>
          <ChoiceButton brand={brand} icon={FaDesktop} onClick={() => answer("web")}>{t("resume.web")}</ChoiceButton>
        </ChoiceModal>
      ));
    }
    // A site of the user's comes back in the version it was saved in.
    const site = settings.get().sites.find((other) => other.id === serviceId);
    const variant: Variant = site ? serviceForUrl(site.url)?.variant ?? "web" : twoVersions && preference === "mobile" ? "mobile" : "web";
    if (!confirm) return variant;
    const text = !twoVersions ? t("resume.confirmText") : variant === "mobile" ? t("resume.confirmMobile") : t("resume.confirmWeb");
    return ask<Variant>((answer) => (
      <ChoiceModal title={t("resume.confirmTitle")} description={text} brand={brand}
        cancelText={t("resume.cancel")} onCancel={() => answer(null)}>
        <ChoiceButton brand={brand} icon={variant === "mobile" ? FaMobileAlt : FaDesktop} preferredFocus
          onClick={() => answer(variant)}>{t("resume.accept")}</ChoiceButton>
      </ChoiceModal>
    ));
  }

  /** The page in the browser opened from here or, without one, in the PiP; null when there is none. */
  async function currentPage(): Promise<CurrentPage | null> {
    const pipToken = pip.token();
    const source: PageSource | null = trip?.phase === "open" && onSteamBrowser() ? { where: "browser", token: trip.token }
      : pipToken ? { where: "pip", token: pipToken } : null;
    if (!source) return null;
    try {
      const answer = await call<[string], Ok & { page?: CurrentPage | null }>(source.where === "browser" ? "browser_current" : "pip_page", source.token);
      return answer?.page ? { ...answer.page, source } : null;
    } catch {
      return null;
    }
  }

  return {
    toBrowser,
    currentPage,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** The service the open browser was entered from, or null. */
    openService: (): AnyServiceId | null => (trip?.phase === "open" ? trip.serviceId : null),
    dispose: end,
  };
}

/** Where the PiP should start, from what the browser said. */
function startOf(state: PageState): Start {
  return {
    video: state.video === true,
    seconds: state.live ? null : state.time ?? null,
    fullscreen: state.fullscreen === true,
    play: state.paused !== true,
  };
}

export type BrowserTrip = ReturnType<typeof createBrowserTrip>;

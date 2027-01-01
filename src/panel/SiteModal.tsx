// The dialog that saves a site in the panel, or changes or removes a saved one.
// Opened from "Other URL" and from Settings > Services.
import { Focusable, TextField, showModal } from "@decky/ui";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { textNow } from "../i18n/useText.ts";
import { SettingsButton } from "../settings/SettingsButton.tsx";
import type { SettingsStore } from "../settings/store.ts";
import { ChoiceButton, ModalActions, PluginModal, siteBadge } from "../browser/ChoiceModal.tsx";
import type { BrowserTrip, CurrentPage } from "../browser/trip.tsx";
import { DEFAULT_COLOR, MAX_NAME, SITE_COLORS, frontPage, nameFor, newSite, siteHost, siteTabOf, type Site, type SiteIconChoice } from "../sites.ts";
import type { Variant } from "../services.ts";
import { findLogo, keepLogo, logoOf } from "../logos.ts";
import { SiteIcon } from "./SiteIcon.tsx";
import { currentTab } from "./memory.ts";
import { customAddress } from "./customAddress.ts";

const styles = `
.pip-site-colors {display:grid;grid-template-columns:repeat(10,1fr);justify-items:center;gap:9px 0;padding:4px 0}
@media(max-height:640px) {.pip-site-colors{gap:7px 0}.pip-site-color[class]{width:28px;height:28px;font-size:15px}}
.pip-site-color {box-sizing:border-box;width:34px;height:34px;border-radius:50%;background:var(--pip-site-color);border:1px solid #ffffff30;display:flex;align-items:center;justify-content:center;color:#10161c;font-size:18px;font-weight:800;line-height:1;cursor:pointer}
.pip-site-fields {display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:12px}
.pip-site-choices {display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px}
.pip-site-tab {display:flex;align-items:center;gap:12px}
.pip-site-tab .pip-choice-label {margin:0}
.pip-site-icons {display:flex;gap:6px;margin-left:auto;flex:0 0 auto}
.pip-site-icons .pip-site-choice {padding:7px 10px;font-size:12px}
.pip-site-choice {box-sizing:border-box;min-width:0;padding:9px 10px;border-radius:9px;border:1px solid #ffffff22;background:#ffffff0d;color:#c6d0da;font-size:13px;font-weight:600;line-height:1.3;text-align:center;cursor:pointer}
.pip-site-choice[aria-checked="true"] {border-color:#ffffff8c;background:#ffffff26;color:#fff}
.pip-site-choice:is(.gpfocus,:focus,:hover,[data-focused="true"]) {background:#fff;color:#1a1f26}
.pip-site-color:is(.gpfocus,:focus,:hover,[data-focused="true"]) {outline:3px solid #fff;outline-offset:3px}
`;

/** `page`: the one the user has open, filled in so that nothing has to be typed. */
export function SiteModal({ settings, site, address = "", page, inTab, closeModal }: {
  settings: SettingsStore; site?: Site; address?: string; page?: CurrentPage; inTab?: Variant; closeModal?: () => void;
}) {
  const t = textNow(settings);
  const [typed, setTyped] = useState(site?.url ?? page?.url ?? address);
  const [name, setName] = useState(site?.name ?? [...(page?.name ?? "").trim()].slice(0, MAX_NAME).join(""));
  const [tab, setTab] = useState(site?.tab ?? siteTabOf(inTab ?? currentTab()));
  const [color, setColor] = useState(site?.color ?? DEFAULT_COLOR);
  const url = customAddress(typed);
  const front = page ? frontPage(page.url) : null;
  const choice = (label: string, value: string) => (
    <SettingsButton className="pip-site-choice" role="radio" aria-checked={typed === value} onPress={() => setTyped(value)}>{label}</SettingsButton>
  );
  // The logo of the address written: at once for the one it opens with, and after a pause while typing.
  const [icon, setIcon] = useState<SiteIconChoice>(site?.icon ?? "logo");
  const [logo, setLogo] = useState<string | null>(site ? logoOf(site.id) ?? null : null);
  const host = url ? siteHost(url) : "";
  const seen = useRef(site && logoOf(site.id) ? siteHost(site.url) : "");
  useEffect(() => {
    if (host === seen.current) return undefined;
    let left = false;
    const first = !seen.current && (site || page);
    const timer = setTimeout(() => {
      seen.current = host;
      setLogo(null);
      if (!url || !host.includes(".")) return;
      void findLogo(url, page && siteHost(page.url) === host ? page.source : undefined).then((image) => { if (!left) setLogo(image); });
    }, first ? 0 : 900);
    return () => { left = true; clearTimeout(timer); };
  }, [host]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = { id: site?.id ?? "site_new" as const, name: name.trim() || (url && nameFor(url)) || "?", color, icon };
  const Badge = () => <SiteIcon site={shown} logo={logo} size={26} />;
  const iconChoice = (label: string, value: SiteIconChoice) => (
    <SettingsButton className="pip-site-choice" role="radio" aria-checked={icon === value} onPress={() => setIcon(value)}>{label}</SettingsButton>
  );
  const save = () => {
    if (!url) return;
    const made = newSite(url, name, color, icon, tab);
    const id = site?.id ?? made.id;
    if (logo !== (logoOf(id) ?? null)) keepLogo(id, logo);
    settings.update(({ sites, order }) => ({
      // In its new tab it goes last, like a new one.
      order: site && site.tab !== tab ? order.filter((other) => other !== site.id) : order,
      sites: site ? sites.map((other) => (other.id === site.id ? { ...made, id: site.id } : other)) : [...sites, made],
    }));
    closeModal?.();
  };
  const remove = site ? () => { closeModal?.(); askRemove(settings, site); } : undefined;
  const cancel = () => closeModal?.();
  return (
    <PluginModal wide overPip title={t(site ? "sites.editTitle" : "sites.addTitle")} badge={siteBadge(color, Badge)} onCancel={cancel} aside={logo ? (
      <Focusable className="pip-site-icons" flow-children="row" role="radiogroup" aria-label={t("sites.icon")}>
        {iconChoice(t("sites.logo"), "logo")}
        {iconChoice(t("sites.letter"), "letter")}
      </Focusable>
    ) : null} footer={(
      <ModalActions>
        <ChoiceButton main disabled={!url} onClick={save}>{t("settings.save")}</ChoiceButton>
        {remove ? <ChoiceButton onClick={remove}>{t("sites.remove")}</ChoiceButton> : null}
        <ChoiceButton onClick={cancel}>{t("settings.cancel")}</ChoiceButton>
      </ModalActions>
    )}>
      <style>{styles}</style>
      <Focusable className="pip-site-fields" flow-children="row">
        <div>
          <div className="pip-choice-label">{t("sites.address")}</div>
          <TextField {...{ spellCheck: false }} aria-label={t("sites.address")} value={typed} placeholder="example.com" onChange={(event) => setTyped(event.target.value)} />
        </div>
        <div>
          <div className="pip-choice-label">{t("sites.name")}</div>
          <TextField {...{ spellCheck: false }} aria-label={t("sites.name")} value={name} placeholder={url ? nameFor(url) : ""}
            onChange={(event) => setName([...event.target.value].slice(0, MAX_NAME).join(""))} />
        </div>
      </Focusable>
      {page ? (
        <div>
          <small className="pip-choice-note">{t("sites.detected")}</small>
          {front ? (
            <Focusable className="pip-site-choices" flow-children="row" role="radiogroup" aria-label={t("sites.address")}>
              {choice(t("sites.thisPage"), page.url)}
              {choice(t("sites.frontPage"), front)}
            </Focusable>
          ) : null}
        </div>
      ) : null}
      <div>
        <div className="pip-choice-label">{t("sites.color")}</div>
        <Focusable className="pip-site-colors" flow-children="grid" role="radiogroup" aria-label={t("sites.color")}>
          {SITE_COLORS.map((option, index) => (
            <SettingsButton key={option} className="pip-site-color" role="radio" aria-checked={option === color}
              aria-label={`${t("sites.color")} ${index + 1}`} style={{ "--pip-site-color": option } as CSSProperties} onPress={() => setColor(option)}>
              {option === color ? "✓" : null}
            </SettingsButton>
          ))}
        </Focusable>
      </div>
      <div className="pip-site-tab">
        <div className="pip-choice-label">{t("sites.tab")}</div>
        <Focusable className="pip-site-icons" flow-children="row" role="radiogroup" aria-label={t("sites.tab")}>
          {(["web", "mobile"] as const).map((option) => (
            <SettingsButton key={option} className="pip-site-choice" role="radio" aria-checked={tab === option} onPress={() => setTab(option)}>
              {option === "web" ? "Web" : t("variant.mobile")}
            </SettingsButton>
          ))}
        </Focusable>
      </div>
      <small className="pip-choice-note">{t("sites.notice")}</small>
    </PluginModal>
  );
}

export function RemoveSiteModal({ settings, site, closeModal }: { settings: SettingsStore; site: Site; closeModal?: () => void }) {
  const t = textNow(settings);
  const cancel = () => closeModal?.();
  const remove = () => { settings.update(({ sites }) => ({ sites: sites.filter((other) => other.id !== site.id) })); keepLogo(site.id, null); closeModal?.(); };
  return (
    <PluginModal overPip title={t("sites.removeTitle", { name: site.name })} description={t("sites.removeText")} badge={siteBadge(site.color, () => <SiteIcon site={site} size={26} />)}
      onCancel={cancel} footer={(
        <ModalActions preferredFocus>
          <ChoiceButton main onClick={remove}>{t("sites.remove")}</ChoiceButton>
          <ChoiceButton preferredFocus onClick={cancel}>{t("settings.cancel")}</ChoiceButton>
        </ModalActions>
      )} />
  );
}

export const addSite = (settings: SettingsStore, address?: string) => { showModal(<SiteModal settings={settings} address={address} />); };
let looking = false;
/** Adds a site starting from the page that is open, if there is one. */
export async function addCurrentSite(settings: SettingsStore, trip: BrowserTrip, inTab?: Variant): Promise<void> {
  if (looking) return;
  looking = true;
  try {
    const page = await trip.currentPage();
    showModal(<SiteModal settings={settings} page={page ?? undefined} inTab={inTab} />);
  } finally { looking = false; }
}
export const editSite = (settings: SettingsStore, site: Site) => { showModal(<SiteModal settings={settings} site={site} />); };
const askRemove = (settings: SettingsStore, site: Site) => { showModal(<RemoveSiteModal settings={settings} site={site} />); };

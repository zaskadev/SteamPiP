// The user's own sites: addresses saved in the panel with a name and a colour.
// They behave as one more service, but live in the settings, not in the catalog.
import { serviceForUrl, type Variant } from "./services.ts";

export type SiteId = `site_${string}`;
export type SiteIconChoice = "logo" | "letter";
export interface Site {
  id: SiteId;
  name: string;
  url: string;
  color: string; // #rrggbb
  /** What its button shows; a site without a logo shows the letter anyway. */
  icon: SiteIconChoice;
  /** The tab of the panel it is in. Only a place: the page opens the same in both. */
  tab: SiteTab;
}
/** The TV tab holds only the catalog's TV versions: a site is never made a TV app. */
export type SiteTab = Exclude<Variant, "tv">;
export const siteTabOf = (tab: Variant): SiteTab => (tab === "mobile" ? "mobile" : "web");

/** Few enough for the settings file (64 KB, backend/settings.py) even with the longest addresses. */
export const MAX_SITES = 20;
export const MAX_NAME = 24;
export const SITE_COLORS = [
  "#ef4444", "#f97316", "#f59e0b", "#facc15", "#a3e635", "#4ade80", "#10b981", "#2dd4bf", "#22d3ee", "#60a5fa",
  "#2563eb", "#818cf8", "#a855f7", "#e879f9", "#f472b6", "#fb7185", "#c08457", "#94a3b8", "#cbd5e1", "#ffffff",
] as const;
export const DEFAULT_COLOR = "#2dd4bf";

export function isSafeWebAddress(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 2048) return false;
  try {
    const { protocol, hostname } = new URL(url);
    // Steam's browser takes "some words" as a host, with %20 for the spaces.
    return (protocol === "https:" || protocol === "http:") && !/[%\s]/.test(hostname);
  } catch {
    return false;
  }
}

export const isSiteId = (id: unknown): id is SiteId => typeof id === "string" && /^site_[a-z0-9]{1,32}$/.test(id);

/** "https://www.example.com/x" → "example.com": the name when the user gives none. */
export function siteHost(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** The name a site gets when none is written: "www.rtve.es" → "Rtve". */
export function nameFor(url: string): string {
  const host = siteHost(url), parts = host.split(".");
  if (parts.length < 2 || /[\d\]]$/.test(host)) return host;
  // Two-part endings such as co.uk or com.br.
  const last = parts.length > 2 && /^(com?|org|net|gov|edu|ac)$/.test(parts[parts.length - 2]) ? 3 : 2;
  const name = parts[parts.length - last];
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** The site's front page, or null when the address already is it. */
export function frontPage(url: string): string | null {
  try {
    const { origin, pathname, search, hash } = new URL(url);
    return pathname === "/" && !search && !hash ? null : `${origin}/`;
  } catch {
    return null;
  }
}

/** Cuts by characters, never through the middle of an emoji. */
const shortName = (name: string) => [...name.trim()].slice(0, MAX_NAME).join("").trim();

export function newSite(url: string, name: string, color: string, icon: SiteIconChoice = "logo", tab: SiteTab = "web"): Site {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const id = `site_${[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")}` as const;
  return { id, url, name: shortName(name) || shortName(nameFor(url)), color, icon, tab };
}

/** Saved sites as they must be: anything damaged, repeated or over the limit is dropped. */
export function normalizeSites(raw: unknown): Site[] {
  if (!Array.isArray(raw)) return [];
  const sites = new Map<string, Site>();
  for (const value of raw as Array<Partial<Site> | null>) {
    if (sites.size >= MAX_SITES) break;
    if (!value || !isSiteId(value.id) || sites.has(value.id) || !isSafeWebAddress(value.url)) continue;
    const url = new URL(value.url).href;
    if (url.length > 2048) continue;
    sites.set(value.id, {
      id: value.id, url,
      name: shortName(typeof value.name === "string" ? value.name : "") || shortName(nameFor(url)),
      color: typeof value.color === "string" && /^#[0-9a-f]{6}$/i.test(value.color) ? value.color : DEFAULT_COLOR,
      icon: value.icon === "letter" ? "letter" : "logo",
      tab: value.tab === "mobile" ? "mobile" : "web",
    });
  }
  return [...sites.values()];
}

/** The catalog service that knows how to treat an address opened from ``id``
 * (a saved YouTube channel needs what YouTube needs), or ``id`` itself. */
export function engineOf(id: string, url: string): string {
  return isSiteId(id) ? serviceForUrl(url)?.id ?? "custom" : id;
}

/** Whether ``url`` is still in the site the user saved (or in its mobile or web version). */
export function belongsTo(site: Site, url: string): boolean {
  const family = serviceForUrl(site.url)?.family;
  return family ? serviceForUrl(url)?.family === family : siteHost(url) === siteHost(site.url);
}

const samePage = (a: string, b: string) => a.replace(/#.*$/, "").replace(/\/$/, "") === b.replace(/#.*$/, "").replace(/\/$/, "");
/** The site that already takes the user to ``url``: that very page or, for one saved by its front page, any page of the same web. */
export function savedSite(sites: readonly Site[], url: string): Site | undefined {
  if (!url) return undefined;
  return sites.find((site) => samePage(site.url, url)) ?? sites.find((site) => !frontPage(site.url) && siteHost(site.url) === siteHost(url));
}

/** The site's colour as the soft light of its button. */
export const tintOf = (color: string) => `${color}38`;

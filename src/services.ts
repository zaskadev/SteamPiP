// The one place that knows what each video service is. Everything else asks
// here instead of guessing from pieces of a URL.
import type { SiteId } from "./sites.ts";
import catalog from "../shared/services.json" with { type: "json" };

export type ServiceId =
  | "youtube" | "twitch_web" | "kick_web" | "google"
  | "youtube_mobile" | "twitch_mobile" | "kick_mobile"
  | "youtube_tv" | "twitch_tv";
/** The panel's tabs. The TV versions are made for the gamepad (arrows, OK, back). */
export type Variant = "web" | "mobile" | "tv";
export const VARIANTS: readonly Variant[] = ["web", "mobile", "tv"];
export type Identity = "mobile" | "tv" | "steam";

export interface Service {
  id: ServiceId;
  family: string;
  variant: Variant;
  label: string;
  home: string;
  hosts: string[];
  identity: Identity;
  counterpart: ServiceId | null;
  defaults: { size: number; zoom: number };
  /** Limits for the width the page is laid out at (see shared/services.json). */
  layoutWidth?: { min?: number; max?: number };
  /** A TV version: the key each gamepad action is sent as (see shared/services.json). */
  tvKeys?: Partial<Record<TvAction, number | [number, number]>>;
}

/** What the gamepad can ask a TV version for. */
export type TvAction = "up" | "down" | "left" | "right" | "enter" | "back" | "home" | "search" | "prev" | "next" | "rewind" | "forward" | "playpause";

/** A user-typed address. Not a catalog service: it has no counterpart.
 * The addresses the user saves in the panel are in src/sites.ts. */
export const CUSTOM = "custom";
export type AnyServiceId = ServiceId | typeof CUSTOM | SiteId;

export const SERVICES: readonly Service[] = catalog.services as Service[];
const byId = new Map<string, Service>(SERVICES.map((service) => [service.id, service]));

export function getService(id: string | null | undefined): Service | undefined {
  return id ? byId.get(id) : undefined;
}

export function isServiceId(id: unknown): id is ServiceId {
  return typeof id === "string" && byId.has(id);
}

function parse(url: string): URL | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The catalog service an address belongs to. Some services share their hosts
 * (Kick web and mobile): `preferred` breaks the tie, otherwise web wins.
 */
export function serviceForUrl(url: string, preferred?: string): Service | undefined {
  const host = parse(url)?.hostname.toLowerCase();
  if (!host) return undefined;
  const matches = SERVICES.filter((service) => service.hosts.includes(host));
  return matches.find((service) => service.id === preferred)
    ?? matches.find((service) => service.variant === "web")
    ?? matches[0];
}

/** The same family in the requested variant (itself when already there). */
export function variantOf(service: Service, variant: Variant): Service | undefined {
  if (service.variant === variant) return service;
  const other = getService(service.counterpart);
  return other?.variant === variant ? other : undefined;
}

/**
 * Rewrite an address of `from` so it opens the same content in `to`
 * (for example a YouTube video in the mobile site). Path, query and
 * fragment are kept; only the host changes, plus youtu.be short links.
 */
export function moveUrl(url: string, from: Service, to: Service): string {
  const parsed = parse(url);
  if (!parsed || from.family !== to.family) return to.home;
  if (parsed.hostname === "youtu.be") {
    const video = parsed.pathname.slice(1).split("/")[0];
    parsed.pathname = "/watch";
    if (video) parsed.searchParams.set("v", video);
  }
  if (!to.hosts.includes(parsed.hostname.toLowerCase())) {
    parsed.hostname = new URL(to.home).hostname;
  }
  parsed.protocol = "https:";
  return parsed.toString();
}

/** Default window settings for a service (or a custom address). */
/** TV versions fit their whole TV screen into the window by themselves: a zoom
 *  would only shrink it or cut it, so they always show at 100 %. */
export function fixedZoom(id: string | null | undefined): boolean {
  return getService(id)?.variant === "tv";
}

export function defaultsFor(id: string): { size: number; zoom: number } {
  return getService(id)?.defaults ?? { size: 60, zoom: 100 };
}

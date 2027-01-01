// What the plugin remembers between sessions, and how saved data is checked.
import { LANGUAGES, type Language } from "../i18n/index.ts";
import { CUSTOM, SERVICES, defaultsFor, isServiceId, type AnyServiceId } from "../services.ts";
import { engineOf, isSafeWebAddress, normalizeSites, type Site } from "../sites.ts";

export type LanguageChoice = "auto" | Language;
export const LANGUAGE_CHOICES: readonly LanguageChoice[] = ["auto", ...LANGUAGES];
export type ResumeChoice = "ask" | "web" | "mobile";

export interface WindowSettings {
  positionX: number; // 0-100 % across the free space
  positionY: number;
  size: number;      // 20-100 % of the screen width
  zoom: number;      // 30-150 % page zoom
}

export interface Settings {
  version: 1;
  language: LanguageChoice;
  activeService: AnyServiceId;
  customUrl: string;
  sites: Site[];          // the user's own
  order: AnyServiceId[];  // the panel's buttons once moved (order.ts); empty: the usual order
  hiddenServices: AnyServiceId[];
  windows: Record<string, WindowSettings>;
  touchControls: boolean;
  keepMargin: boolean;
  overMenu: boolean;      // the PiP over Steam's Quick Access menu, or behind it
  shadow: boolean;
  shadowStrength: number; // 20-100
  adBlockEnabled: boolean; // experimental: the PiP and the big window filter ads (backend/ad_filter.py); on unless turned off
  darkMode: boolean;
  volume: number;         // 0-100
  resume: ResumeChoice;
  qamShortcut: boolean;
  qamPosition: number | "last";
  gamepadNotice: boolean; // the notice of the first time was accepted (pip/gamepad/FirstTime.tsx)
  newsSeen: string;       // the last version whose news were seen or closed (panel/news.ts)
  guideAuto: boolean;     // the gamepad's row of buttons goes away by itself when nothing is touched (L3)
  guideBox: { x: number; y: number } | null; // where the piece left of it was left along the bottom (x, 0-1); null: in the right corner
}

const clamp = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const flag = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);
const placeOf = (value: unknown): { x: number; y: number } | null => {
  const place = value as { x?: unknown; y?: unknown } | null;
  return place && typeof place === "object" && typeof place.x === "number" && typeof place.y === "number" && Number.isFinite(place.x) && Number.isFinite(place.y)
    ? { x: Math.min(1, Math.max(0, place.x)), y: Math.min(1, Math.max(0, place.y)) } : null;
};
const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;

export function defaultWindow(id: string): WindowSettings {
  const { size, zoom } = defaultsFor(id);
  return { positionX: 0, positionY: 0, size, zoom };
}

export function defaultSettings(): Settings {
  const windows: Record<string, WindowSettings> = {};
  for (const id of [...SERVICES.map((service) => service.id), CUSTOM]) windows[id] = defaultWindow(id);
  return {
    version: 1, language: "auto", activeService: "youtube", customUrl: "", sites: [], order: [], hiddenServices: [], windows,
    touchControls: true, keepMargin: true, overMenu: true, shadow: true, shadowStrength: 60, darkMode: true, adBlockEnabled: true,
    volume: 100, resume: "ask", qamShortcut: false, qamPosition: "last", gamepadNotice: false, newsSeen: "", guideAuto: true, guideBox: null,
  };
}

function normalizeWindow(raw: unknown, base: WindowSettings): WindowSettings {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    positionX: clamp(value.positionX, 0, 100, base.positionX),
    positionY: clamp(value.positionY, 0, 100, base.positionY),
    size: clamp(value.size, 20, 100, base.size),
    zoom: clamp(value.zoom, 30, 150, base.zoom),
  };
}

/** Any saved or migrated object becomes valid settings; unknown fields are dropped. */
export function normalizeSettings(raw: unknown): Settings {
  const base = defaultSettings();
  if (!raw || typeof raw !== "object") return base;
  const value = raw as Record<string, unknown>;
  const savedWindows = (value.windows && typeof value.windows === "object" ? value.windows : {}) as Record<string, unknown>;
  const windows: Record<string, WindowSettings> = {};
  for (const id of Object.keys(base.windows)) windows[id] = normalizeWindow(savedWindows[id], base.windows[id]);
  const sites = normalizeSites(value.sites);
  for (const { id, url } of sites) windows[id] = normalizeWindow(savedWindows[id], defaultWindow(engineOf(id, url)));
  const isServiceKey = (id: unknown): id is AnyServiceId =>
    id === CUSTOM || isServiceId(id) || sites.some((site) => site.id === id);
  const customUrl = isSafeWebAddress(value.customUrl) ? value.customUrl : "";
  let activeService = isServiceKey(value.activeService) ? value.activeService : base.activeService;
  if (activeService === CUSTOM && !customUrl) activeService = base.activeService;
  const qamPosition = value.qamPosition;
  return {
    version: 1,
    language: oneOf(value.language, LANGUAGE_CHOICES, base.language),
    activeService,
    customUrl,
    sites,
    order: Array.isArray(value.order) ? [...new Set(value.order.filter(isServiceKey))] : [],
    hiddenServices: Array.isArray(value.hiddenServices)
      ? [...new Set(value.hiddenServices.filter(isServiceKey))] : [],
    windows,
    touchControls: flag(value.touchControls, base.touchControls),
    keepMargin: flag(value.keepMargin, base.keepMargin),
    overMenu: flag(value.overMenu, base.overMenu),
    shadow: flag(value.shadow, base.shadow),
    shadowStrength: clamp(value.shadowStrength, 20, 100, base.shadowStrength),
    adBlockEnabled: flag(value.adBlockEnabled, base.adBlockEnabled),
    darkMode: flag(value.darkMode, base.darkMode),
    volume: clamp(value.volume, 0, 100, base.volume),
    resume: oneOf(value.resume, ["ask", "web", "mobile"] as const, base.resume),
    qamShortcut: flag(value.qamShortcut, base.qamShortcut),
    qamPosition: Number.isInteger(qamPosition) && (qamPosition as number) > 0 ? (qamPosition as number) : "last",
    gamepadNotice: flag(value.gamepadNotice, base.gamepadNotice),
    newsSeen: typeof value.newsSeen === "string" ? value.newsSeen.slice(0, 20) : base.newsSeen,
    guideAuto: flag(value.guideAuto, base.guideAuto),
    guideBox: placeOf(value.guideBox),
  };
}

/** Settings written by the previous plugin (Steam's localStorage), renamed to this schema. */
export function fromPreviousPlugin(old: unknown): Settings | null {
  if (!old || typeof old !== "object") return null;
  const value = old as Record<string, unknown>;
  return normalizeSettings({
    language: value.languagePreferenceVersion === 2 ? value.language : "auto",
    activeService: value.activeServiceId,
    customUrl: value.customUrl,
    hiddenServices: value.hiddenServices,
    windows: value.services,
    touchControls: value.pipPointerControls,
    keepMargin: value.pipKeepMargin,
    shadow: value.globalShadow,
    shadowStrength: value.globalShadowScale,
    darkMode: value.globalDarkMode,
    volume: value.globalVolume,
    resume: value.resumePreference,
    qamShortcut: value.qamShortcut,
    qamPosition: value.qamPosition,
  });
}

/** localStorage key used by the previous plugin; read once, never written. */
export const PREVIOUS_PLUGIN_KEY = "pipsteamos-settings-v1";

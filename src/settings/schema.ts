// What the plugin remembers between sessions, and how saved data is checked.
import { LANGUAGES, type Language } from "../i18n/index.ts";
import { CUSTOM, SERVICES, defaultsFor, isServiceId, type AnyServiceId } from "../services.ts";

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
  hiddenServices: AnyServiceId[];
  windows: Record<string, WindowSettings>;
  touchControls: boolean;
  keepMargin: boolean;
  overMenu: boolean;      // the PiP over Steam's Quick Access menu, or behind it
  shadow: boolean;
  shadowStrength: number; // 20-100
  darkMode: boolean;
  volume: number;         // 0-100
  resume: ResumeChoice;
  qamShortcut: boolean;
  qamPosition: number | "last";
}

const clamp = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const flag = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);
const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;
const isServiceKey = (id: unknown): id is AnyServiceId => id === CUSTOM || isServiceId(id);

export function defaultWindow(id: string): WindowSettings {
  const { size, zoom } = defaultsFor(id);
  return { positionX: 0, positionY: 0, size, zoom };
}

export function defaultSettings(): Settings {
  const windows: Record<string, WindowSettings> = {};
  for (const id of [...SERVICES.map((service) => service.id), CUSTOM]) windows[id] = defaultWindow(id);
  return {
    version: 1, language: "auto", activeService: "youtube", customUrl: "", hiddenServices: [], windows,
    touchControls: true, keepMargin: true, overMenu: true, shadow: true, shadowStrength: 60, darkMode: true,
    volume: 100, resume: "ask", qamShortcut: false, qamPosition: "last",
  };
}

function normalizeWindow(raw: unknown, id: string): WindowSettings {
  const base = defaultWindow(id);
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    positionX: clamp(value.positionX, 0, 100, base.positionX),
    positionY: clamp(value.positionY, 0, 100, base.positionY),
    size: clamp(value.size, 20, 100, base.size),
    zoom: clamp(value.zoom, 30, 150, base.zoom),
  };
}

export function isSafeWebAddress(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 2048) return false;
  try {
    const protocol = new URL(url).protocol;
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

/** Any saved or migrated object becomes valid settings; unknown fields are dropped. */
export function normalizeSettings(raw: unknown): Settings {
  const base = defaultSettings();
  if (!raw || typeof raw !== "object") return base;
  const value = raw as Record<string, unknown>;
  const savedWindows = (value.windows && typeof value.windows === "object" ? value.windows : {}) as Record<string, unknown>;
  const windows: Record<string, WindowSettings> = {};
  for (const id of Object.keys(base.windows)) windows[id] = normalizeWindow(savedWindows[id], id);
  const customUrl = isSafeWebAddress(value.customUrl) ? value.customUrl : "";
  let activeService = isServiceKey(value.activeService) ? value.activeService : base.activeService;
  if (activeService === CUSTOM && !customUrl) activeService = base.activeService;
  const qamPosition = value.qamPosition;
  return {
    version: 1,
    language: oneOf(value.language, LANGUAGE_CHOICES, base.language),
    activeService,
    customUrl,
    hiddenServices: Array.isArray(value.hiddenServices)
      ? [...new Set(value.hiddenServices.filter(isServiceKey))] : [],
    windows,
    touchControls: flag(value.touchControls, base.touchControls),
    keepMargin: flag(value.keepMargin, base.keepMargin),
    overMenu: flag(value.overMenu, base.overMenu),
    shadow: flag(value.shadow, base.shadow),
    shadowStrength: clamp(value.shadowStrength, 20, 100, base.shadowStrength),
    darkMode: flag(value.darkMode, base.darkMode),
    volume: clamp(value.volume, 0, 100, base.volume),
    resume: oneOf(value.resume, ["ask", "web", "mobile"] as const, base.resume),
    qamShortcut: flag(value.qamShortcut, base.qamShortcut),
    qamPosition: Number.isInteger(qamPosition) && (qamPosition as number) > 0 ? (qamPosition as number) : "last",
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

import { isSafeWebAddress } from "../settings/schema.ts";

/** What the user typed, as a web address (https is added when missing), or null. */
export function customAddress(typed: string): string | null {
  const text = typed.trim();
  if (!text) return null;
  const url = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  return isSafeWebAddress(url) ? url : null;
}

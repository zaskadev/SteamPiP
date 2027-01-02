// The text of a release on GitHub, as the settings show it.
//
// First comes the English list; then a "Download" section, for whoever reads it on GitHub, and inside it
// the same list in the other languages, each one folded:
//   <details><summary>Español</summary> … </details>
// They go in that section because version 1.1.0 already hides it and would not mix the languages.
import type { Language } from "../i18n/index.ts";

const NAMES: Partial<Record<Language, string>> = { es: "Español", de: "Deutsch", fr: "Français", pt: "Português" };

/** Without its "Download" section: whoever reads it here already has Steam PiP.
 * That section goes from its title to the next title of the same level or a higher one. */
function withoutDownload(text: string): string {
  let hidden = 0;
  return text.split("\n").filter((line) => {
    const title = /^\s*(#+)\s*(.*?)\s*$/.exec(line);
    if (title) {
      const level = title[1].length;
      if (/^downloads?$/i.test(title[2])) hidden = level;
      else if (level <= hidden) hidden = 0;
    }
    return !hidden;
  }).join("\n").trim();
}

/** The list in the interface's language, or in English if the release does not have it. */
export function notesToShow(text: string, language: Language = "en"): string {
  const clean = text.replace(/\r/g, "");
  for (const [, name, notes] of clean.matchAll(/<details>\s*<summary>([^<]*)<\/summary>([\s\S]*?)<\/details>/g)) {
    if (name.trim() === NAMES[language] && notes.trim()) return notes.trim();
  }
  return withoutDownload(clean);
}

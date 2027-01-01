// How an update ended. The program restarts in the middle, so the one that
// starts afterwards tells it (see loader.py), once it knows its language.
import { settings } from "../../src/app.tsx";
import { languageNow } from "../../src/i18n/useText.ts";
import { showNotice } from "./notice.ts";

const TEXTS = {
  es: ["Steam PiP actualizado", "Ya tienes la versión {v}.", "No se pudo actualizar", "Sigues con la versión {v}, que funciona como antes."],
  en: ["Steam PiP updated", "You now have version {v}.", "The update failed", "You still have version {v}, working as before."],
  de: ["Steam PiP aktualisiert", "Du hast jetzt Version {v}.", "Update fehlgeschlagen", "Du hast weiterhin Version {v}, die wie zuvor funktioniert."],
  fr: ["Steam PiP mis à jour", "Vous avez maintenant la version {v}.", "Échec de la mise à jour", "Vous gardez la version {v}, qui fonctionne comme avant."],
  pt: ["Steam PiP atualizado", "Agora você tem a versão {v}.", "Não foi possível atualizar", "Você continua com a versão {v}, que funciona como antes."],
};

export async function tellUpdated(screen: Window, version: string, done: boolean): Promise<void> {
  for (let wait = 0; wait < 20 && !settings.isReady(); wait++) await new Promise((next) => setTimeout(next, 250));
  await new Promise((next) => setTimeout(next, 800)); // after the menu is back on our tab (see shell.tsx)
  const [good, now, bad, still] = TEXTS[languageNow(settings)];
  showNotice(screen, done ? good : bad, (done ? now : still).replace("{v}", version));
}

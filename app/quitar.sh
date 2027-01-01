#!/bin/bash
# Removes Steam PiP. The settings and the sessions stay unless --all is given.
# --ask: with the window, which calls this same file with --work.

# A desktop inside another session (steamos-nested-desktop) has places of its own: this user's real ones.
in_session() { XDG_RUNTIME_DIR="/run/user/$(id -u)" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$(id -u)/bus" "$@"; }
# Steam's language; the desktop's, which is often English, only when Steam's is not known.
language() {
  case "$(sed -n 's/.*"language"[[:space:]]*"\([a-z]*\)".*/\1/p' "$HOME/.steam/registry.vdf" 2>/dev/null | tail -n 1)" in
    spanish | latam) echo es ;; german) echo de ;; french) echo fr ;; portuguese | brazilian) echo pt ;;
    "") echo "${LC_ALL:-${LANG:-en}}" ;; *) echo en ;;
  esac
}

ask() {
  here="$(cd "$(dirname "$0")" && pwd)"
  case "$(language)" in
    es*) W_WORDS="Juega. Mira. Escucha."; W_ASK="¿Desinstalar?"; W_ERASE="Borrar también los ajustes y las sesiones"; W_YES="Desinstalar"; W_WORKING="Desinstalando"; W_DONE="Desinstalado"; W_CLOSE="Cerrar"; W_AGAIN="Reintentar"; W_FAILED="Algo ha fallado.|No se ha podido desinstalar." ;;
    de*) W_WORDS="Spielen. Schauen. Hören."; W_ASK="Deinstallieren?"; W_ERASE="Auch Einstellungen und Anmeldungen löschen"; W_YES="Deinstallieren"; W_WORKING="Wird deinstalliert"; W_DONE="Deinstalliert"; W_CLOSE="Schließen"; W_AGAIN="Erneut versuchen"; W_FAILED="Das ging schief.|Deinstallation fehlgeschlagen." ;;
    fr*) W_WORDS="Jouez. Regardez. Écoutez."; W_ASK="Désinstaller ?"; W_ERASE="Supprimer aussi les paramètres et les sessions"; W_YES="Désinstaller"; W_WORKING="Désinstallation"; W_DONE="Désinstallé"; W_CLOSE="Fermer"; W_AGAIN="Réessayer"; W_FAILED="Ça a échoué.|La désinstallation a échoué." ;;
    pt*) W_WORDS="Jogue. Assista. Ouça."; W_ASK="Desinstalar?"; W_ERASE="Apagar também as configurações e as sessões"; W_YES="Desinstalar"; W_WORKING="Desinstalando"; W_DONE="Desinstalado"; W_CLOSE="Fechar"; W_AGAIN="Tentar de novo"; W_FAILED="Algo deu errado.|Não foi possível desinstalar." ;;
    *) W_WORDS="Play. Watch. Listen."; W_ASK="Uninstall?"; W_ERASE="Also delete the settings and sessions"; W_YES="Uninstall"; W_WORKING="Uninstalling"; W_DONE="Uninstalled"; W_CLOSE="Close"; W_AGAIN="Try again"; W_FAILED="Something went wrong.|It could not be uninstalled." ;;
  esac
  export W_WORDS W_ASK W_ERASE W_YES W_WORKING W_DONE W_CLOSE W_AGAIN W_FAILED
  python3 -B "$here/ventana.py" uninstall "$here/quitar.sh" "$here/logo.png" 2>/dev/null
  if [ $? != 0 ]; then  # our own window cannot be shown
    answer="$(kdialog --title "Steam PiP" --checklist "$W_ASK" all "$W_ERASE" off --ok-label "$W_YES" --cancel-label "$W_CLOSE" 2>/dev/null)" || exit 0
    remove "${answer:+--all}"
    kdialog --title "Steam PiP" --msgbox "$W_DONE" 2>/dev/null
  fi
}

remove() {
  base="$HOME/.local/share/steam-pip"
  in_session systemctl --user disable --now steam-pip.service
  rm -f "$HOME/.config/systemd/user/steam-pip.service" "$HOME/.local/share/applications/steam-pip-uninstall.desktop"
  # Steam's debugging port goes back to how it was, unless Decky is using it too.
  if [ -e "$base/opened-port" ] && [ ! -e "$HOME/homebrew/services/PluginLoader" ]; then rm -f "$HOME/.steam/steam/.cef-enable-remote-debugging"; fi
  rm -rf "$base/app" "$base/app.old" "$base/app.new" "$base/update" "$base/updating" "$base/opened-port"
  if [ "$1" = "--all" ]; then
    rm -rf "$base"
    # Spotify's and Apple Music's sessions, in the hidden Chrome's own profiles: the user's Chrome is another one.
    for profile in "$HOME/.var/app/com.google.Chrome/config/steam-pip-"{spotify,applemusic}; do
      pkill -KILL -u "$(id -u)" -f -- "--user-data-dir=$profile" && sleep 1
      rm -rf "$profile"
    done
  fi
  in_session systemctl --user daemon-reload
  echo "Steam PiP removed."
}

main() {
  case "$1" in
    --ask) ask ;;
    --work) remove "$2" ;;
    *) remove "$1" ;;
  esac
}
main "$@"; exit

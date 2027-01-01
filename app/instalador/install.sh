#!/bin/bash
# Steam PiP installer: downloads this version from GitHub, checks it and installs it for this user.
# Everything is inside main(), so a half-downloaded copy of this file does nothing.
# Without arguments, the window (ventana.py, added at the end); it calls this same file with
# --work to install and with --game to return to Gaming Mode.
REPOSITORY="@REPOSITORY@"
PACKAGE="@PACKAGE@"
VERSION="@VERSION@"  # the latest: this file is put on GitHub again with each version
INSTALLED="$HOME/.local/share/steam-pip/app"

# A desktop inside another session (steamos-nested-desktop) has places of its own: this user's real ones.
in_session() { XDG_RUNTIME_DIR="/run/user/$(id -u)" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$(id -u)/bus" "$@"; }
# Steam's language; the desktop's, which is often English, only when Steam's is not known.
language() {
  case "$(sed -n 's/.*"language"[[:space:]]*"\([a-z]*\)".*/\1/p' "$HOME/.steam/registry.vdf" 2>/dev/null | tail -n 1)" in
    spanish | latam) echo es ;; german) echo de ;; french) echo fr ;; portuguese | brazilian) echo pt ;;
    "") echo "${LC_ALL:-${LANG:-en}}" ;; *) echo en ;;
  esac
}

texts() {
  case "$(language)" in
    es*) W_WORDS="Juega. Mira. Escucha."; W_ABOUT="Vídeo y música sobre tus juegos."; W_YES="Instalar"; W_WORKING="Instalando"; W_DONE="A jugar"; W_READY="Ya está instalado."
      W_WHERE="Ábrelo en el menú de acceso rápido."; W_GAME="Volver al modo juego"; W_CLOSE="Cerrar"; W_AGAIN="Reintentar"
      I_HAVE="Ya lo tienes."; I_THIS="Versión"; I_NEW="Nueva versión:"; I_AGAIN="Reinstalar"; I_UPDATE="Actualizar"; W_REMOVE="Desinstalar"
      TWIN="Desactiva Steam PiP en Decky para usar esta versión."
      E_STEAM="Algo ha fallado.|No se ha encontrado Steam."; E_SYSTEM="Algo ha fallado.|A este sistema le falta:"; E_NET="Sin conexión.|Revisa tu internet y vuelve a probar."
      E_FILE="Algo ha fallado.|La descarga no es correcta."; W_FAILED="Algo ha fallado.|No se ha podido instalar."; E_ROOT="Algo ha fallado.|No lo ejecutes como administrador." ;;
    de*) W_WORDS="Spielen. Schauen. Hören."; W_ABOUT="Video und Musik über deinen Spielen."; W_YES="Installieren"; W_WORKING="Wird installiert"; W_DONE="Los geht's"; W_READY="Alles ist installiert."
      W_WHERE="Öffne es im Schnellzugriffsmenü."; W_GAME="Zum Spielmodus"; W_CLOSE="Schließen"; W_AGAIN="Erneut versuchen"
      I_HAVE="Schon da."; I_THIS="Version"; I_NEW="Neue Version:"; I_AGAIN="Neu installieren"; I_UPDATE="Aktualisieren"; W_REMOVE="Deinstallieren"
      TWIN="Deaktiviere Steam PiP in Decky, um diese Version zu nutzen."
      E_STEAM="Das ging schief.|Steam wurde nicht gefunden."; E_SYSTEM="Das ging schief.|Diesem System fehlt:"; E_NET="Keine Verbindung.|Prüfe dein Internet und versuche es erneut."
      E_FILE="Das ging schief.|Der Download ist fehlerhaft."; W_FAILED="Das ging schief.|Installation fehlgeschlagen."; E_ROOT="Das ging schief.|Nicht als Administrator ausführen." ;;
    fr*) W_WORDS="Jouez. Regardez. Écoutez."; W_ABOUT="Vidéo et musique par-dessus vos jeux."; W_YES="Installer"; W_WORKING="Installation"; W_DONE="C'est parti"; W_READY="Tout est installé."
      W_WHERE="Ouvrez-le dans le menu d'accès rapide."; W_GAME="Revenir au mode Jeu"; W_CLOSE="Fermer"; W_AGAIN="Réessayer"
      I_HAVE="Déjà installé."; I_THIS="Version"; I_NEW="Nouvelle version :"; I_AGAIN="Réinstaller"; I_UPDATE="Mettre à jour"; W_REMOVE="Désinstaller"
      TWIN="Désactivez Steam PiP dans Decky pour utiliser cette version."
      E_STEAM="Ça a échoué.|Steam est introuvable."; E_SYSTEM="Ça a échoué.|Il manque à ce système :"; E_NET="Pas de connexion.|Vérifiez votre connexion et réessayez."
      E_FILE="Ça a échoué.|Le téléchargement est incorrect."; W_FAILED="Ça a échoué.|L'installation a échoué."; E_ROOT="Ça a échoué.|Ne l'exécutez pas en tant qu'administrateur." ;;
    pt*) W_WORDS="Jogue. Assista. Ouça."; W_ABOUT="Vídeo e música sobre seus jogos."; W_YES="Instalar"; W_WORKING="Instalando"; W_DONE="Vamos jogar"; W_READY="Já está instalado."
      W_WHERE="Abra-o no menu de acesso rápido."; W_GAME="Voltar ao modo jogo"; W_CLOSE="Fechar"; W_AGAIN="Tentar de novo"
      I_HAVE="Já instalado."; I_THIS="Versão"; I_NEW="Nova versão:"; I_AGAIN="Reinstalar"; I_UPDATE="Atualizar"; W_REMOVE="Desinstalar"
      TWIN="Desative o Steam PiP no Decky para usar esta versão."
      E_STEAM="Algo deu errado.|O Steam não foi encontrado."; E_SYSTEM="Algo deu errado.|Falta neste sistema:"; E_NET="Sem conexão.|Verifique a internet e tente de novo."
      E_FILE="Algo deu errado.|O download não está correto."; W_FAILED="Algo deu errado.|Não foi possível instalar."; E_ROOT="Algo deu errado.|Não execute como administrador." ;;
    *) W_WORDS="Play. Watch. Listen."; W_ABOUT="Video and music over your games."; W_YES="Install"; W_WORKING="Installing"; W_DONE="Let's play"; W_READY="It's installed."
      W_WHERE="Open it in the Quick Access Menu."; W_GAME="Return to Gaming Mode"; W_CLOSE="Close"; W_AGAIN="Try again"
      I_HAVE="Already installed."; I_THIS="Version"; I_NEW="New version:"; I_AGAIN="Reinstall"; I_UPDATE="Update"; W_REMOVE="Uninstall"
      TWIN="Turn off Steam PiP in Decky to use this version."
      E_STEAM="Something went wrong.|Steam was not found."; E_SYSTEM="Something went wrong.|This system lacks:"; E_NET="No connection.|Check your internet and try again."
      E_FILE="Something went wrong.|The download is not right."; W_FAILED="Something went wrong.|It could not be installed."; E_ROOT="Something went wrong.|Do not run it as administrator." ;;
  esac
}

fail() { echo "!$1"; exit 1; }

# Says how far it is (0-100) on standard output, or "!" and what went wrong.
work() {
  [ "$(id -u)" = 0 ] && fail "$E_ROOT"
  [ -d "$HOME/.steam/steam" ] || fail "$E_STEAM"
  for tool in curl tar sha256sum systemctl; do command -v "$tool" >/dev/null || fail "$E_SYSTEM $tool"; done
  python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' || fail "$E_SYSTEM Python 3.11"
  in_session systemctl --user show-environment >/dev/null 2>&1 || fail "$E_SYSTEM systemd"
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  echo 10
  curl --proto '=https' -fsSL --retry 2 --max-time 60 -o "$work/release.json" "https://api.github.com/repos/$REPOSITORY/releases/tags/v$VERSION" || fail "$E_NET"
  found="$(python3 - "$work/release.json" "$PACKAGE" <<'PY'
import json, re, sys
release = json.load(open(sys.argv[1], encoding="utf-8"))
asset = next(one for one in release["assets"] if one["name"] == sys.argv[2])
digest = asset["digest"].removeprefix("sha256:")
assert re.fullmatch("[0-9a-f]{64}", digest)
print(asset["browser_download_url"], digest)
PY
)" || fail "$E_FILE"
  address="${found% *}"
  [ "${address#https://github.com/$REPOSITORY/releases/download/v$VERSION/}" != "$address" ] || fail "$E_FILE"
  echo 30
  curl --proto '=https' -fsSL --retry 2 --max-time 600 -o "$work/$PACKAGE" "$address" || fail "$E_NET"
  echo 55
  echo "${found##* }  $work/$PACKAGE" | sha256sum -c --status || fail "$E_FILE"
  tar -xzf "$work/$PACKAGE" -C "$work" || fail "$E_FILE"
  echo 70
  bash "$work/steam-pip/instalar.sh" >&2 || fail "$W_FAILED"
}

twin() {
  [ -d "$HOME/homebrew/plugins/SteamPiP" ] && ! python3 - 2>/dev/null <<'PY'
import json, os, sys
off = json.load(open(os.path.expanduser("~/homebrew/settings/loader.json"), encoding="utf-8")).get("disabled_plugins") or []
sys.exit("Steam PiP" not in off)
PY
}

# Already here: says so, and offers to update it or put it again, and to remove it.
already() {
  have="$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["version"])' "$INSTALLED/version.json" 2>/dev/null)"
  [ -n "$have" ] && [ -f "$INSTALLED/quitar.sh" ] || return
  W_HAVE="$I_HAVE"
  if [ "$have" != "$VERSION" ] && [ "$(printf '%s\n' "$have" "$VERSION" | sort -V | tail -n 1)" = "$VERSION" ]; then
    W_YES="$I_UPDATE"; W_ABOUT="$I_NEW $VERSION"
  else
    W_YES="$I_AGAIN"; W_ABOUT="$I_THIS $have"
  fi
}

# Only where our own window cannot be shown.
plain() {
  kdialog --title "Steam PiP" --yesno "${W_HAVE:+$W_HAVE }$W_ABOUT" --yes-label "$W_YES" --no-label "$W_CLOSE" 2>/dev/null || return
  result="$(work)" || { kdialog --title "Steam PiP" --error "$(tr "|" "\n" <<<"${result##*!}")" 2>/dev/null; return; }
  if [ -z "$W_GAME" ]; then
    kdialog --title "Steam PiP" --msgbox "${W_READY:+$W_READY }$W_WHERE" 2>/dev/null
  elif kdialog --title "Steam PiP" --yesno "${W_READY:+$W_READY }$W_WHERE" --yes-label "$W_GAME" --no-label "$W_CLOSE" 2>/dev/null; then
    in_session steamos-session-select gamescope
  fi
}

main() {
  texts
  case "$1" in
    --work) work; exit ;;
    --game) in_session steamos-session-select gamescope; exit ;;
  esac
  if [ "$XDG_CURRENT_DESKTOP" = gamescope ] || ! command -v steamos-session-select >/dev/null; then W_GAME=""; fi
  already
  twin && W_READY="" W_WHERE="$TWIN"
  # The author's pages; in Gaming Mode there is no browser to open them.
  if [ "$XDG_CURRENT_DESKTOP" != gamescope ]; then W_GITHUB="https://github.com/zaskadev/SteamPiP"; W_KOFI="https://ko-fi.com/zaskadev"; fi
  export W_WORDS W_HAVE W_REMOVE W_ABOUT W_YES W_WORKING W_DONE W_READY W_WHERE W_GAME W_GITHUB W_KOFI W_CLOSE W_AGAIN W_FAILED
  looks="$(mktemp -d)"
  window >"$looks/window.py"
  logo >"$looks/logo.png"
  python3 -B "$looks/window.py" install "$0" "$looks/logo.png" 2>/dev/null
  shown=$?
  rm -rf "$looks"
  case "$shown" in
    0) ;;
    3) unset "${!W_@}"  # the uninstaller has texts of its own
      exec bash "$INSTALLED/quitar.sh" --ask ;;
    *) plain ;;
  esac
}

window() { base64 -d <<'X'
@WINDOW@
X
}
logo() { base64 -d <<'X'
@LOGO@
X
}
main "$@"; exit

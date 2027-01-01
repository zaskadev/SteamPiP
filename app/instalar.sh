#!/bin/bash
# Puts this folder's Steam PiP in place for this user and starts it. No administrator rights.
# If the new one does not start, the one there was comes back.
set -e
# A desktop inside another session (steamos-nested-desktop) has places of its own: this user's real ones.
in_session() { XDG_RUNTIME_DIR="/run/user/$(id -u)" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$(id -u)/bus" "$@"; }
from="$(cd "$(dirname "$0")" && pwd)"
base="$HOME/.local/share/steam-pip"
units="$HOME/.config/systemd/user"
menu="$HOME/.local/share/applications"
mkdir -p "$base/settings" "$units" "$menu"
chmod 700 "$base/settings"
rm -rf "$base/app.new"
mkdir "$base/app.new"
cp -r "$from"/{loader.py,update.py,version.json,dist,backend,shared,lib,licenses,LICENSE,NOTICE.md,quitar.sh,quitar.desktop,ventana.py,logo.png,steam-pip.service} "$base/app.new/"
in_session systemctl --user stop steam-pip.service 2>/dev/null || true
rm -rf "$base/app.old"
if [ -d "$base/app" ]; then mv "$base/app" "$base/app.old"; fi
mv "$base/app.new" "$base/app"
cp "$base/app/steam-pip.service" "$units/"
sed "s|@HOME@|$HOME|g" "$base/app/quitar.desktop" > "$menu/steam-pip-uninstall.desktop"
in_session systemctl --user daemon-reload
in_session systemctl --user reset-failed steam-pip.service 2>/dev/null || true
in_session systemctl --user enable steam-pip.service
in_session systemctl --user restart steam-pip.service || true
# Working is the same process alive for a few seconds: the service itself retries for ever.
first="$(in_session systemctl --user show steam-pip.service -p MainPID --value)"
sleep 4
if [ "$first" = 0 ] || [ "$first" != "$(in_session systemctl --user show steam-pip.service -p MainPID --value)" ]; then
  echo "The new version does not start." >&2
  in_session systemctl --user stop steam-pip.service || true
  rm -rf "$base/app"
  if [ -d "$base/app.old" ]; then
    mv "$base/app.old" "$base/app"
    cp "$base/app/steam-pip.service" "$units/"
    in_session systemctl --user daemon-reload
    in_session systemctl --user restart steam-pip.service
  else
    in_session systemctl --user disable steam-pip.service || true
    rm -f "$units/steam-pip.service" "$menu/steam-pip-uninstall.desktop"
    in_session systemctl --user daemon-reload
  fi
  exit 1
fi
rm -rf "$base/app.old"
echo "Steam PiP installed."

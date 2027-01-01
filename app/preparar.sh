#!/bin/bash
# Builds the interface and puts together, in out/steam-pip, what has to be installed:
# this version's own files plus the shared server. Nothing of the plugin goes in.
# And in out/publicar, a folder for each GitHub release, named after its tag: v1.2.3, with this version
# (the plugin's ZIP always goes there too, even if it is the same as in the release before), and
# app-installer, always the same one, whose files are replaced (needs "repository" in version.json).
# To try it: STEAM_PIP_REPOSITORY and STEAM_PIP_VERSION replace what version.json says.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
shared="$here/.."
cd "$here"
node ../node_modules/rollup/dist/bin/rollup -c --silent
rm -rf out/steam-pip out/publicar
mkdir -p out/steam-pip/shared
cp -R loader.py update.py dist instalar.sh quitar.sh quitar.desktop ventana.py logo.png steam-pip.service NOTICE.md out/steam-pip/
cp -R "$shared/licenses" "$shared/LICENSE" out/steam-pip/
cp "$shared/shared/services.json" out/steam-pip/shared/
# The experimental ad blocker: its lists and Brave's engine for each processor (not kept in git: copied from the study).
cp "$shared/shared/easylist.txt" out/steam-pip/shared/
cp -R "$shared/shared/filters" out/steam-pip/shared/
[ -d "$shared/shared/brave" ] && cp -R "$shared/shared/brave" out/steam-pip/shared/
rsync -a --exclude __pycache__ "$shared/backend" out/steam-pip/
if ! cmp -s instalador/lib.txt out/lib/.list; then
  rm -rf out/lib
  python3 -m pip install -q --disable-pip-version-check --target out/lib --no-deps --no-compile --require-hashes \
    --only-binary :all: --platform any --implementation py --abi none --ignore-requires-python -r instalador/lib.txt
  cp instalador/lib.txt out/lib/.list
fi
rm -rf out/lib/bin
cp -R out/lib out/steam-pip/
python3 - <<'PY'
import base64, json, os
piece = lambda name: base64.encodebytes(open(name, "rb").read()).decode().strip()
about = json.load(open("version.json"))
about["repository"] = os.environ.get("STEAM_PIP_REPOSITORY", about["repository"])
about["version"] = os.environ.get("STEAM_PIP_VERSION", about["version"])
json.dump(about, open("out/steam-pip/version.json", "w"))
if about["repository"]:
    os.makedirs("out/publicar/app-installer")
    os.makedirs("out/publicar/v" + about["version"])
    filled = lambda name: open(f"instalador/{name}", encoding="utf-8").read().replace("@REPOSITORY@", about["repository"]).replace("@PACKAGE@", about["package"]).replace("@VERSION@", about["version"])
    open("out/publicar/app-installer/install.sh", "w", encoding="utf-8").write(filled("install.sh").replace("@WINDOW@", piece("ventana.py")).replace("@LOGO@", piece("logo.png")))
    # What people download: one file that is a launcher and also a picture (SVG) of our logo. A launcher can only
    # name its icon by its path, so it names itself: it shows in Downloads, under this very name (no spaces: GitHub changes them).
    # On the first run KDE writes a "#!" line at its top, and then it is no longer a picture: the launcher takes it away.
    # The logo goes at 128 pixels: SteamOS shrinks bigger ones without smoothing, and they look jagged.
    open("out/publicar/app-installer/Install-Steam-PiP.desktop", "w", encoding="utf-8").write(
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="128" height="128"><desc><![CDATA[\n'
        + filled("instalar.desktop").strip() + '\n]]></desc><image width="128" height="128" xlink:href="data:image/png;base64,'
        + piece("instalador/logo-128.png").replace("\n", "") + '"/></svg>\n')
PY
for version in out/publicar/v[0-9]*; do
  [ -d "$version" ] && COPYFILE_DISABLE=1 tar --no-xattrs -czf "$version/steam-pip.tar.gz" -C out steam-pip &&
    cp out/publicar/app-installer/Install-Steam-PiP.desktop "$version/"
done
echo "$here/out/steam-pip"

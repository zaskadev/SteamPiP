# Authorship, name and logo

Steam PiP. Copyright © 2026 Zaska.

The code is licensed under the [GNU GPL, version 3 only](LICENSE). Under section 7 of that license, these additional terms apply:

1. **Authorship.** Copies and modified versions must keep the notices that credit Zaska as the author of the original.
2. **Origin.** Modified versions must be clearly marked as different from the original and must not be presented as the official Steam PiP.
3. **Name and logo.** The license gives no permission to use the project's name or logo to identify a modified version. Please use another name and another logo. Saying that your version is "based on Steam PiP by Zaska" is fine.

The Steam PiP logo is not covered by the GPL. All rights reserved.

Third-party components keep their own licenses, listed below, and other names and trademarks belong to their owners.

## Third-party notices

The components below keep their own licenses. Names and logos of services are trademarks of their owners and are used only to identify them.

### Included in the plugin

#### @decky/api 1.2.0

By the SteamDeckHomebrew Team. GNU Lesser General Public License 2.1: `licenses/LGPL-2.1.txt`. Bundled unmodified in `dist/index.js`; its source is at https://github.com/SteamDeckHomebrew/loader-api and can be replaced by rebuilding Steam PiP from source.

#### Icons

- **Font Awesome Free**, by Fonticons, Inc. (https://fontawesome.com): YouTube, Twitch, Google, Spotify, globe, desktop and mobile. Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/. Converted to React components; the shapes are unchanged.
- **Material Design Icons**, by Google (https://github.com/google/material-design-icons): picture in picture, shuffle, repeat, previous, next, pause, volume and thumb up. Apache License 2.0: `licenses/Apache-2.0.txt`. Converted to React components.
- **Simple Icons** (https://github.com/simple-icons/simple-icons): Kick and YouTube Music; also Ko-fi and Steam in the images of the project page. CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/
- **React Icons** (https://github.com/react-icons/react-icons), through which some of these icons were obtained:

> Copyright 2018 kamijin_fanta <kamijin@live.jp>
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

- **Feather** (https://github.com/feathericons/feather): settings, external link, refresh, back arrow and close. Converted to React components. The MIT License (MIT):

> Copyright (c) 2013-2023 Cole Bemis
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The Apple Music symbol belongs to Apple Inc. and is used only to identify its service. It is not covered by the GPL license of Steam PiP.

#### Experimental ad blocker

- **adblock-rust** 0.5.6, by Brave Software (https://github.com/brave/adblock-rust). Mozilla Public License 2.0: `licenses/MPL-2.0.txt`.
- **python-adblock** 0.6.0, by Árni Dagur Guðmundsson (https://github.com/ArniDagur/python-adblock), the Python adapter for it; the Linux modules in `shared/brave/` come unchanged from its manylinux wheels on PyPI. MIT License: `licenses/python-adblock-MIT.txt`.
- **EasyList** (https://easylist.to/), by The EasyList authors: `shared/easylist.txt`. GNU GPL v3 (see `LICENSE`).
- **uAssets** (https://github.com/uBlockOrigin/uAssets), by the uBlock Origin contributors: the other files in `shared/filters/` whose name does not start with `brave-`. GNU GPL v3 (see `LICENSE`).
- **Brave's lists** (https://github.com/brave/adblock-lists), by Brave Software and contributors: `shared/filters/brave-*.txt`. Mozilla Public License 2.0: `licenses/MPL-2.0.txt`.

The lists are included unmodified; `shared/filters/sources.json` has the address of each one. While the ad blocker is on and in use, their new versions are downloaded from those same addresses once a day. Rules the engine cannot apply are skipped. None of these projects endorses Steam PiP.

### Not included: downloaded to the console when needed

The plugin downloads these programs from their official releases and runs them as separate programs. They are not part of the Steam PiP download.

| Program | Used for | License | Source |
|:--|:--|:--|:--|
| yt-dlp | YouTube Music | Unlicense; its executable also contains components with other licenses, listed in its repository | https://github.com/yt-dlp/yt-dlp |
| QuickJS-ng | YouTube Music | MIT | https://github.com/quickjs-ng/quickjs |
| Google Chrome | Spotify and Apple Music | Google's terms; installed from Flathub only if the user asks for it | https://flathub.org/apps/com.google.Chrome |

### Provided by the system

Decky Loader supplies `@decky/ui` and the Python libraries the plugin uses, and Steam supplies React. They are not included.

---

# Autoría, nombre y logo

*Traducción informativa; vale el texto en inglés.*

El código tiene licencia [GNU GPL, versión 3 únicamente](LICENSE). Según su sección 7, se añaden estas condiciones:

1. **Autoría.** Las copias y versiones modificadas deben conservar los avisos que reconocen a Zaska como autor del original.
2. **Origen.** Las versiones modificadas deben indicar claramente que son distintas y no pueden presentarse como el Steam PiP oficial.
3. **Nombre y logo.** La licencia no da permiso para usar el nombre ni el logo del proyecto para identificar una versión modificada. Usa otro nombre y otro logo. Sí puedes decir que está «basada en Steam PiP, de Zaska».

El logo de Steam PiP no está incluido en la GPL. Todos los derechos reservados.

Los componentes de terceros conservan sus licencias, que están en la parte en inglés de este archivo, y los demás nombres y marcas pertenecen a sus dueños.

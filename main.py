# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Decky entry point. It only connects Decky to the components in backend/."""
import os
import sys

import decky

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from backend.browser import BrowserTab  # noqa: E402
from backend.handoff import browser_target, pip_target  # noqa: E402
from backend.pip import PipPage  # noqa: E402
from backend.region import Region  # noqa: E402
from backend.settings import SettingsFile  # noqa: E402
from backend import accounts  # noqa: E402
from backend import applemusic  # noqa: E402
from backend.chrome import Chrome  # noqa: E402
from backend.signin import AccountSignIn  # noqa: E402
from backend.updates import Updates  # noqa: E402
from backend.spotify import NotSignedIn, Spotify  # noqa: E402
from backend.tools import Tools  # noqa: E402
from backend.ytmusic import YouTubeMusic  # noqa: E402


class Plugin:
    async def _main(self):
        # Files this process creates (settings, sessions) are private.
        os.umask(0o077)
        self.settings = SettingsFile(decky.DECKY_PLUGIN_SETTINGS_DIR)
        self.updates = Updates(decky.DECKY_PLUGIN_SETTINGS_DIR, decky.DECKY_PLUGIN_VERSION, decky.logger)
        self.pip = PipPage(decky.logger, decky.emit)
        self.browser = BrowserTab(decky.logger, decky.emit)
        tools = Tools(os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "tools"), decky.logger)
        self.music_youtube = YouTubeMusic(decky.DECKY_PLUGIN_SETTINGS_DIR, decky.logger, tools, decky.emit)
        self.music_spotify = Spotify(decky.DECKY_PLUGIN_SETTINGS_DIR, tools, decky.logger, decky.emit)
        self.music_apple = applemusic.AppleMusic(decky.DECKY_PLUGIN_SETTINGS_DIR, decky.logger, decky.emit)
        self.account_sign_ins = AccountSignIn(decky.logger, decky.emit)
        self.google_chrome = Chrome(decky.logger, decky.emit, self.music_apple.release)
        decky.logger.info("Steam PiP started")

    async def _unload(self):
        # Nothing here may wait: right after asking, Decky (4.0.0 at least) closes
        # its end of the plugin's socket, and from then on the plugin's loop gets
        # no turns. So only the programs of its own are stopped, at once; the
        # connections close with this process.
        self.music_spotify.quit()
        self.music_apple.quit()
        decky.logger.info("Steam PiP stopped")

    # Settings
    async def get_settings(self):
        return {"settings": self.settings.load()}

    async def save_settings(self, settings):
        try:
            self.settings.save(settings)
            return {"ok": True}
        except (OSError, ValueError) as error:
            decky.logger.warning("Could not save settings: %s", error)
            return {"ok": False, "error": "settings_not_saved"}

    # What language and country the music services answer in (see backend/region.py).
    async def set_region(self, language, country=""):
        region = Region(language, country)
        for service in (self.music_youtube, self.music_spotify, self.music_apple):
            service.set_region(region)
        return {"ok": True}

    # YouTube Music (see backend/ytmusic.py). Errors reach the interface as {"error"}.
    async def ytmusic(self, action, *args):
        service = self.music_youtube
        actions = {"status": service.status, "sign_in": service.sign_in, "search": service.search, "more": service.search_more,
                   "library": service.library, "featured": service.featured,
                   "collection": service.collection, "stream": service.stream}
        if action not in actions:
            return {"error": "unknown action"}
        try:
            return await actions[action](*args)
        except Exception as error:  # noqa: BLE001 - offline, YouTube changed, Steam unreachable
            decky.logger.warning(f"ytmusic {action} failed: {type(error).__name__}: {error}")
            return {"error": "failed"}

    # Spotify (see backend/spotify.py).
    async def spotify(self, action, *args):
        service = self.music_spotify
        actions = {"status": service.status, "sign_in": service.sign_in, "sign_out": service.sign_out,
                   "search": service.search, "more": service.search_more, "library": service.library,
                   "featured": service.featured, "collection": service.collection, "play": service.play,
                   "resume": service.resume, "pause": service.pause, "seek": service.seek,
                   "volume": service.volume, "stop": service.stop}
        if action not in actions:
            return {"error": "unknown action"}
        try:
            return await actions[action](*args)
        except NotSignedIn:
            return {"error": "signed_out"}
        except Exception as error:  # noqa: BLE001 - offline, Spotify changed, go-librespot gone
            decky.logger.warning(f"spotify {action} failed: {type(error).__name__}: {error}")
            return {"error": "failed"}

    # Apple Music (see backend/applemusic.py).
    async def applemusic(self, action, *args):
        service = self.music_apple
        actions = {"status": service.status, "sign_in": service.sign_in, "sign_out": service.sign_out,
                   "search": service.search, "more": service.search_more, "library": service.library,
                   "featured": service.featured, "collection": service.collection, "play": service.play,
                   "resume": service.resume, "pause": service.pause, "seek": service.seek,
                   "volume": service.volume, "stop": service.stop}
        if action not in actions:
            return {"error": "unknown action"}
        try:
            return await actions[action](*args)
        except applemusic.NotSignedIn:
            return {"error": "signed_out"}
        except applemusic.NoChrome:
            return {"error": "no_chrome"}
        except applemusic.NoSubscription:
            return {"error": "subscription"}
        except Exception as error:  # noqa: BLE001 - offline, Apple changed, Chrome gone
            decky.logger.warning(f"applemusic {action} failed: {type(error).__name__}: {error}")
            return {"error": "failed"}

    # Google Chrome, needed by Apple Music (see backend/chrome.py).
    async def chrome(self, action):
        actions = {"status": self.google_chrome.status, "install": self.google_chrome.install, "uninstall": self.google_chrome.uninstall}
        return await actions[action]() if action in actions else {"error": "unknown action"}

    async def updates_check(self, force=False):
        return await self.updates.check(bool(force))

    async def updates_ignore(self, version):
        return await self.updates.ignore(str(version))

    async def account_sign_in(self, account, address):
        return await self.account_sign_ins.start(account, address)

    async def accounts_signed_in(self):
        return {**await accounts.signed_in(), "spotify": self.music_spotify.signed_in(), "applemusic": self.music_apple.signed_in()}

    async def account_sign_out(self, account):
        # Spotify and Apple Music also keep a session of their own for the player.
        player = {"spotify": self.music_spotify, "applemusic": self.music_apple}.get(account)
        if player is not None:
            try:
                await player.sign_out()
            except Exception as error:  # noqa: BLE001 - reported to the interface
                decky.logger.warning(f"{account} sign-out failed: {type(error).__name__}: {error}")
                return {"ok": False, "error": "failed"}
        return await accounts.sign_out(account)

    async def pip_prepare(self, token, service_id, dark, zoom, volume):
        return await self.pip.prepare(token, service_id, dark, zoom, volume)

    async def pip_wait_ready(self, token):
        return await self.pip.wait_ready(token)

    async def pip_reveal(self, token):
        return await self.pip.reveal(token)

    async def pip_set_zoom(self, token, zoom):
        return await self.pip.set_zoom(token, zoom)

    async def pip_fit(self, token, width, height, fullscreen):
        return await self.pip.fit(token, width, height, fullscreen)

    async def pip_set_volume(self, token, volume):
        return await self.pip.set_volume(token, volume)

    async def pip_set_dark(self, token, dark):
        return await self.pip.set_dark(token, dark)

    async def pip_typing_begin(self, token):
        return await self.pip.typing_begin(token)

    async def pip_type_key(self, token, key):
        return await self.pip.type_key(token, key)

    async def pip_typing_end(self, token):
        return await self.pip.typing_end(token)

    async def pip_close(self, token):
        return await self.pip.close(token)

    # Trip between the PiP and Steam's browser (see backend/browser.py)
    async def pip_snapshot(self, token):
        return await self.pip.snapshot(token)

    async def pip_hold(self, token):
        return await self.pip.hold(token)

    async def pip_present(self, token, seconds, fullscreen):
        return await self.pip.present(token, seconds, fullscreen)

    async def pip_go(self, token, seconds, play):
        return await self.pip.go(token, seconds, play)

    async def handoff_browser_target(self, url, service_id, seconds):
        service, address = browser_target(url, service_id, seconds)
        return {"service": service, "url": address}

    async def handoff_pip_target(self, url, service_id, variant):
        service, address = pip_target(url, service_id, variant)
        return {"service": service, "url": address}

    async def browser_open(self, token, service_id, url, dark, volume, label, busy_label, curtain_text=None):
        return await self.browser.open(token, service_id, url, dark, volume, label, busy_label, curtain_text)

    async def browser_page(self, token, url, curtain_text=None):
        return self.browser.first_page(token, url, curtain_text)

    async def browser_uncurtain(self, token, fullscreen=False, playing=None):
        return await self.browser.uncurtain(token, fullscreen, playing)

    async def browser_present(self, token, seconds, fullscreen):
        return await self.browser.present(token, seconds, fullscreen)

    async def browser_go(self, token, seconds, play):
        return await self.browser.go(token, seconds, play)

    async def browser_hold(self, token):
        return await self.browser.hold(token)

    async def browser_reset_button(self, token):
        return await self.browser.reset_button(token)

    async def browser_release(self, token):
        return await self.browser.release(token)

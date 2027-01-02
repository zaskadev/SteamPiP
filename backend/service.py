# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Everything the interface can ask for, whatever puts Steam PiP in Steam.
main.py serves it to Decky; the version without Decky serves it itself."""
from __future__ import annotations

import asyncio
import os
import shutil

from .filter_lists import ListStore
from .browser import BrowserTab
from .gamepad import Gamepad
from .guide_bar import GuideBar
from .handoff import browser_target, pip_target
from .media import Media
from .pip import PipPage
from .region import Region
from .settings import SettingsFile
from . import accounts
from . import applemusic
from . import logos
from .chrome import Chrome
from .signin import AccountSignIn
from .updates import Updates
from . import spotify
from .ytmusic import YouTubeMusic
from .ytmusic_player import NeedsConsent, Unavailable, YouTubePlayer


def forget_old_programs(folder: str) -> None:
    """What earlier versions downloaded is of no use now: go-librespot and its own session (Spotify, before
    1.1.0), yt-dlp and QuickJS (YouTube Music, before 1.1.1)."""
    for name in ("spotify", "tools"):
        shutil.rmtree(os.path.join(folder, name), ignore_errors=True)


class Service:
    """Every method without a leading underscore can be called from the interface."""

    def _start(self, folder: str, version: str, source: tuple | None, logger, emit) -> None:
        """``folder``: where settings and sessions are kept. ``emit(event, *args)``: tells the interface.
        ``source``: where new versions are published (see updates.py)."""
        # Files this process creates (settings, sessions) are private.
        os.umask(0o077)
        self._logger = logger
        self.settings = SettingsFile(folder)
        self.updates = Updates(folder, version, logger, source)
        self.pip = PipPage(logger, emit)
        self.gamepad = Gamepad(self.pip)
        self.guide_bar = GuideBar(logger, emit)
        self.media = Media(self.pip)
        self.browser = BrowserTab(logger, emit)
        self.filter_store = ListStore(folder, logger)
        self.pip.filter_store = self.browser.filter_store = self.filter_store
        self.logos = logos.Logos(folder)
        self.music_youtube = YouTubeMusic(logger, emit)
        self.youtube_player = YouTubePlayer(self.music_youtube._session, logger, emit,
                                            lambda: (self.settings.load() or {}).get("adBlockEnabled") is not False)
        self.music_spotify = spotify.Spotify(logger, emit)
        forget_old_programs(folder)
        self.music_apple = applemusic.AppleMusic(folder, logger, emit)
        self.account_sign_ins = AccountSignIn(logger, emit)
        self.google_chrome = Chrome(logger, emit, self._release_chrome)
        self._rests: set = set()

    async def _release_chrome(self) -> None:
        await self.music_apple.release()
        await self.music_spotify.release()

    def _only_chrome(self, other) -> None:
        """Two hidden Chromes take a lot of memory: when one service plays, the other's closes."""
        task = asyncio.get_running_loop().create_task(other.rest())
        self._rests.add(task)
        task.add_done_callback(self._rests.discard)

    def _stop(self) -> None:
        """Stops the programs of its own, at once and without waiting for anything."""
        if getattr(self, "filter_store", None):
            self.filter_store.stop()
        self.music_spotify.quit()
        self.music_apple.quit()

    # Settings
    async def get_settings(self):
        return {"settings": self.settings.load()}

    async def save_settings(self, settings):
        try:
            self.settings.save(settings)
            await self.youtube_player.set_block_ads(settings.get("adBlockEnabled") is not False)
            return {"ok": True}
        except (OSError, ValueError) as error:
            self._logger.warning("Could not save settings: %s", error)
            return {"ok": False, "error": "settings_not_saved"}

    # What language and country the music services answer in (see backend/region.py).
    async def set_region(self, language, country=""):
        region = Region(language, country)
        for service in (self.music_youtube, self.music_spotify, self.music_apple):
            service.set_region(region)
        return {"ok": True}

    # YouTube Music (see backend/ytmusic.py and, for its sound, backend/ytmusic_player.py). Errors reach the interface as {"error"}.
    async def ytmusic(self, action, *args):
        service, sound = self.music_youtube, self.youtube_player
        actions = {"status": service.status, "sign_in": service.sign_in, "cookie_notice": service.cookie_notice,
                   "search": service.search, "more": service.search_more,
                   "library": service.library, "featured": service.featured,
                   "collection": service.collection, "play": sound.play, "resume": sound.resume, "pause": sound.pause,
                   "seek": sound.seek, "volume": sound.volume, "stop": sound.stop}
        if action not in actions:
            return {"error": "unknown action"}
        try:
            return await actions[action](*args)
        except NeedsConsent:
            return {"error": "consent"}
        except Unavailable:
            self._logger.info("ytmusic: YouTube does not have that song any more")
            return {"error": "unavailable"}
        except Exception as error:  # noqa: BLE001 - offline, YouTube changed, Steam unreachable
            self._logger.warning(f"ytmusic {action} failed: {type(error).__name__}: {error}")
            return {"error": "failed"}

    # Spotify (see backend/spotify.py).
    async def spotify(self, action, *args):
        service = self.music_spotify
        actions = {"status": service.status, "search": service.search, "more": service.search_more,
                   "library": service.library, "featured": service.featured, "collection": service.collection,
                   "play": service.play, "resume": service.resume, "pause": service.pause, "seek": service.seek,
                   "volume": service.volume, "stop": service.stop}
        if action not in actions:
            return {"error": "unknown action"}
        try:
            answer = await actions[action](*args)
            if action in ("play", "resume"):
                self._only_chrome(self.music_apple)
            return answer
        except spotify.NotSignedIn:
            return {"error": "signed_out"}
        except spotify.NoChrome:
            return {"error": "no_chrome"}
        except spotify.NeedsPremium:
            return {"error": "premium"}
        except Exception as error:  # noqa: BLE001 - offline, Spotify changed, Chrome gone
            self._logger.warning(f"spotify {action} failed: {type(error).__name__}: {error}")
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
            answer = await actions[action](*args)
            if action in ("play", "resume"):
                self._only_chrome(self.music_spotify)
            return answer
        except applemusic.NotSignedIn:
            return {"error": "signed_out"}
        except applemusic.NoChrome:
            return {"error": "no_chrome"}
        except applemusic.NoSubscription:
            return {"error": "subscription"}
        except Exception as error:  # noqa: BLE001 - offline, Apple changed, Chrome gone
            self._logger.warning(f"applemusic {action} failed: {type(error).__name__}: {error}")
            return {"error": "failed"}

    # Google Chrome, needed by Spotify and Apple Music (see backend/chrome.py).
    async def chrome(self, action):
        actions = {"status": self.google_chrome.status, "install": self.google_chrome.install, "uninstall": self.google_chrome.uninstall}
        return await actions[action]() if action in actions else {"error": "unknown action"}

    async def updates_check(self, force=False, started=False):
        return await self.updates.check(bool(force), bool(started))

    async def updates_ignore(self, version):
        return await self.updates.ignore(str(version))

    async def account_sign_in(self, account, address):
        return await self.account_sign_ins.start(account, address)

    async def accounts_signed_in(self):
        found = await accounts.signed_in()
        return {**found, "spotify": found["spotify"] and not self.music_spotify.refused, "applemusic": self.music_apple.signed_in()}

    async def account_sign_out(self, account):
        # Spotify and Apple Music also have a copy of their session in the hidden Chrome.
        clear = {"spotify": self.music_spotify.forget, "applemusic": self.music_apple.sign_out}.get(account)
        if clear is not None:
            try:
                await clear()
            except Exception as error:  # noqa: BLE001 - reported to the interface
                self._logger.warning(f"{account} sign-out failed: {type(error).__name__}: {error}")
                return {"ok": False, "error": "failed"}
        return await accounts.sign_out(account)

    async def pip_prepare(self, token, service_id, dark, zoom, volume, block_ads=False):
        return await self.pip.prepare(token, service_id, dark, zoom, volume, block_ads)

    async def pip_set_adblock(self, token, enabled):
        return await self.pip.set_adblock(token, enabled)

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

    async def pip_picture(self, token):
        return await self.pip.picture(token)

    async def pip_pad(self, token, action, *args):
        return await self.gamepad.do(token, action, *args)

    # The gamepad's row of buttons, in a window of its own (see backend/guide_bar.py)
    async def bar_open(self, token):
        return await self.guide_bar.open(token)

    async def bar_show(self, token, html):
        return await self.guide_bar.show(token, html)

    async def bar_close(self, token):
        return await self.guide_bar.close(token)

    async def pip_media(self, token, action="look", by=0):
        return await self.media.do(token, action, by)

    async def pip_close(self, token):
        result = await self.pip.close(token)
        if self.pip.token is None:
            await self.media.forget()
        return result

    # Trip between the PiP and Steam's browser (see backend/browser.py)
    async def pip_snapshot(self, token):
        return await self.pip.snapshot(token)

    async def pip_page(self, token):
        return await self.pip.page(token)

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

    async def browser_open(self, token, service_id, url, dark, volume, label, busy_label, curtain_text=None, block_ads=False):
        return await self.browser.open(token, service_id, url, dark, volume, label, busy_label, curtain_text, block_ads)

    async def browser_page(self, token, url, curtain_text=None):
        return self.browser.first_page(token, url, curtain_text)

    async def browser_current(self, token):
        return await self.browser.page(token)

    # The logos of the user's own sites (see backend/logos.py)
    async def logos_load(self):
        return self.logos.load()

    async def logo_save(self, site, image=None):
        try:
            self.logos.save(site, image)
            return {"ok": True}
        except (OSError, ValueError) as error:
            self._logger.warning("Could not keep a logo: %s", error)
            return {"ok": False}

    async def logo_find(self, url):
        """For a typed address: asked from the site itself."""
        try:
            return await logos.from_site(str(url))
        except Exception as error:  # noqa: BLE001 - offline, or a site that breaks the rules
            self._logger.info("No logo: %s", type(error).__name__)
            return []

    async def logo_of_page(self, where, token):
        return await (self.browser if where == "browser" else self.pip).logos(token)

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

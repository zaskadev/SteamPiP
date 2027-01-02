# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""The sound of YouTube Music: its own web player, in a page of Steam's browser that is never shown.

The interface makes the page (only Steam's own code can) and gives its token;
here it is opened, without pictures, and told what to play. The Google session
is the one of Steam's browser, which both share: a paid account has no adverts,
and the others have YouTube's, or none with the ad blocker on.
"""
from __future__ import annotations

import asyncio
import json
import re
import time
from urllib.parse import urlsplit

from backend import youtube_filter
from backend.cdp import CdpConnection, CdpError, find_page
from backend.ytmusic_page import BINDING, PAGE_SCRIPT

EVENT = "ytmusic_event"
TOKEN = re.compile(r"[a-f0-9]{32}")
SONG = re.compile(r"[A-Za-z0-9_-]{1,64}")
HOST = "music.youtube.com"
IDLE_SECONDS = 300
TIDY_SECONDS = 5
OPEN_SECONDS = 25
ANSWER_SECONDS = 10
# Nobody sees the page: its pictures and letters stay out.
BLOCKED = ["*.jpg*", "*.png*", "*.webp*", "*ytimg.com/vi*", "*googleusercontent.com*", "*ggpht.com*", "*fonts.gstatic.com*"]


class NeedsConsent(Exception):
    """In Europe, without a session, Google first asks about its cookies: that is for the user to answer."""


def answer_script(accept: bool) -> str:
    """Presses the button of Google's cookie notice that the user chose. In any language, "set_eom"
    (only the essential ones) tells its two forms apart."""
    return """(() => {
  const form = [...document.forms].find((form) => form.querySelector('input[name="set_eom"]')?.value === '%s');
  const button = form?.querySelector('button');
  button?.click();
  return !!button;
})()""" % ("false" if accept else "true")


class Unavailable(Exception):
    """YouTube no longer has the song, or not in this country."""


def blank_url(token: str) -> str:
    return "about:blank#steampip-music-" + token


class YouTubePlayer:
    def __init__(self, session, logger=None, emit=None, block_ads=lambda: False):
        """``session``: gives the aiohttp session. ``block_ads``: whether the user has the ad blocker on."""
        self.session, self.logger, self.emit, self.block_ads = session, logger, emit, block_ads
        self.connection = None
        self.token = ""
        self.ready = False  # YouTube Music is open in the page
        self.filtering = False
        self.playing = False
        self.orders = 0
        self.tidied = 0  # the order after which the page last let go of its leftovers
        self.idle = None
        self.lock = asyncio.Lock()
        self.tasks: set = set()

    def _log(self, level: str, text: str) -> None:
        if self.logger:
            getattr(self.logger, level)(f"ytmusic: {text}")

    def _spawn(self, coroutine) -> None:
        task = asyncio.get_running_loop().create_task(coroutine)
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    def _tell(self, note: dict) -> None:
        if self.emit:
            self._spawn(self.emit(EVENT, note))

    # The page --------------------------------------------------------------------------

    async def _open(self, token: str, song: str, cookies: bool | None = None) -> None:
        async with self.lock:
            if self.ready and self.token == token and self.connection is not None and self.connection.open:
                return
            await self._leave()
            begun = time.monotonic()
            session = await self.session()
            page = await find_page(session, blank_url(token), attempts=30)
            if page is None:
                raise ConnectionError("Steam did not open the page")
            connection = CdpConnection(session, page, on_event=lambda event: self._event(token, event))
            await connection.connect()
            self.connection, self.token = connection, token
            try:
                for method, parameters in (
                        ("Page.enable", {}), ("Runtime.enable", {}), ("Network.enable", {}),
                        ("Runtime.addBinding", {"name": BINDING}),
                        ("Network.setBlockedURLs", {"urls": BLOCKED}),
                        ("Page.addScriptToEvaluateOnNewDocument", {"source": PAGE_SCRIPT})):
                    await connection.call(method, parameters)
                self.filtering = bool(self.block_ads())
                if self.filtering:
                    await connection.call("Page.addScriptToEvaluateOnNewDocument", {"source": youtube_filter.INSTALL_MUSIC})
                await self._awake(True)
                await connection.call("Page.navigate", {"url": f"https://{HOST}/watch?v={song}"}, timeout=20)
                await self._arrive(cookies)
            except BaseException:
                await self._leave()
                raise
            self.ready = True
            self._log("info", f"page open in {time.monotonic() - begun:.1f} s, ad blocker {'on' if self.filtering else 'off'}")

    async def _arrive(self, cookies: bool | None) -> None:
        """``cookies``: what the user answered to Google's notice; None when it has not been asked."""
        limit = time.monotonic() + OPEN_SECONDS
        asked, answered = 0.0, False
        while time.monotonic() < limit:
            try:
                place = await self.connection.evaluate("[location.href, !!window.__pip]")
            except (CdpError, asyncio.TimeoutError):  # between one page and the next
                if not self.connection.open:
                    raise
                place = None
            address, ours = place or ("", False)
            if ours:
                return
            host = urlsplit(address).hostname or ""
            if host.startswith("consent."):
                asked = asked or time.monotonic()
                if cookies is None or time.monotonic() - asked > ANSWER_SECONDS:
                    raise NeedsConsent()
                try:
                    answered = answered or bool(await self.connection.evaluate(answer_script(cookies)))
                except (CdpError, asyncio.TimeoutError):  # it left the notice while answering
                    if not self.connection.open:
                        raise
            await asyncio.sleep(0.05)
        raise ConnectionError("YouTube Music did not open")

    async def _awake(self, awake: bool) -> None:
        """A page out of sight does not load its sound: it is told it is being looked at until the song
        plays. Afterwards it goes on by itself, with less work for the processor."""
        await self.connection.call("Emulation.setFocusEmulationEnabled", {"enabled": awake})

    async def _leave(self) -> None:
        """Empties the page and lets go of it. The interface destroys it afterwards: with a page still
        open in it, Steam could ask whether to leave it, out of sight, and hang."""
        connection, self.connection = self.connection, None
        token, self.token = self.token, ""
        self.ready = self.playing = False
        if self.idle is not None:
            self.idle.cancel()
            self.idle = None
        if connection is None:
            return
        try:
            if connection.open:
                await connection.call("Page.navigate", {"url": blank_url(token)}, timeout=5)  # it can be opened again
        except (CdpError, asyncio.TimeoutError) as error:
            self._log("warning", f"the page did not empty: {error}")
        finally:
            await connection.close()

    def _touch(self) -> None:
        """Close the page after a while without music."""
        if self.idle is not None:
            self.idle.cancel()
            self.idle = None
        if self.ready and not self.playing:
            self.idle = asyncio.get_running_loop().call_later(IDLE_SECONDS, lambda: self._spawn(self._rest(self.token)))

    async def _rest(self, token: str) -> None:
        async with self.lock:
            if token != self.token or self.playing:
                return
            await self._leave()
        self._log("info", "page closed after a while without music")
        self._tell({"kind": "closed", "token": token})

    def _event(self, token: str, event: dict) -> None:
        method = event.get("method")
        if token != self.token:
            return
        if method == "@closed":
            self._log("warning", "the page closed by itself")
            self.connection, self.token = None, ""
            self.ready = self.playing = False
            self._tell({"kind": "stopped"})
            self._tell({"kind": "closed", "token": token})
        elif method == "Runtime.bindingCalled" and event.get("params", {}).get("name") == BINDING:
            try:
                note = json.loads(event["params"]["payload"])
            except (KeyError, TypeError, ValueError):
                return
            kind = note.get("kind")
            self.playing = kind in ("playing", "loading", "seek") or kind == "advert" and not note.get("paused")
            self._touch()
            if kind == "playing":
                self._spawn(self._relax())
            self._tell(note)

    async def _relax(self) -> None:
        try:
            await self._awake(False)
            await self._tidy()
        except (AttributeError, CdpError, asyncio.TimeoutError):
            pass  # closed meanwhile

    async def _tidy(self) -> None:
        """Once per song, when it is already playing: loading it leaves some 30 MB that the page no
        longer uses, and a page out of sight takes a long time to let go of them."""
        if self.tidied == self.orders:
            return
        mine = self.tidied = self.orders
        await asyncio.sleep(TIDY_SECONDS)
        if mine == self.orders and self.playing:
            await self.connection.call("HeapProfiler.collectGarbage")

    async def set_block_ads(self, enabled: bool) -> None:
        """The switch was touched: it counts from the next song."""
        if not self.ready or enabled == self.filtering:
            return
        try:
            if enabled:
                await self.connection.evaluate(youtube_filter.INSTALL_MUSIC)
            else:
                await self.connection.evaluate(youtube_filter.STOP)
            self.filtering = enabled
        except (AttributeError, CdpError, asyncio.TimeoutError) as error:
            self._log("warning", f"ad blocker not changed: {error}")

    async def _ask(self, action: str, *args, timeout: float = 40):
        expression = f"window.__pip({json.dumps(action)}, ...{json.dumps(list(args))})"
        answer = await self.connection.evaluate(expression, timeout=timeout, await_promise=True, user_gesture=True)
        if answer and answer.get("error") == "unavailable":
            raise Unavailable()
        if not answer or answer.get("error"):
            raise ConnectionError(f"{action}: {(answer or {}).get('error', 'no answer')}")
        return answer.get("value")

    # Player ------------------------------------------------------------------------------

    async def _sound(self, action: str, token: str, song: str, volume: int, position: float, cookies: bool | None = None) -> dict:
        if not isinstance(token, str) or not TOKEN.fullmatch(token) or not isinstance(song, str) or not SONG.fullmatch(song):
            raise ValueError("bad song")
        self.orders += 1
        mine = self.orders
        await self._open(token, song, cookies if isinstance(cookies, bool) else None)
        if mine != self.orders:
            return {"ok": True}  # closed, or another song, while the page opened
        await self._awake(True)
        begun = time.monotonic()
        try:
            answer = await self._ask(action, song, max(0, min(100, int(volume))), max(0, float(position)))
        except (ConnectionError, CdpError, Unavailable):
            if mine != self.orders:
                return {"ok": True}  # closed while it loaded
            raise
        if action == "play" and not (answer or {}).get("replaced"):
            self._log("info", f"song started in {time.monotonic() - begun:.1f} s")
        return answer or {"ok": True}

    async def play(self, song: str, volume: int, token: str, cookies: bool | None = None) -> dict:
        return await self._sound("play", token, song, volume, 0, cookies)

    async def resume(self, song: str, volume: int, position: float, token: str) -> dict:
        return await self._sound("resume", token, song, volume, position)

    async def _control(self, action: str, *args) -> dict:
        """Never opens the page: without it there is nothing to control."""
        if self.ready and self.connection is not None and self.connection.open:
            await self._ask(action, *args, timeout=10)
        return {"ok": True}

    async def pause(self) -> dict:
        return await self._control("pause")

    async def seek(self, position: float) -> dict:
        return await self._control("seek", max(0, float(position)))

    async def volume(self, value: int) -> dict:
        return await self._control("volume", max(0, min(100, int(value))))

    async def stop(self, token: str) -> dict:
        """The player was closed. ``token``: another page may already be playing the next song."""
        if token == self.token or not self.token:
            self.orders += 1
        async with self.lock:
            if token == self.token:
                await self._leave()
        return {"ok": True}

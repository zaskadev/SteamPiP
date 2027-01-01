# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Steam's browser while it shows a video that came from the PiP.

Order (the interface drives it):
  1. The interface opens the browser on ``first_page``: black, or the curtain
     (Steam puts its browser above everything, so the PiP is covered at once).
  2. ``open``: identity (always the web version), colour preference, silence
     and the floating button are set on that page; then the site loads, on a
     black background and behind the same curtain.
  3. ``present``: player ready, at the second, in fullscreen if it was. Silent.
  4. ``go``: the exact second again and sound; the interface closes the PiP
     and ``uncurtain`` fades the curtain out once the video shows as it must.
  5. While it is open the page sends notes (see browser_scripts.py). The button
     and leaving the browser reach the interface as an event.
  6. ``release``: the page goes black (frees the video) and is let go; black,
     so the next time the browser opens it never shows white first.

One connection while the browser is followed; it ends with the browser.
"""
from __future__ import annotations

import asyncio
import json
import secrets

import aiohttp

from . import logos, player
from .browser_scripts import browser_script, reset_button_script
from .curtain import curtain_page_url, curtain_script, hide_curtain_script, reveal_script
from .ad_filter import AdFilter
from .cdp import CdpConnection, CdpError, find_page
from .identity import cdp_commands
from .page_scripts import bootstrap_script, set_volume_script
from .site_scripts import site_script
from .pip import TOKEN
from .services import identity_of

EVENT = "steampip_browser"


BLACK_PAGE = "data:text/html,%3Chtml%20style%3D%22background%3A%23000%22%3E%3C%2Fhtml%3E"
_NO_COLOR = {}
_BLACK = {"color": {"r": 0, "g": 0, "b": 0, "a": 1}}


def marker(token: str) -> str:
    return "#steampip-browser-" + token


class BrowserTab:
    def __init__(self, logger, emit):
        self.logger = logger
        self.filter_store = None  # the ad blocker's lists, shared with the PiP (backend/filter_lists.py)
        self.emit = emit  # async (event, payload) -> None: the event to the interface
        self.session = None
        self.token = None
        self.connection = None
        self.ad_filter = None  # the experimental ad blocker (backend/ad_filter.py)
        self.binding = None
        self.state = {}
        self.volume = 100.0
        self.lock = asyncio.Lock()
        self.finished = False
        self.curtain_id = None
        self.sound_id = None
        self.started = None  # (second, when, playing) the video was started with

    def _current(self, token):
        return token == self.token and self.connection is not None and self.connection.open

    def first_page(self, token, url, curtain_text=None):
        """What Steam's browser opens on before the site: the curtain, or black."""
        if not isinstance(token, str) or not TOKEN.fullmatch(token):
            return {"ok": False, "error": "bad_token"}
        if curtain_text:
            return {"ok": True, "url": curtain_page_url(str(curtain_text), str(url), marker(token))}
        return {"ok": True, "url": BLACK_PAGE + marker(token)}

    async def open(self, token, service_id, url, dark, volume, label, busy_label, curtain_text=None, block_ads=False):
        if not isinstance(token, str) or not TOKEN.fullmatch(token):
            return {"ok": False, "error": "bad_token"}
        if not isinstance(url, str) or not url.startswith(("https://", "http://")):
            return {"ok": False, "error": "bad_url"}
        self.token = token
        async with self.lock:
            if self.token != token:
                return {"ok": False, "error": "replaced"}
            await self._disconnect()
            if self.session is None or self.session.closed:
                self.session = aiohttp.ClientSession()
            page = await find_page(self.session, marker(token), attempts=50, suffix=True)
            if page is None or self.token != token:
                return {"ok": False, "error": "page_not_found"}
            self.binding = "steamPipBrowser" + secrets.token_hex(8)
            self.state, self.finished, self.curtain_id = {"url": url}, False, None
            self.sound_id = self.started = None
            self.volume = float(volume)
            connection = CdpConnection(self.session, page, on_event=lambda event: self._event(token, event))
            await connection.connect()
            self.connection = connection
            self.ad_filter = AdFilter(connection, self.logger, self.filter_store)
            try:
                await connection.call("Page.enable")
                await self.ad_filter.set_enabled(block_ads is True)
                await connection.call("Runtime.enable")
                for method, params in cdp_commands(identity_of(service_id)):
                    await connection.call(method, params)
                await connection.call("Emulation.setEmulatedMedia", {
                    "features": [{"name": "prefers-color-scheme", "value": "dark" if dark else "light"}]})
                await connection.call("Runtime.addBinding", {"name": self.binding})
                # Between one page and the next the browser paints this, not white.
                await connection.call("Emulation.setDefaultBackgroundColorOverride", _BLACK)
                added = await connection.call("Page.addScriptToEvaluateOnNewDocument",
                                              {"source": bootstrap_script(token, 100, self.volume, silent=True)})
                self.sound_id = added.get("identifier")
                for source in (site_script(),
                               browser_script(self.binding, str(label), str(busy_label))):
                    await connection.call("Page.addScriptToEvaluateOnNewDocument", {"source": source})
                if curtain_text:
                    # The site loads behind the same curtain; ``uncurtain`` takes it away.
                    added = await connection.call("Page.addScriptToEvaluateOnNewDocument",
                                                  {"source": curtain_script(str(curtain_text), shown=True)})
                    self.curtain_id = added.get("identifier")
                # The site takes the first page's place in the browser's history:
                # B then leaves the browser instead of going back to that page
                # (which Chrome would refuse, leaving B doing nothing).
                await connection.evaluate(f"location.replace({json.dumps(url)})", timeout=3)
                if not await self._arrived(connection):
                    raise CdpError("the site did not load")
            except (CdpError, asyncio.TimeoutError, ValueError) as error:
                self.logger.warning("Browser could not be prepared: %s", error)
                await self._disconnect()
                return {"ok": False, "error": "prepare_failed"}
            self.logger.info("Browser prepared (%s)", identity_of(service_id))
            return {"ok": True}

    @staticmethod
    async def _arrived(connection, seconds=12.0):
        """Waits until the site's own page has replaced the first page."""
        loop = asyncio.get_running_loop()
        until = loop.time() + seconds
        while loop.time() < until and connection.open:
            try:
                if str(await connection.evaluate("location.protocol", timeout=1)).startswith("http"):
                    return True
            except (CdpError, asyncio.TimeoutError):
                pass  # between the two pages
            await asyncio.sleep(0.1)
        return False

    async def present(self, token, seconds, fullscreen):
        if not self._current(token):
            return {"ok": False, "fullscreen": False}
        for _ in range(3):
            try:
                return await player.present(self.connection, lambda: self._current(token), seconds, bool(fullscreen))
            except (CdpError, asyncio.TimeoutError):  # the page reloaded itself: again on the new one
                if not self._current(token):
                    break
        return {"ok": False, "fullscreen": False}

    async def go(self, token, seconds, play):
        """The video continues here: exact second, playing (or not) and audible."""
        if not self._current(token):
            return {"ok": False}
        play = None if play is None else bool(play)
        self.started = (player.seconds_or_none(seconds), self._loop_time(), play)
        try:
            await self._audible_from_now()
            await player.place(self.connection, seconds, play)
            await self.connection.evaluate(set_volume_script(self.volume), timeout=2)
            return {"ok": True}
        except (CdpError, asyncio.TimeoutError):
            return {"ok": False}

    async def _audible_from_now(self):
        """The pages that load from here on start with sound."""
        if self.sound_id is None:
            return
        await self.connection.call("Page.addScriptToEvaluateOnNewDocument",
                                   {"source": bootstrap_script(self.token, 100, self.volume, silent=False)})
        previous, self.sound_id = self.sound_id, None
        await self.connection.call("Page.removeScriptToEvaluateOnNewDocument", {"identifier": previous})

    async def _again(self, token, fullscreen):
        """The page reloaded itself: the video goes back to where it was. Returns whether it is in fullscreen."""
        connection = self.connection
        if not await self._arrived(connection, 8) or not self._current(token):
            return False
        seconds, since, play = self.started or (None, 0, None)
        if play is None:
            return False
        shown = await player.present(connection, lambda: self._current(token), seconds, fullscreen)
        if seconds is not None and play:
            seconds += max(0.0, min(30.0, self._loop_time() - since))
        await player.place(connection, seconds, play)
        await connection.evaluate(set_volume_script(self.volume), timeout=2)
        return shown["fullscreen"]

    @staticmethod
    def _loop_time():
        return asyncio.get_running_loop().time()

    async def uncurtain(self, token, fullscreen=False, playing=None):
        """Once the page shows what it must, the curtain fades out over it; later
        pages of the browser load normally (no curtain, usual background).

        YouTube reloads its page by itself soon after opening. The new page has
        a curtain of its own, so the wait starts again there."""
        if not self._current(token):
            return {"ok": False}
        connection, fullscreen = self.connection, bool(fullscreen)
        playing = None if playing is None else bool(playing)
        until, reloaded = self._loop_time() + 25, False
        while self._current(token) and self._loop_time() < until:
            try:
                if reloaded:
                    fullscreen = await self._again(token, fullscreen)
                    reloaded = False
                await connection.evaluate(reveal_script(fullscreen, playing), timeout=7, await_promise=True)
                break
            except CdpError:
                reloaded = True
                await asyncio.sleep(0.1)
            except asyncio.TimeoutError:
                break
        try:
            if self.curtain_id is not None:
                await connection.call("Page.removeScriptToEvaluateOnNewDocument", {"identifier": self.curtain_id})
                self.curtain_id = None
            await connection.call("Emulation.setDefaultBackgroundColorOverride", _NO_COLOR)
        except (CdpError, asyncio.TimeoutError):
            pass
        # Whatever happened, no page is left behind its curtain.
        for _ in range(3):
            if not self._current(token):
                break
            try:
                await connection.evaluate(hide_curtain_script(), timeout=3, await_promise=True)
                break
            except (CdpError, asyncio.TimeoutError):
                await asyncio.sleep(0.2)
        return {"ok": True}

    async def hold(self, token):
        """Pauses and silences the page; returns where the video was."""
        if not self._current(token):
            return {"ok": False, "state": self.state if token == self.token else None}
        try:
            state = await player.hold(self.connection)
            return {"ok": True, "state": state or self.state}
        except (CdpError, asyncio.TimeoutError):
            return {"ok": False, "state": self.state}

    async def page(self, token):
        """The web page showing (address and name), without touching it."""
        if not self._current(token):
            return {"ok": False}
        try:
            return {"ok": True, "page": await player.page(self.connection)}
        except (CdpError, asyncio.TimeoutError):
            return {"ok": False}

    async def logos(self, token):
        """The logos of the site showing, asked by its own page."""
        if not self._current(token):
            return []
        try:
            return await logos.from_page(self.connection)
        except (CdpError, asyncio.TimeoutError, KeyError):
            return []

    async def reset_button(self, token):
        """The return was cancelled: the floating button can be pressed again."""
        if self._current(token):
            try:
                await self.connection.evaluate(reset_button_script(), timeout=2)
            except (CdpError, asyncio.TimeoutError):
                pass
        return {"ok": True}

    async def release(self, token):
        """Black page (frees the decoder and stops the sound), then let go.

        It goes blank while the colour preference is still applied, so a site
        never sees it change while it can still react (YouTube would reload).
        """
        if token != self.token:
            return {"ok": True}
        self.token = None
        async with self.lock:
            connection = self.connection
            if connection is not None and connection.open:
                connection.on_event = None
                try:
                    await connection.evaluate("window.__steamPipBrowser?.dispose()", timeout=1)
                    await connection.call("Page.navigate", {"url": BLACK_PAGE}, timeout=2)
                except (CdpError, asyncio.TimeoutError):
                    pass
            await self._disconnect()
        return {"ok": True}

    def _event(self, token, event):
        if self.ad_filter and token == self.token:
            self.ad_filter.event(event)
        method = event.get("method")
        if method == "Runtime.bindingCalled" and event.get("params", {}).get("name") == self.binding:
            try:
                note = json.loads(event["params"]["payload"])
            except (KeyError, TypeError, ValueError):
                return
            if not isinstance(note, dict) or not isinstance(note.get("state"), dict):
                return
            self._remember(note["state"])
            if note.get("kind") in ("restore", "hidden"):
                self._send(token, note["kind"])
        elif method == "Page.frameNavigated":
            frame = event.get("params", {}).get("frame", {})
            # The browser left the site (not to a page of it): treat as closed.
            if not frame.get("parentId") and not str(frame.get("url", "")).startswith("http"):
                self._send(token, "closed")
        elif method == "@closed":
            self._send(token, "closed")

    def _remember(self, state):
        url = state.get("url")
        if isinstance(url, str) and url.startswith(("https://", "http://")):
            if url != self.state.get("url"):
                self.state = {"url": url}
            for key in ("live", "paused", "fullscreen", "video"):
                if isinstance(state.get(key), bool):
                    self.state[key] = state[key]
            seconds = player.seconds_or_none(state.get("time"))
            if seconds is not None:
                self.state["time"] = seconds

    def _send(self, token, kind):
        if token != self.token or (self.finished and kind != "restore"):
            return
        if kind == "closed":
            self.finished = True
        asyncio.get_running_loop().create_task(
            self.emit(EVENT, {"token": token, "kind": kind, "state": dict(self.state)}))

    async def _disconnect(self):
        if self.ad_filter:
            await self.ad_filter.close()
            self.ad_filter = None
        connection, self.connection = self.connection, None
        if connection is not None:
            connection.on_event = None
            await connection.close()

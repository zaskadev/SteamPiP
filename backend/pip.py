# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""The PiP page, seen from Chromium's side.

Opening, in this order (the interface drives it):
  1. The interface creates the window and loads ``about:blank#steampip-<token>``.
  2. ``prepare``: identity, colour preference, zoom, volume and silence are set
     on that blank page, before the website exists.
  3. The interface replaces the blank page with the website.
  4. ``wait_ready``: the website shows real content.
  5. ``reveal``: sound on; the interface shows the window.

One connection, kept while the PiP is open; a newer opening replaces it.
"""
import asyncio
import json
import math
import re
import secrets

import aiohttp

from . import logos, player, tv_remote
from .ad_filter import AdFilter
from .cdp import CdpConnection, CdpError, find_page
from .identity import cdp_commands, device_metrics, network_headers, network_user_agent
from .services import get_service, identity_of
from .keyboard_input import TYPING_BEGIN, TYPING_END, key_events
from .site_scripts import site_script
from .page_scripts import bootstrap_script, content_ready_script, set_volume_script, set_zoom_script

TOKEN = re.compile(r"[a-f0-9]{32}")
EVENT = "steampip_pip"  # the event to the interface: what the page tells


def blank_url(token: str) -> str:
    return "about:blank#steampip-" + token


class PipPage:
    def __init__(self, logger, emit):
        self.logger = logger
        self.filter_store = None  # the ad blocker's lists, shared with the big window (backend/filter_lists.py)
        self.emit = emit  # async (event, payload) -> None
        self.binding = None
        self.session = None
        self.token = None
        self.connection = None
        self.ad_filter = None  # the experimental ad blocker (backend/ad_filter.py), when asked for
        self.script_id = None
        self.zoom = 100.0
        self.volume = 100.0
        self.layout = None
        self.tv_keys = {}   # tvKeys of a TV version (backend/gamepad.py)
        self.identity = None
        self.size = None
        self.fullscreen = False
        self.lock = asyncio.Lock()
        self.swipes = asyncio.Lock()  # a swipe's arrows, one after another

    async def _session(self):
        if self.session is None or self.session.closed:
            self.session = aiohttp.ClientSession()
        return self.session

    def _current(self, token):
        return token == self.token and self.connection is not None and self.connection.open

    async def prepare(self, token, service_id, dark, zoom, volume, block_ads=False):
        if not isinstance(token, str) or not TOKEN.fullmatch(token):
            return {"ok": False, "error": "bad_token"}
        # A newer opening wins, also while an older one is still preparing.
        self.token = token
        async with self.lock:
            if self.token != token:
                return {"ok": False, "error": "replaced"}
            await self._disconnect()
            page = await find_page(await self._session(), blank_url(token))
            if page is None or self.token != token:
                return {"ok": False, "error": "page_not_found"}
            self.binding = "steamPipPage" + secrets.token_hex(8)
            connection = await CdpConnection(self.session, page, on_event=lambda event: self._event(token, event)).connect()
            self.connection = connection
            self.ad_filter = AdFilter(connection, self.logger, self.filter_store)
            try:
                # Chromium runs registered page scripts only with the Page domain on.
                await connection.call("Page.enable")
                await self.ad_filter.set_enabled(block_ads is True)
                await connection.call("Runtime.enable")
                self.identity = identity_of(service_id)
                for method, params in cdp_commands(self.identity):
                    await connection.call(method, params)
                await self._set_dark(dark)
                self.zoom, self.volume = float(zoom), float(volume)
                self.layout = (get_service(service_id) or {}).get("layoutWidth")
                self.tv_keys = (get_service(service_id) or {}).get("tvKeys") or {}
                self.size, self.fullscreen = None, False
                await self._register(silent=True)
                await connection.call("Runtime.addBinding", {"name": self.binding})
                await connection.call("Page.addScriptToEvaluateOnNewDocument", {"source": site_script(self.binding)})
                if self.tv_keys:
                    await connection.call("Page.addScriptToEvaluateOnNewDocument", {
                        "source": tv_remote.touch_script(self.binding, get_service(service_id)["home"])})
            except (CdpError, asyncio.TimeoutError, ValueError) as error:
                self.logger.warning("PiP could not be prepared: %s", error)
                await self._disconnect()
                return {"ok": False, "error": "prepare_failed"}
            self.logger.info("PiP prepared (%s)", self.identity)
            return {"ok": self.token == token, "filtered": self.ad_filter.active, "userAgent": network_user_agent(self.identity),
                    "headers": network_headers(self.identity)}

    def _event(self, token, event):
        """The page says whether it is all video (see site_scripts.py), or is gone.

        A TV app closes its own page to quit (B on YouTube TV's home): the
        connection then ends without our closing it, and the PiP has to go too.
        """
        if self.ad_filter and token == self.token:
            self.ad_filter.event(event)
        if event.get("method") == "@closed" and token == self.token:
            asyncio.get_running_loop().create_task(self.emit(EVENT, {"token": token, "gone": True}))
            return
        params = event.get("params", {})
        if event.get("method") != "Runtime.bindingCalled" or params.get("name") != self.binding or token != self.token:
            return
        try:
            note = json.loads(params.get("payload", ""))
        except (TypeError, ValueError):
            return
        if isinstance(note, dict) and isinstance(note.get("fills"), bool):
            asyncio.get_running_loop().create_task(self.emit(EVENT, {"token": token, "fills": note["fills"]}))
        elif isinstance(note, dict) and note.get("poke") is True:
            # Touched, clicked or typed on: the gamepad's row comes back (src/pip/gamepad/guideBar.ts).
            asyncio.get_running_loop().create_task(self.emit(EVENT, {"token": token, "poke": True}))
        elif isinstance(note, dict) and self.tv_keys:
            way = note.get("swipe")
            if note.get("pick") is True or way in tv_remote.DIRECTIONS:
                asyncio.get_running_loop().create_task(self._remote(token, "enter" if note.get("pick") is True else way))

    async def _remote(self, token, action):
        """A finger dragged over a TV version: the arrows of a remote, and its OK to end a jump in time."""
        async with self.swipes:
            if not self._current(token):
                return
            try:
                await tv_remote.press(self.connection, self.tv_keys, action)
            except (CdpError, asyncio.TimeoutError):
                pass

    async def _register(self, silent):
        """(Re)register the page script so later page loads get current values."""
        source = bootstrap_script(self.token, self.zoom, self.volume, silent)
        added = await self.connection.call("Page.addScriptToEvaluateOnNewDocument", {"source": source})
        previous, self.script_id = self.script_id, added.get("identifier")
        if previous:
            await self.connection.call("Page.removeScriptToEvaluateOnNewDocument", {"identifier": previous})

    async def _set_dark(self, dark):
        await self.connection.call("Emulation.setEmulatedMedia", {
            "features": [{"name": "prefers-color-scheme", "value": "dark" if dark else "light"}]})

    async def set_adblock(self, token, enabled):
        """The ad blocker switched on or off in the settings, with the PiP open."""
        async with self.lock:
            if not self._current(token) or not self.ad_filter:
                return {"ok": False}
            active = await self.ad_filter.set_enabled(enabled is True)
            return {"ok": active == enabled, "filtered": active}

    async def wait_ready(self, token):
        """Waits for the website (not the blank page before it) to show content."""
        loop = asyncio.get_running_loop()
        deadline = loop.time() + 20
        while self._current(token) and loop.time() < deadline:
            try:
                # Short rounds: a round started on a page that is then replaced
                # gets no answer, so it must not wait long.
                ready = await self.connection.evaluate(
                    content_ready_script(token, 2000), timeout=3, await_promise=True)
            except (CdpError, asyncio.TimeoutError):
                ready = "not-yet"  # the page was replaced while it was being asked
            if ready != "not-yet":
                self.logger.info("PiP content ready: %s", ready is True)
                return {"ok": True, "ready": ready is True and self.token == token}
            await asyncio.sleep(0.1)
        self.logger.info("PiP content not ready in time")
        return {"ok": self._current(token), "ready": False}

    async def reveal(self, token):
        if not self._current(token):
            return {"ok": False}
        try:
            # The page's console messages are not needed once it is open.
            await self.connection.call("Runtime.disable")
            await self._register(silent=False)
            await self.connection.evaluate(set_volume_script(self.volume))
            return {"ok": True}
        except (CdpError, asyncio.TimeoutError):
            return {"ok": False}

    async def picture(self, token):
        """The page as it is seen now, for growing or shrinking it."""
        if not self._current(token):
            return {"ok": False}
        try:
            shot = await self.connection.call("Page.captureScreenshot", {"format": "jpeg", "quality": 82, "optimizeForSpeed": True}, timeout=1)
            return {"ok": True, "picture": "data:image/jpeg;base64," + shot["data"]}
        except (CdpError, asyncio.TimeoutError, KeyError):
            return {"ok": False}

    async def set_zoom(self, token, zoom):
        if not self._current(token):
            return {"ok": False}
        try:
            self.zoom = float(zoom)
            await self.connection.evaluate(set_zoom_script(self.zoom))
            await self._register(silent=False)
            return {"ok": True}
        except (CdpError, asyncio.TimeoutError, ValueError):
            return {"ok": False}

    async def fit(self, token, width, height, fullscreen):
        """The PiP's size (CSS pixels) changed, or its fullscreen state."""
        if not self._current(token) or not self.layout:
            return {"ok": True}
        try:
            width, height = float(width), float(height)
            if not (math.isfinite(width) and math.isfinite(height)) or width < 1 or height < 1:
                return {"ok": False}
            self.size, self.fullscreen = (width, height), bool(fullscreen)
            await self._lay_out()
            return {"ok": True}
        except (CdpError, asyncio.TimeoutError, ValueError, TypeError):
            return {"ok": False}

    async def _lay_out(self):
        """Lays the page out at a width within the service's limits, scaled to the window.

        Kick changes design with width: without this its desktop site turned
        into the mobile one in a small PiP. The width depends on the window
        alone; the zoom stays the usual one, which does not change the design.
        Fullscreen keeps the same layout: changing it there makes Chromium
        leave fullscreen. Steam's view keeps the last size it was told even
        when told to stop, so a size is always given.
        """
        if self.size is None or self.fullscreen:
            return
        width, height = self.size
        wide = max(width, self.layout.get("min", 0))
        wide = min(wide, self.layout.get("max", wide))
        scale = width / wide
        await self.connection.call("Emulation.setDeviceMetricsOverride",
                                   device_metrics(self.identity, round(wide), round(height / scale), scale))

    async def set_volume(self, token, volume):
        if not self._current(token):
            return {"ok": False}
        try:
            self.volume = float(volume)
            await self.connection.evaluate(set_volume_script(self.volume))
            await self._register(silent=False)
            return {"ok": True}
        except (CdpError, asyncio.TimeoutError, ValueError):
            return {"ok": False}

    async def set_dark(self, token, dark):
        if not self._current(token):
            return {"ok": False}
        try:
            await self._set_dark(bool(dark))
            return {"ok": True}
        except (CdpError, asyncio.TimeoutError):
            return {"ok": False}

    async def typing_begin(self, token):
        """Steam's keyboard appeared: is it writing into a field of this PiP?"""
        if not self._current(token):
            return {"ok": False, "field": False}
        try:
            return {"ok": True, "field": await self.connection.evaluate(TYPING_BEGIN, timeout=1) is True}
        except (CdpError, asyncio.TimeoutError):
            return {"ok": False, "field": False}

    async def type_key(self, token, key):
        events = key_events(key)
        if events is None or not self._current(token):
            return {"ok": False}
        try:
            for method, params in events:
                await self.connection.call(method, params, timeout=1)
            return {"ok": True}
        except (CdpError, asyncio.TimeoutError):
            return {"ok": False}

    async def typing_end(self, token):
        if not self._current(token):
            return {"ok": False}
        try:
            await self.connection.evaluate(TYPING_END, timeout=1)
            return {"ok": True}
        except (CdpError, asyncio.TimeoutError):
            return {"ok": False}

    # The trip to and from Steam's browser (see backend/browser.py).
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

    async def snapshot(self, token):
        """Where the video is, without touching it."""
        if not self._current(token):
            return {"ok": False}
        try:
            return {"ok": True, "state": await player.read(self.connection)}
        except (CdpError, asyncio.TimeoutError):
            return {"ok": False}

    async def hold(self, token):
        """Pauses and silences the PiP; returns where the video was."""
        if not self._current(token):
            return {"ok": False}
        try:
            return {"ok": True, "state": await player.hold(self.connection)}
        except (CdpError, asyncio.TimeoutError):
            return {"ok": False}

    async def present(self, token, seconds, fullscreen):
        """Before reveal: player ready, paused at ``seconds``, fullscreen if asked."""
        if not self._current(token):
            return {"ok": False, "fullscreen": False}
        return await player.present(self.connection, lambda: self._current(token), seconds, bool(fullscreen))

    async def go(self, token, seconds, play):
        """Exact second and play state; ``reveal`` then gives it sound."""
        if not self._current(token):
            return {"ok": False}
        try:
            return {"ok": await player.place(self.connection, seconds, bool(play))}
        except (CdpError, asyncio.TimeoutError):
            return {"ok": False}

    async def close(self, token=None):
        if token is not None and token != self.token:
            return {"ok": True}
        self.token = None
        async with self.lock:
            await self._disconnect()
        return {"ok": True}

    async def _disconnect(self):
        if self.ad_filter:
            await self.ad_filter.close()
            self.ad_filter = None
        connection, self.connection, self.script_id = self.connection, None, None
        if connection is not None:
            await connection.close()

# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""The experimental ad blocker: one filter per open page (the PiP or the big window). Nothing else of Steam is filtered."""
import asyncio
from . import compact, youtube_filter, site_ads, video_ads, filter_lists
from urllib.parse import urlsplit
import importlib.util
import platform
import json
from pathlib import Path
from functools import lru_cache

INSTALL = compact.INSTALL + ";\n" + site_ads.INSTALL + ";\n" + youtube_filter.INSTALL
STOP = compact.STOP + ";\n" + site_ads.STOP + ";\n" + youtube_filter.STOP

# Never block a media CDN based on a video filename, query string or a
# substring. Require both a dedicated ad host and an EasyList match.
AD_MEDIA_HOSTS = ("doubleclick.net", "googlesyndication.com", "ads.twitch.tv",
                  "ads.kick.com", "amazon-adsystem.com", "adsrvr.org", "ads.yahoo.com")


def ad_media(url):
    host = (urlsplit(url).hostname or "").rstrip(".")
    return any(host == name or host.endswith("." + name) for name in AD_MEDIA_HOSTS)


SHARED = Path(__file__).resolve().parents[1] / "shared"


@lru_cache(maxsize=1)
def load_engine():
    return build_engine(filter_lists.bundled())


def build_engine(parts):
    if platform.system() == "Linux":
        path = SHARED / "brave" / platform.machine() / "adblock.abi3.so"
        spec = importlib.util.spec_from_file_location("adblock", path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
    else:
        import adblock as mod  # development only
    rules = mod.FilterSet(False)
    for name,data in parts.items():
        rules.add_filter_list(filter_lists.rules(name,data))
    rules.add_filter_list(video_ads.RULES)
    # TV waits for this bootstrap request before it starts video playback.
    rules.add_filter_list("@@||googlevideo.com/initplayback^$xmlhttprequest,domain=youtube.com")
    return mod.Engine(rules)


class AdFilter:
    def __init__(self, connection, logger, store=None):
        self.store = store
        self.conn, self.logger = connection, logger
        self.engine = None
        self.script_id = None
        self.main_frame = None
        self.active = False
        self.source = ""
        self.tasks = set()
        self.blocked = self.seen = self.schedules = 0
        self.lock = asyncio.Lock()

    async def set_enabled(self, enabled):
        async with self.lock:
            if enabled == self.active:
                return self.active
            try:
                if enabled:
                    load = self.store.attach(self) if self.store else asyncio.to_thread(load_engine)
                    self.engine = await asyncio.wait_for(load, 8)
                    frame = await self.conn.call("Page.getFrameTree")
                    self.main_frame = frame["frameTree"]["frame"].get("id")
                    self.source = frame["frameTree"]["frame"]["url"]
                    script = await self.conn.call("Page.addScriptToEvaluateOnNewDocument",
                                                  {"source": INSTALL})
                    self.script_id = script["identifier"]
                    if self.source.startswith(("https://", "http://")):
                        await self.conn.evaluate(INSTALL)
                    self.active = True
                    self._queue_styles()
                    await self.conn.call("Fetch.enable", {"patterns": [
                        {"urlPattern": scheme + "://*", "requestStage": "Request"}
                        for scheme in ("http", "https")]}, timeout=2)
                else:
                    await self._disable()
            except Exception:
                self.logger.warning("Ad filtering unavailable, continuing without filters")
                await self._disable()
            return self.active

    async def _disable(self):
        if self.store:
            self.store.detach(self)
        self.active = False
        self.engine = None
        self.source = ""
        ident, self.script_id = self.script_id, None
        if self.conn.open:
            if ident is not None:
                try:
                    await self.conn.call("Page.removeScriptToEvaluateOnNewDocument", {"identifier": ident}, timeout=1)
                    await self.conn.evaluate(STOP,timeout=1)
                except Exception:
                    self.logger.warning("Could not confirm page filter shutdown")
            try:
                await self.conn.call("Fetch.disable", timeout=1)
            except Exception:
                self.logger.warning("Could not confirm filter shutdown")

    def _queue_styles(self):
        if self.source.startswith(("https://", "http://")):
            task = asyncio.create_task(self._add_styles(self.source))
            self.tasks.add(task)
            task.add_done_callback(self.tasks.discard)

    async def _add_styles(self, source):
        try:
            if not self.active or self.source != source:
                return
            host = urlsplit(source).hostname
            if not host or ":" in host:
                return
            selectors = site_ads.extra_rules(self.engine, host)
            if selectors:
                args = json.dumps([host, selectors])
                await self.conn.evaluate(f"void window.__pipAdStyles?.add?.(...{args})", timeout=2)
        except Exception:
            pass  # An unsupported selector must not interrupt network filtering.

    def event(self, event):
        method, data = event.get("method"), event.get("params", {})
        if method == "Page.frameNavigated" and self.active:
            frame = data.get("frame", {})
            if not frame.get("parentId"):
                self.main_frame = frame.get("id")
                self.source = frame.get("url", "")
                self._queue_styles()
        if method != "Fetch.requestPaused":
            return
        self.seen += 1
        block = False
        empty = None
        kind = data.get("resourceType", "Other")
        # Chromium may start scripts before frameNavigated on a new document.
        if self.active and kind == "Document" and data.get("frameId") and data["frameId"] == self.main_frame:
            self.source = data["request"]["url"]
        if self.active and kind != "Document" and len(self.tasks) < 128:
            try:
                resource = "xmlhttprequest" if kind in ("XHR", "Fetch") else kind.lower()
                url = data["request"]["url"]
                if kind != "Media" or ad_media(url):
                    block = self.engine.check_network_urls(url, self.source, resource).matched
                if block and resource == "xmlhttprequest":
                    empty = video_ads.schedule(data["request"])
            except Exception:
                pass
        task = asyncio.create_task(self._answer(data["requestId"], block, empty))
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    async def _answer(self, ident, block, empty=None):
        try:
            if block and self.active:
                if empty:
                    await self.conn.call("Fetch.fulfillRequest", {"requestId": ident, **empty}, timeout=2)
                    self.schedules += 1
                else:
                    await self.conn.call("Fetch.failRequest", {"requestId": ident,
                                         "errorReason": "BlockedByClient"}, timeout=2)
                self.blocked += 1
            else:
                await self.conn.call("Fetch.continueRequest", {"requestId": ident}, timeout=2)
        except Exception:
            if self.active and self.conn.open:
                try:
                    await self.conn.call("Fetch.continueRequest", {"requestId": ident}, timeout=1)
                except asyncio.TimeoutError:
                    await self.set_enabled(False)
                except Exception:
                    pass  # closed frame or already completed

    async def close(self):
        await self.set_enabled(False)
        for task in list(self.tasks):
            task.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)

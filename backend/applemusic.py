# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Apple Music through its own web player in a hidden Google Chrome.

Chrome runs only while Apple Music is in use: it starts with the first search,
list or song, and closes with the player or after five minutes without music. Signing in happens
once, in Steam's browser; that session is then copied to the hidden Chrome's
own profile, on this machine.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import time
import urllib.parse

from backend import signin
from backend.applemusic_page import BINDING, PAGE_SCRIPT, SIGN_IN_SCRIPT, TOKEN_COOKIE
from backend.chrome import APP, HiddenChrome, installations
from backend.region import Region

IDLE_SECONDS = 300
EVENT = "applemusic_event"
SIGNED_IN = "applemusic_signed_in"
SITE = "https://music.apple.com"
PROFILE = f"~/.var/app/{APP}/config/steam-pip-applemusic"
SONGS = "songs"
SONGS_NAME = {"es": "Canciones de tu biblioteca", "en": "Songs in your library", "de": "Songs in deiner Mediathek",
              "fr": "Titres de votre bibliothèque", "pt": "Músicas da sua biblioteca"}
LANGUAGE_TAGS = {"es": "es-ES", "en": "en-GB", "de": "de-DE", "fr": "fr-FR", "pt": "pt-BR"}
PAGE_SIZE = 25
MOST_SONGS = 1000
IDENT = re.compile(r"[A-Za-z0-9._-]{1,80}")


class NotSignedIn(Exception):
    pass


class NoChrome(Exception):
    pass


class NoSubscription(Exception):
    pass


# Reading Apple's answers --------------------------------------------------------

def picture(attributes: dict, size: int = 600) -> str:
    address = str((attributes.get("artwork") or {}).get("url") or "")
    return address.replace("{w}", str(size)).replace("{h}", str(size)).replace("{c}", "bb").replace("{f}", "jpg")


def track(item: dict) -> dict | None:
    attributes = item.get("attributes") or {}
    playing = attributes.get("playParams") or {}
    # Without playParams Apple does not let it sound; music videos are not songs.
    if item.get("type") not in ("songs", "library-songs") or not playing.get("id"):
        return None
    return {
        "id": str(playing["id"]),
        "name": str(attributes.get("name") or ""),
        "artist": str(attributes.get("artistName") or ""),
        "cover": picture(attributes),
        "duration": round((attributes.get("durationInMillis") or 0) / 1000),
    }


def collection(item: dict) -> dict:
    attributes = item.get("attributes") or {}
    about = attributes.get("description")
    return {
        "id": str(item.get("id") or ""),
        "name": str(attributes.get("name") or ""),
        "description": str(attributes.get("curatorName") or attributes.get("artistName")
                           or (about.get("short") if isinstance(about, dict) else "") or ""),
        "cover": picture(attributes),
        "kind": "album" if "albums" in str(item.get("type")) else "playlist",
    }


def unique(items: list) -> list:
    seen, kept = set(), []
    for item in items:
        if item and item["id"] and item["id"] not in seen:
            seen.add(item["id"])
            kept.append(item)
    return kept


def songs_path(ident: str, store: str) -> str:
    """Where the songs of a list are. Apple's identifiers say what they belong to."""
    if ident == SONGS:
        return "/v1/me/library/songs"
    if not IDENT.fullmatch(ident):
        raise ValueError("unknown list")
    if ident.startswith("p."):
        return f"/v1/me/library/playlists/{ident}/tracks"
    if ident.startswith("l."):
        return f"/v1/me/library/albums/{ident}/tracks"
    return f"/v1/catalog/{store}/{'playlists' if ident.startswith('pl.') else 'albums'}/{ident}/tracks"


def language_tag(region: Region, supported: list | None = None) -> str:
    """How Apple names the language. Each country's shop speaks a few (the United States' Spanish is
    es-MX) and answers in its own when asked for any other, so English is asked for instead."""
    supported = [str(tag) for tag in supported or []]
    wanted = [LANGUAGE_TAGS[region.language], f"{region.language}-{region.country}"]
    for tag in wanted:
        if tag in supported:
            return tag
    for language in (region.language, "en"):
        for tag in supported:
            if tag.split("-")[0] == language:
                return tag
    return wanted[0]


def apple_cookies(cookies: list) -> list:
    """Apple's session, in the form Chrome takes it back."""
    kept = []
    for cookie in cookies:
        domain = str(cookie.get("domain", ""))
        if domain.lstrip(".") != "apple.com" and not domain.endswith(".apple.com"):
            continue
        copy = {key: cookie[key] for key in ("name", "value", "domain", "path", "secure", "httpOnly", "sameSite") if key in cookie}
        if (cookie.get("expires") or 0) > 0:
            copy["expires"] = cookie["expires"]
        kept.append(copy)
    return kept


# The service ------------------------------------------------------------------

class AppleMusic:
    def __init__(self, settings_dir: str, logger=None, emit=None, browser: HiddenChrome | None = None):
        self.account_path = os.path.join(settings_dir, "applemusic.json")
        self.logger = logger
        self.emit = emit
        self.browser = browser or HiddenChrome(os.path.expanduser(PROFILE))
        self.region = Region()
        self.playing = False
        self.orders = 0  # songs asked for and closings, to know which was the last
        self.reading = 0  # lists and searches under way, which need Chrome too
        self.idle = None
        self.tasks: set = set()
        self.start_lock = asyncio.Lock()
        self.sign_in_task = None
        self.featured_cache: tuple | None = None

    def _log(self, level: str, text: str) -> None:
        if self.logger:
            getattr(self.logger, level)(f"applemusic: {text}")

    def _spawn(self, coroutine) -> None:
        task = asyncio.get_running_loop().create_task(coroutine)
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    # Account: what is remembered without opening Chrome ---------------------------

    def _account(self) -> dict | None:
        try:
            with open(self.account_path, encoding="utf-8") as file:
                saved = json.load(file)
            return saved if isinstance(saved, dict) and saved.get("store") and self.browser.has_profile() else None
        except (OSError, ValueError):
            return None

    def signed_in(self) -> bool:
        return self._account() is not None

    def _remember(self, account: dict | None) -> None:
        if account is None:
            try:
                os.remove(self.account_path)
            except FileNotFoundError:
                pass
            return
        partial = self.account_path + ".partial"
        with open(partial, "w", encoding="utf-8") as file:
            os.fchmod(file.fileno(), 0o600)
            json.dump(account, file, ensure_ascii=False)
        os.replace(partial, self.account_path)

    # Chrome ----------------------------------------------------------------------

    async def _start(self, cookies: list | None = None) -> None:
        async with self.start_lock:
            if self.browser.running and cookies is None:
                return
            if not installations():
                raise NoChrome()
            begun = time.monotonic()
            self.playing = False
            try:
                page = await self.browser.start(self._event)
                for method, parameters in (
                        ("Page.enable", {}), ("Runtime.enable", {}), ("Runtime.addBinding", {"name": BINDING}),
                        ("Page.addScriptToEvaluateOnNewDocument", {"source": PAGE_SCRIPT})):
                    await page.call(method, parameters)
                if cookies:
                    await page.call("Network.setCookies", {"cookies": cookies})
                store = self._store()
                await page.call("Page.navigate", {"url": f"{SITE}/{store}/new"}, timeout=20)
            except BaseException:
                await self.browser.stop()
                raise
            self._touch()
            self._log("info", f"Chrome started in {time.monotonic() - begun:.1f} s")
            if cookies is None:
                self._spawn(self._photo())

    async def release(self) -> None:
        """Closes Chrome and frees its memory."""
        self.playing = False
        if self.idle is not None:
            self.idle.cancel()
            self.idle = None
        async with self.start_lock:
            if self.browser.running or self.browser.process is not None:
                await self.browser.stop()
                self._log("info", "Chrome closed")

    async def rest(self) -> None:
        if not self.playing:
            await self.release()

    def _touch(self) -> None:
        """Close Chrome after a while without music or requests."""
        if self.idle is not None:
            self.idle.cancel()
            self.idle = None
        if not self.playing and self.browser.running:
            self.idle = asyncio.get_running_loop().call_later(IDLE_SECONDS, lambda: self._spawn(self.rest()))

    def quit(self) -> None:
        """For the plugin's unload: closes Chrome without waiting for it."""
        if self.browser.process is not None:
            self.browser.quit()

    def _event(self, event: dict) -> None:
        method = event.get("method")
        if method == "@closed":
            self._log("warning", "Chrome closed by itself")
            self.playing = False
            self._spawn(self.release())
            self._tell({"kind": "stopped"})
        elif method == "Runtime.bindingCalled" and event.get("params", {}).get("name") == BINDING:
            note = json.loads(event["params"]["payload"])
            if note.get("kind") in ("playing", "paused", "stopped", "ended"):
                self.playing = note["kind"] == "playing"
                self._touch()
            self._tell(note)

    def _tell(self, note: dict) -> None:
        if self.emit:
            self._spawn(self.emit(EVENT, note))

    async def _page(self, action: str, *args, timeout: float = 60):
        """Runs one of the page's actions (see applemusic_page.py)."""
        from backend.cdp import CdpError
        expression = f"window.__pip ? window.__pip({json.dumps(action)}, ...{json.dumps(list(args))}) : null"
        for attempt in range(100):
            try:
                answer = await self.browser.page.call("Runtime.evaluate", {
                    "expression": expression, "returnByValue": True, "awaitPromise": True, "userGesture": True}, timeout=timeout)
                answer = answer.get("result", {}).get("value")
            except CdpError:
                # The page moved on (Apple redirects when it opens): ask the new one.
                if not self.browser.running or attempt > 5:
                    raise
                answer = None
            if answer is not None:
                break
            await asyncio.sleep(0.1)
        else:
            raise ConnectionError("Apple Music did not open")
        problem = answer.get("error")
        if problem == "signed_out":
            self._remember(None)
            raise NotSignedIn()
        if problem == "subscription":
            raise NoSubscription()
        if problem:
            raise ConnectionError(f"{action}: {problem}")
        return answer.get("value")

    async def _ask(self, action: str, *args, timeout: float = 60):
        if not self._account():
            raise NotSignedIn()
        self.reading += 1
        try:
            await self._start()
            self._touch()
            return await self._page(action, *args, timeout=timeout)
        finally:
            self.reading -= 1

    async def _sound(self, action: str, *args) -> dict:
        if not self._account():
            raise NotSignedIn()
        self.orders += 1
        mine = self.orders
        await self._start()
        if mine != self.orders:
            return {"ok": True}  # closed, or another song, while Chrome opened
        self._touch()
        return await self._page(action, *args)

    # Signing in --------------------------------------------------------------------

    async def status(self) -> dict:
        account = self._account()
        if not account:
            return {"signed_in": False}
        return {"signed_in": True, "name": account.get("name", ""), "avatar": account.get("avatar", "")}

    def set_region(self, region: Region) -> None:
        if region != self.region:
            self.region = region
            self.featured_cache = None

    async def sign_in(self) -> dict:
        if not installations():
            raise NoChrome()
        if self.sign_in_task is not None:
            self.sign_in_task.cancel()
        marker = signin.new_marker()
        # Apple takes the countries where it has no shop to the United States'.
        address = f"{SITE}/{self.region.country.lower()}/login?l={language_tag(self.region)}"
        self.sign_in_task = asyncio.get_running_loop().create_task(self._follow_sign_in(address, marker))
        return {"url": signin.start_page(address, marker)}

    async def _follow_sign_in(self, address: str, marker: str) -> None:
        """Waits in Steam's browser for Apple's session, copies it and closes."""
        async def finish(cookies: list) -> None:
            await self._adopt(cookies)
            if self.emit:
                await self.emit(SIGNED_IN, {})
        try:
            await signin.follow(marker, address, self._until_signed_in, finish, SIGN_IN_SCRIPT)
        except asyncio.TimeoutError:
            self._log("info", "sign-in not finished")
        except Exception as error:  # noqa: BLE001 - shown as still signed out
            self._log("warning", f"sign-in failed: {type(error).__name__}: {error}")
            if self.emit:
                await self.emit(SIGNED_IN, {"error": "failed"})

    async def _until_signed_in(self, connection, events: asyncio.Queue) -> list | None:
        while True:
            event = await events.get()
            method = event.get("method")
            if method == "@closed":
                return None
            if not signin.noticed(event) and method != "Page.loadEventFired":
                continue
            cookies = (await connection.call("Network.getAllCookies")).get("cookies") or []
            if any(cookie.get("name") == TOKEN_COOKIE and cookie.get("value") for cookie in cookies):
                return apple_cookies(cookies)

    async def _adopt(self, cookies: list) -> None:
        """Opens the hidden Chrome with the new session and checks that Apple accepts it."""
        await self.release()
        await self.browser.forget()
        await self._start(cookies)
        account = await self._page("account")
        known = {"store": account["store"], "languages": account.get("languages") or []}
        self._remember({**known, "name": "", "avatar": ""})
        self._log("info", f"signed in; store {account['store']}, subscription {account['subscribed']}")
        self._remember({**known, "name": await self._page("profile"), "avatar": ""})
        await self._photo()

    async def _photo(self) -> None:
        """The photo of their Apple Music profile, if they made one. It is looked at each time Chrome opens."""
        try:
            profile = (await self._page("api", "/v1/me/social/profile")).get("data") or [{}]
            account, photo = self._account(), picture(profile[0].get("attributes") or {}, 120)
            if account and account.get("avatar") != photo:
                self._remember({**account, "avatar": photo})
        except Exception as error:  # noqa: BLE001 - it is only decoration
            if self.browser.running:
                self._log("warning", f"no profile photo: {type(error).__name__}: {error}")

    async def sign_out(self) -> dict:
        if self.sign_in_task is not None:
            self.sign_in_task.cancel()
            self.sign_in_task = None
        self._remember(None)
        self.featured_cache = None
        await self.release()
        await self.browser.forget()
        return {"ok": True}

    # Catalogue -------------------------------------------------------------------

    def _store(self) -> str:
        return (self._account() or {}).get("store") or self.region.country.lower()

    def _catalog(self, path: str, **query) -> str:
        query["l"] = language_tag(self.region, (self._account() or {}).get("languages"))
        return f"/v1/catalog/{self._store()}/{path}?" + urllib.parse.urlencode(query)

    async def search(self, query: str) -> dict:
        text = str(query).strip()[:200]
        found = (await self._ask("api", self._catalog("search", term=text, types="songs,albums,playlists", limit=PAGE_SIZE), False)).get("results") or {}
        page = {kind: (found.get(kind) or {}).get("data") or [] for kind in ("albums", "playlists")}
        return {**self._songs_page(text, 0, found),
                "albums": unique([collection(item) for item in page["albums"]]),
                "playlists": unique([collection(item) for item in page["playlists"]])}

    @staticmethod
    def _songs_page(text: str, offset: int, found: dict) -> dict:
        songs = found.get("songs") or {}
        more = json.dumps([text, offset + PAGE_SIZE]) if songs.get("next") and songs.get("data") else None
        return {"tracks": unique([track(item) for item in songs.get("data") or []]), "more": more}

    async def search_more(self, token: str) -> dict:
        text, offset = json.loads(token)
        answer = await self._ask("api", self._catalog("search", term=text, types="songs", limit=PAGE_SIZE, offset=int(offset)), False)
        return self._songs_page(text, int(offset), answer.get("results") or {})

    async def library(self) -> dict:
        playlists, albums, songs = await asyncio.gather(
            self._ask("pages", "/v1/me/library/playlists?limit=100", True, 500),
            self._ask("pages", "/v1/me/library/albums?limit=100", True, 500),
            self._ask("api", "/v1/me/library/songs?limit=1"))
        own = [{"id": SONGS, "name": SONGS_NAME[self.region.language], "description": "", "cover": "", "kind": "playlist"}]
        return {"collections": unique((own if songs.get("data") else []) + [collection(item) for item in playlists + albums])}

    async def featured(self) -> dict:
        if not self.featured_cache or not 0 <= time.time() - self.featured_cache[0] < 3600:
            answer = await self._ask("api", self._catalog("charts", types="playlists", limit=24), False)
            charts = (answer.get("results") or {}).get("playlists") or []
            self.featured_cache = (time.time(), unique([collection(item) for chart in charts for item in chart.get("data") or []])[:24])
        return {"collections": self.featured_cache[1]}

    async def collection(self, ident: str) -> dict:
        path = songs_path(str(ident), self._store())
        items = await self._ask("pages", path + "?limit=100", path.startswith("/v1/me/"), MOST_SONGS)
        return {"tracks": unique([track(item) for item in items])}

    # Player ------------------------------------------------------------------------

    @staticmethod
    def _level(value) -> int:
        return max(0, min(100, int(value)))

    async def play(self, ident: str, volume: int) -> dict:
        return await self._sound("play", str(ident), self._level(volume), 0)

    async def resume(self, ident: str, volume: int, position: float) -> dict:
        return await self._sound("resume", str(ident), self._level(volume), max(0, float(position)))

    async def _control(self, action: str, *args) -> dict:
        """Never starts Chrome: without it there is nothing to control."""
        if self.browser.running:
            await self._page(action, *args, timeout=10)
        return {"ok": True}

    async def pause(self) -> dict:
        return await self._control("pause")

    async def seek(self, position: float) -> dict:
        return await self._control("seek", max(0, float(position)))

    async def volume(self, value: int) -> dict:
        return await self._control("volume", self._level(value))

    async def stop(self) -> dict:
        """The player was closed: Chrome closes with it, unless another song has been asked for meanwhile."""
        self.orders += 1
        mine = self.orders
        try:
            await self._control("stop")
        except Exception as error:  # noqa: BLE001 - it is closed anyway
            self._log("warning", f"stop: {type(error).__name__}: {error}")
        while self.reading and mine == self.orders:
            await asyncio.sleep(0.1)
        if mine == self.orders:
            await self.release()
        return {"ok": True}

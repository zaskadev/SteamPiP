# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Spotify, with the session that signing in leaves in Steam's browser.

The lists and the search are asked to the service that Spotify's own web page uses,
without opening anything. The sound comes from Spotify's embeddable player in a
hidden Google Chrome (see spotify_page.py), which starts with the first song and
closes with the player or after five minutes without music. The session is only read from Steam's
browser and copied to that Chrome's own profile, on this machine.
"""
from __future__ import annotations

import asyncio
import html
import json
import os
import re
import time

from backend import accounts
from backend.chrome import APP, HiddenChrome, installations
from backend.region import Region
from backend.spotify_page import BINDING, PAGE, PAGE_SCRIPT
from backend.tools import ssl_context

IDLE_SECONDS = 300
EVENT = "spotify_event"
PROFILE = f"~/.var/app/{APP}/config/steam-pip-spotify"
SESSION_COOKIES = ("sp_dc", "sp_key", "sp_t")
SITE = "https://open.spotify.com"
# Any song's page: Spotify writes in it a permit for the session that asks, good for an hour at most.
PERMIT_PAGE = SITE + "/embed/track/4u7EnebtmKWzUH433cf5Qv"
PERMIT = re.compile(r'"session":(\{[^{}]*\})')
QUERIES = "https://api-partner.spotify.com/pathfinder/v2/query"
PRODUCT = "https://spclient.wg.spotify.com/melody/v1/product_state?market=from_token"
AGENT = "Steam-PiP"
# Spotify's web page asks by name and code. The codes change now and then: when one is
# refused, the current ones are read from that same page (see _learn).
CODES = {
    "searchTracks": "b02683192a98dde7966b5e6655a79eeb62713eab703eda9902c932818dd52751",
    "searchAlbums": "202cb3305e31e5a0767ba7925f28bd728cf8f8b0217e6da43909056071cd70e9",
    "searchPlaylists": "d520014e748f9ea44f7707d8df1819867ac1205e8b7f3e28f22fe5fc858921b1",
    "libraryV3": "83c39c86ce0bd2f045ba068154ef1bf7a75483951fa1c7f1bf28a77b9540f38c",
    "fetchLibraryTracks": "087278b20b743578a6262c2b0b4bcd20d879c503cc359a2285baf083ef944240",
    "fetchPlaylistContents": "5c94045b048151be305a86df3e5c339309cbe07082e2f7975dbf14b055b06e6b",
    "getAlbum": "0b6ce3511e1b02e4a40fa95440f992acbe85080eb308af9194322d708fc1914f",
    "profileAttributes": "08ffb4730af3746e04a8301396f20875dbbce10c75243803091a9274eacc8ac0",
}
CODE = re.compile(r'"([A-Za-z0-9]+)","query","([0-9a-f]{64})"')
TAG = re.compile(r"<[^>]*>")
WEB_SCRIPT = re.compile(r'https://[a-z0-9.-]+\.spotifycdn\.com/cdn/build/web-player/web-player\.[0-9a-f]+\.js')
SEARCH_SCRIPT = "xpui-routes-search"
LIKED_URI = "spotify:collection:tracks"
SEARCH_PAGE = 20
MOST_RESULTS = 1000  # Spotify gives no more of one search
# What to look for among Spotify's own lists, which it names differently in each country.
FEATURED = {
    "es": ("Top 50", "Éxitos", "Novedades Viernes", "Viral"),
    "en": ("Top 50", "Today's Top Hits", "New Music Friday", "Viral"),
    "de": ("Top 50", "Top Hits Deutschland", "New Music Friday", "Viral"),
    "fr": ("Top 50", "Hits du Moment", "New Music Friday", "Viral"),
    "pt": ("Top 50", "Top Brasil", "Novidades", "Viral"),
}
LIKED_NAME = {"es": "Canciones que te gustan", "en": "Liked Songs", "de": "Lieblingssongs",
              "fr": "Titres likés", "pt": "Músicas Curtidas"}


class NotSignedIn(Exception):
    pass


class NoChrome(Exception):
    pass


class NeedsPremium(Exception):
    pass


class HalfMinute(Exception):
    """The song came as half a minute."""


# Reading Spotify's answers -----------------------------------------------------

def dig(value, *path):
    """What is at ``path``, or an empty dict if any step is missing."""
    for step in path:
        value = value.get(step) if isinstance(value, dict) else None
    return {} if value is None else value


def picture(sources) -> str:
    """The one closest to 300 pixels wide, which is what the panel shows; lists give no width."""
    known = [source for source in sources or [] if isinstance(source, dict) and source.get("url")]
    return str(min(known, key=lambda source: abs((source.get("width") or 300) - 300))["url"]) if known else ""


def names(artists: dict) -> str:
    return ", ".join(str(dig(artist, "profile").get("name") or "") for artist in dig(artists, "items") or [])


def track(item: dict | None, uri: str = "", cover: str = "") -> dict | None:
    item = item if isinstance(item, dict) else {}
    uri = str(item.get("uri") or uri or "")
    if not uri.startswith("spotify:track:") or not item.get("name"):
        return None
    length = dig(item, "duration").get("totalMilliseconds") or dig(item, "trackDuration").get("totalMilliseconds") or 0
    return {"id": uri, "name": str(item["name"]), "artist": names(dig(item, "artists")),
            "cover": picture(dig(item, "albumOfTrack", "coverArt", "sources")) or cover, "duration": round(length / 1000)}


def collection(item: dict | None) -> dict | None:
    item = item if isinstance(item, dict) else {}
    kind = {"Playlist": "playlist", "Album": "album"}.get(str(item.get("__typename")))
    if not kind or not item.get("uri"):
        return None
    if kind == "album":
        about, sources = names(dig(item, "artists")), dig(item, "coverArt", "sources")
    else:
        about = html.unescape(TAG.sub("", str(item.get("description") or "")))  # written as a web page
        sources = next((dig(image, "sources") for image in dig(item, "images", "items") or []), [])
    return {"id": str(item["uri"]), "name": str(item.get("name") or ""), "description": about, "cover": picture(sources), "kind": kind}


def unique(items: list) -> list:
    seen, kept = set(), []
    for item in items:
        if item and item.get("id") and item["id"] not in seen:
            seen.add(item["id"])
            kept.append(item)
    return kept


def is_free(product: dict) -> bool:
    """Whether Spotify says for certain that the account is not Premium."""
    kinds = [str(product.get(key) or "").lower() for key in ("product", "catalogue")]
    return any(kinds) and "premium" not in kinds


def session_cookies(cookies: list) -> list:
    """Spotify's session, in the form Chrome takes it back; empty when there is none."""
    kept = []
    for cookie in cookies:
        if str(cookie.get("domain", "")).lstrip(".") != "spotify.com" or cookie.get("name") not in SESSION_COOKIES:
            continue
        copy = {key: cookie[key] for key in ("name", "value", "domain", "path", "secure", "httpOnly", "sameSite") if key in cookie}
        if (cookie.get("expires") or 0) > 0:
            copy["expires"] = cookie["expires"]
        kept.append(copy)
    return kept if any(cookie["name"] == "sp_dc" and cookie.get("value") for cookie in kept) else []


async def steam_cookies() -> list:
    async with accounts.steam_browser() as connection:
        return session_cookies((await connection.call("Network.getAllCookies")).get("cookies") or [])


# The service -------------------------------------------------------------------

class Spotify:
    def __init__(self, logger=None, emit=None, browser: HiddenChrome | None = None, cookies=steam_cookies):
        self.logger = logger
        self.emit = emit
        self.browser = browser or HiddenChrome(os.path.expanduser(PROFILE))
        self.read_cookies = cookies
        self.region = Region()
        self.http = None
        self.cookies: list = []
        self.permit: tuple = ("", 0.0)
        self.name: str | None = None
        self.photo = ""
        self.codes = dict(CODES)
        self.codes_read = 0.0
        self.featured_cache: tuple | None = None
        self.moved = False
        self.refused = False  # there is a session, but Spotify no longer takes it
        self.playing = False
        self.orders = 0  # songs asked for and closings, to know which was the last
        self.idle = None
        self.tasks: set = set()
        self.start_lock = asyncio.Lock()
        self.permit_lock = asyncio.Lock()
        self.learn_lock = asyncio.Lock()
        self.crowd = asyncio.Semaphore(4)

    def _log(self, level: str, text: str) -> None:
        if self.logger:
            getattr(self.logger, level)(f"spotify: {text}")

    def _spawn(self, coroutine) -> None:
        task = asyncio.get_running_loop().create_task(coroutine)
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    # Account: Steam's browser keeps it ----------------------------------------------

    async def _look(self) -> list:
        """The session there is now. If it is another one, what was known of the last goes."""
        cookies = await self.read_cookies()
        value = lambda kept: next((cookie["value"] for cookie in kept if cookie["name"] == "sp_dc"), "")
        if value(cookies) != value(self.cookies):
            self.permit, self.name, self.photo = ("", 0.0), None, ""
            self.refused = False
            self.moved = True  # Chrome has the last one: it opens again with the next song
        self.cookies = cookies
        return cookies

    async def status(self) -> dict:
        if not await self._look():
            return {"signed_in": False}
        if self.name is None:
            try:
                profile = dig(await self._ask("profileAttributes", {}), "me", "profile")
                self.photo = picture(dig(profile, "avatar", "sources"))
                self.name = str(profile.get("name") or "")
            except NotSignedIn:
                return {"signed_in": False}
            except Exception as error:  # noqa: BLE001 - offline: they are only decoration
                self._log("warning", f"no profile name: {type(error).__name__}: {error}")
        return {"signed_in": True, "name": self.name or "", "avatar": self.photo}

    async def forget(self) -> None:
        """On signing out: the copied session goes too."""
        self.cookies, self.permit, self.name, self.photo = [], ("", 0.0), None, ""
        await self.release()
        await self.browser.forget()

    def set_region(self, region: Region) -> None:
        if region != self.region:
            self.region = region
            self.featured_cache = None

    # Asking Spotify -------------------------------------------------------------------

    def _session(self):
        import aiohttp
        if self.http is None or self.http.closed:
            self.http = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=20), cookie_jar=aiohttp.DummyCookieJar(),
                                              headers={"User-Agent": AGENT, "Accept-Encoding": "gzip, deflate"})
        return self.http

    async def _text(self, address: str, **options) -> str:
        # With the session or its permit, never on to another address.
        async with self._session().get(address, ssl=ssl_context(), allow_redirects="headers" not in options, **options) as response:
            if response.status != 200:
                raise ConnectionError(f"Spotify answered {response.status}")
            return await response.text()

    async def _permit(self, refused: str = "") -> str:
        async with self.permit_lock:
            token, until = self.permit
            if token and token != refused and time.time() < until - 60:
                return token
            cookies = await self._look()
            if not cookies:
                raise NotSignedIn()
            page = await self._text(PERMIT_PAGE, headers={"Cookie": "; ".join(f"{c['name']}={c['value']}" for c in cookies)})
            found = PERMIT.search(page)
            session = json.loads(found.group(1)) if found else {}
            if session.get("isAnonymous"):
                self.name, self.refused = None, True
                raise NotSignedIn()
            if not session.get("accessToken"):
                raise ConnectionError("Spotify gave no permit")
            self.refused = False
            self.permit = (session["accessToken"], (session.get("accessTokenExpirationTimestampMs") or 0) / 1000)
            return self.permit[0]

    async def _ask(self, query: str, variables: dict) -> dict:
        refused = ""
        for attempt in range(3):
            token, code = await self._permit(refused), self.codes[query]
            body = {"operationName": query, "variables": variables,
                    "extensions": {"persistedQuery": {"version": 1, "sha256Hash": code}}}
            async with self.crowd, self._session().post(QUERIES, json=body, headers={"Authorization": f"Bearer {token}"},
                                                        ssl=ssl_context(), allow_redirects=False) as response:
                status = response.status
                answer = await response.json(content_type=None) if status == 200 else None
            data = dig(answer, "data")
            if any(value is not None for value in data.values()):
                return data
            if status == 401:
                refused = token
            elif status == 412:
                await self._learn(query, code)
            elif status not in (200, 500, 502, 503, 504):
                break
        raise ConnectionError(f"{query}: Spotify answered {status}")

    async def _learn(self, query: str, refused: str) -> None:
        """Reads the current codes from Spotify's web page; at most once an hour."""
        async with self.learn_lock:
            if self.codes[query] != refused:
                return  # someone else has just done it
            if time.monotonic() - self.codes_read < 3600 and self.codes_read:
                raise ConnectionError(f"{query}: code not found")
            self.codes_read = time.monotonic()
            address = WEB_SCRIPT.search(await self._text(SITE + "/"))
            if not address:
                raise ConnectionError("Spotify's web page changed")
            script = await self._text(address.group(0))
            found = CODE.findall(script)
            # The search's are in a script of their own, named with a number and a code.
            number = re.search(r'(\d+):"%s"' % SEARCH_SCRIPT, script)
            for name in re.findall(r'\b%s:"([0-9a-f]{8})"' % number.group(1), script) if number else []:
                try:
                    found += CODE.findall(await self._text(f"{address.group(0).rsplit('/', 1)[0]}/{SEARCH_SCRIPT}.{name}.js"))
                    break
                except ConnectionError:
                    continue  # it was the code of its styles
            self.codes.update({name: code for name, code in found if name in CODES})
            self._log("info", f"query codes read again: {sum(self.codes[name] != CODES[name] for name in CODES)} new")

    # Catalogue ----------------------------------------------------------------------------

    @staticmethod
    def _search(text: str, offset: int, limit: int) -> dict:
        return {"searchTerm": text, "offset": offset, "limit": limit, "numberOfTopResults": 20, "includeAudiobooks": True,
                "includePreReleases": False, "includeAuthors": True, "includeEpisodeContentRatingsV2": True}

    async def search(self, query: str) -> dict:
        text = str(query).strip()[:200]
        tracks, albums, playlists = await asyncio.gather(
            self._ask("searchTracks", self._search(text, 0, SEARCH_PAGE)), self._ask("searchAlbums", self._search(text, 0, 10)),
            self._ask("searchPlaylists", self._search(text, 0, 10)))
        lists = lambda answer, kind: unique([collection(item.get("data")) for item in dig(answer, "searchV2", kind, "items") or []])
        return {**self._tracks_page(text, 0, tracks), "albums": lists(albums, "albumsV2"), "playlists": lists(playlists, "playlists")}

    def _tracks_page(self, text: str, offset: int, answer: dict) -> dict:
        found = dig(answer, "searchV2", "tracksV2")
        items = dig(found, "items") or []
        # Its total is only a guess that grows with each page: there is more until one comes empty.
        following = offset + SEARCH_PAGE
        more = json.dumps([text, following]) if items and following < MOST_RESULTS else None
        return {"tracks": unique([track(dig(item, "item", "data")) for item in items]), "more": more}

    async def search_more(self, token: str) -> dict:
        text, offset = json.loads(token)
        offset = int(offset)
        return self._tracks_page(text, offset, await self._ask("searchTracks", self._search(text, offset, SEARCH_PAGE)))

    async def _all(self, query: str, variables: dict, size: int, *path) -> list:
        """Every item of a long list: the first page says how many there are."""
        page = lambda offset: self._ask(query, {**variables, "offset": offset, "limit": size})
        first = dig(await page(0), *path)
        rest = await asyncio.gather(*(page(offset) for offset in range(size, first.get("totalCount") or 0, size)))
        return [item for found in (first, *(dig(answer, *path) for answer in rest)) for item in dig(found, "items") or []]

    async def library(self) -> dict:
        items = await self._all("libraryV3", {
            "filters": [], "order": None, "textFilter": "", "features": ["LIKED_SONGS"], "flatten": True, "expandedFolders": [],
            "folderUri": None, "includeFoldersWhenFlattening": False}, 200, "me", "libraryV3")
        liked = {"id": LIKED_URI, "name": LIKED_NAME[self.region.language], "description": "", "cover": "", "kind": "liked"}
        mine = [collection(dig(item, "item", "data")) for item in items]
        return {"collections": unique([liked] + [item for kind in ("playlist", "album") for item in mine if item and item["kind"] == kind])}

    async def featured(self) -> dict:
        if self.featured_cache and 0 <= time.time() - self.featured_cache[0] < 3600:
            return {"collections": self.featured_cache[1]}
        answers = await asyncio.gather(*(self._ask("searchPlaylists", self._search(query, 0, 10))
                                         for query in FEATURED[self.region.language]), return_exceptions=True)
        found = unique([collection(item.get("data")) for answer in answers if isinstance(answer, dict)
                        for item in dig(answer, "searchV2", "playlists", "items") or []
                        if dig(item, "data", "ownerV2", "data").get("username") == "spotify"])[:24]
        if found:
            self.featured_cache = (time.time(), found)
        return {"collections": found}

    async def collection(self, uri: str) -> dict:
        """The songs of a list."""
        uri = str(uri)
        if uri == LIKED_URI:
            items = await self._all("fetchLibraryTracks", {}, 100, "me", "library", "tracks")
            return {"tracks": unique([track(dig(item, "track", "data"), dig(item, "track").get("_uri")) for item in items])}
        if uri.startswith("spotify:album:"):
            album = dig(await self._ask("getAlbum", {"uri": uri, "locale": "", "offset": 0, "limit": 300}), "albumUnion")
            if album.get("__typename") != "Album":
                raise ConnectionError("no such album")
            cover = picture(dig(album, "coverArt", "sources"))
            return {"tracks": unique([track(item.get("track"), cover=cover) for item in dig(album, "tracksV2", "items") or []])}
        items = await self._all("fetchPlaylistContents", {"uri": uri, "includeEpisodeContentRatingsV2": True}, 300, "playlistV2", "content")
        return {"tracks": unique([track(dig(item, "itemV2", "data")) for item in items])}

    # Chrome ----------------------------------------------------------------------------------

    async def _start(self) -> None:
        async with self.start_lock:
            if self.browser.running and not self.moved:
                return
            if not installations():
                raise NoChrome()
            cookies = await self._look()
            if not cookies:
                raise NotSignedIn()
            begun = time.monotonic()
            self.playing = self.moved = False
            try:
                page = await self.browser.start(self._event)
                for method, parameters in (
                        ("Page.enable", {}), ("Runtime.enable", {}), ("Runtime.addBinding", {"name": BINDING}),
                        ("Page.addScriptToEvaluateOnNewDocument", {"source": PAGE_SCRIPT}),
                        ("Network.setCookies", {"cookies": cookies})):
                    await page.call(method, parameters)
                await page.call("Page.navigate", {"url": PAGE}, timeout=20)
            except BaseException:
                await self.browser.stop()
                raise
            self._touch()
            self._log("info", f"Chrome started in {time.monotonic() - begun:.1f} s")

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
        """Closes Chrome unless it is playing."""
        if not self.playing:
            await self.release()

    def _touch(self) -> None:
        """Close Chrome after a while without music."""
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
            if note.get("alone"):
                self._log("info", f"paused by itself at {note.get('position', 0):.0f} s: "
                          + ("ordered by Spotify" if note.get("ordered") else "not ordered by Spotify")
                          + f", active device {str(note.get('device') or 'unknown')[:40]}")
            if note.get("kind") in ("playing", "paused", "ended"):
                self.playing = note["kind"] == "playing"
                self._touch()
            self._tell(note)

    def _tell(self, note: dict) -> None:
        if self.emit:
            self._spawn(self.emit(EVENT, note))

    async def _page(self, action: str, *args, timeout: float = 40):
        expression = f"window.__pip ? window.__pip({json.dumps(action)}, ...{json.dumps(list(args))}) : null"
        for _ in range(100):
            answer = await self.browser.page.call("Runtime.evaluate", {
                "expression": expression, "returnByValue": True, "awaitPromise": True, "userGesture": True}, timeout=timeout)
            answer = answer.get("result", {}).get("value")
            if answer is not None:
                break
            await asyncio.sleep(0.1)
        else:
            raise ConnectionError("Spotify's player did not open")
        if answer.get("error") == "short":
            raise HalfMinute()
        if answer.get("error"):
            raise ConnectionError(f"{action}: {answer['error']}")
        return answer.get("value")

    # Player ------------------------------------------------------------------------------------

    @staticmethod
    def _level(value) -> int:
        return max(0, min(100, int(value)))

    async def _free_account(self) -> bool:
        text = await self._text(PRODUCT, headers={"Authorization": f"Bearer {await self._permit()}"})
        return is_free(json.loads(text))

    async def _sound(self, action: str, uri: str, volume: int, position: float) -> dict:
        self.orders += 1
        mine = self.orders
        await self._start()
        if mine != self.orders:
            return {"ok": True}  # closed, or another song, while Chrome opened
        try:
            return await self._page(action, uri, volume, position)
        except HalfMinute:
            # A sample, given to accounts it does not play whole songs to, or a song that lasts just that.
            if await self._free_account():
                raise NeedsPremium() from None
            await self._page("short", uri)
            return await self._page(action, uri, volume, position)

    async def play(self, uri: str, volume: int) -> dict:
        return await self._sound("play", str(uri), self._level(volume), 0)

    async def resume(self, uri: str, volume: int, position: float) -> dict:
        return await self._sound("resume", str(uri), self._level(volume), max(0, float(position)))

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
        if mine == self.orders:
            await self.release()
        return {"ok": True}

# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""YouTube Music: catalogue through InnerTube (the web player's own API) and
the audio address of each song through yt-dlp.

There is no separate sign-in: Steam's browser and this plugin share one cookie
store, so the Google session signed in there is the one used here. Cookies are
read from Steam when needed and only kept in memory.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
import time
import urllib.parse

from backend import signin
from backend.region import Region
from backend.tools import Tools, ssl_context

API = "https://music.youtube.com/youtubei/v1"
ORIGIN = "https://music.youtube.com"
CLIENT = {"clientName": "WEB_REMIX", "clientVersion": "1.20251208.03.00"}
HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
    "Content-Type": "application/json",
    "Origin": ORIGIN,
    "Referer": ORIGIN + "/",
}
SEARCH_SONGS = "EgWKAQIIAWoSEAUQCRAKEAMQEBAEEBUQERAO"
SEARCH_ALBUMS = "EgWKAQIYAWoSEAUQCRAKEAMQEBAEEBUQERAO"
SEARCH_PLAYLISTS = "EgeKAQQoAEABahIQBRAJEAoQAxAQEAQQFRAREA4%3D"
COOKIE_LIFETIME = 600
MAX_PAGES = 25
STREAMS_KEPT = 100
SYSTEM_PYTHON = "/usr/bin/python3"
SIGNED_IN = "ytmusic_signed_in"
# YouTube does not know every country, and refuses the ones it does not.
FALLBACK_COUNTRY = "US"
SIGN_IN_URL = "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F"


class SignedOut(Exception):
    pass


# Reading InnerTube's answers -------------------------------------------------

def walk(node, key):
    """Every value stored under ``key`` anywhere inside ``node``, in order."""
    if isinstance(node, dict):
        for name, value in node.items():
            if name == key:
                yield value
            else:
                yield from walk(value, key)
    elif isinstance(node, list):
        for value in node:
            yield from walk(value, key)


def runs(text) -> str:
    return "".join(run.get("text", "") for run in (text or {}).get("runs", [])).strip()


def picture(thumbnail, size: int) -> str:
    pictures = list(walk(thumbnail or {}, "thumbnails"))
    url = pictures[0][-1].get("url", "") if pictures and pictures[0] else ""
    if "=w" in url and "-h" in url:
        url = url.split("=w")[0] + f"=w{size}-h{size}-l90-rj"
    return url


def seconds(text: str) -> int:
    try:
        total = 0
        for part in text.split(":"):
            total = total * 60 + int(part)
        return total if ":" in text else 0
    except ValueError:
        return 0


def columns(row: dict) -> list:
    """The runs of text of each column of a list row."""
    return [(column.get("musicResponsiveListItemFlexColumnRenderer", {}).get("text") or {}).get("runs", [])
            for column in row.get("flexColumns", [])]


# What a row says it is, and how often it was played, in the languages of the interface.
IGNORED = {"canción", "cancion", "song", "titel", "titre", "música", "video", "vídeo", "vidéo", "album", "álbum",
           "•", "·", "|"}
PLAYS = re.compile(r"\b(views?|plays?|vistas?|visualizaciones|visualización|reproducciones|reproducción|aufrufe?|wiedergaben?"
                   r"|vues?|lectures?|visualizações|visualização|reproduções|reprodução)\b|^tocou .* vez(es)?$", re.IGNORECASE)


def artist_of(cells: list) -> str:
    """The song's artist: the first link to one or, without links, the second column's first name."""
    for run in (run for cell in cells[1:] for run in cell):
        if "ARTIST" in _browse(run.get("navigationEndpoint"))[1] and run.get("text", "").strip():
            return run["text"].strip()
    for run in cells[1] if len(cells) > 1 else []:
        word = run.get("text", "").strip()
        if word and word.lower() not in IGNORED and not word.replace(":", "").isdigit() and not PLAYS.search(word):
            return word
    return ""


def track(row: dict) -> dict | None:
    """A song row (musicResponsiveListItemRenderer)."""
    cells = columns(row)
    if not cells or not cells[0]:
        return None
    name = cells[0][0].get("text", "").strip()
    ident = row.get("playlistItemData", {}).get("videoId") \
        or next((value.get("videoId") for value in walk(row, "watchEndpoint") if value.get("videoId")), "")
    if not name or not ident:
        return None
    length = ""
    for column in row.get("fixedColumns", []):
        length = runs(column.get("musicResponsiveListItemFixedColumnRenderer", {}).get("text")) or length
    if not length:
        length = next((run.get("text", "") for cell in cells[1:] for run in cell
                       if seconds(run.get("text", ""))), "")
    return {"id": ident, "name": name, "artist": artist_of(cells),
            "cover": picture(row.get("thumbnail"), 120) or f"https://i.ytimg.com/vi/{ident}/hqdefault.jpg",
            "duration": seconds(length)}


def tracks(answer) -> list:
    found, seen = [], set()
    for row in walk(answer, "musicResponsiveListItemRenderer"):
        song = track(row)
        if song and song["id"] not in seen:
            seen.add(song["id"])
            found.append(song)
    return found


def _browse(endpoint: dict) -> tuple:
    browse = (endpoint or {}).get("browseEndpoint", {})
    kind = browse.get("browseEndpointContextSupportedConfigs", {}).get("browseEndpointContextMusicConfig", {}).get("pageType", "")
    return browse.get("browseId", ""), kind


def collections(answer, kind: str | None = None) -> list:
    """Albums and playlists, both as cards (two rows) and as list rows."""
    found, seen = [], set()

    def add(ident, page, name, description, cover):
        if not ident or not name or ident in seen or ident.startswith(("UC", "FEmusic_")) \
                or "ARTIST" in page or "USER" in page:
            return
        seen.add(ident)
        album = "ALBUM" in page or ident.startswith("MPREb_")
        found.append({"id": ident, "name": name, "description": description or "YouTube Music",
                      "cover": cover, "kind": kind or ("album" if album else "playlist")})

    def visit(node):
        if isinstance(node, dict):
            if "musicTwoRowItemRenderer" in node:
                card = node["musicTwoRowItemRenderer"]
                ident, page = _browse(card.get("navigationEndpoint"))
                add(ident, page, runs(card.get("title")), runs(card.get("subtitle")),
                    picture(card.get("thumbnailRenderer"), 300))
            elif "musicResponsiveListItemRenderer" in node:
                row = node["musicResponsiveListItemRenderer"]
                ident, page = _browse(row.get("navigationEndpoint"))
                cells = columns(row)
                # "Album • Shakira and Burna Boy • 2026": the dots part it, whatever the language.
                words = [word.strip() for cell in cells[1:] for word in runs({"runs": cell}).split("•")]
                add(ident, page, cells[0][0].get("text", "").strip() if cells and cells[0] else "",
                    " · ".join([w for w in words if w][:3]), picture(row.get("thumbnail"), 300))
            else:
                for value in node.values():
                    visit(value)
        elif isinstance(node, list):
            for value in node:
                visit(value)

    visit(answer)
    return found


def continuation(answer) -> str | None:
    for value in walk(answer, "nextContinuationData"):
        return value.get("continuation")
    for value in walk(answer, "continuationCommand"):
        return value.get("token")
    return None


def account(answer: dict) -> dict:
    signed_in = any(param.get("key") == "logged_in" and param.get("value") == "1"
                    for service in answer.get("responseContext", {}).get("serviceTrackingParams", [])
                    for param in service.get("params", []))
    header = next(walk(answer, "activeAccountHeaderRenderer"), {})
    if not signed_in or not header:
        return {"signed_in": False}
    return {"signed_in": True, "name": runs(header.get("accountName")) or "YouTube Music",
            "avatar": picture(header.get("accountPhoto"), 88)}


# The service ------------------------------------------------------------------

class YouTubeMusic:
    def __init__(self, settings_dir: str, logger=None, tools: Tools | None = None, emit=None):
        self.logger = logger
        self.tools = tools or Tools(os.path.join(settings_dir, "tools"), logger)
        self.cache_dir = os.path.join(settings_dir, "tools", "cache")
        self.cookies: dict = {}
        self.cookies_read = 0.0
        self.region = Region()
        self.country_refused = False
        self.streams: dict = {}
        self.session = None
        self.emit = emit
        self.sign_in_task = None

    async def _session(self):
        import aiohttp
        if self.session is None or self.session.closed:
            self.session = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15),
                                                 connector=aiohttp.TCPConnector(ssl=ssl_context()))
        return self.session

    async def sign_in(self) -> dict:
        """The page to open in Steam's browser; the interface hears SIGNED_IN once the session exists."""
        if self.sign_in_task is not None:
            self.sign_in_task.cancel()
        marker = signin.new_marker()
        address = f"{SIGN_IN_URL}&hl={self.region.google}"
        self.sign_in_task = asyncio.get_running_loop().create_task(self._follow_sign_in(address, marker))
        return {"url": signin.start_page(address, marker)}

    async def _follow_sign_in(self, address: str, marker: str) -> None:
        try:
            await signin.follow(marker, address, lambda _connection, events: self._until_signed_in(events))
        except asyncio.TimeoutError:
            pass
        except Exception as error:  # noqa: BLE001 - signing in still works, only the browser stays open
            if self.logger:
                self.logger.warning(f"ytmusic sign-in not followed: {type(error).__name__}: {error}")

    async def _until_signed_in(self, events: asyncio.Queue) -> bool:
        """Google ends on YouTube Music: each time that page loads, look for the session."""
        arrived = False
        while True:
            event = await events.get()
            method = event.get("method")
            if method == "@closed":
                return False
            if method == "Page.frameNavigated":
                frame = event.get("params", {}).get("frame", {})
                if frame.get("parentId"):
                    continue
                arrived = str(frame.get("url", "")).startswith(ORIGIN + "/")
            elif method != "Page.loadEventFired":
                continue
            if not arrived:
                continue
            try:
                signed_in = (await self.status()).get("signed_in")
            except Exception:  # noqa: BLE001 - asked again when the page finishes loading
                continue
            if signed_in:
                if self.emit:
                    await self.emit(SIGNED_IN, {})
                return True

    async def _read_cookies(self, fresh: bool = False) -> dict:
        if not fresh and self.cookies and 0 <= time.time() - self.cookies_read < COOKIE_LIFETIME:
            return self.cookies
        from backend.cdp import CdpConnection, list_pages
        session = await self._session()
        page = next((p for p in await list_pages(session)
                     if p.get("title") == "SharedJSContext" and p.get("webSocketDebuggerUrl")), None)
        if page is None:
            raise ConnectionError("Steam's browser is not reachable")
        connection = CdpConnection(session, page)
        await connection.connect()
        try:
            cookies = (await connection.call("Network.getAllCookies")).get("cookies") or []
        finally:
            await connection.close()
        found: dict = {}
        for cookie in cookies:
            domain = str(cookie.get("domain", "")).lstrip(".")
            if domain == "youtube.com" or domain.endswith(".youtube.com"):
                found[cookie.get("name")] = cookie.get("value")
        for cookie in cookies:
            domain = str(cookie.get("domain", "")).lstrip(".")
            if (domain == "google.com" or domain.endswith(".google.com")) and cookie.get("name") not in found:
                found[cookie.get("name")] = cookie.get("value")
        self.cookies, self.cookies_read = found, time.time()
        return found

    def _headers(self) -> dict:
        headers = dict(HEADERS, **{"Accept-Language": f"{self.region.google},en;q=0.8"})
        secret = self.cookies.get("SAPISID") or self.cookies.get("__Secure-3PAPISID")
        if secret:
            now = str(int(time.time()))
            digest = hashlib.sha1(f"{now} {secret} {ORIGIN}".encode()).hexdigest()
            headers.update({"Authorization": f"SAPISIDHASH {now}_{digest}", "X-Origin": ORIGIN,
                            "X-Goog-AuthUser": "0",
                            "Cookie": "; ".join(f"{name}={value}" for name, value in self.cookies.items())})
        return headers

    async def _post(self, endpoint: str, body: dict, query: str = "") -> dict:
        await self._read_cookies()
        session = await self._session()
        for attempt in range(3):
            country = FALLBACK_COUNTRY if self.country_refused else self.region.country
            payload = {"context": {"client": dict(CLIENT, hl=self.region.google, gl=country)}, **body}
            async with session.post(f"{API}/{endpoint}?alt=json&prettyPrint=false{query}", json=payload,
                                    headers=self._headers(), allow_redirects=False) as response:  # the session goes nowhere else
                if response.status == 200:
                    return await response.json(content_type=None)
                if response.status in (401, 403) and attempt == 0:
                    await self._read_cookies(fresh=True)  # signed in or out in Steam meanwhile
                    continue
                if response.status == 400 and country != FALLBACK_COUNTRY:
                    self.country_refused = True
                    continue
                raise ConnectionError(f"YouTube Music answered {response.status}")
        raise ConnectionError("YouTube Music refused the session")

    async def _pages(self, answer: dict, limit: int = MAX_PAGES):
        yield answer
        token, seen = continuation(answer), set()
        while token and token not in seen and len(seen) < limit:
            seen.add(token)
            answer = await self._post("browse", {"continuation": token})
            yield answer
            token = continuation(answer)

    # Methods the interface calls ---------------------------------------------

    def set_region(self, region: Region) -> None:
        if region != self.region:
            self.region, self.country_refused = region, False

    async def status(self) -> dict:
        await self._read_cookies(fresh=True)
        if not (self.cookies.get("SAPISID") or self.cookies.get("__Secure-3PAPISID")):
            return {"signed_in": False}
        return account(await self._post("account/account_menu", {}))

    async def search(self, query: str) -> dict:
        query = query.strip()[:200]
        songs, albums, lists = await asyncio.gather(
            self._post("search", {"query": query, "params": SEARCH_SONGS}),
            self._post("search", {"query": query, "params": SEARCH_ALBUMS}),
            self._post("search", {"query": query, "params": SEARCH_PLAYLISTS}),
            return_exceptions=True)
        if isinstance(songs, Exception):
            raise songs
        return {"tracks": tracks(songs), "more": continuation(songs),
                "albums": [] if isinstance(albums, Exception) else collections(albums, "album"),
                "playlists": [] if isinstance(lists, Exception) else collections(lists, "playlist")}

    async def search_more(self, token: str) -> dict:
        quoted = urllib.parse.quote(token)
        answer = await self._post("search", {}, f"&ctoken={quoted}&continuation={quoted}")
        return {"tracks": tracks(answer), "more": continuation(answer)}

    async def library(self) -> dict:
        found: list = []
        for place in ("FEmusic_liked_playlists", "FEmusic_liked_albums"):
            try:
                async for page in self._pages(await self._post("browse", {"browseId": place}), 5):
                    known = {item["id"] for item in found}
                    found += [item for item in collections(page) if item["id"] not in known]
            except ConnectionError:
                if place == "FEmusic_liked_playlists":
                    raise
        # "Liked music" goes first, with YouTube's own picture and text when it sent them.
        liked = [item for item in found if item["id"] in ("VLLM", "LM")]
        rest = [item for item in found if item["id"] not in ("VLLM", "LM")]
        first = liked[0] if liked else {"id": "VLLM", "name": "", "description": "", "cover": ""}
        return {"collections": [{**first, "id": "VLLM", "kind": "liked"}] + rest}

    async def featured(self) -> dict:
        answer = await self._post("browse", {"browseId": "FEmusic_explore"})
        return {"collections": collections(answer)[:24]}

    async def collection(self, ident: str) -> dict:
        found, seen, header = [], set(), None
        async for page in self._pages(await self._post("browse", {"browseId": ident})):
            header = header or next(walk(page, "musicResponsiveHeaderRenderer"), None)
            for song in tracks(page):
                if song["id"] not in seen:
                    seen.add(song["id"])
                    found.append(song)
        # Album rows carry neither the artist nor a picture: they are the album's.
        artist = runs((header or {}).get("straplineTextOne")) or "YouTube Music"
        cover = picture((header or {}).get("thumbnail"), 120)
        for song in found:
            if not song["artist"]:
                song["artist"] = artist
                song["cover"] = cover or song["cover"]
        return {"tracks": found}

    # Audio -------------------------------------------------------------------

    async def _ytdlp(self, video: str, javascript: bool) -> str | None:
        program = await self.tools.ensure("yt-dlp")
        command = [SYSTEM_PYTHON if os.path.exists(SYSTEM_PYTHON) else "python3", program,
                   "--no-warnings", "--no-playlist", "--no-config", "--cache-dir", self.cache_dir,
                   "-g", "-f", "bestaudio/best"]
        if javascript:
            command += ["--js-runtimes", "quickjs:" + await self.tools.ensure("qjs")]
        else:
            command += ["--no-js-runtimes"]
        command.append(f"https://www.youtube.com/watch?v={video}")
        # Decky's own Python libraries must not leak into the system Python.
        environment = {key: value for key, value in os.environ.items()
                       if key not in ("LD_LIBRARY_PATH", "PYTHONPATH", "PYTHONHOME") and not key.startswith("_PYI_")}
        process = await asyncio.create_subprocess_exec(*command, env=environment, stdout=asyncio.subprocess.PIPE,
                                                       stderr=asyncio.subprocess.PIPE)
        try:
            output, errors = await asyncio.wait_for(process.communicate(), 40 if javascript else 20)
        except asyncio.TimeoutError:
            process.kill()
            await process.wait()
            return None
        address = output.decode(errors="replace").strip().splitlines()[0:1]
        if process.returncode == 0 and address and address[0].startswith("https://"):
            return address[0]
        if self.logger:
            self.logger.warning(f"yt-dlp failed ({'js' if javascript else 'fast'}): {errors.decode(errors='replace')[-300:]}")
        return None

    async def stream(self, video: str, fresh: bool = False) -> dict:
        if not video or not all(c.isalnum() or c in "-_" for c in video):
            return {"error": "bad song"}
        kept = self.streams.get(video)
        if kept and not fresh and time.time() < kept[1]:
            return {"url": kept[0]}
        # Google refuses some of the quick way's addresses, and asking again the same way often gives another
        # that it refuses too: the second time starts with the slower way, whose addresses it takes.
        address = await self._ytdlp(video, fresh) or await self._ytdlp(video, not fresh)
        if not address:
            return {"error": "no audio"}
        expires = time.time() + 3600
        try:
            expires = min(float(urllib.parse.parse_qs(urllib.parse.urlparse(address).query)["expire"][0]) - 600,
                          time.time() + 4 * 3600)
        except (KeyError, ValueError, IndexError):
            pass
        self.streams[video] = (address, expires)
        while len(self.streams) > STREAMS_KEPT:
            self.streams.pop(next(iter(self.streams)))
        asyncio.get_running_loop().create_task(self.tools.renew("yt-dlp"))
        return {"url": address}

# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Spotify through go-librespot (https://github.com/devgianlu/go-librespot).

go-librespot is a small Spotify player (Premium only) with a local HTTP API:
it plays the sound, searches, lists the library and the songs of any list,
and reports what it is doing through a websocket. The plugin starts it only
while Spotify is in use and stops it after a few idle minutes.

Signing in happens once, in Steam's browser: go-librespot gives a Spotify
sign-in address that ends on a small page it serves on this machine, and it
keeps the session in its own folder (state.json, private to this user).
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import signal
import time

from backend.region import Region
from backend.tools import Tools, ssl_context

API_PORT = 36781
CALLBACK_PORT = 36842
API = f"http://127.0.0.1:{API_PORT}"
IDLE_SECONDS = 300
EVENT = "spotify_event"
SIGNED_IN = "spotify_signed_in"
LIKED_URI = "spotify:collection:tracks"
SIGN_IN_LINK = re.compile(r"(https://accounts\.spotify\.com/authorize\?[^\s\"]+)")
AUTHENTICATED = "authenticated AP"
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


# Reading go-librespot's answers -----------------------------------------------

def track(item: dict | None) -> dict | None:
    if not isinstance(item, dict) or not str(item.get("uri", "")).startswith("spotify:track:"):
        return None
    return {
        "id": item["uri"],
        "name": str(item.get("name") or ""),
        "artist": ", ".join(str(name) for name in item.get("artist_names") or []),
        "cover": str(item.get("album_cover_url") or ""),
        "duration": round((item.get("duration") or 0) / 1000),
    }


def playlist(item: dict) -> dict:
    return {"id": item.get("uri", ""), "name": str(item.get("name") or ""),
            "description": str(item.get("description") or ""), "cover": str(item.get("image_url") or ""), "kind": "playlist"}


def album(item: dict) -> dict:
    return {"id": item.get("uri", ""), "name": str(item.get("name") or ""),
            "description": ", ".join(str(name) for name in item.get("artist_names") or []),
            "cover": str(item.get("image_url") or ""), "kind": "album"}


def unique(items: list) -> list:
    seen, kept = set(), []
    for item in items:
        if item and item.get("id") and item["id"] not in seen:
            seen.add(item["id"])
            kept.append(item)
    return kept


def config_text() -> str:
    return "\n".join([
        "device_name: Steam PiP",
        "device_type: game_console",
        "audio_backend: pulseaudio",
        "zeroconf_enabled: false",
        "disable_autoplay: true",
        # A new session starts silent, never loud: the plugin sets its own volume right away.
        "initial_volume: 0",
        "ignore_last_volume: true",
        "credentials:",
        "  type: interactive",
        "  interactive:",
        f"    callback_port: {CALLBACK_PORT}",
        "server:",
        "  enabled: true",
        "  address: 127.0.0.1",
        f"  port: {API_PORT}",
        "metadata:",
        "  enabled: true",
        "search:",
        "  enabled: true",
        "",
    ])


class NotSignedIn(Exception):
    pass


# The service ------------------------------------------------------------------

class Spotify:
    def __init__(self, settings_dir: str, tools: Tools, logger=None, emit=None):
        self.folder = os.path.join(settings_dir, "spotify")
        self.tools = tools
        self.logger = logger
        self.emit = emit
        self.region = Region()
        self.process = None
        self.tasks: set = set()
        self.session = None
        self.start_lock = asyncio.Lock()
        self.sign_in_link: str | None = None
        self.link_found = asyncio.Event()
        self.idle = None
        self.playing = False
        self.wanted_volume = 0
        self.guard_until = 0.0
        self.name: str | None = None
        self.featured_cache: tuple | None = None

    # Process ---------------------------------------------------------------

    @property
    def state_path(self) -> str:
        return os.path.join(self.folder, "state.json")

    @property
    def pid_path(self) -> str:
        return os.path.join(self.folder, "pid")

    def signed_in(self) -> bool:
        try:
            with open(self.state_path, encoding="utf-8") as file:
                credentials = (json.load(file) or {}).get("credentials") or {}
            return bool(credentials.get("username") and credentials.get("data"))
        except (OSError, ValueError, AttributeError):
            return False

    def _log(self, level: str, text: str) -> None:
        if self.logger:
            getattr(self.logger, level)(f"spotify: {text}")

    def _spawn(self, coroutine) -> None:
        task = asyncio.get_running_loop().create_task(coroutine)
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    def _running(self) -> bool:
        return self.process is not None and self.process.returncode is None

    def _stop_leftover(self) -> None:
        """A go-librespot this plugin left running (it crashed or was reloaded) holds the folder's lock."""
        try:
            with open(self.pid_path, encoding="utf-8") as file:
                pid = int(file.read().strip())
            with open(f"/proc/{pid}/cmdline", "rb") as file:
                command = file.read().split(b"\0")
            if command and command[0].endswith(b"go-librespot") and self.folder.encode() in command:
                os.kill(pid, signal.SIGTERM)
                for _ in range(20):
                    if not os.path.exists(f"/proc/{pid}"):
                        break
                    time.sleep(0.05)
        except (OSError, ValueError):
            pass

    async def _http(self):
        import aiohttp
        if self.session is None or self.session.closed:
            self.session = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=20))
        return self.session

    async def _start(self) -> None:
        async with self.start_lock:
            if self._running():
                return
            program = await self.tools.ensure("go-librespot")
            os.makedirs(self.folder, exist_ok=True)
            with open(os.path.join(self.folder, "config.yml"), "w", encoding="utf-8") as file:
                file.write(config_text())
            self._stop_leftover()
            environment = dict(os.environ)
            environment.setdefault("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}")
            self.sign_in_link = None
            self.link_found = asyncio.Event()
            self.process = await asyncio.create_subprocess_exec(
                program, "--config_dir", self.folder, env=environment, start_new_session=True,
                stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
            with open(self.pid_path, "w", encoding="utf-8") as file:
                file.write(str(self.process.pid))
            self._spawn(self._read_output(self.process))
            session = await self._http()
            for _ in range(50):
                if not self._running():
                    raise ConnectionError("go-librespot stopped while starting")
                try:
                    async with session.get(API + "/") as response:
                        if response.status < 500:
                            break
                except OSError:
                    pass
                await asyncio.sleep(0.1)
            else:
                raise ConnectionError("go-librespot does not answer")
            # With a saved session it connects to Spotify right after starting: wait for that.
            for _ in range(100 if self.signed_in() else 0):
                if not self._running():
                    raise ConnectionError("go-librespot stopped while connecting")
                try:
                    async with session.get(API + "/status") as response:
                        if response.status == 200:
                            break
                except OSError:
                    pass
                await asyncio.sleep(0.1)
            self._spawn(self._listen(self.process))
            self._touch()
            self._log("info", "started")

    async def _read_output(self, process) -> None:
        """go-librespot writes the sign-in address and the sign-in result in its log."""
        recent: list = []
        while True:
            line = await process.stdout.readline()
            if not line:
                break
            text = line.decode("utf-8", "replace").rstrip()
            found = SIGN_IN_LINK.search(text)
            if found:
                self.sign_in_link = found.group(1)
                self.link_found.set()
                continue
            if AUTHENTICATED in text:
                self.name = None
                if self.emit:
                    self._spawn(self.emit(SIGNED_IN, {}))
            recent = (recent + [text])[-8:]
        code = await process.wait()
        if process is self.process and code not in (0, -signal.SIGTERM):
            self._log("warning", f"go-librespot exited with {code}: " + " | ".join(recent)[-600:])

    def quit(self) -> None:
        """For the plugin's unload: stops go-librespot without waiting for it."""
        if self._running():
            self.process.terminate()

    async def _stop(self) -> None:
        process, self.process = self.process, None
        if self.idle is not None:
            self.idle.cancel()
            self.idle = None
        self.playing = False
        if process is None or process.returncode is not None:
            return
        process.terminate()
        try:
            await asyncio.wait_for(process.wait(), 1.5)
        except asyncio.TimeoutError:
            process.kill()
        self._log("info", "stopped")

    def _touch(self) -> None:
        """Stop go-librespot after a while without music or requests."""
        if self.idle is not None:
            self.idle.cancel()
            self.idle = None
        if not self.playing and self._running():
            self.idle = asyncio.get_running_loop().call_later(IDLE_SECONDS, lambda: self._spawn(self._stop()))

    # HTTP API ----------------------------------------------------------------

    async def _ready(self) -> None:
        if not self.signed_in():
            raise NotSignedIn()
        await self._start()
        self._touch()

    async def _get(self, path: str, **query):
        session = await self._http()
        async with session.get(API + path, params={key: str(value) for key, value in query.items()}) as response:
            if response.status == 204:
                raise NotSignedIn()
            if response.status != 200:
                raise ConnectionError(f"{path} answered {response.status}")
            return await response.json()

    async def _post(self, path: str, body: dict | None = None) -> None:
        session = await self._http()
        async with session.post(API + path, json=body) as response:
            if response.status >= 300:
                raise ConnectionError(f"{path} answered {response.status}")

    # Websocket: what the player is doing ---------------------------------------

    async def _listen(self, process) -> None:
        import aiohttp
        while process is self.process and process.returncode is None:
            try:
                session = await self._http()
                async with session.ws_connect(API + "/events", heartbeat=30) as socket:
                    async for message in socket:
                        if message.type != aiohttp.WSMsgType.TEXT:
                            continue
                        await self._event(json.loads(message.data))
            except asyncio.CancelledError:
                raise
            except Exception as error:  # noqa: BLE001 - go-librespot restarting or gone
                self._log("debug", f"events: {type(error).__name__}: {error}")
            await asyncio.sleep(1)

    async def _status(self) -> dict:
        try:
            return await self._get("/status")
        except Exception:  # noqa: BLE001 - no session yet
            return {}

    async def _event(self, event: dict) -> None:
        kind, data = event.get("type"), event.get("data") or {}
        uri = data.get("uri") if isinstance(data, dict) else None
        note = None
        if kind == "will_play":
            note = {"kind": "loading", "uri": uri}
        elif kind in ("playing", "paused"):
            self.playing = kind == "playing"
            status = await self._status()
            playing = status.get("track") or {}
            note = {"kind": kind, "uri": playing.get("uri") or uri,
                    "position": (playing.get("position") or 0) / 1000, "duration": (playing.get("duration") or 0) / 1000}
        elif kind == "seek":
            note = {"kind": "seek", "uri": uri, "position": (data.get("position") or 0) / 1000}
        elif kind == "not_playing":
            self.playing = False
            note = {"kind": "ended", "uri": uri}
        elif kind in ("stopped", "inactive"):
            self.playing = False
            note = {"kind": "stopped", "uri": uri}
        elif kind == "volume" and time.monotonic() < self.guard_until:
            # go-librespot applies its starting volume when a session opens, after ours: put ours back.
            if isinstance(data, dict) and data.get("value") != self.wanted_volume:
                await self._post("/player/volume", {"volume": self.wanted_volume})
        elif kind == "playback_error":
            self.playing = False
            note = {"kind": "error", "uri": uri}
        if kind in ("playing", "paused", "not_playing", "stopped", "inactive", "playback_error"):
            self._touch()
        if note and self.emit:
            await self.emit(EVENT, note)

    # Account -------------------------------------------------------------------

    def set_region(self, region: Region) -> None:
        if region != self.region:
            self.region = region
            self.featured_cache = None

    async def status(self) -> dict:
        if not self.signed_in():
            return {"signed_in": False}
        if self.name is None:
            try:
                await self._ready()
                self.name = await self._profile_name()
            except Exception as error:  # noqa: BLE001 - the name is only decoration
                self._log("warning", f"no profile name: {type(error).__name__}: {error}")
        return {"signed_in": True, "name": self.name or ""}

    async def _profile_name(self) -> str:
        status = await self._get("/status")
        username = status.get("username") or ""
        session = await self._http()
        async with session.post(API + "/token") as response:
            token = (await response.json()).get("token") if response.status == 200 else None
        if not username or not token:
            return ""
        address = f"https://spclient.wg.spotify.com/user-profile-view/v3/profile/{username}"
        async with session.get(address, params={"playlist_limit": "0", "artist_limit": "0", "episode_limit": "0"},
                               headers={"Authorization": f"Bearer {token}"}, ssl=ssl_context()) as response:
            return str((await response.json()).get("name") or "") if response.status == 200 else ""

    async def sign_in(self) -> dict:
        """The Spotify address to open in Steam's browser, or done when already signed in."""
        if self.signed_in():
            return {"done": True}
        await self._stop()
        await self._start()
        try:
            await asyncio.wait_for(self.link_found.wait(), 10)
        except asyncio.TimeoutError:
            raise ConnectionError("go-librespot gave no sign-in address") from None
        return {"url": self.sign_in_link}

    async def sign_out(self) -> dict:
        await self._stop()
        self.name = None
        for name in ("state.json", "pid"):
            try:
                os.remove(os.path.join(self.folder, name))
            except FileNotFoundError:
                pass
        return {"ok": True}

    # Catalogue -----------------------------------------------------------------

    async def search(self, query: str) -> dict:
        await self._ready()
        text = str(query).strip()[:200]
        found, albums, playlists = await asyncio.gather(
            self._get("/search/tracks", q=text, limit=20),
            self._get("/search/albums", q=text, limit=10),
            self._get("/search/playlists", q=text, limit=10))
        return {**self._tracks_page(text, found),
                "albums": unique([album(item) for item in albums.get("items") or []]),
                "playlists": unique([playlist(item) for item in playlists.get("items") or []])}

    def _tracks_page(self, text: str, found: dict) -> dict:
        items = found.get("items") or []
        following = (found.get("offset") or 0) + len(items)
        more = json.dumps([text, following]) if items and following < min(found.get("total") or 0, 1000) else None
        return {"tracks": unique([track(item) for item in items]), "more": more}

    async def search_more(self, token: str) -> dict:
        await self._ready()
        text, offset = json.loads(token)
        return self._tracks_page(text, await self._get("/search/tracks", q=text, offset=int(offset), limit=20))

    async def library(self) -> dict:
        await self._ready()
        playlists, albums = await asyncio.gather(
            self._get("/library/playlists", limit=200), self._get("/library/albums", limit=50))
        liked = {"id": LIKED_URI, "name": LIKED_NAME[self.region.language], "description": "", "cover": "", "kind": "liked"}
        return {"collections": unique([liked] + [playlist(item) for item in playlists.get("items") or []]
                                      + [album(item) for item in albums.get("items") or []])}

    async def featured(self) -> dict:
        if self.featured_cache and 0 <= time.time() - self.featured_cache[0] < 3600:
            return {"collections": self.featured_cache[1]}
        await self._ready()
        answers = await asyncio.gather(*(self._get("/search/playlists", q=query, limit=10)
                                         for query in FEATURED[self.region.language]), return_exceptions=True)
        items = [playlist(item) for answer in answers if isinstance(answer, dict)
                 for item in answer.get("items") or [] if item.get("owner_username") == "spotify"]
        found = unique(items)[:24]
        if found:
            self.featured_cache = (time.time(), found)
        return {"collections": found}

    async def collection(self, uri: str) -> dict:
        """The songs of a list. go-librespot builds the listing in the background: wait for it (at most 15 s)."""
        await self._ready()
        deadline = time.monotonic() + 15
        listing: dict = {}
        while time.monotonic() < deadline:
            listing = await self._get("/context/tracks", uri=uri)
            if listing.get("ready") and (listing.get("cached") or 0) >= (listing.get("length") or 0):
                break
            await asyncio.sleep(0.3)
        songs = [track(entry.get("track")) for entry in listing.get("tracks") or [] if isinstance(entry, dict)]
        return {"tracks": unique(songs)}

    # Player --------------------------------------------------------------------

    async def play(self, uri: str, volume: int, position: float = 0) -> dict:
        """Starts paused, sets the volume and then plays, so the song never begins at another volume."""
        await self._ready()
        self.wanted_volume = max(0, min(100, int(volume)))
        self.guard_until = time.monotonic() + 5
        await self._post("/player/play", {"uri": uri, "paused": True, "position": max(0, int(position * 1000))})
        await self._post("/player/volume", {"volume": self.wanted_volume})
        await self._post("/player/resume")
        return {"ok": True}

    async def resume(self, uri: str, volume: int, position: float) -> dict:
        await self._ready()
        self.wanted_volume = max(0, min(100, int(volume)))
        status = await self._status()
        if status.get("stopped", True) or (status.get("track") or {}).get("uri") != uri:
            return await self.play(uri, volume, position)
        await self._post("/player/resume")
        return {"ok": True}

    async def pause(self) -> dict:
        if self._running():
            await self._post("/player/pause")
        return {"ok": True}

    async def seek(self, position: float) -> dict:
        if self._running():
            await self._post("/player/seek", {"position": max(0, int(position * 1000))})
        return {"ok": True}

    async def volume(self, value: int) -> dict:
        self.wanted_volume = max(0, min(100, int(value)))
        if self._running():
            await self._post("/player/volume", {"volume": self.wanted_volume})
        return {"ok": True}

    async def stop(self) -> dict:
        if self._running():
            self.playing = False
            await self._post("/player/pause")
            self._touch()
        return {"ok": True}

# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Helper programs downloaded from their official GitHub releases.

yt-dlp (gets the audio address of a YouTube song), QuickJS (a small JavaScript
engine yt-dlp needs only when YouTube asks it to solve a challenge) and
go-librespot (plays Spotify) are not shipped with the plugin: they are
downloaded the first time they are needed, checked against the SHA-256 GitHub
publishes for that file, and renewed at most once a week, after a song has
already started.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import os
import io
import re
import ssl
import tarfile
import time

SYSTEM_CERTIFICATES = "/etc/ssl/certs/ca-certificates.crt"
WEEK = 7 * 86400
TOOLS = {
    # name: (repository, asset, program inside the asset when it is a .tar.gz)
    "yt-dlp": ("yt-dlp/yt-dlp", "yt-dlp", None),
    "qjs": ("quickjs-ng/quickjs", "qjs-linux-x86_64", None),
    "go-librespot": ("devgianlu/go-librespot", "go-librespot_linux_x86_64.tar.gz", "go-librespot"),
}
LARGEST = 64 * 1024 * 1024


def unpack(data: bytes, member: str | None) -> bytes:
    """The program itself: the download, or one file of a .tar.gz download."""
    if member is None:
        return data
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
        for item in archive.getmembers():
            if item.isfile() and item.name.lstrip("./") == member and 0 < item.size <= LARGEST:
                return archive.extractfile(item).read()
    raise ValueError(f"{member} is not in the download")


def ssl_context() -> ssl.SSLContext:
    # Decky's bundled Python has no certificate store of its own: use the system's.
    return ssl.create_default_context(cafile=SYSTEM_CERTIFICATES if os.path.exists(SYSTEM_CERTIFICATES) else None)


def pick_asset(release: dict, repository: str, asset: str) -> dict:
    """The download address and SHA-256 of ``asset`` in a GitHub release."""
    tag = str(release.get("tag_name", ""))
    expected = f"https://github.com/{repository}/releases/download/{tag}/{asset}"
    for item in release.get("assets") or []:
        digest = str(item.get("digest") or "")
        if item.get("name") == asset and item.get("browser_download_url") == expected \
                and re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
            return {"version": tag, "url": expected, "hash": digest[7:]}
    raise ValueError(f"{repository} {tag}: no verified {asset}")


class Tools:
    def __init__(self, folder: str, logger=None):
        self.folder = folder
        self.logger = logger
        self.state_path = os.path.join(folder, "tools.json")
        self.locks = {name: asyncio.Lock() for name in TOOLS}

    def path(self, name: str) -> str:
        return os.path.join(self.folder, name)

    def _state(self) -> dict:
        try:
            with open(self.state_path, encoding="utf-8") as file:
                value = json.load(file)
            return value if isinstance(value, dict) else {}
        except (OSError, ValueError):
            return {}

    def _save_state(self, state: dict) -> None:
        temporary = self.state_path + ".tmp"
        with open(temporary, "w", encoding="utf-8") as file:
            json.dump(state, file)
        os.replace(temporary, self.state_path)

    async def _download(self, name: str, known: str | None) -> str | None:
        """Installs the latest release unless it is ``known``; returns its version."""
        import aiohttp
        repository, asset, member = TOOLS[name]
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=60),
                                         connector=aiohttp.TCPConnector(ssl=ssl_context())) as session:
            async with session.get(f"https://api.github.com/repos/{repository}/releases/latest",
                                   headers={"Accept": "application/vnd.github+json", "User-Agent": "Steam-PiP"}) as response:
                if response.status != 200:
                    raise ConnectionError(f"GitHub answered {response.status}")
                found = pick_asset(await response.json(), repository, asset)
            if found["version"] == known and os.path.isfile(self.path(name)):
                return known
            async with session.get(found["url"]) as response:
                if response.status != 200:
                    raise ConnectionError(f"download answered {response.status}")
                data = await response.read()
        if hashlib.sha256(data).hexdigest() != found["hash"]:
            raise ValueError(f"{name}: SHA-256 does not match")
        data = unpack(data, member)
        os.makedirs(self.folder, exist_ok=True)
        temporary = self.path(name) + ".tmp"
        with open(temporary, "wb") as file:
            file.write(data)
        os.chmod(temporary, 0o700)
        os.replace(temporary, self.path(name))
        if self.logger:
            self.logger.info(f"installed {name} {found['version']}")
        return found["version"]

    async def ensure(self, name: str) -> str:
        """The program's path, downloading it first if it is not there."""
        async with self.locks[name]:
            if not os.path.isfile(self.path(name)):
                state = self._state()
                state[name] = {"version": await self._download(name, None), "checked": time.time()}
                self._save_state(state)
            return self.path(name)

    async def renew(self, name: str) -> None:
        """At most once a week: install a newer release if there is one. Never raises."""
        async with self.locks[name]:
            state = self._state()
            entry = state.get(name) or {}
            if 0 <= time.time() - entry.get("checked", 0) < WEEK:
                return
            try:
                entry["version"] = await self._download(name, entry.get("version"))
            except Exception as error:  # noqa: BLE001 - offline: the installed one still works
                if self.logger:
                    self.logger.warning(f"could not renew {name}: {type(error).__name__}: {error}")
            entry["checked"] = time.time()
            state[name] = entry
            self._save_state(state)

# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Helper programs downloaded from their official GitHub releases.

yt-dlp (gets the audio address of a YouTube song) and QuickJS (a small JavaScript
engine yt-dlp needs only when YouTube asks it to solve a challenge) are not
shipped with the plugin: they are downloaded the first time they are needed, checked against the SHA-256 GitHub
publishes for that file, and renewed at most once a week, after a song has
already started.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
import ssl
import time

# Where each system keeps the list of certificates it trusts. The first one is almost
# everywhere, but Fedora may lose it when it is upgraded (bugzilla.redhat.com 2461749).
CERTIFICATES = (
    "/etc/ssl/certs/ca-certificates.crt",
    "/etc/pki/ca-trust/extracted/pem/tls-ca-bundle.pem",  # Fedora and Bazzite: the list itself
    "/etc/pki/tls/certs/ca-bundle.crt",
    "/etc/ssl/ca-bundle.pem",  # openSUSE
    "/etc/ssl/cert.pem",
)
WEEK = 7 * 86400
TOOLS = {
    # name: (repository, asset)
    "yt-dlp": ("yt-dlp/yt-dlp", "yt-dlp"),
    "qjs": ("quickjs-ng/quickjs", "qjs-linux-x86_64"),
}


def certificates(exists=os.path.exists) -> str | None:
    return next((path for path in CERTIFICATES if exists(path)), None)


def ssl_context() -> ssl.SSLContext:
    # Decky's bundled Python has no certificate store of its own: use the system's.
    return ssl.create_default_context(cafile=certificates())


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
        repository, asset = TOOLS[name]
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

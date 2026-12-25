# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""New versions, from the GitHub releases of the plugin's repository.

Asked only when the panel opens, and GitHub at most once a day (or when the
user asks). Nothing is installed here: Decky's own installer downloads the
package, checks its SHA-256, asks the user and reloads the plugin.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import ssl
import time

REPOSITORY = "zaskadev/SteamPiP"
ASSET = "SteamPiP.zip"
DAY = 86400
SYSTEM_CERTIFICATES = "/etc/ssl/certs/ca-certificates.crt"
_VERSION = re.compile(r"v?(\d+)\.(\d+)(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?")


def version_key(value) -> tuple:
    """Sortable form of a version; a pre-release (1.0.0-beta.1) sorts before its release."""
    match = _VERSION.fullmatch(str(value).strip())
    if not match:
        raise ValueError("not a version")
    major, minor, patch, pre = match.groups()
    return (int(major), int(minor), int(patch or 0), 0 if pre else 1, pre or "")


def release_info(release: dict, current: str):
    """The release, if it is newer and carries the expected package; None if not newer."""
    tag = str(release.get("tag_name", ""))
    if release.get("draft") or release.get("prerelease") or version_key(tag) <= version_key(current):
        return None
    expected = f"https://github.com/{REPOSITORY}/releases/download/{tag}/{ASSET}"
    for asset in release.get("assets") or []:
        digest = str(asset.get("digest") or "")
        if asset.get("name") == ASSET and asset.get("browser_download_url") == expected \
                and re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
            return {"version": tag.removeprefix("v"), "notes": str(release.get("body") or "")[:12000],
                    "artifact": expected, "hash": digest[7:]}
    raise ValueError("release without a verified package")


class Updates:
    def __init__(self, settings_dir: str, current: str, logger=None):
        self.logger = logger
        self.path = os.path.join(settings_dir, "updates.json")
        self.current = current
        self.lock = asyncio.Lock()

    def _load(self) -> dict:
        try:
            with open(self.path, encoding="utf-8") as file:
                value = json.load(file)
            return value if isinstance(value, dict) else {}
        except (OSError, ValueError):
            return {}

    def _save(self, state: dict) -> None:
        temporary = self.path + ".tmp"
        with open(temporary, "w", encoding="utf-8") as file:
            json.dump(state, file)
        os.replace(temporary, self.path)

    def _status(self, state: dict) -> dict:
        release = state.get("release")
        try:
            newer = bool(release) and version_key(release["version"]) > version_key(self.current)
        except (ValueError, KeyError, TypeError):
            newer = False
        return {"current": self.current, "release": release if newer else None,
                "notify": newer and state.get("ignored") != release["version"],
                "error": state.get("error"), "checked": state.get("checked", 0)}

    async def _fetch(self) -> dict:
        import aiohttp
        # Decky's bundled Python has no certificate store of its own: use the
        # system's, still verifying that it really is GitHub.
        context = ssl.create_default_context(cafile=SYSTEM_CERTIFICATES if os.path.exists(SYSTEM_CERTIFICATES) else None)
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15),
                                         connector=aiohttp.TCPConnector(ssl=context)) as session:
            async with session.get(f"https://api.github.com/repos/{REPOSITORY}/releases/latest",
                                   headers={"Accept": "application/vnd.github+json", "User-Agent": "Steam-PiP-updater"},
                                   allow_redirects=False) as response:
                if response.status == 404:
                    raise LookupError("no public release")
                if response.status != 200:
                    raise ConnectionError(f"GitHub answered {response.status}")
                return await response.json()

    async def check(self, force: bool = False) -> dict:
        async with self.lock:
            state = self._load()
            if state.get("current") != self.current:  # installed another version: start again
                state = {"current": self.current}
            now = time.time()
            if force or not 0 <= now - state.get("checked", 0) < DAY:
                try:
                    state["release"] = release_info(await self._fetch(), self.current)
                    state.pop("error", None)
                except LookupError:
                    state["release"], state["error"] = None, "none"
                except Exception as error:  # noqa: BLE001 - offline, GitHub down, bad release
                    if self.logger:
                        self.logger.warning(f"update check failed: {type(error).__name__}: {error}")
                    state["error"] = "failed"
                state["checked"] = now
                self._save(state)
            return self._status(state)

    async def ignore(self, version: str) -> dict:
        async with self.lock:
            state = self._load()
            if version == (state.get("release") or {}).get("version"):
                state["ignored"] = version
                self._save(state)
            return self._status(state)

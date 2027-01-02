# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""New versions, from GitHub's releases. The plugin and the version without Decky share a repository:
every release carries both packages, and the one that has not changed is the same file as before:
each program hears only of the releases where its own package is new.

GitHub is asked every time the interface starts (the console, Steam or Decky has
restarted), at most once a day when the panel opens, and when the user asks.
Nothing is installed here: the interface asks for it (src/host.ts).
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import time

from backend.tools import ssl_context

DAY = 86400
SOON = 900  # the last time GitHub did not answer: the panel does not wait a whole day
STARTS = 60  # GitHub takes 60 questions an hour from one address: a restart after another does not count
NOTES = 60000  # the notes in every language come after a long gap (see src/settings/releaseNotes.ts)
_VERSION = re.compile(r"v?(\d+)\.(\d+)(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?")


def version_key(value) -> tuple:
    """Sortable form of a version; a pre-release (1.0.0-beta.1) sorts before its release."""
    match = _VERSION.fullmatch(str(value).strip())
    if not match:
        raise ValueError("not a version")
    major, minor, patch, pre = match.groups()
    return (int(major), int(minor), int(patch or 0), 0 if pre else 1, pre or "")


def newest(releases: list, current: str, source: tuple):
    """The release that brought our newest package, if it is newer than ``current``; None if not newer."""
    repository, package = source
    ours = []
    for release in releases:
        tag = str(release.get("tag_name", ""))
        if re.fullmatch(r"v\d+\.\d+\.\d+", tag) and not release.get("draft") and not release.get("prerelease"):
            ours += [(version_key(tag), tag, release, asset) for asset in release.get("assets") or [] if asset.get("name") == package]
    if not ours:
        raise LookupError("none of ours")
    ours.sort(key=lambda one: one[0], reverse=True)
    digest = str(ours[0][3].get("digest") or "")
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
        raise ValueError("release without a verified package")
    first = ours[0]
    for one in ours[1:]:  # back to the release where this very file came out
        if one[3].get("digest") != digest:
            break
        first = one
    version, tag, release, asset = first
    if version <= version_key(current):
        return None
    address = f"https://github.com/{repository}/releases/download/{tag}/{package}"
    if asset.get("browser_download_url") != address:
        raise ValueError("release without a verified package")
    return {"version": tag.removeprefix("v"), "notes": str(release.get("body") or "")[:NOTES], "artifact": address, "hash": digest[7:]}


class Updates:
    def __init__(self, settings_dir: str, current: str, logger=None, source: tuple | None = None):
        """``source``: (repository, package); None while nothing has been published."""
        self.source = source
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

    async def _fetch(self) -> list:
        if self.source is None:
            raise LookupError("nothing published")
        import aiohttp
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15),
                                         connector=aiohttp.TCPConnector(ssl=ssl_context())) as session:
            async with session.get(f"https://api.github.com/repos/{self.source[0]}/releases?per_page=100",
                                   headers={"Accept": "application/vnd.github+json", "User-Agent": "Steam-PiP-updater"},
                                   allow_redirects=False) as response:
                if response.status == 404:
                    raise LookupError("no public release")
                if response.status != 200:
                    raise ConnectionError(f"GitHub answered {response.status}")
                return await response.json()

    @staticmethod
    def _due(state: dict, now: float, started: bool) -> bool:
        failed = state.get("error") == "failed"
        wait = (0 if failed else STARTS) if started else (SOON if failed else DAY)
        return not 0 <= now - state.get("checked", 0) < wait

    async def check(self, force: bool = False, started: bool = False) -> dict:
        """``started``: the interface has just started."""
        async with self.lock:
            state = self._load()
            if state.get("current") != self.current:  # installed another version: start again
                state = {"current": self.current}
            now = time.time()
            if force or self._due(state, now, started):
                try:
                    state["release"] = newest(await self._fetch(), self.current, self.source)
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

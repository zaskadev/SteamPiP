# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Which services are signed in, and signing out of one.

Steam's browser and the PiP windows share one cookie store, so signing in in
Steam's browser signs the PiP in too, and signing out clears, in that store,
only the cookies and saved data of that service's sites.
"""
from __future__ import annotations

import contextlib

from backend.signin import ACCOUNTS, has_session

# Google's session also signs YouTube in: signing out of Google clears both.
DOMAINS = {
    "youtube": ("youtube.com",),
    "google": ("google.com", "youtube.com"),
    "twitch": ("twitch.tv",),
    "kick": ("kick.com",),
    # YouTube Music uses YouTube's own session.
    "ytmusic": ("youtube.com",),
    "spotify": ("spotify.com",),
    "applemusic": ("apple.com",),
}
ORIGINS = {
    "youtube": ("https://www.youtube.com", "https://m.youtube.com", "https://music.youtube.com"),
    "google": ("https://accounts.google.com", "https://www.google.com", "https://www.youtube.com",
               "https://m.youtube.com", "https://music.youtube.com"),
    "twitch": ("https://www.twitch.tv", "https://m.twitch.tv", "https://passport.twitch.tv", "https://id.twitch.tv"),
    "kick": ("https://kick.com", "https://id.kick.com"),
    "ytmusic": ("https://www.youtube.com", "https://m.youtube.com", "https://music.youtube.com"),
    "spotify": ("https://accounts.spotify.com", "https://open.spotify.com", "https://www.spotify.com"),
    "applemusic": ("https://music.apple.com", "https://idmsa.apple.com", "https://account.apple.com"),
}
STORAGE = "cookies,local_storage,indexeddb,service_workers,cache_storage"


def belongs(cookie: dict, account: str) -> bool:
    domain = str(cookie.get("domain", "")).lower().lstrip(".")
    return any(domain == site or domain.endswith("." + site) for site in DOMAINS[account])


async def clear(connection, account: str) -> None:
    """Raises when something of the account is still there afterwards."""
    cookies = (await connection.call("Network.getAllCookies")).get("cookies")
    if not isinstance(cookies, list):
        raise RuntimeError("cookies unavailable")
    for cookie in cookies:
        if belongs(cookie, account):
            target = {"name": cookie.get("name"), "domain": cookie.get("domain"), "path": cookie.get("path", "/")}
            # YouTube keeps a copy per page that shows it; each is deleted by its own key, given back as received.
            if cookie.get("partitionKey"):
                target["partitionKey"] = cookie["partitionKey"]
            await connection.call("Network.deleteCookies", target)
    for origin in ORIGINS[account]:
        await connection.call("Storage.clearDataForOrigin", {"origin": origin, "storageTypes": STORAGE})
    left = (await connection.call("Network.getAllCookies")).get("cookies")
    if not isinstance(left, list) or any(belongs(cookie, account) for cookie in left):
        raise RuntimeError("cookies left")


@contextlib.asynccontextmanager
async def steam_browser():
    """A connection from which the cookies of Steam's browser can be read and deleted."""
    import aiohttp
    from backend.cdp import CdpConnection, list_pages
    async with aiohttp.ClientSession() as session:
        pages = await list_pages(session)
        page = next((p for p in pages if p.get("title") == "SharedJSContext" and p.get("webSocketDebuggerUrl")), None)
        if page is None:
            raise ConnectionError("Steam's browser is not reachable")
        connection = CdpConnection(session, page)
        try:
            await connection.connect()
            yield connection
        finally:
            await connection.close()


async def signed_in() -> dict:
    """Which accounts of Steam's browser have a session: only whether its cookie is there."""
    async with steam_browser() as connection:
        cookies = (await connection.call("Network.getAllCookies")).get("cookies") or []
    found = {account: has_session(about, cookies) for account, about in ACCOUNTS.items()}
    return {**found, "ytmusic": found["youtube"]}


async def sign_out(account: str) -> dict:
    if account not in DOMAINS:
        return {"ok": False, "error": "unknown account"}
    try:
        async with steam_browser() as connection:
            await clear(connection, account)
        return {"ok": True}
    except Exception as error:  # noqa: BLE001 - reported to the interface
        return {"ok": False, "error": str(error) or type(error).__name__}

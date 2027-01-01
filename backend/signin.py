# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Signing in to a service in Steam's browser, which closes by itself afterwards.

The browser opens on a black page with a marker, by which its tab is recognised;
from there it goes to the service. What it does is followed through events only.
"""
from __future__ import annotations

import asyncio
import json
import secrets
import urllib.parse

SIGNED_IN = "account_signed_in"
SIGN_IN_SECONDS = 900
BINDING = "__steamPipSignIn"

# How each account shows that it is signed in: the cookie of its session,
# on the pages where the service leaves whoever has just signed in.
ACCOUNTS = {
    "youtube": {"hosts": ("www.youtube.com", "m.youtube.com"), "domain": "youtube.com", "cookie": "SAPISID"},
    "google": {"hosts": ("myaccount.google.com", "www.google.com"), "domain": "google.com", "cookie": "SAPISID"},
    "twitch": {"hosts": ("www.twitch.tv", "m.twitch.tv"), "domain": "twitch.tv", "cookie": "auth-token", "stays": True},
    "spotify": {"hosts": ("open.spotify.com",), "domain": "spotify.com", "cookie": "sp_dc"},
    "kick": {"hosts": ("kick.com", "www.kick.com"), "domain": "kick.com", "cookie": "session_token", "stays": True},
}
FORMS = ("/login", "/signup")
# Twitch and Kick can finish without leaving the form (through Google's window…):
# the new cookie tells, and the page gets a moment to finish on its own.
GRACE_SECONDS = 3


def has_session(about: dict, cookies: list) -> bool:
    return any(cookie.get("name") == about["cookie"] and cookie.get("value")
               and str(cookie.get("domain", "")).lstrip(".") in (about["domain"], *about["hosts"]) for cookie in cookies)


def new_marker() -> str:
    return "steampip-signin-" + secrets.token_hex(8)


def start_page(address: str, marker: str) -> str:
    """The plugin takes this page to the service at once; should that fail, it goes there by itself."""
    page = f'<html style="background:#000"><meta http-equiv="refresh" content="5;url={address.replace("&", "&amp;")}"></html>'
    return "data:text/html," + urllib.parse.quote(page, safe="") + "#" + marker


def noticed(event: dict) -> bool:
    return event.get("method") == "Runtime.bindingCalled" and event.get("params", {}).get("name") == BINDING


async def follow(marker: str, address: str, watch, finish=None, script: str = "") -> None:
    """Takes the marked page to ``address`` and waits for ``watch(connection, events)``.
    What it finds goes to ``finish``, which tells the interface to close the browser."""
    import aiohttp
    from backend.browser import BLACK_PAGE
    from backend.cdp import CdpConnection, find_page
    events: asyncio.Queue = asyncio.Queue()

    def heard(event: dict) -> None:
        frame = event.get("params", {}).get("frame", {}) if event.get("method") == "Page.frameNavigated" else {}
        # The plugin reused the tab for something else: this sign-in was left.
        left = not frame.get("parentId") and str(frame.get("url", "")).startswith("data:")
        events.put_nowait({"method": "@closed"} if left else event)

    async with aiohttp.ClientSession() as session:
        page = await find_page(session, "#" + marker, attempts=40, suffix=True)
        if page is None:
            raise ConnectionError("the sign-in page did not open")
        connection = CdpConnection(session, page, on_event=heard)
        try:
            await connection.connect()
            await connection.call("Page.enable")
            if script:
                await connection.call("Runtime.enable")
                await connection.call("Runtime.addBinding", {"name": BINDING})
                await connection.call("Page.addScriptToEvaluateOnNewDocument", {"source": script})
            # Replaced, so that going back does not return to the black page.
            await connection.evaluate(f"location.replace({json.dumps(address)})", timeout=3)
            found = await asyncio.wait_for(watch(connection, events), SIGN_IN_SECONDS)
            if not found:
                return
            if finish:
                await finish(found)
            # Steam keeps the page it just closed loaded behind: empty it, once out of sight.
            await asyncio.sleep(1)
            await connection.call("Page.navigate", {"url": BLACK_PAGE}, timeout=3)
        finally:
            await connection.close()


def cookie_script(domain: str, cookie: str) -> str:
    """Says when the session's cookie appears on the service's pages."""
    return """(() => {
  if (window.top !== window || !window.cookieStore || !('.' + location.hostname).endsWith(%s)) return;
  cookieStore.addEventListener('change', (event) => {
    if (event.changed.some((cookie) => cookie.name === %s)) window.%s?.('signed_in');
  });
})()""" % (json.dumps("." + domain), json.dumps(cookie), BINDING)


class AccountSignIn:
    """The accounts of ACCOUNTS: their session is Steam's browser's own."""

    def __init__(self, logger=None, emit=None):
        self.logger = logger
        self.emit = emit
        self.task = None

    async def start(self, account: str, address: str) -> dict:
        if account not in ACCOUNTS or not str(address).startswith("https://"):
            return {"error": "unknown account"}
        if self.task is not None:
            self.task.cancel()
        marker = new_marker()
        self.task = asyncio.get_running_loop().create_task(self._run(account, address, marker))
        return {"url": start_page(address, marker)}

    async def _run(self, account: str, address: str, marker: str) -> None:
        about = ACCOUNTS[account]

        async def finish(_found) -> None:
            if self.emit:
                await self.emit(SIGNED_IN, {"account": account})
        try:
            await follow(marker, address, lambda connection, events: self._until_signed_in(about, connection, events), finish,
                         cookie_script(about["domain"], about["cookie"]) if about.get("stays") else "")
        except asyncio.TimeoutError:
            pass
        except Exception as error:  # noqa: BLE001 - signing in still works, only the browser stays open
            if self.logger:
                self.logger.warning(f"{account} sign-in not followed: {type(error).__name__}: {error}")

    @staticmethod
    async def _has_session(about: dict, connection) -> bool:
        return has_session(about, (await connection.call("Network.getAllCookies")).get("cookies") or [])

    async def _until_signed_in(self, about: dict, connection, events: asyncio.Queue) -> bool:
        arrived = False
        deadline = None
        while True:
            try:
                left = None if deadline is None else max(0, deadline - asyncio.get_running_loop().time())
                event = await asyncio.wait_for(events.get(), left)
            except asyncio.TimeoutError:
                deadline = None
                if await self._has_session(about, connection):
                    return True
                continue
            method = event.get("method")
            if method == "@closed":
                return False
            if noticed(event):
                deadline = deadline or asyncio.get_running_loop().time() + GRACE_SECONDS
                continue
            if method in ("Page.frameNavigated", "Page.navigatedWithinDocument"):
                frame = event["params"].get("frame", event["params"])
                if frame.get("parentId"):
                    continue
                address = urllib.parse.urlsplit(str(frame.get("url", "")))
                # Inside a document the event does not say which frame: only the service's own pages count.
                if method == "Page.frameNavigated" or address.hostname in about["hosts"]:
                    arrived = address.hostname in about["hosts"] and not address.path.startswith(FORMS)
            elif method != "Page.loadEventFired":
                continue
            if arrived and await self._has_session(about, connection):
                return True

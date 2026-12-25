# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Minimal client for the Chrome DevTools Protocol that Steam exposes locally.

One connection per page. A reader task waits on the socket only while the
connection is open (no polling): it hands each reply to the call waiting for it
and, when asked for, each event to ``on_event`` (``{"method": "@closed"}`` last).
"""
from __future__ import annotations

import asyncio
import itertools
import json

import aiohttp

DEBUGGER = "http://127.0.0.1:8080"


class CdpError(RuntimeError):
    pass


async def list_pages(session: aiohttp.ClientSession, debugger: str = DEBUGGER) -> list:
    async with session.get(debugger + "/json", timeout=aiohttp.ClientTimeout(total=3)) as response:
        pages = await response.json(content_type=None)
    return pages if isinstance(pages, list) else []


async def find_page(session: aiohttp.ClientSession, url: str, attempts: int = 20, delay: float = 0.1,
                    suffix: bool = False):
    """The page whose address is exactly ``url`` (or ends with it, with ``suffix``).
    Steam creates it a moment after LoadURL."""
    for attempt in range(attempts):
        for page in await list_pages(session):
            address = page.get("url") or ""
            if (address.endswith(url) if suffix else address == url) and page.get("webSocketDebuggerUrl"):
                return page
        if attempt + 1 < attempts:
            await asyncio.sleep(delay)
    return None


class CdpConnection:
    def __init__(self, session: aiohttp.ClientSession, page: dict, on_event=None):
        self.session = session
        self.on_event = on_event
        self.page_id = page.get("id")
        self.ws_url = page["webSocketDebuggerUrl"]
        self.ws = None
        self._ids = itertools.count(1)
        self._waiting = {}
        self._reader = None

    @property
    def open(self) -> bool:
        return self.ws is not None and not self.ws.closed

    async def connect(self):
        self.ws = await asyncio.wait_for(self.session.ws_connect(self.ws_url, max_msg_size=0), 3)
        self._reader = asyncio.create_task(self._read())
        return self

    async def _read(self):
        try:
            async for message in self.ws:
                if message.type != aiohttp.WSMsgType.TEXT:
                    break
                data = json.loads(message.data)
                if "id" not in data:
                    self._notify(data)
                    continue
                future = self._waiting.pop(data.get("id"), None)
                if future and not future.done():
                    future.set_result(data)
        except asyncio.CancelledError:
            # Closed on purpose: whoever closed it needs no notice.
            self.on_event = None
        except Exception:
            pass
        finally:
            self._notify({"method": "@closed"})
            self.on_event = None
            for future in self._waiting.values():
                if not future.done():
                    future.set_exception(CdpError("connection closed"))
            self._waiting.clear()

    def _notify(self, event: dict):
        if self.on_event is not None:
            try:
                self.on_event(event)
            except Exception:  # a listener's mistake must not stop the reader
                pass

    async def call(self, method: str, params: dict | None = None, timeout: float = 5.0) -> dict:
        if not self.open:
            raise CdpError("connection closed")
        ident = next(self._ids)
        future = asyncio.get_running_loop().create_future()
        self._waiting[ident] = future
        try:
            await self.ws.send_str(json.dumps({"id": ident, "method": method, "params": params or {}}))
            reply = await asyncio.wait_for(future, timeout)
        finally:
            self._waiting.pop(ident, None)
        if reply.get("error"):
            raise CdpError(f"{method}: {reply['error'].get('message', 'error')}")
        return reply.get("result", {})

    async def evaluate(self, expression: str, timeout: float = 5.0, await_promise: bool = False,
                       user_gesture: bool = False):
        result = await self.call("Runtime.evaluate", {
            "expression": expression, "returnByValue": True, "awaitPromise": await_promise,
            "userGesture": user_gesture,
        }, timeout=timeout)
        if result.get("exceptionDetails"):
            raise CdpError("script failed in the page")
        return result.get("result", {}).get("value")

    async def close(self):
        # Stop reading first: closing a socket that another task is still
        # reading from waits for a handshake that never arrives.
        if self._reader is not None:
            self._reader.cancel()
            await asyncio.gather(self._reader, return_exceptions=True)
        self._reader = None
        if self.ws is not None and not self.ws.closed:
            try:
                await asyncio.wait_for(self.ws.close(), 1)
            except (asyncio.TimeoutError, aiohttp.ClientError):
                pass

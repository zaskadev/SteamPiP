# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""The logo of each site the user saves in the panel.

It is asked only from the site itself (the icons its page declares, the ones a
browser tab shows), never from a third party. When the site is open in the PiP or
in the browser, that page does the asking: some sites answer only browsers.
The interface chooses, redraws the logo small (src/logos.ts) and gives it back
to be kept here, one PNG per site, so it is asked only once.
"""
from __future__ import annotations

import asyncio
import base64
import ipaddress
import os
import re
from html import unescape
from urllib.parse import urljoin, urlsplit

from .cdp import CdpError

SITE_ID = re.compile(r"site_[a-z0-9]{1,32}")
LARGEST_ICON = 512 * 1024
LARGEST_PAGE = 1024 * 1024
LARGEST_LOGO = 64 * 1024
TRIED = 8
PNG = b"\x89PNG\r\n\x1a\n"
AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"

# The icons a page declares: [{rel, href, sizes}], with whole addresses.
LINKS = r"""(() => [...document.querySelectorAll('link[rel~="icon" i],link[rel^="apple-touch-icon" i]')].slice(0, 30)
    .map((link) => ({ rel: link.rel, href: link.href, sizes: link.getAttribute('sizes') || '' })))()"""


# Read by hand: the Python that comes with Decky has no html.parser.
_TAG = re.compile(r"""<(link|base)\b((?:[^>"']|"[^"]*"|'[^']*')*)>""", re.I)
_VALUE = re.compile(r"""([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))""")


def links_in(html: str, base: str) -> list:
    """The icons a page declares, for a page that is not open in any browser."""
    found = []
    for tag, inside in _TAG.findall(re.sub(r"<!--.*?-->", "", html, flags=re.S)):
        values = {name.lower(): unescape(double or single or bare) for name, double, single, bare in _VALUE.findall(inside)}
        rel, href = values.get("rel", "").lower(), values.get("href", "").strip()
        try:
            address = urljoin(base, href)
        except ValueError:
            continue
        if tag.lower() == "base" and href:
            base = address
        elif href and ("icon" in rel.split() or rel.startswith("apple-touch-icon")):
            found.append({"rel": rel, "href": address, "sizes": values.get("sizes", "")})
    return found


def allowed(address: str, site: str) -> bool:
    """A page may point its icon anywhere: only web addresses, and never the
    console itself or the home network (unless the site saved is there)."""
    try:
        parts, own = urlsplit(address), urlsplit(site).hostname
    except ValueError:
        return False
    host = parts.hostname
    if parts.scheme not in ("https", "http") or not host:
        return False
    if host == own:
        return True
    if host == "localhost" or host.endswith((".localhost", ".local")):
        return False
    try:
        return ipaddress.ip_address(host).is_global
    except ValueError:
        return True


def candidates(links: list, site: str) -> list:
    """Addresses to try, the most promising first, and the usual place last."""
    def promise(link):
        rel, sizes = str(link.get("rel", "")).lower(), str(link.get("sizes", "")).lower()
        declared = max([int(number) for number in re.findall(r"(\d{1,4})x\d", sizes)], default=0)
        size = declared or (180 if rel.startswith("apple") else 0)
        # Around 64-256 points is plenty for a button; bigger only weighs more.
        return (0 if 64 <= size <= 256 else 1 if size > 256 or sizes == "any" else 2, -size)

    ordered = [str(link["href"]) for link in sorted((link for link in links if isinstance(link, dict) and link.get("href")), key=promise)]
    usable = [address for address in ordered if allowed(address, site)][:TRIED - 1]
    return list(dict.fromkeys([*usable, urljoin(site, "/favicon.ico")]))


def measure(data: bytes) -> tuple | None:
    """(kind, side in points) of an image this plugin accepts, or None."""
    if data.startswith(PNG) and len(data) > 24:
        return "image/png", min(int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big"))
    if data.startswith(b"\0\0\1\0") and len(data) > 22:
        return "image/x-icon", max((data[6 + 16 * index] or 256) for index in range(data[4] or 1) if len(data) > 6 + 16 * index)
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", 64
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp", 64
    if data.startswith(b"GIF8") and len(data) > 10:
        return "image/gif", int.from_bytes(data[6:8], "little")
    start = data[:1024].lstrip(b"\xef\xbb\xbf \t\r\n").lower()
    if start.startswith((b"<svg", b"<?xml", b"<!--", b"<!doctype svg")) and b"<svg" in data[:4096].lower():
        return "image/svg+xml", 128
    return None


def best(images: list) -> list:
    """Up to three, as data addresses: sharp enough first, the biggest of the small after."""
    measured = [(measure(data), data) for data in images if data and len(data) <= LARGEST_ICON]
    measured = [(found, data) for found, data in measured if found]
    measured.sort(key=lambda item: -min(item[0][1], 64))  # stable: the most promising stays first
    return [{"image": f"data:{kind};base64," + base64.b64encode(data).decode(), "side": side}
            for (kind, side), data in measured[:3]]


async def _download(session, address: str, largest: int) -> tuple:
    """What is at ``address`` and where it came from; a site cannot send it on to the home network either."""
    site = address
    for _ in range(6):
        async with session.get(address, allow_redirects=False) as response:
            address, onwards = str(response.url), response.headers.get("Location")
            if response.status in (301, 302, 303, 307, 308) and onwards:
                onwards = urljoin(address, onwards)
                if not allowed(onwards, site):
                    break
                address = onwards
                continue
            if response.status != 200:
                break
            data = await response.content.read(1)
            while len(data) <= largest:
                more = await response.content.read(65536)
                if not more:
                    break
                data += more
            return data, address
    return b"", address


async def from_site(address: str) -> list:
    """The logo asked straight from the site, for an address that was typed."""
    import aiohttp
    from .tools import ssl_context
    timeout = aiohttp.ClientTimeout(total=8)
    async with aiohttp.ClientSession(timeout=timeout, headers={"User-Agent": AGENT, "Accept-Language": "en"},
                                     connector=aiohttp.TCPConnector(ssl=ssl_context()),
                                     max_line_size=32768, max_field_size=32768) as session:
        async def get(url, largest):
            try:
                return await _download(session, url, largest)
            except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, OSError):
                return b"", url
        page, final = await get(address, LARGEST_PAGE)
        links = links_in(page.decode("utf-8", "replace"), final)
        answers = await asyncio.gather(*(get(url, LARGEST_ICON) for url in candidates(links, final)))
    return best([data for data, came_from in answers if allowed(came_from, final)])


async def _through_page(connection, frame: str, address: str) -> bytes:
    """Asks for ``address`` as the open page would, without touching the page."""
    answer = await connection.call("Network.loadNetworkResource", {
        "frameId": frame, "url": address, "options": {"disableCache": False, "includeCredentials": False}}, timeout=6)
    resource = answer.get("resource", {})
    stream, data = resource.get("stream"), b""
    if not stream:
        return b""
    try:
        while resource.get("httpStatusCode") == 200 and len(data) <= LARGEST_ICON:
            part = await connection.call("IO.read", {"handle": stream, "size": 262144}, timeout=4)
            data += base64.b64decode(part["data"]) if part.get("base64Encoded") else part.get("data", "").encode()
            if part.get("eof"):
                break
    finally:
        await connection.call("IO.close", {"handle": stream}, timeout=2)
    return data


async def from_page(connection) -> list:
    """The logo of the site open in ``connection``."""
    links, address = await connection.evaluate(LINKS, timeout=2), await connection.evaluate("location.href", timeout=2)
    if not str(address).startswith(("https://", "http://")):
        return []
    frame = (await connection.call("Page.getFrameTree", timeout=2))["frameTree"]["frame"]["id"]

    async def get(url):
        try:
            return await _through_page(connection, frame, url)
        except (CdpError, asyncio.TimeoutError, KeyError, ValueError):
            return b""
    return best(await asyncio.gather(*(get(url) for url in candidates(links if isinstance(links, list) else [], address))))


class Logos:
    """The logos kept in the console, one small PNG per site."""

    def __init__(self, folder: str):
        self.folder = os.path.join(folder, "logos")

    def _path(self, site: str) -> str:
        if not isinstance(site, str) or not SITE_ID.fullmatch(site):
            raise ValueError("bad site")
        return os.path.join(self.folder, site + ".png")

    def load(self) -> dict:
        found = {}
        try:
            names = os.listdir(self.folder)
        except OSError:
            return found
        for name in names:
            site, kind = os.path.splitext(name)
            if kind == ".png" and SITE_ID.fullmatch(site):
                try:
                    with open(os.path.join(self.folder, name), "rb") as file:
                        found[site] = "data:image/png;base64," + base64.b64encode(file.read(LARGEST_LOGO)).decode()
                except OSError:
                    pass
        return found

    def save(self, site: str, image: str | None) -> None:
        """Keeps ``image`` (a PNG data address), or forgets the logo with None."""
        path = self._path(site)
        if image is None:
            try:
                os.unlink(path)
            except FileNotFoundError:
                pass
            return
        head, _, body = str(image).partition(",")
        data = base64.b64decode(body, validate=True) if head == "data:image/png;base64" else b""
        if not data.startswith(PNG) or len(data) > LARGEST_LOGO:
            raise ValueError("not a small PNG")
        os.makedirs(self.folder, mode=0o700, exist_ok=True)
        with open(path + ".partial", "wb") as file:
            file.write(data)
        os.replace(path + ".partial", path)

# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""The ad blocker's lists: the ones included and, while it is in use, their new versions once a day.

Only the addresses in shared/filters/sources.json are asked, and only rules are read: never code."""
import asyncio
import ctypes
import json
import os
from pathlib import Path
import tempfile
import time
import zipfile

import aiohttp

from .tools import ssl_context

ROOT = Path(__file__).resolve().parents[1] / 'shared'
SOURCES = json.loads((ROOT / 'filters/sources.json').read_text(encoding='utf-8'))
DAY = 86400
LIMIT = 6 * 1024 * 1024
REST = 5  # seconds without any filtered page before the rules leave the memory


def bundled():
    return {name: ((ROOT if name == 'easylist.txt' else ROOT / 'filters') / name).read_bytes()
            for name in SOURCES}


def validated(name, data):
    _, minimum, header = SOURCES[name]
    if not minimum <= len(data) <= LIMIT or b'\0' in data:
        raise ValueError('invalid filter length')
    text = data.decode('utf-8-sig')
    if header not in text[:4096].splitlines() or '<html' in text[:1024].lower():
        raise ValueError('invalid filter header')
    return text


def rules(name, data):
    depth = 0
    kept = []
    for line in validated(name, data).splitlines():
        if line.startswith('!#if'):
            depth += 1
        if line.startswith('!#endif'):
            depth = max(0, depth - 1)
        if depth or not line or line.startswith('!') or line.startswith('[Adblock') or len(line) > 8192:
            continue
        # The bundled adapter can misread wildcard TLD scopes as global rules.
        if 'domain=' in line and ('.*' in line.split('domain=',1)[1]
                                  or (line.startswith('@@*') and '|~' in line)):
            continue
        if any(x in line for x in ('+js(', '#%#', '#$#', '##^', ':style(', ':remove(',
                                    'redirect=', 'redirect-rule=', 'replace=', 'csp=', 'removeparam=')):
            continue
        kept.append(line)
    return '\n'.join(kept)


def compile_lists(parts):
    from .ad_filter import build_engine
    engine = build_engine(parts)
    if engine.url_cosmetic_resources('https://fixture.test/').generichide:
        raise ValueError('generic hiding disabled globally')
    for url, kind, expected in (
        ('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', 'script', True),
        ('https://www.youtube.com/youtubei/v1/player', 'xmlhttprequest', False),
        ('https://rr4.googlevideo.com/initplayback?source=youtube&x=1&c=TVHTML5&v=1&oad=', 'xmlhttprequest', False),
        ('https://i.ytimg.com/vi/test/hqdefault.jpg', 'image', False),
        ('https://example.com/player.js', 'script', False),
        ('https://gql.twitch.tv/gql', 'xmlhttprequest', False),
        ('https://kick.com/api/v2/channels/test', 'xmlhttprequest', False),
    ):
        if engine.check_network_urls(url, 'https://www.youtube.com/', kind).matched != expected:
            raise ValueError('filter compatibility check failed')
    return engine


class ListStore:
    def __init__(self, folder, logger):
        self.path = Path(folder) / 'ad-lists-v1.zip'
        self.logger = logger
        self.engine = self.task = None
        self.next_check = self.retry_at = 0
        self.lock = asyncio.Lock()
        self.users = set()

    def _read(self):
        with zipfile.ZipFile(self.path) as z:
            if any(z.getinfo(n).file_size > LIMIT for n in SOURCES):
                raise ValueError('oversize cache')
            return {n: z.read(n) for n in SOURCES}

    def _load(self):
        from .ad_filter import build_engine
        try:
            stamp = self.path.stat().st_mtime
            engine = compile_lists(self._read())
            return engine, stamp + DAY if stamp <= time.time() else 0
        except Exception:
            # Not load_engine(): it would keep these rules in memory next to the updated ones.
            return build_engine(bundled()), 0

    async def attach(self, user):
        async with self.lock:
            if self.engine is None:
                self.engine, due = await asyncio.to_thread(self._load)
                self.next_check = max(due, self.retry_at)  # after a failed update, not at every opening
            self.users.add(user)
            if not self.task or self.task.done():
                self.task = asyncio.create_task(self._loop())
            return self.engine

    def detach(self, user):
        self.users.discard(user)
        if not self.users:
            self.stop()
            asyncio.get_running_loop().call_later(REST, self._release)

    def _release(self):
        """Nothing is being filtered: a game makes better use of that memory (~60 MB)."""
        if self.users or self.engine is None:
            return
        self.engine = None
        try:
            ctypes.CDLL(None).malloc_trim(0)  # without it, the freed memory stays with this process
        except (AttributeError, OSError):
            pass  # not glibc

    def stop(self):
        if self.task:
            self.task.cancel()
            self.task = None

    async def _loop(self):
        while self.users:
            await asyncio.sleep(max(0, min(DAY, self.next_check - time.time())))
            try:
                await self.refresh()
            except Exception as error:  # noqa: BLE001 - offline, a server down, rules that do not work
                self.logger.warning('Filter update unavailable, keeping the previous rules: %s', error)
                self.next_check = self.retry_at = time.time() + 3600

    async def _fetch(self, session, name):
        url = SOURCES[name][0]
        async with session.get(url, allow_redirects=False) as response:
            if response.status != 200:
                raise ValueError('filter server unavailable')
            data = bytearray()
            async for chunk in response.content.iter_chunked(65536):
                data.extend(chunk)
                if len(data) > LIMIT:
                    raise ValueError('oversize response')
            return bytes(data)

    async def download(self):
        timeout = aiohttp.ClientTimeout(total=30)
        async with aiohttp.ClientSession(timeout=timeout, cookie_jar=aiohttp.DummyCookieJar(),
                                         connector=aiohttp.TCPConnector(limit=4, ssl=ssl_context())) as session:
            results = await asyncio.gather(*(self._fetch(session,n) for n in SOURCES),
                                           return_exceptions=True)
            failed = [f'{n} ({type(r).__name__})' for n, r in zip(SOURCES, results) if isinstance(r, BaseException)]
            if failed:
                self.logger.warning('Filter lists not downloaded: %s', ', '.join(failed))
            return dict(zip(SOURCES,results))

    def _prepare(self, updates):
        try:
            parts = self._read()
            for name,data in parts.items():
                validated(name,data)
        except Exception:
            parts = bundled()
        accepted = 0
        for n in SOURCES:
            data = updates.get(n)
            if not isinstance(data,bytes):
                continue
            try:
                validated(n,data)
            except ValueError:
                continue
            if len(data) >= len(parts[n]) * .75:
                parts[n] = data
                accepted += 1
        if not accepted:
            raise ValueError('no valid downloads')
        return compile_lists(parts), parts, accepted

    def _save(self, parts):
        self.path.parent.mkdir(parents=True,exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=self.path.parent,delete=False) as tmp:
            name = tmp.name
        try:
            with zipfile.ZipFile(name,'w',zipfile.ZIP_DEFLATED) as z:
                for key,data in parts.items():
                    z.writestr(key,data)
            os.replace(name,self.path)
        finally:
            Path(name).unlink(missing_ok=True)

    async def refresh(self):
        engine, parts, accepted = await asyncio.to_thread(self._prepare, await self.download())
        await asyncio.to_thread(self._save, parts)
        self.engine = engine
        self.next_check = time.time() + DAY
        for user in self.users:
            if user.active:
                user.engine = engine
                user._queue_styles()
        self.logger.info('Updated %d of %d filter lists',accepted,len(SOURCES))
        return accepted

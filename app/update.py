"""Installs a new version of this program: downloads the package that backend/updates.py
found, checks it and lets its own instalar.sh put it in place. That runs apart from
this program, which is stopped on the way; if the new one does not start, this one returns."""
import asyncio
import hashlib
import os
import shutil
import tarfile

import aiohttp
from backend.tools import ssl_context

LIMIT = 100_000_000
UNIT = "steam-pip-update"
MARK = "updating"  # while it lasts: the version being installed


async def download(address, digest, path):
    seen, size = hashlib.sha256(), 0
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=600, sock_read=30),
                                     connector=aiohttp.TCPConnector(ssl=ssl_context())) as session:
        async with session.get(address, headers={"User-Agent": "Steam-PiP-updater"}) as response:
            if response.status != 200:
                raise ConnectionError(f"GitHub answered {response.status}")
            with open(path, "wb") as file:
                async for piece in response.content.iter_chunked(1 << 16):
                    size += len(piece)
                    if size > LIMIT:
                        raise ValueError("the download is too big")
                    seen.update(piece)
                    file.write(piece)
    if seen.hexdigest() != digest:
        raise ValueError("the download is not the published one")


def unpack(package, folder):
    with tarfile.open(package) as archive:
        archive.extractall(folder, filter="data")
    for name in ("instalar.sh", "loader.py", "version.json", "dist/shell.js"):
        if not os.path.isfile(os.path.join(folder, "steam-pip", name)):
            raise ValueError(f"the package has no {name}")


async def install(release, base):
    """``release``: as given by Updates.check(), never as sent by the interface."""
    folder = os.path.join(base, "update")
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)
    try:
        package = os.path.join(folder, "package")
        await download(release["artifact"], release["hash"], package)
        await asyncio.to_thread(unpack, package, folder)
        with open(os.path.join(base, MARK), "w", encoding="utf-8") as file:
            file.write(release["version"])
        started = await asyncio.create_subprocess_exec(
            "systemd-run", "--user", "--collect", "--quiet", f"--unit={UNIT}",
            "bash", "-c", 'bash "$1/steam-pip/instalar.sh"; result=$?; rm -rf "$1"; exit $result', "update", folder)
        if await started.wait():
            raise OSError("the installer could not be started")
    except BaseException:
        shutil.rmtree(folder, ignore_errors=True)
        ended(base)
        raise


def ended(base):
    """The version an update was going to, asked once; None if there was no update."""
    path = os.path.join(base, MARK)
    try:
        with open(path, encoding="utf-8") as file:
            version = file.read().strip()
        os.remove(path)
        return version
    except OSError:
        return None

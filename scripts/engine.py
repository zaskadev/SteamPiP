#!/usr/bin/env python3
"""Download the engine of the experimental ad blocker, which is not kept in git, before building.

python-adblock 0.6.0 (Brave's adblock-rust), unmodified, from its official Linux packages on PyPI.
"""
import hashlib
import io
import os
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PYPI = "https://files.pythonhosted.org/packages/"
WHEELS = {
    "x86_64": ("06/26/39fad77ba6fe8bd5b1c5ebe411ea84a768075f40caa5400e889678de39b3/adblock-0.6.0-cp37-abi3-manylinux_2_12_x86_64.manylinux2010_x86_64.whl",
               "d008b53101d3e10148b66039b5df9e1ff821b8e3803480148542d614b7783abf"),
    "aarch64": ("cb/3f/2eed1a5a7ef27d745b97f0f2d3c7544f4e37fdef8bc198f1b91cf3268ba9/adblock-0.6.0-cp37-abi3-manylinux_2_17_aarch64.manylinux2014_aarch64.whl",
                "93b40157aeab45364df39b55d947c542a803942650c43a3830799b1e89bd3215"),
}


def main():
    for machine, (path, digest) in WHEELS.items():
        with urllib.request.urlopen(PYPI + path, timeout=60) as answer:
            data = answer.read()
        if hashlib.sha256(data).hexdigest() != digest:
            raise SystemExit(f"{machine}: the download is not the expected file")
        folder = os.path.join(ROOT, "shared", "brave", machine)
        os.makedirs(folder, exist_ok=True)
        with zipfile.ZipFile(io.BytesIO(data)) as wheel, open(os.path.join(folder, "adblock.abi3.so"), "wb") as file:
            file.write(wheel.read("adblock/adblock.abi3.so"))
        print(machine)


if __name__ == "__main__":
    main()

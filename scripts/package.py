#!/usr/bin/env python3
"""Build the installable Decky ZIP from a fresh interface build.

Only listed files go in: no tests, caches, private notes or development tools.
Usage: python3 scripts/package.py [output.zip]
"""
import json
import os
import re
import subprocess
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOLDER = "SteamPiP"
FILES = ["plugin.json", "package.json", "main.py", "LICENSE", "NOTICE.md",
         "CHANGELOG.md", "licenses/LGPL-2.1.txt", "licenses/Apache-2.0.txt", "dist/index.js", "shared/services.json"]
# The experimental ad blocker: Brave's engine for each processor, its lists and their licences.
FILES += ["licenses/MPL-2.0.txt", "licenses/python-adblock-MIT.txt", "shared/easylist.txt",
          "shared/brave/aarch64/adblock.abi3.so", "shared/brave/x86_64/adblock.abi3.so"]
FILES += ["shared/filters/" + name for name in sorted(os.listdir(os.path.join(ROOT, "shared", "filters"))) if name.endswith((".txt", ".json"))]
PACKAGES = ["backend"]


def contents():
    yield from FILES
    for package in PACKAGES:
        for directory, folders, names in os.walk(os.path.join(ROOT, package)):
            folders[:] = sorted(folder for folder in folders if folder != "__pycache__")
            for name in sorted(names):
                if name.endswith(".py"):
                    yield os.path.relpath(os.path.join(directory, name), ROOT)


def main():
    output = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "out", FOLDER + ".zip"))
    subprocess.run(["npm", "run", "build", "--silent"], cwd=ROOT, check=True)
    with open(os.path.join(ROOT, "plugin.json"), encoding="utf-8") as file:
        json.load(file)
    os.makedirs(os.path.dirname(output), exist_ok=True)
    temporary = output + ".partial"
    with zipfile.ZipFile(temporary, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in contents():
            with open(os.path.join(ROOT, path), "rb") as file:
                data = file.read()
            if path == "dist/index.js":  # its source map stays out of the ZIP
                data = re.sub(rb"\n//# sourceMappingURL=\S+\s*$", b"\n", data)
            archive.writestr(f"{FOLDER}/{path}", data)
    os.replace(temporary, output)
    print(output)


if __name__ == "__main__":
    main()

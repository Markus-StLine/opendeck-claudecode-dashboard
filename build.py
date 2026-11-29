#!/usr/bin/env python3
"""Crea in dist/ i pacchetti della release."""
import json, shutil, zipfile
from pathlib import Path

SRC = Path(__file__).resolve().parent
NAME = "opendeck-claudecode-dashboard"
PLUGIN = "io.local.claudecode.sdPlugin"
VERSION = json.loads((SRC / PLUGIN / "manifest.json").read_text())["Version"]
DIST = SRC / "dist"

def pack(target, entries, prefix=""):
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        for entry in entries:
            path = SRC / entry
            for f in sorted(path.rglob("*")) if path.is_dir() else [path]:
                if f.is_file():
                    z.write(f, prefix + f.relative_to(SRC).as_posix())  # conserva i permessi
    print(target.relative_to(SRC))

shutil.rmtree(DIST, ignore_errors=True)
DIST.mkdir()
pack(DIST / f"{NAME}-{VERSION}.zip", [PLUGIN, "hooks", "test", "install.py", "README.md", "LICENSE", "docs"], f"{NAME}-{VERSION}/")
pack(DIST / f"{NAME}-{VERSION}.streamDeckPlugin", [PLUGIN])

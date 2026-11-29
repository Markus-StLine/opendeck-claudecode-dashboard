#!/usr/bin/env python3
"""Crea in dist/ il pacchetto della release: il plugin con l'installer degli hook in setup/."""
import json, shutil, zipfile
from pathlib import Path

SRC = Path(__file__).resolve().parent
NAME = "opendeck-claudecode-dashboard"
PLUGIN = "io.github.markus-stline.claudecode-dashboard.sdPlugin"
VERSION = json.loads((SRC / PLUGIN / "manifest.json").read_text())["Version"]
DIST = SRC / "dist"

shutil.rmtree(DIST, ignore_errors=True)
DIST.mkdir()
target = DIST / f"{NAME}-{VERSION}.streamDeckPlugin"
files = {f: f.relative_to(SRC).as_posix() for f in sorted((SRC / PLUGIN).rglob("*")) if f.is_file()}
files[SRC / "install.js"] = f"{PLUGIN}/setup/install.js"
files[SRC / "hooks" / "deck-hook.js"] = f"{PLUGIN}/setup/hooks/deck-hook.js"
files[SRC / "LICENSE"] = f"{PLUGIN}/LICENSE"
with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
    for source, name in files.items():
        z.write(source, name)  # conserva i permessi
print(target.relative_to(SRC))

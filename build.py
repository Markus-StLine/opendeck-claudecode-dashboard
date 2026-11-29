#!/usr/bin/env python3
"""Builds the release packages in dist/:
- .streamDeckPlugin: the plugin, with the hook installer in setup/ (to install from OpenDeck);
- -setup.zip: the same files plus the double-click setup for Windows and macOS."""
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
files[SRC / "setup.js"] = f"{PLUGIN}/setup/setup.js"
files[SRC / "hooks" / "deck-hook.js"] = f"{PLUGIN}/setup/hooks/deck-hook.js"
files[SRC / "LICENSE"] = f"{PLUGIN}/LICENSE"
with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
    for source, name in files.items():
        z.write(source, name)  # keeps permissions
print(target.relative_to(SRC))

bundle = DIST / f"{NAME}-{VERSION}-setup.zip"
root = f"{NAME}-{VERSION}"
with zipfile.ZipFile(bundle, "w", zipfile.ZIP_DEFLATED) as z:
    for source, name in files.items():
        z.write(source, f"{root}/{name}")
    for name in ("install.js", "setup.js", "hooks/deck-hook.js", "LICENSE"):
        z.write(SRC / name, f"{root}/{name}")
    # Launchers: line endings and executable bit are set here, whatever the checkout did.
    for name, newline, mode in (("setup-windows.cmd", b"\r\n", 0o644), ("setup-macos.command", b"\n", 0o755)):
        info = zipfile.ZipInfo.from_file(SRC / name, f"{root}/{name}")
        info.external_attr = (0o100000 | mode) << 16
        data = (SRC / name).read_bytes().replace(b"\r\n", b"\n").replace(b"\n", newline)
        z.writestr(info, data, zipfile.ZIP_DEFLATED)
print(bundle.relative_to(SRC))

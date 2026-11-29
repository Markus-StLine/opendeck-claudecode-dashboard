#!/usr/bin/env python3
"""Installa il plugin in OpenDeck e registra gli hook in Claude Code.

  ./install.py              installa
  ./install.py --statusline installa e imposta anche la statusline (se non ne hai una)
  ./install.py --uninstall  rimuove tutto
Gli hook già presenti non vengono toccati; settings.json è salvato in un backup.
"""
import json, os, shutil, sys, time
from pathlib import Path

SRC = Path(__file__).resolve().parent
NAME = "io.local.claudecode.sdPlugin"
HOME = Path.home()
CONFIG = Path(os.environ.get("XDG_CONFIG_HOME") or HOME / ".config")
PLUGIN = CONFIG / "opendeck" / "plugins" / NAME
CLAUDE = Path(os.environ.get("CLAUDE_CONFIG_DIR") or HOME / ".claude")
SETTINGS = CLAUDE / "settings.json"
HOOKDIR = CLAUDE / "claude-deck"
EVENTS = ["PostToolUse", "PostToolUseFailure", "UserPromptSubmit", "Stop", "Notification", "SessionStart", "SessionEnd"]

def ours(entry):
    return any(str(HOOKDIR) in h.get("command", "") for h in entry.get("hooks", []))

def main():
    uninstall = "--uninstall" in sys.argv
    settings = json.loads(SETTINGS.read_text()) if SETTINGS.exists() else {}
    hooks = settings.get("hooks", {})
    for event in list(hooks):
        hooks[event] = [e for e in hooks[event] if not ours(e)]
        if not hooks[event]:
            del hooks[event]
    if str(HOOKDIR) in settings.get("statusLine", {}).get("command", ""):
        del settings["statusLine"]

    if uninstall:
        shutil.rmtree(PLUGIN, ignore_errors=True)
        shutil.rmtree(HOOKDIR, ignore_errors=True)
    else:
        shutil.copytree(SRC / NAME, PLUGIN, dirs_exist_ok=True)
        shutil.copytree(SRC / "hooks", HOOKDIR, dirs_exist_ok=True)
        # Alcuni estrattori zip perdono il permesso di esecuzione.
        for f in [PLUGIN / "run.sh", PLUGIN / "plugin.js", *HOOKDIR.glob("*.sh")]:
            f.chmod(0o755)
        script = f"'{HOOKDIR / 'deck-hook.sh'}'"
        def add(event, kind, timeout):
            entry = {"hooks": [{"type": "command", "command": f"{script} {kind}", "timeout": timeout}]}
            if event in ("PermissionRequest", "PostToolUse", "PostToolUseFailure"):
                entry["matcher"] = "*"
            hooks.setdefault(event, []).append(entry)
        add("PermissionRequest", "permission", 600)
        hooks.setdefault("PreToolUse", []).append({
            "matcher": "Bash|Edit|Write|NotebookEdit|WebFetch|mcp__.*",
            "hooks": [{"type": "command", "command": f"'{HOOKDIR / 'mode.sh'}'", "timeout": 5}],
        })
        for event in EVENTS:
            add(event, "event", 5)
        if "--statusline" in sys.argv:
            if "statusLine" in settings:
                print("Hai già una statusline: non la modifico.")
            else:
                settings["statusLine"] = {"type": "command", "command": f"'{HOOKDIR / 'statusline.sh'}'"}

    if hooks:
        settings["hooks"] = hooks
    else:
        settings.pop("hooks", None)
    CLAUDE.mkdir(parents=True, exist_ok=True)
    if SETTINGS.exists():
        backup = SETTINGS.with_name(f"settings.json.bak-deck-{time.strftime('%Y%m%d-%H%M%S')}")
        shutil.copy2(SETTINGS, backup)
        print("Backup:", backup)
    SETTINGS.write_text(json.dumps(settings, indent=2, ensure_ascii=False) + "\n")
    print("Rimosso." if uninstall else f"Installato in {PLUGIN}\nRiavvia OpenDeck e apri una nuova sessione di Claude Code.")
    others = [h.get("command", "") for e in hooks.get("PermissionRequest", []) if not ours(e) for h in e.get("hooks", [])]
    if others and not uninstall:
        print("Nota: esistono altri hook PermissionRequest, lasciati invariati:", *others, sep="\n  ")

if __name__ == "__main__":
    main()

#!/bin/sh
# Statusline di Claude Code (solo CLI): inoltra i limiti al deck e li stampa.
input=$(cat)
sock="${CLAUDE_DECK_SOCKET:-${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/claude-deck.sock}"
[ -S "$sock" ] && printf '%s' "$input" | curl -s --max-time 1 --unix-socket "$sock" --data-binary @- http://deck/statusline >/dev/null 2>&1
printf '%s' "$input" | python3 -c '
import json, sys
d = json.load(sys.stdin); r = d.get("rate_limits") or {}
out = [(d.get("model") or {}).get("display_name", "Claude")]
for key, label in (("five_hour", "5h"), ("seven_day", "7d")):
    if key in r: out.append("%s %.0f%%" % (label, r[key]["used_percentage"]))
print(" | ".join(out))
'

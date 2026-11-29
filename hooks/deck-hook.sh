#!/bin/sh
# Inoltra al plugin il JSON ricevuto da Claude Code.  Uso: deck-hook.sh permission|event
# Se il plugin non è attivo esce in silenzio: Claude Code prosegue normalmente.
sock="${CLAUDE_DECK_SOCKET:-${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/claude-deck.sock}"
[ -S "$sock" ] || { cat >/dev/null; exit 0; }
max=3
[ "$1" = permission ] && max=600
curl -sf --max-time "$max" --unix-socket "$sock" -H 'Content-Type: application/json' --data-binary @- "http://deck/$1" 2>/dev/null
exit 0

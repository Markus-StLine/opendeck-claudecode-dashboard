#!/bin/sh
# Hook PreToolUse: se il deck ha attivato il manuale forzato, chiede conferma.
# Altrimenti non risponde nulla e vale il modo della sessione.
cat >/dev/null
[ -e "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-deck/manual" ] &&
  echo '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"Manuale forzato dal deck"}}'
exit 0

#!/usr/bin/env bash
# OpenDeck runs this script; Node >= 22 is required (global WebSocket).
here="$(dirname "$(readlink -f "$0")")"
for n in "$(command -v node)" /usr/bin/node /usr/local/bin/node "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.local/share/fnm/node-versions/*/installation/bin/node; do
  [ -x "$n" ] && "$n" -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)' && exec "$n" "$here/plugin.js" "$@"
done
echo "claude-code-deck: Node 22+ is required" >&2
exit 1

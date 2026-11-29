#!/bin/bash
# Double-click to install and set up the plugin on macOS.
cd "$(dirname "$0")" || exit 1
PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"
if command -v node >/dev/null; then
  node install.js --setup
else
  echo "Node.js 22 or later is required. Opening the download page..."
  echo "Install it, then run this file again."
  open https://nodejs.org/en/download
fi
echo
read -r -p "Press Return to close."

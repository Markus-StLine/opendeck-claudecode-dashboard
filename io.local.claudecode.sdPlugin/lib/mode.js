// "Manuale forzato": finché il file esiste, l'hook mode.sh fa chiedere conferma a Claude Code.
// Il deck può solo aggiungere questo vincolo; il modo della sessione si sceglie nell'app.
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const FLAG = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "claude-deck", "manual");

const forced = () => fs.existsSync(FLAG);

function toggle() {
  if (forced()) fs.rmSync(FLAG, { force: true });
  else {
    fs.mkdirSync(path.dirname(FLAG), { recursive: true });
    fs.writeFileSync(FLAG, "");
  }
}

module.exports = { forced, toggle };

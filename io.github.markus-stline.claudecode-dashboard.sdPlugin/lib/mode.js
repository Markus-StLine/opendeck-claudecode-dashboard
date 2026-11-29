// "Manuale forzato": finché il file esiste, l'hook (deck-hook.js mode) fa chiedere conferma a Claude Code.
// Il deck può solo aggiungere questo vincolo; il modo della sessione si sceglie nell'app.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { manualFlag: FLAG } = require("./paths");

const forced = () => fs.existsSync(FLAG);

function toggle() {
  if (forced()) fs.rmSync(FLAG, { force: true });
  else {
    fs.mkdirSync(path.dirname(FLAG), { recursive: true });
    fs.writeFileSync(FLAG, "");
  }
}

module.exports = { forced, toggle };

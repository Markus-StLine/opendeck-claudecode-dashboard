// "Forced manual": while the file exists, the hook (deck-hook.js mode) makes Claude Code ask for confirmation.
// The deck can only add this constraint; the session mode is chosen in the app.
// The file holds the reason shown by Claude Code, in the user's language.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { manualFlag: FLAG } = require("./paths");
const { t } = require("./i18n");

const forced = () => fs.existsSync(FLAG);
const write = () => fs.writeFileSync(FLAG, t("mode.reason"));

// Rewrites the reason after a language change.
function refresh() {
  try { if (forced()) write(); } catch (e) { console.error("mode:", e.message); }
}

function toggle() {
  if (forced()) fs.rmSync(FLAG, { force: true });
  else {
    fs.mkdirSync(path.dirname(FLAG), { recursive: true });
    write();
  }
}

module.exports = { forced, toggle, refresh };

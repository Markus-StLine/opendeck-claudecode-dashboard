// Percorsi e autenticazione condivisi tra plugin, hook e installer (Linux, macOS, Windows).
"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
const deckDir = path.join(claudeDir, "claude-deck");
const tokenFile = path.join(deckDir, "token");
const manualFlag = path.join(deckDir, "manual");

function socketPath() {
  if (process.env.CLAUDE_DECK_SOCKET) return process.env.CLAUDE_DECK_SOCKET;
  if (process.platform === "win32") return `\\\\.\\pipe\\claude-deck-${crypto.createHash("sha256").update(claudeDir.toLowerCase()).digest("hex").slice(0, 16)}`;
  if (process.platform === "linux") return path.join(process.env.XDG_RUNTIME_DIR || `/run/user/${process.getuid()}`, "claude-deck.sock");
  return path.join(deckDir, "deck.sock");
}

// Segreto nella cartella dell'utente: il plugin firma le risposte, così un altro
// processo che occupasse il canale non può approvare richieste.
function token(create) {
  try { return fs.readFileSync(tokenFile, "utf8").trim() || null; } catch {}
  if (!create) return null;
  fs.mkdirSync(deckDir, { recursive: true, mode: 0o700 });
  try { fs.writeFileSync(tokenFile, crypto.randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" }); } catch {}
  return token(false);
}

const sign = (secret, nonce, body) => crypto.createHmac("sha256", secret).update(`${nonce}\n${body}`).digest("hex");

module.exports = { claudeDir, deckDir, manualFlag, socketPath, token, sign };

// Claude Code default model: "model" field of settings.json.
// Applies to new terminal sessions; the desktop app has its own selector.
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const FILE = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "settings.json");
const MODELS = ["default", "opus", "sonnet", "haiku", "fable"];

// Throws if the file exists but cannot be read: better not to overwrite it.
function read() {
  let raw;
  try { raw = fs.readFileSync(FILE, "utf8"); } catch (e) { if (e.code === "ENOENT") return {}; throw e; }
  return JSON.parse(raw);
}

function current() {
  try { return read().model || "default"; } catch { return null; }
}

// Switches to the next model. "list" (key setting) narrows or extends the choice.
function next(list) {
  const models = Array.isArray(list) && list.length ? list : MODELS;
  const settings = read();
  const value = models[(models.indexOf(settings.model || "default") + 1) % models.length];
  if (value === "default") delete settings.model;
  else settings.model = value;
  const target = fs.existsSync(FILE) ? fs.realpathSync(FILE) : FILE;
  const mode = fs.existsSync(target) ? fs.statSync(target).mode & 0o777 : 0o600;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target + ".deck-tmp", JSON.stringify(settings, null, 2) + "\n", { mode });
  fs.renameSync(target + ".deck-tmp", target);
}

module.exports = { current, next };

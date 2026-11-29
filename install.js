#!/usr/bin/env node
// Installs the plugin in OpenDeck and registers the hooks in Claude Code (Linux, macOS, Windows).
//
// Run it from the repository (install.js) or from the installed plugin (setup/install.js).
//
//   node install.js                     install
//   node install.js --setup             install, then guide through login and OpenDeck reload
//   node install.js --statusline        also set the statusline (if you don't have one)
//   node install.js --uninstall         remove everything
//   node install.js --plugins-dir DIR   OpenDeck plugins folder, if not the default one
// Existing hooks are left untouched; settings.json is backed up.
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const NAME = "io.github.markus-stline.claudecode-dashboard.sdPlugin";
const LEGACY = "io.local.claudecode.sdPlugin"; // identifier used up to 0.1.0
const bundled = path.basename(path.dirname(__dirname)) === NAME; // run from <plugin>/setup
const source = bundled ? path.dirname(__dirname) : path.join(__dirname, NAME);
const { claudeDir, deckDir, token, socketPath } = require(path.join(source, "lib", "paths"));
const SETTINGS = path.join(claudeDir, "settings.json");
const EVENTS = ["PostToolUse", "PostToolUseFailure", "UserPromptSubmit", "Stop", "Notification", "SessionStart", "SessionEnd"];
const argv = process.argv.slice(2);

function pluginsDir() {
  const i = argv.indexOf("--plugins-dir");
  if (i >= 0) {
    if (!argv[i + 1]) throw new Error("--plugins-dir requires a folder");
    return path.resolve(argv[i + 1]);
  }
  const home = os.homedir();
  const base = process.platform === "win32" ? process.env.APPDATA || path.join(home, "AppData", "Roaming")
    : process.platform === "darwin" ? path.join(home, "Library", "Application Support")
    : process.env.XDG_CONFIG_HOME || path.join(home, ".config");
  return path.join(base, "opendeck", "plugins");
}

const ours = (entry) => (entry.hooks || []).some((h) => [h.command, ...(h.args || [])].some((s) => String(s).includes(deckDir)));

function main() {
  if (+process.versions.node.split(".")[0] < 22) throw new Error("Node 22 or later is required");
  const uninstall = argv.includes("--uninstall");
  const dir = bundled && !argv.includes("--plugins-dir") ? path.dirname(source) : pluginsDir();
  const plugin = path.join(dir, NAME);
  const exists = fs.existsSync(SETTINGS);
  const settings = exists ? JSON.parse(fs.readFileSync(SETTINGS, "utf8").replace(/^\uFEFF/, "")) : {};
  const hooks = settings.hooks || {};
  for (const event of Object.keys(hooks)) {
    hooks[event] = hooks[event].filter((e) => !ours(e));
    if (!hooks[event].length) delete hooks[event];
  }
  if (settings.statusLine?.command?.includes("claude-deck")) delete settings.statusLine;

  fs.rmSync(path.join(dir, LEGACY), { recursive: true, force: true });

  if (uninstall) {
    fs.rmSync(plugin, { recursive: true, force: true });
    fs.rmSync(deckDir, { recursive: true, force: true });
  } else {
    if (path.resolve(source) !== path.resolve(plugin)) fs.cpSync(source, plugin, { recursive: true, force: true });
    fs.mkdirSync(deckDir, { recursive: true, mode: 0o700 });
    for (const old of ["deck-hook.sh", "mode.sh", "statusline.sh"]) fs.rmSync(path.join(deckDir, old), { force: true });
    const script = path.join(deckDir, "deck-hook.js");
    fs.copyFileSync(path.join(__dirname, "hooks", "deck-hook.js"), script);
    fs.copyFileSync(path.join(source, "lib", "paths.js"), path.join(deckDir, "paths.js"));
    token(true);
    // Some zip extractors drop the executable bit.
    if (process.platform !== "win32") for (const f of ["run.sh", "plugin.js"]) fs.chmodSync(path.join(plugin, f), 0o755);

    // "exec" form (command + args): no shell, same on every system.
    const add = (event, kind, timeout, matcher) => (hooks[event] ||= []).push({ ...(matcher && { matcher }), hooks: [{ type: "command", command: process.execPath, args: [script, kind], timeout }] });
    add("PermissionRequest", "permission", 600, "*");
    add("PreToolUse", "mode", 5, "Bash|PowerShell|Edit|Write|NotebookEdit|WebFetch|mcp__.*");
    for (const event of EVENTS) add(event, "event", 5, event.startsWith("PostToolUse") && "*");
    if (argv.includes("--statusline")) {
      if (settings.statusLine) console.log("You already have a statusline: leaving it unchanged.");
      else settings.statusLine = { type: "command", command: `node "${script.replace(/\\/g, "/")}" statusline` };
    }
  }

  if (Object.keys(hooks).length) settings.hooks = hooks;
  else delete settings.hooks;
  fs.mkdirSync(claudeDir, { recursive: true });
  let target = SETTINGS, mode = 0o600;
  if (exists) {
    target = fs.realpathSync(SETTINGS);
    mode = fs.statSync(target).mode & 0o777;
    const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 17);
    fs.copyFileSync(SETTINGS, `${SETTINGS}.bak-deck-${stamp}`);
    console.log("Backup:", `${SETTINGS}.bak-deck-${stamp}`);
  }
  fs.writeFileSync(`${target}.deck-tmp`, JSON.stringify(settings, null, 2) + "\n", { mode });
  fs.renameSync(`${target}.deck-tmp`, target);
  console.log(uninstall ? "Removed." : `Installed in ${plugin}`);
  const others = (hooks.PermissionRequest || []).filter((e) => !ours(e)).flatMap((e) => e.hooks || []);
  if (others.length && !uninstall) console.log("Note: other PermissionRequest hooks exist and were left unchanged.");
  if (uninstall) return;
  if (!argv.includes("--setup")) return console.log("Restart OpenDeck and open a new Claude Code session.");
  return require("./setup").run({ name: NAME, claudeDir, socket: socketPath() });
}

new Promise((resolve) => resolve(main())).catch((e) => {
  console.error("Installation failed:", e.message);
  process.exitCode = 1;
});

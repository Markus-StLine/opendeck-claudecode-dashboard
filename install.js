#!/usr/bin/env node
// Installa il plugin in OpenDeck e registra gli hook in Claude Code (Linux, macOS, Windows).
//
// Si usa dalla cartella del repository (install.js) o dal plugin installato (setup/install.js).
//
//   node install.js                     installa
//   node install.js --statusline        imposta anche la statusline (se non ne hai una)
//   node install.js --uninstall         rimuove tutto
//   node install.js --plugins-dir DIR   cartella dei plugin di OpenDeck diversa da quella predefinita
// Gli hook già presenti non vengono toccati; settings.json è salvato in un backup.
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const NAME = "io.github.markus-stline.claudecode-dashboard.sdPlugin";
const LEGACY = "io.local.claudecode.sdPlugin"; // identificativo usato fino alla 0.1
const bundled = path.basename(path.dirname(__dirname)) === NAME; // eseguito da <plugin>/setup
const source = bundled ? path.dirname(__dirname) : path.join(__dirname, NAME);
const { claudeDir, deckDir, token } = require(path.join(source, "lib", "paths"));
const SETTINGS = path.join(claudeDir, "settings.json");
const EVENTS = ["PostToolUse", "PostToolUseFailure", "UserPromptSubmit", "Stop", "Notification", "SessionStart", "SessionEnd"];
const argv = process.argv.slice(2);

function pluginsDir() {
  const i = argv.indexOf("--plugins-dir");
  if (i >= 0) {
    if (!argv[i + 1]) throw new Error("--plugins-dir richiede una cartella");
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
  if (+process.versions.node.split(".")[0] < 22) throw new Error("serve Node 22 o successivo");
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
    // Alcuni estrattori zip perdono il permesso di esecuzione.
    if (process.platform !== "win32") for (const f of ["run.sh", "plugin.js"]) fs.chmodSync(path.join(plugin, f), 0o755);

    // Forma "exec" (command + args): nessuna shell, uguale su tutti i sistemi.
    const add = (event, kind, timeout, matcher) => (hooks[event] ||= []).push({ ...(matcher && { matcher }), hooks: [{ type: "command", command: process.execPath, args: [script, kind], timeout }] });
    add("PermissionRequest", "permission", 600, "*");
    add("PreToolUse", "mode", 5, "Bash|PowerShell|Edit|Write|NotebookEdit|WebFetch|mcp__.*");
    for (const event of EVENTS) add(event, "event", 5, event.startsWith("PostToolUse") && "*");
    if (argv.includes("--statusline")) {
      if (settings.statusLine) console.log("Hai già una statusline: non la modifico.");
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
  console.log(uninstall ? "Rimosso." : `Installato in ${plugin}\nRiavvia OpenDeck e apri una nuova sessione di Claude Code.`);
  const others = (hooks.PermissionRequest || []).filter((e) => !ours(e)).flatMap((e) => e.hooks || []);
  if (others.length && !uninstall) console.log("Nota: esistono altri hook PermissionRequest, lasciati invariati.");
}

try { main(); } catch (e) {
  console.error("Installazione non riuscita:", e.message);
  process.exitCode = 1;
}

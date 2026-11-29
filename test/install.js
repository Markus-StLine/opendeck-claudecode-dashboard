// Prova l'installer in una home temporanea ed esegue l'hook registrato.  node test/install.js
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "deck home "));
const claude = path.join(home, ".claude"), plugins = path.join(home, "plugins"), settings = path.join(claude, "settings.json");
const env = { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: claude, CLAUDE_DECK_SOCKET: path.join(home, "assente.sock") };
const run = (...args) => spawnSync(process.execPath, [path.join(root, "install.js"), "--plugins-dir", plugins, ...args], { env, encoding: "utf8" });
const load = () => JSON.parse(fs.readFileSync(settings, "utf8"));

try {
  const other = { hooks: [{ type: "command", command: "echo altro" }] };
  const legacy = { hooks: [{ type: "command", command: `'${path.join(claude, "claude-deck", "deck-hook.sh")}' event` }] };
  fs.mkdirSync(claude);
  fs.writeFileSync(settings, JSON.stringify({ model: "x", hooks: { PermissionRequest: [other], Stop: [legacy] } }));
  for (let i = 0; i < 2; i++) assert.equal(run("--statusline").status, 0);
  const s = load();
  assert.equal(s.model, "x");
  assert.deepEqual(s.hooks.PermissionRequest[0], other);
  assert.equal(s.hooks.PermissionRequest.length, 2);
  assert.equal(s.hooks.Stop.length, 1, "il vecchio hook in shell è sostituito");
  assert.ok(fs.existsSync(path.join(plugins, "io.github.markus-stline.claudecode-dashboard.sdPlugin", "manifest.json")));
  assert.ok(fs.existsSync(path.join(claude, "claude-deck", "token")));
  const h = s.hooks.PermissionRequest[1].hooks[0];
  const out = spawnSync(h.command, h.args, { env, input: "{}", encoding: "utf8" });
  assert.deepEqual([out.status, out.stdout, out.stderr], [0, "", ""]);
  const line = spawnSync(s.statusLine.command, { env, shell: true, input: '{"rate_limits":{"five_hour":{"used_percentage":12}}}', encoding: "utf8" });
  assert.equal(line.stdout, "Claude | 5h 12%");
  assert.equal(run("--uninstall").status, 0);
  assert.deepEqual(load(), { model: "x", hooks: { PermissionRequest: [other] } });
  // Come dopo l'installazione da OpenDeck: l'installer è dentro il plugin.
  const installed = path.join(plugins, "io.github.markus-stline.claudecode-dashboard.sdPlugin");
  fs.cpSync(path.join(root, "io.github.markus-stline.claudecode-dashboard.sdPlugin"), installed, { recursive: true });
  fs.cpSync(path.join(root, "hooks"), path.join(installed, "setup", "hooks"), { recursive: true });
  fs.copyFileSync(path.join(root, "install.js"), path.join(installed, "setup", "install.js"));
  fs.mkdirSync(path.join(plugins, "io.local.claudecode.sdPlugin"));
  const own = spawnSync(process.execPath, [path.join(installed, "setup", "install.js")], { env, encoding: "utf8" });
  assert.equal(own.status, 0, own.stderr);
  assert.equal(load().hooks.PermissionRequest.length, 2);
  assert.ok(!fs.existsSync(path.join(plugins, "io.local.claudecode.sdPlugin")), "rimossa la vecchia versione");
  assert.equal(spawnSync(process.execPath, [path.join(installed, "setup", "install.js"), "--uninstall"], { env }).status, 0);
  assert.deepEqual(load(), { model: "x", hooks: { PermissionRequest: [other] } });
  fs.writeFileSync(settings, "{rotto");
  assert.equal(run().status, 1);
  assert.equal(fs.readFileSync(settings, "utf8"), "{rotto");
  console.log("OK: installer verificato");
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}

// Tries the installer in a temporary home and runs the registered hook.  node test/install.js
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const windows = process.platform === "win32";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "deck home "));
const claude = path.join(home, ".claude"), plugins = path.join(home, "plugins"), settings = path.join(claude, "settings.json");
const env = { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: claude, CLAUDE_DECK_SOCKET: path.join(home, "missing.sock") };
const run = (...args) => spawnSync(process.execPath, [path.join(root, "install.js"), "--plugins-dir", plugins, ...args], { env, encoding: "utf8" });
const load = () => JSON.parse(fs.readFileSync(settings, "utf8"));

try {
  const other = { hooks: [{ type: "command", command: "echo other" }] };
  const legacy = { hooks: [{ type: "command", command: `'${path.join(claude, "claude-deck", "deck-hook.sh")}' event` }] };
  fs.mkdirSync(claude);
  fs.writeFileSync(settings, JSON.stringify({ model: "x", hooks: { PermissionRequest: [other], Stop: [legacy] } }));
  for (let i = 0; i < 2; i++) assert.equal(run("--statusline").status, 0);
  const s = load();
  assert.equal(s.model, "x");
  assert.deepEqual(s.hooks.PermissionRequest[0], other);
  assert.equal(s.hooks.PermissionRequest.length, 2);
  assert.equal(s.hooks.Stop.length, 1, "the old shell hook is replaced");
  assert.ok(fs.existsSync(path.join(plugins, "io.github.markus-stline.claudecode-dashboard.sdPlugin", "manifest.json")));
  assert.ok(fs.existsSync(path.join(claude, "claude-deck", "token")));
  const h = s.hooks.PermissionRequest[1].hooks[0];
  const out = spawnSync(h.command, h.args, { env, input: "{}", encoding: "utf8" });
  assert.deepEqual([out.status, out.stdout, out.stderr], [0, "", ""]);
  const line = spawnSync(s.statusLine.command, { env, shell: true, input: '{"rate_limits":{"five_hour":{"used_percentage":12}}}', encoding: "utf8" });
  assert.equal(line.stdout, "Claude | 5h 12%");
  assert.equal(run("--uninstall").status, 0);
  assert.deepEqual(load(), { model: "x", hooks: { PermissionRequest: [other] } });
  // As after installing from OpenDeck: the installer is inside the plugin.
  const installed = path.join(plugins, "io.github.markus-stline.claudecode-dashboard.sdPlugin");
  fs.cpSync(path.join(root, "io.github.markus-stline.claudecode-dashboard.sdPlugin"), installed, { recursive: true });
  fs.cpSync(path.join(root, "hooks"), path.join(installed, "setup", "hooks"), { recursive: true });
  fs.copyFileSync(path.join(root, "install.js"), path.join(installed, "setup", "install.js"));
  fs.copyFileSync(path.join(root, "setup.js"), path.join(installed, "setup", "setup.js"));
  fs.mkdirSync(path.join(plugins, "io.local.claudecode.sdPlugin"));
  const own = spawnSync(process.execPath, [path.join(installed, "setup", "install.js")], { env, encoding: "utf8" });
  assert.equal(own.status, 0, own.stderr);
  assert.equal(load().hooks.PermissionRequest.length, 2);
  assert.ok(!fs.existsSync(path.join(plugins, "io.local.claudecode.sdPlugin")), "old version removed");
  assert.equal(spawnSync(process.execPath, [path.join(installed, "setup", "install.js"), "--uninstall"], { env }).status, 0);
  assert.deepEqual(load(), { model: "x", hooks: { PermissionRequest: [other] } });
  // Guided setup, with stand-ins for Claude Code and OpenDeck (nothing is downloaded).
  const calls = path.join(home, "calls.log"), state = path.join(home, "logged-in");
  const fake = (name, body) => {
    const script = path.join(home, `${name}.js`);
    fs.writeFileSync(script, `const fs=require("fs"),a=process.argv.slice(2);fs.appendFileSync(${JSON.stringify(calls)},"${name} "+a.join(" ")+"\\n");${body}`);
    const file = path.join(home, windows ? `fake ${name}.cmd` : `fake ${name}`);
    fs.writeFileSync(file, windows ? `@"${process.execPath}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 });
    return file;
  };
  const cli = fake("claude", `if(a[1]==="login"){fs.writeFileSync(${JSON.stringify(state)},"");fs.writeFileSync(${JSON.stringify(path.join(claude, ".credentials.json"))},"{}")}else console.log(JSON.stringify({loggedIn:fs.existsSync(${JSON.stringify(state)}),email:"someone@example.test"}))`);
  const deck = fake("opendeck", "");
  const wizard = (input, extra) => {
    fs.rmSync(calls, { force: true });
    const r = spawnSync(process.execPath, [path.join(root, "install.js"), "--setup", "--plugins-dir", plugins], { env: { ...env, ...extra }, input, encoding: "utf8", timeout: 60_000 });
    assert.equal(r.status, 0, r.stderr);
    return { out: r.stdout, calls: fs.existsSync(calls) ? fs.readFileSync(calls, "utf8") : "" };
  };
  // Nothing found and nobody answering: nothing is run, the steps are listed.
  let w = wizard("", { CLAUDE_DECK_CLI: "", CLAUDE_DECK_OPENDECK: "" });
  assert.match(w.out, /Download and run it now\? \[y\/N\] \(no input: no\)/);
  assert.match(w.out, /Install the Claude Code command line/);
  assert.match(w.out, /Start OpenDeck/);
  // Refusing: no login and no reload.
  w = wizard("n\nn\n", { CLAUDE_DECK_CLI: cli, CLAUDE_DECK_OPENDECK: deck });
  assert.equal(w.calls, "claude auth status\n");
  assert.match(w.out, /auth login/);
  // Accepting the defaults: login, then plugin reload.
  w = wizard("\n\n", { CLAUDE_DECK_CLI: cli, CLAUDE_DECK_OPENDECK: deck });
  assert.equal(w.calls, "claude auth status\nclaude auth login\nclaude auth status\nopendeck --reload-plugin io.github.markus-stline.claudecode-dashboard.sdPlugin\n");
  assert.match(w.out, /\[ok\] Claude Code login/);
  assert.doesNotMatch(w.out, /someone@example/);
  assert.equal(run("--uninstall").status, 0);
  fs.writeFileSync(settings, "{broken");
  assert.equal(run().status, 1);
  assert.equal(fs.readFileSync(settings, "utf8"), "{broken");
  console.log("OK: installer verified");
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}

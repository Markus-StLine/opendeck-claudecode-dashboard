// End-to-end test: fake OpenDeck (WebSocket) + real plugin + real hooks.  node test/e2e.js [preview-folder]
"use strict";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const root = path.join(__dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "deck-"));
const windows = process.platform === "win32";
const channel = (name) => (windows ? `\\\\.\\pipe\\${path.basename(tmp)}-${name}` : path.join(tmp, `${name}.sock`));
const env = { ...process.env, CLAUDE_DECK_SOCKET: channel("s"), CLAUDE_CONFIG_DIR: tmp, CLAUDE_DECK_DEBUG: "1", LC_ALL: "en_US.UTF-8" };
// A long press on the Model key runs this script instead of typing into a real application.
const menuLog = path.join(tmp, "menu.log"), menuExit = path.join(tmp, "menu.exit"), menuRunner = path.join(tmp, "menu.js");
fs.writeFileSync(menuRunner, `const fs=require("fs");fs.appendFileSync(${JSON.stringify(menuLog)},"x");process.exit(fs.existsSync(${JSON.stringify(menuExit)})?+fs.readFileSync(${JSON.stringify(menuExit)}):0)`);
Object.assign(env, { CLAUDE_DECK_PLATFORM: "darwin", CLAUDE_DECK_MENU_RUNNER: menuRunner });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const images = {}, events = [];
let socket, child;

function frame(obj) {
  const b = Buffer.from(JSON.stringify(obj));
  const h = b.length < 126 ? Buffer.from([0x81, b.length]) : Buffer.from([0x81, 126, b.length >> 8, b.length & 255]);
  socket.write(Buffer.concat([h, b]));
}
let buf = Buffer.alloc(0);
function read(d) {
  buf = Buffer.concat([buf, d]);
  for (;;) {
    if (buf.length < 2) return;
    let len = buf[1] & 127, off = 2;
    if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
    if (buf.length < off + 4 + len) return;
    const mask = buf.subarray(off, off + 4);
    const data = Buffer.from(buf.subarray(off + 4, off + 4 + len)).map((x, i) => x ^ mask[i % 4]);
    const op = buf[0] & 15;
    buf = buf.subarray(off + 4 + len);
    if (op !== 1) continue;
    const m = JSON.parse(Buffer.from(data));
    events.push(m);
    if (m.event === "setImage") images[m.context] = Buffer.from(m.payload.image.split(",")[1], "base64").toString();
  }
}

// Waits for the key to show the expected content (slow runners redraw late).
async function shows(key, pattern) {
  for (let i = 0; i < 100 && !pattern.test(images[key]); i++) await sleep(50);
  assert.match(images[key], pattern);
}

async function press(context, ms = 50) {
  frame({ event: "keyDown", context }); await sleep(ms); frame({ event: "keyUp", context }); await sleep(120);
}
function hook(kind, json, extra = {}) {
  const p = spawn(process.execPath, [path.join(root, "hooks", "deck-hook.js"), kind], { env: { ...env, ...extra } });
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  p.stderr.pipe(process.stderr, { end: false });
  p.stdin.end(JSON.stringify(json));
  const done = new Promise((r) => p.on("close", (code) => r({ code, out })));
  done.kill = () => p.kill();
  return done;
}
const perm = (command, extra = {}) => ({ hook_event_name: "PermissionRequest", session_id: "s1", cwd: "/x/project", tool_name: "Bash", tool_input: { command }, ...extra });
const decision = async (p) => JSON.parse((await p).out).hookSpecificOutput.decision;

async function main() {
  // Every language has the same keys and placeholders, and a menu entry.
  const dashboard = path.join(root, "io.github.markus-stline.claudecode-dashboard.sdPlugin");
  const { LOCALES } = require(path.join(dashboard, "lib", "i18n"));
  const shape = (l) => Object.entries(l).map(([k, v]) => `${k} ${v.match(/\{\w+\}/g) || ""}`).sort();
  const menu = fs.readFileSync(path.join(dashboard, "pi", "settings.html"), "utf8");
  for (const [code, strings] of Object.entries(LOCALES)) {
    assert.deepEqual(shape(strings), shape(LOCALES.en), code);
    assert.ok(menu.includes(`<option value="${code}">`), code);
  }

  // Without the plugin the hook does nothing.
  assert.deepEqual(await hook("permission", perm("ls")), { code: 0, out: "" });

  const server = http.createServer();
  server.on("upgrade", (req, s) => {
    const accept = crypto.createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket = s; s.on("data", read); s.on("error", () => {}); // on Windows the close shows up as a reset
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const plugin = path.join(root, "io.github.markus-stline.claudecode-dashboard.sdPlugin");
  const [command, first] = process.platform === "linux" ? [path.join(plugin, "run.sh"), []] : [process.execPath, [path.join(plugin, "plugin.js")]];
  child = spawn(command, [...first, "-port", server.address().port, "-pluginUUID", "u", "-registerEvent", "registerPlugin", "-info", "{}"], { env, stdio: "inherit" });
  // Slow runners take seconds to start Node: wait for the registration, then for the channel.
  for (let i = 0; i < 300 && !events.length; i++) await sleep(50);
  assert.equal(events[0]?.event, "registerPlugin");
  await sleep(700);
  if (!windows) assert.equal(fs.statSync(env.CLAUDE_DECK_SOCKET).mode & 0o077, 0, "private socket");

  // A process squatting on the channel without the secret is ignored.
  const impostor = http.createServer((req, res) => { res.setHeader("x-deck-auth", "0".repeat(64)); res.end('{"hookSpecificOutput":{"decision":{"behavior":"allow"}}}'); });
  await new Promise((r) => impostor.listen(channel("fake"), r));
  assert.equal((await hook("permission", perm("ls"), { CLAUDE_DECK_SOCKET: channel("fake") })).out, "");
  impostor.close();

  // Without keys on the deck the request is not held.
  assert.equal((await hook("permission", perm("ls"))).out, "");

  const layout = ["limits", "request", "allow", "deny", "always", "sessions", "option", "option", "option"];
  layout.forEach((kind, i) => frame({ event: "willAppear", context: i < 6 ? kind : `opt${i - 5}`, action: `io.github.markus-stline.claudecode-dashboard.${kind}`, device: "d", payload: { settings: {}, coordinates: { row: Math.floor(i / 3), column: i % 3 } } }));
  await sleep(400);
  await shows("limits", /LOGIN/);

  const reset = Math.floor(Date.now() / 1000) + 3600;
  await hook("statusline", { model: { display_name: "M" }, rate_limits: { five_hour: { used_percentage: 42, resets_at: reset }, seven_day: { used_percentage: 93, resets_at: reset } } });
  await sleep(400);
  await shows("limits", />42<tspan/);
  const shots = { limits: images.limits };
  await press("limits");
  await shows("limits", />93<tspan/);

  // Allow, with protection against immediate presses.
  let p = hook("permission", perm("npm test"));
  await sleep(250);
  await press("allow");
  await shows("request", /npm test/);
  await sleep(700);
  shots.request = images.request; shots.allow = images.allow;
  await press("allow");
  assert.deepEqual(await decision(p), { behavior: "allow" });

  p = hook("permission", perm("ls"));
  await sleep(1100); await press("deny");
  assert.equal((await decision(p)).behavior, "deny");

  // Dangerous command: flagged, but a short press is enough.
  p = hook("permission", perm("Remove-Item -Recurse -Force C:/x", { tool_name: "PowerShell" }));
  await sleep(1100);
  await shows("allow", /DANGEROUS/);
  await press("deny");
  await p;

  p = hook("permission", perm("sudo rm -rf /tmp/x <&>"));
  await sleep(1100); await shows("allow", /DANGEROUS/);
  shots.danger = images.request;
  await press("allow");
    assert.equal((await decision(p)).behavior, "allow");

  const rule = { type: "addRules", rules: [{ toolName: "Bash", ruleContent: "npm test" }], behavior: "allow", destination: "localSettings" };
  p = hook("permission", perm("npm test", { permission_suggestions: [rule] }));
  await sleep(1100); await press("always");
  assert.deepEqual((await decision(p)).updatedPermissions, [rule]);

  // Resolved on screen: PostToolUse removes it from the deck.
  p = hook("permission", perm("pwd"));
  await sleep(300);
  await hook("event", { ...perm("pwd"), hook_event_name: "PostToolUse" });
  assert.equal((await p).out, "");

  // Hook killed by Claude Code: the request disappears.
  p = hook("permission", perm("echo interrupted"));
  await sleep(300); p.kill(); await sleep(400);
  await shows("request", /no request/);

  // Questions: single choice, then multiple choice.
  const questions = [
    { question: "Which database?", header: "Database", multiSelect: false, options: [{ label: "SQLite" }, { label: "PostgreSQL" }] },
    { question: "Which tests?", header: "Test", multiSelect: true, options: [{ label: "Unit" }, { label: "E2E" }, { label: "Lint" }] },
  ];
  p = hook("permission", { ...perm(""), tool_name: "AskUserQuestion", tool_input: { questions } });
  await sleep(1100);
  shots.question = images.request; shots.option = images.opt2;
  await press("opt2");
  await sleep(1100);
  await press("opt3"); await press("opt1");
  shots.selected = images.opt1;
  await press("allow");
  const d = await decision(p);
  assert.deepEqual(d.updatedInput, { questions, answers: { "Which database?": "PostgreSQL", "Which tests?": "Unit, Lint" } });

  await hook("event", { hook_event_name: "Stop", session_id: "s1", cwd: "/x/project" });
  await sleep(400);
  await shows("sessions", /1 done/);
  shots.sessions = images.sessions;

  // Mode: the key toggles the forced manual mode read by the hook.
  frame({ event: "willAppear", context: "mode", action: "io.github.markus-stline.claudecode-dashboard.mode", device: "d", payload: { settings: {}, coordinates: { row: 3, column: 0 } } });
  await hook("event", { hook_event_name: "UserPromptSubmit", session_id: "s1", cwd: "/x/project", permission_mode: "auto" });
  await sleep(400);
  await shows("mode", />FROM APP<.*>now: auto</);
  assert.equal((await hook("mode", {})).out, "");
  await press("mode");
  await shows("mode", /forced by deck/);
  shots.mode = images.mode;
  assert.equal(JSON.parse((await hook("mode", {})).out).hookSpecificOutput.permissionDecision, "ask");
  const reason = async () => JSON.parse((await hook("mode", {})).out).hookSpecificOutput.permissionDecisionReason;
  assert.equal(await reason(), "Manual mode forced from the deck");

  // Language: chosen by the user, it applies to keys and to the messages sent to Claude Code.
  frame({ event: "didReceiveGlobalSettings", payload: { settings: { language: "it" } } });
  await shows("mode", /forzato dal deck/);
  await shows("request", /nessuna richiesta/);
  await shows("sessions", />SESSIONI</);
  assert.equal(await reason(), "Manuale forzato dal deck");
  p = hook("permission", perm("ls"));
  await sleep(1100); await shows("deny", />NEGA</); await press("deny");
  assert.equal((await decision(p)).message, "Negato dall'utente tramite Stream Deck.");
  // Back to automatic: the system language of this test is English.
  frame({ event: "didReceiveGlobalSettings", payload: { settings: { language: "auto" } } });
  await shows("request", /no request/);
  assert.equal(await reason(), "Manual mode forced from the deck");
  await press("mode");
  assert.equal((await hook("mode", {})).out, "");

  // Model: only the "model" field changes, the rest is untouched.
  const file = path.join(tmp, "settings.json"), saved = () => JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify({ hooks: { Stop: [] } }));
  frame({ event: "willAppear", context: "model", action: "io.github.markus-stline.claudecode-dashboard.model", device: "d", payload: { settings: {}, coordinates: { row: 3, column: 1 } } });
  // Presses the key and waits for the file to change: slow runners write late.
  const pressUntil = async (model) => {
    await press("model");
    for (let i = 0; i < 100 && saved().model !== model; i++) await sleep(50);
    assert.deepEqual(saved(), { hooks: { Stop: [] }, ...(model && { model }) });
  };
  await pressUntil("opus");
  await shows("model", />OPUS</);
  shots.model = images.model;
  for (const next of ["sonnet", "haiku", "fable", undefined]) await pressUntil(next);
  fs.writeFileSync(file, "{broken");
  await press("model");
  const refused = () => events.some((e) => e.event === "showAlert" && e.context === "model");
  for (let i = 0; i < 100 && !refused(); i++) await sleep(50);
  assert.ok(refused());
  assert.equal(fs.readFileSync(file, "utf8"), "{broken");

  // Long press (macOS, Windows): opens the app menu and leaves the settings alone.
  const opened = () => (fs.existsSync(menuLog) ? fs.readFileSync(menuLog, "utf8") : "");
  fs.writeFileSync(file, "{}");
  await shows("model", />CLI · hold: app</);
  assert.equal(opened(), "", "short presses send nothing to the app");
  await press("model", 900);
  for (let i = 0; i < 100 && opened() !== "x"; i++) await sleep(50);
  assert.equal(opened(), "x");
  assert.equal(fs.readFileSync(file, "utf8"), "{}");
  fs.writeFileSync(menuExit, "2");
  const alerts = () => events.filter((e) => e.event === "showAlert" && e.context === "model").length;
  const before = alerts();
  await press("model", 900);
  await shows("model", />open Claude</);
  assert.equal(alerts(), before + 1);
  await sleep(3200);
  await shows("model", />CLI · hold: app</);

  // The real system script, on a runner without the Claude app: nothing must be typed.
  if (process.platform !== "linux") {
    process.env.CLAUDE_DECK_PLATFORM = process.platform;
    const result = await require(path.join(dashboard, "lib", "model")).open();
    assert.ok((windows ? ["closed"] : ["closed", "denied", "failed"]).includes(result), result);
  }

  if (process.argv[2]) for (const [n, svg] of Object.entries(shots)) fs.writeFileSync(path.join(process.argv[2], `${n}.svg`), svg);
  console.log("OK: all tests passed");
  server.close(); socket.destroy();
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => {
  child?.kill();
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); } catch {}
  process.exit(); // a failed test must not leave the process hanging
});

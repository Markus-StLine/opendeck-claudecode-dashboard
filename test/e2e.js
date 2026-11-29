// Test end-to-end: finto OpenDeck (WebSocket) + plugin reale + hook reali.  node test/e2e.js [cartella-anteprime]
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
const env = { ...process.env, CLAUDE_DECK_SOCKET: channel("s"), CLAUDE_CONFIG_DIR: tmp, CLAUDE_DECK_DEBUG: "1" };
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

// Attende che il tasto mostri il contenuto atteso (i runner lenti ridisegnano in ritardo).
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
const perm = (command, extra = {}) => ({ hook_event_name: "PermissionRequest", session_id: "s1", cwd: "/x/progetto", tool_name: "Bash", tool_input: { command }, ...extra });
const decision = async (p) => JSON.parse((await p).out).hookSpecificOutput.decision;

async function main() {
  // Senza plugin l'hook non fa nulla.
  assert.deepEqual(await hook("permission", perm("ls")), { code: 0, out: "" });

  const server = http.createServer();
  server.on("upgrade", (req, s) => {
    const accept = crypto.createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket = s; s.on("data", read); s.on("error", () => {}); // su Windows la chiusura arriva come reset
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const plugin = path.join(root, "io.github.markus-stline.claudecode-dashboard.sdPlugin");
  const [command, first] = process.platform === "linux" ? [path.join(plugin, "run.sh"), []] : [process.execPath, [path.join(plugin, "plugin.js")]];
  child = spawn(command, [...first, "-port", server.address().port, "-pluginUUID", "u", "-registerEvent", "registerPlugin", "-info", "{}"], { env, stdio: "inherit" });
  await sleep(700);
  assert.equal(events[0].event, "registerPlugin");
  if (!windows) assert.equal(fs.statSync(env.CLAUDE_DECK_SOCKET).mode & 0o077, 0, "socket privato");

  // Un processo che occupa il canale senza conoscere il segreto viene ignorato.
  const impostor = http.createServer((req, res) => { res.setHeader("x-deck-auth", "0".repeat(64)); res.end('{"hookSpecificOutput":{"decision":{"behavior":"allow"}}}'); });
  await new Promise((r) => impostor.listen(channel("falso"), r));
  assert.equal((await hook("permission", perm("ls"), { CLAUDE_DECK_SOCKET: channel("falso") })).out, "");
  impostor.close();

  // Senza tasti sul deck la richiesta non viene trattenuta.
  assert.equal((await hook("permission", perm("ls"))).out, "");

  const layout = ["limits", "request", "allow", "deny", "always", "sessions", "option", "option", "option"];
  layout.forEach((kind, i) => frame({ event: "willAppear", context: i < 6 ? kind : `opt${i - 5}`, action: `io.github.markus-stline.claudecode-dashboard.${kind}`, device: "d", payload: { settings: {}, coordinates: { row: Math.floor(i / 3), column: i % 3 } } }));
  await sleep(400);
  await shows("limits", /LOGIN/);

  const reset = Math.floor(Date.now() / 1000) + 3600;
  await hook("statusline", { model: { display_name: "M" }, rate_limits: { five_hour: { used_percentage: 42, resets_at: reset }, seven_day: { used_percentage: 93, resets_at: reset } } });
  await sleep(400);
  await shows("limits", />42<tspan/);
  const shots = { limiti: images.limits };
  await press("limits");
  await shows("limits", />93<tspan/);

  // Consenti, con protezione dalle pressioni immediate.
  let p = hook("permission", perm("npm test"));
  await sleep(250);
  await press("allow");
  await shows("request", /npm test/);
  await sleep(700);
  shots.richiesta = images.request; shots.consenti = images.allow;
  await press("allow");
  assert.deepEqual(await decision(p), { behavior: "allow" });

  p = hook("permission", perm("ls"));
  await sleep(1100); await press("deny");
  assert.equal((await decision(p)).behavior, "deny");

  // Comando pericoloso: segnalato, ma basta una pressione breve.
  p = hook("permission", perm("Remove-Item -Recurse -Force C:/x", { tool_name: "PowerShell" }));
  await sleep(1100);
  await shows("allow", /PERICOLOSO/);
  await press("deny");
  await p;

  p = hook("permission", perm("sudo rm -rf /tmp/x <&>"));
  await sleep(1100); await shows("allow", /PERICOLOSO/);
  shots.pericolo = images.request;
  await press("allow");
    assert.equal((await decision(p)).behavior, "allow");

  const rule = { type: "addRules", rules: [{ toolName: "Bash", ruleContent: "npm test" }], behavior: "allow", destination: "localSettings" };
  p = hook("permission", perm("npm test", { permission_suggestions: [rule] }));
  await sleep(1100); await press("always");
  assert.deepEqual((await decision(p)).updatedPermissions, [rule]);

  // Risolta a schermo: PostToolUse la toglie dal deck.
  p = hook("permission", perm("pwd"));
  await sleep(300);
  await hook("event", { ...perm("pwd"), hook_event_name: "PostToolUse" });
  assert.equal((await p).out, "");

  // Hook interrotto da Claude Code: la richiesta sparisce.
  p = hook("permission", perm("echo interrotto"));
  await sleep(300); p.kill(); await sleep(400);
  await shows("request", /nessuna richiesta/);

  // Domande: singola, poi a scelta multipla.
  const questions = [
    { question: "Quale database usare?", header: "Database", multiSelect: false, options: [{ label: "SQLite" }, { label: "PostgreSQL" }] },
    { question: "Quali test?", header: "Test", multiSelect: true, options: [{ label: "Unit" }, { label: "E2E" }, { label: "Lint" }] },
  ];
  p = hook("permission", { ...perm(""), tool_name: "AskUserQuestion", tool_input: { questions } });
  await sleep(1100);
  shots.domanda = images.request; shots.opzione = images.opt2;
  await press("opt2");
  await sleep(1100);
  await press("opt3"); await press("opt1");
  shots.selezionata = images.opt1;
  await press("allow");
  const d = await decision(p);
  assert.deepEqual(d.updatedInput, { questions, answers: { "Quale database usare?": "PostgreSQL", "Quali test?": "Unit, Lint" } });

  await hook("event", { hook_event_name: "Stop", session_id: "s1", cwd: "/x/progetto" });
  await sleep(400);
  await shows("sessions", /1 finite/);
  shots.sessioni = images.sessions;

  // Modo: il tasto attiva e disattiva il manuale forzato letto dall'hook.
  frame({ event: "willAppear", context: "mode", action: "io.github.markus-stline.claudecode-dashboard.mode", device: "d", payload: { settings: {}, coordinates: { row: 3, column: 0 } } });
  await hook("event", { hook_event_name: "UserPromptSubmit", session_id: "s1", cwd: "/x/progetto", permission_mode: "auto" });
  await sleep(400);
  await shows("mode", />DA APP<.*>ora: automatico</);
  assert.equal((await hook("mode", {})).out, "");
  await press("mode");
  await shows("mode", /forzato dal deck/);
  shots.modo = images.mode;
  assert.equal(JSON.parse((await hook("mode", {})).out).hookSpecificOutput.permissionDecision, "ask");
  await press("mode");
  assert.equal((await hook("mode", {})).out, "");

  // Modello: cambia solo il campo "model", senza toccare il resto.
  const file = path.join(tmp, "settings.json"), saved = () => JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify({ hooks: { Stop: [] } }));
  frame({ event: "willAppear", context: "model", action: "io.github.markus-stline.claudecode-dashboard.model", device: "d", payload: { settings: {}, coordinates: { row: 3, column: 1 } } });
  await press("model");
  assert.deepEqual(saved(), { hooks: { Stop: [] }, model: "opus" });
  await shows("model", />OPUS</);
  shots.modello = images.model;
  for (let i = 0; i < 4; i++) await press("model");
  assert.deepEqual(saved(), { hooks: { Stop: [] } });
  fs.writeFileSync(file, "{rotto");
  await press("model");
  assert.equal(fs.readFileSync(file, "utf8"), "{rotto");

  if (process.argv[2]) for (const [n, svg] of Object.entries(shots)) fs.writeFileSync(path.join(process.argv[2], `${n}.svg`), svg);
  console.log("OK: tutti i test superati");
  server.close(); socket.destroy();
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => {
  child?.kill();
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); } catch {}
  process.exit(); // un test fallito non deve lasciare appeso il processo
});

#!/usr/bin/env node
// opendeck-claudecode-dashboard: OpenDeck / Stream Deck plugin for Claude Code.
"use strict";
const { usage, poll, current } = require("./lib/usage");
const requests = require("./lib/requests");
const render = require("./lib/render");
const server = require("./lib/server");
const mode = require("./lib/mode");
const model = require("./lib/model");
const i18n = require("./lib/i18n");

const PREFIX = "io.github.markus-stline.claudecode-dashboard.";
const HOLD_MS = 800, MESSAGE_MS = 3000;
const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^-+/, "")] = process.argv[i + 1];

let appLanguage;
try { appLanguage = JSON.parse(args.info).application.language; } catch {}
function setLanguage(choice) {
  i18n.set(choice, appLanguage);
  mode.refresh();
}

const keys = new Map(); // context -> { kind, device, settings, row, column, downAt, downId, last }
let ws, opening = false;
const send = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };

// Index of an option key: "index" setting (from 1), otherwise its position on the deck.
function optionIndex(key) {
  if (key.settings.index >= 1) return key.settings.index - 1;
  return [...keys.values()]
    .filter((k) => k.kind === "option" && k.device === key.device)
    .sort((a, b) => a.row - b.row || a.column - b.column)
    .indexOf(key);
}

// Holds a request only if the deck has the keys to answer it.
function canAnswer(tool) {
  const has = (kind) => [...keys.values()].some((k) => k.kind === kind);
  return tool === "AskUserQuestion" ? has("option") : has("allow") || has("deny");
}

function draw(key) {
  const blink = Math.floor(Date.now() / 600) % 2 === 0;
  const q = requests.head();
  switch (key.kind) {
    case "limits": {
      const mode = key.settings.mode === "7d" ? "7d" : "5h";
      return render.limits(mode, current(mode), usage.problem, usage.updated);
    }
    case "request": return render.request(q, requests.queue.length, blink);
    case "option": return render.option(optionIndex(key), q);
    case "mode": return render.mode(mode.forced(), requests.appMode());
    case "model": return render.model(model.current(), model.menu, Date.now() < key.failedUntil ? key.failed : null);
    case "sessions": return render.sessions(requests.counts(), blink);
    default: return render.button(key.kind, q, requests.armed());
  }
}

function update() {
  for (const [context, key] of keys) {
    const svg = draw(key);
    if (svg === key.last) continue;
    key.last = svg;
    send({ event: "setImage", context, payload: { image: "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64"), target: 0 } });
  }
}

function press(context, key) {
  const held = Date.now() - key.downAt >= HOLD_MS;
  const q = requests.head();
  // A press only counts for the request that was visible when the key went down.
  if (["allow", "deny", "always", "option"].includes(key.kind) && (q?.id !== key.downId?.id || q?.qIndex !== key.downId?.qIndex)) return false;
  switch (key.kind) {
    case "limits":
      if (held) usage.nextPoll = 0;
      else {
        key.settings = { ...key.settings, mode: key.settings.mode === "7d" ? "5h" : "7d" };
        send({ event: "setSettings", context, payload: key.settings });
      }
      return true;
    case "request":
      if (!q) return false;
      if (held) requests.rotate(); else q.page++;
      return true;
    case "allow": return requests.allow();
    case "always": return requests.always();
    case "deny": return requests.deny();
    case "option": return requests.option(optionIndex(key));
    case "sessions": requests.acknowledge(); return true;
    case "mode": mode.toggle(); return true;
    case "model":
      key.failedUntil = 0;
      if (held && model.menu) { openMenu(context, key); return true; }
      try { model.next(key.settings.models); return true; } catch (e) { console.error("model:", e.message); return false; }
  }
}

function openMenu(context, key) {
  if (opening) return;
  opening = true;
  model.open().then((result) => {
    opening = false;
    if (result === "ok") return;
    key.failed = result;
    key.failedUntil = Date.now() + MESSAGE_MS;
    send({ event: "showAlert", context });
    update();
  });
}

function onMessage({ event, context, action, device, payload }) {
  if (event === "willAppear") {
    keys.set(context, { kind: action.replace(PREFIX, ""), device, settings: payload?.settings || {}, row: payload?.coordinates?.row ?? 0, column: payload?.coordinates?.column ?? 0, downAt: 0 });
    send({ event: "setTitle", context, payload: { title: "", target: 0 } });
  } else if (event === "willDisappear") keys.delete(context);
  else if (event === "didReceiveGlobalSettings") setLanguage(payload?.settings?.language);
  else {
    const key = keys.get(context);
    if (!key) return;
    if (event === "didReceiveSettings") key.settings = payload?.settings || {};
    else if (event === "keyDown") {
      const q = requests.head();
      key.downAt = Date.now();
      key.downId = q && { id: q.id, qIndex: q.qIndex };
    } else if (event === "keyUp") {
      if (!press(context, key) && key.kind !== "request") send({ event: "showAlert", context });
    }
  }
  update();
}

if (typeof WebSocket !== "function") {
  console.error("claude-code-deck: Node 22 or later is required, found " + process.version);
  process.exit(1);
}
ws = new WebSocket(`ws://127.0.0.1:${args.port}`);
ws.onopen = () => {
  send({ event: args.registerEvent, uuid: args.pluginUUID });
  setLanguage();
  send({ event: "getGlobalSettings", context: args.pluginUUID });
  server.start(canAnswer);
  setInterval(() => {
    if ([...keys.values()].some((k) => k.kind === "limits")) poll();
    update();
  }, 250);
};
ws.onmessage = (e) => {
  try { onMessage(JSON.parse(e.data)); } catch (err) { console.error("claude-code-deck:", err.message); }
};
ws.onclose = () => process.exit(0);

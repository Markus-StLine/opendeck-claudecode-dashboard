// Usage limits. Two sources, the most recent data wins:
//  1. OAuth endpoint, with the `claude auth login` token (file, or Keychain on macOS;
//     read only, never refreshed);
//  2. rate_limits field of the statusline, forwarded on the socket by hooks/deck-hook.js.
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");

const ENDPOINT = process.env.CLAUDE_DECK_USAGE_URL || "https://api.anthropic.com/api/oauth/usage";
const CRED = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), ".credentials.json");
const POLL = 120_000;

const usage = { windows: { "5h": null, "7d": null }, updated: 0, problem: "nodata", nextPoll: 0 };
let busy = false;

const clamp = (n) => Math.max(0, Math.min(100, n));

function setWindow(key, pct, reset) {
  if (typeof pct !== "number" || !Number.isFinite(pct)) return false;
  usage.windows[key] = { pct: clamp(pct), reset: Number.isFinite(reset) ? reset : null };
  usage.updated = Date.now();
  return true;
}

function fromStatusline(json) {
  const r = json?.rate_limits;
  if (!r) return;
  let ok = false;
  for (const [key, name] of [["5h", "five_hour"], ["7d", "seven_day"]]) {
    const w = r[name];
    if (w) ok = setWindow(key, w.used_percentage, w.resets_at * 1000) || ok;
  }
  if (ok) usage.problem = null;
}

// On macOS the login lives in the Keychain; the file only exists as a fallback.
async function credentials() {
  try { return JSON.parse(fs.readFileSync(CRED, "utf8")).claudeAiOauth; } catch {}
  if (process.platform !== "darwin" || process.env.CLAUDE_CONFIG_DIR) return null;
  return new Promise((resolve) => {
    execFile("/usr/bin/security", ["find-generic-password", "-s", "Claude Code-credentials", "-w"], { timeout: 30_000 }, (err, out) => {
      try { resolve(err ? null : JSON.parse(out).claudeAiOauth); } catch { resolve(null); }
    });
  });
}

async function poll() {
  if (busy || Date.now() < usage.nextPoll) return;
  busy = true;
  try {
    const oauth = await credentials();
    if (!oauth?.accessToken) return fail("login", 30_000);
    if (oauth.expiresAt && Date.now() > oauth.expiresAt) return fail("expired", 30_000);
    const res = await fetch(ENDPOINT, {
      headers: { Authorization: `Bearer ${oauth.accessToken}`, "anthropic-beta": "oauth-2025-04-20", Accept: "application/json", "User-Agent": "claude-code-deck/1.0" },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 401) return fail("expired", 30_000);
    if (!res.ok) return fail(`http ${res.status}`, res.status === 429 ? 600_000 : POLL);
    const j = await res.json();
    let ok = false;
    for (const [key, name] of [["5h", "five_hour"], ["7d", "seven_day"]]) {
      const w = j[name];
      if (w) ok = setWindow(key, w.utilization, Date.parse(w.resets_at)) || ok;
    }
    usage.problem = ok ? null : "nodata";
    usage.nextPoll = Date.now() + POLL;
  } catch {
    fail("offline", 60_000);
  } finally {
    busy = false;
  }
}

function fail(problem, wait) {
  usage.problem = problem;
  usage.nextPoll = Date.now() + wait;
}

// A window whose reset time has passed goes back to zero.
function current(key) {
  const w = usage.windows[key];
  if (w?.reset && Date.now() > w.reset) return { pct: 0, reset: null };
  return w;
}

module.exports = { usage, poll, current, fromStatusline };

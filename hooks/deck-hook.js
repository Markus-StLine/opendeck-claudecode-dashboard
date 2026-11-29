// Claude Code hook.  Usage: node deck-hook.js permission|event|mode|statusline
// If the plugin is not running it answers nothing: Claude Code carries on as usual.
"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const shared = fs.existsSync(path.join(__dirname, "paths.js")) ? "./paths" : "../io.github.markus-stline.claudecode-dashboard.sdPlugin/lib/paths";
const { manualFlag, socketPath, token, sign } = require(shared);
const kind = process.argv[2];
const debug = (msg) => process.env.CLAUDE_DECK_DEBUG && process.stderr.write(`deck-hook ${kind}: ${msg}\n`);

// Sends the input to the plugin; returns the reply only if correctly signed.
function post(route, body, timeout) {
  return new Promise((resolve) => {
    const secret = token(false);
    if (!secret) { debug("missing secret"); return resolve(""); }
    const nonce = crypto.randomBytes(16).toString("hex");
    const req = http.request({ socketPath: socketPath(), path: `/${route}`, method: "POST", headers: { "Content-Type": "application/json", "x-deck-nonce": nonce } }, (res) => {
      let out = "";
      res.setEncoding("utf8");
      res.on("data", (d) => (out += d));
      res.on("end", () => resolve(res.statusCode === 200 && res.headers["x-deck-auth"] === sign(secret, nonce, out) ? out : ""));
      res.on("error", () => resolve(""));
    });
    const timer = setTimeout(() => req.destroy(), timeout);
    req.on("error", (e) => { debug(e.message); resolve(""); });
    req.on("close", () => clearTimeout(timer));
    req.end(body);
  });
}

function statusLine(body) {
  const d = JSON.parse(body);
  const out = [d.model?.display_name || "Claude"];
  for (const [key, label] of [["five_hour", "5h"], ["seven_day", "7d"]]) {
    const pct = d.rate_limits?.[key]?.used_percentage;
    if (typeof pct === "number") out.push(`${label} ${Math.round(pct)}%`);
  }
  return out.join(" | ");
}

async function main() {
  let body = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) body += chunk;
  if (kind === "mode") {
    if (fs.existsSync(manualFlag)) {
      let reason = "";
      try { reason = fs.readFileSync(manualFlag, "utf8").trim(); } catch (e) { debug(e.message); }
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: reason || "Manual mode forced from the deck" } }));
    }
  } else if (kind === "statusline") {
    await post("statusline", body, 2000);
    process.stdout.write(statusLine(body));
  } else if (kind === "permission") process.stdout.write(await post("permission", body, 600_000));
  else if (kind === "event") await post("event", body, 3000);
}

main().catch((e) => debug(e.message));

// Server HTTP su socket Unix (accessibile solo all'utente): riceve hook e statusline.
"use strict";
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const requests = require("./requests");
const { fromStatusline } = require("./usage");

const SOCKET = process.env.CLAUDE_DECK_SOCKET || path.join(process.env.XDG_RUNTIME_DIR || `/run/user/${process.getuid()}`, "claude-deck.sock");
const TTL = 590_000; // poco meno del timeout dell'hook

function start(hasKeys) {
  const server = http.createServer((req, res) => {
    let body = "", size = 0;
    req.setEncoding("utf8");
    req.on("data", (d) => { size += d.length; if (size > 4_000_000) req.destroy(); else body += d; });
    req.on("end", () => {
      let json;
      try { json = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
      const reply = (out) => { if (!res.writableEnded) res.end(out ? JSON.stringify(out) : ""); };
      if (req.url === "/permission") {
        // Se sul deck non c'è modo di rispondere, non trattenere Claude Code.
        if (!hasKeys(json.tool_name)) return reply(null);
        const cancel = requests.add(json, reply, TTL);
        res.on("close", () => { if (!res.writableEnded) cancel(); });
        return;
      }
      if (req.url === "/event") requests.event(json);
      else if (req.url === "/statusline") fromStatusline(json);
      reply(null);
    });
  });
  server.requestTimeout = 0;
  try { fs.unlinkSync(SOCKET); } catch {}
  const old = process.umask(0o177);
  server.listen(SOCKET, () => process.umask(old));
  server.on("error", (e) => console.error("claude-code-deck socket:", e.message));
  return server;
}

module.exports = { start, SOCKET };

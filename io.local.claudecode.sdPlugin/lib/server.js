// Server HTTP locale (socket Unix o named pipe di Windows): riceve hook e statusline.
"use strict";
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const requests = require("./requests");
const { fromStatusline } = require("./usage");
const { socketPath, token, sign } = require("./paths");

const SOCKET = socketPath();
const WINDOWS = process.platform === "win32";
const TTL = 590_000; // poco meno del timeout dell'hook

function start(hasKeys) {
  const secret = token(true);
  const server = http.createServer((req, res) => {
    let body = "", size = 0;
    req.setEncoding("utf8");
    req.on("data", (d) => { size += d.length; if (size > 4_000_000) req.destroy(); else body += d; });
    req.on("end", () => {
      let json;
      try { json = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
      const reply = (out) => {
        if (res.writableEnded) return;
        const text = out ? JSON.stringify(out) : "";
        res.setHeader("x-deck-auth", sign(secret, String(req.headers["x-deck-nonce"] || ""), text));
        res.end(text);
      };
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
  if (WINDOWS) server.listen(SOCKET);
  else {
    fs.mkdirSync(path.dirname(SOCKET), { recursive: true, mode: 0o700 });
    try { fs.unlinkSync(SOCKET); } catch {}
    const old = process.umask(0o177);
    server.listen(SOCKET, () => process.umask(old));
  }
  server.on("error", (e) => console.error("claude-code-deck socket:", e.message));
  return server;
}

module.exports = { start, SOCKET };

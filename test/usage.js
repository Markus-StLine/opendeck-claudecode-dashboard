// Expired login is renewed and written back; a fresh one is left alone.  node test/usage.js
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deck usage "));
const cred = path.join(dir, ".credentials.json");
const write = (expiresAt) => fs.writeFileSync(cred, JSON.stringify({ other: 1, claudeAiOauth: { accessToken: "old", refreshToken: "r1", expiresAt } }));

const hits = { token: 0, usage: [] };
const srv = http.createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/token") { hits.token++; return res.end(JSON.stringify({ access_token: "new", refresh_token: "r2", expires_in: 3600 })); }
  hits.usage.push(req.headers.authorization);
  res.end(JSON.stringify({ five_hour: { utilization: 42, resets_at: new Date(Date.now() + 3600e3).toISOString() } }));
});

srv.listen(0, "127.0.0.1", async () => {
  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    process.env.CLAUDE_CONFIG_DIR = dir;
    process.env.CLAUDE_DECK_USAGE_URL = `${base}/usage`;
    process.env.CLAUDE_DECK_TOKEN_URL = `${base}/token`;
    const { usage, poll } = require("../io.github.markus-stline.claudecode-dashboard.sdPlugin/lib/usage.js");

    write(Date.now() - 1000);
    await poll();
    assert.equal(hits.token, 1);
    assert.equal(hits.usage[0], "Bearer new");
    assert.equal(usage.windows["5h"].pct, 42);
    const saved = JSON.parse(fs.readFileSync(cred, "utf8"));
    assert.equal(saved.other, 1, "other fields are kept");
    assert.equal(saved.claudeAiOauth.refreshToken, "r2");

    usage.nextPoll = 0;
    await poll();
    assert.equal(hits.token, 1, "a valid token is not renewed");
    console.log("usage ok");
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

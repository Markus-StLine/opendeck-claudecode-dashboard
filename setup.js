// Guided setup (node install.js --setup): after the installation, takes care of what is
// still missing: Claude Code command line, login and plugin reload in OpenDeck.
// It never reads or handles passwords, codes or tokens: Claude Code does the login.
"use strict";
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");
const { spawnSync } = require("node:child_process");

const windows = process.platform === "win32";
// Anthropic's official installers: https://code.claude.com/docs/en/setup
const CLI_INSTALL = windows
  ? ["powershell.exe", ["-NoProfile", "-Command", "irm https://claude.ai/install.ps1 | iex"], "irm https://claude.ai/install.ps1 | iex"]
  : ["bash", ["-c", "set -o pipefail; curl -fsSL https://claude.ai/install.sh | bash"], "curl -fsSL https://claude.ai/install.sh | bash"];

// Runs a program; Windows needs a shell for .cmd files.
function exec(file, args, options = {}) {
  if (windows && /\.(cmd|bat)$/i.test(file)) return spawnSync([file, ...args].map((s) => `"${s}"`).join(" "), { ...options, shell: true });
  return spawnSync(file, args, options);
}

// Answers come from the keyboard, or from piped input; with no input the answer is "no".
let piped;
async function confirm(question, byDefault) {
  const prompt = `${question} ${byDefault ? "[Y/n]" : "[y/N]"} `;
  let answer;
  if (process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    answer = await new Promise((resolve) => {
      rl.on("close", () => resolve(null));
      rl.question(prompt, resolve);
    });
    rl.close();
  } else {
    if (!piped) { try { piped = fs.readFileSync(0, "utf8").split(/\r?\n/).slice(0, -1); } catch { piped = []; } }
    answer = piped.length ? piped.shift() : null;
    console.log(prompt + (answer ?? "(no input: no)"));
  }
  if (answer === null) return false;
  return answer.trim() ? /^(y|yes|s|si|sì)$/i.test(answer.trim()) : byDefault;
}

// Claude Code command line: PATH first, then the usual folders (a fresh install is often not in PATH yet).
function findClaude() {
  const override = process.env.CLAUDE_DECK_CLI;
  if (override !== undefined) return override && fs.existsSync(override) ? override : null;
  const home = os.homedir();
  const dirs = [...(process.env.PATH || "").split(path.delimiter), path.join(home, ".local", "bin"),
    ...(windows ? [path.join(process.env.APPDATA || home, "npm")] : ["/usr/local/bin", "/opt/homebrew/bin"])];
  for (const dir of dirs.filter(Boolean)) {
    for (const name of windows ? ["claude.exe", "claude.cmd"] : ["claude"]) {
      const file = path.join(dir, name);
      try { if (fs.statSync(file).isFile()) return file; } catch {}
    }
  }
  return null;
}

// "auth status" also returns personal data: only the yes/no is used.
function loggedIn(claude) {
  const result = exec(claude, ["auth", "status"], { encoding: "utf8", timeout: 30_000 });
  try { return JSON.parse(result.stdout).loggedIn === true; } catch { return false; }
}

// Path of the running OpenDeck, or null.
function runningOpenDeck() {
  if (process.env.CLAUDE_DECK_OPENDECK !== undefined) return process.env.CLAUDE_DECK_OPENDECK || null;
  const read = (file, args) => spawnSync(file, args, { encoding: "utf8", timeout: 20_000 }).stdout?.trim() || "";
  if (windows) return read("powershell.exe", ["-NoProfile", "-Command", "(Get-Process opendeck -ErrorAction SilentlyContinue | Select-Object -First 1).Path"]) || null;
  const pid = read("pgrep", ["-x", "opendeck"]).split("\n")[0];
  if (!pid) return null;
  if (process.platform === "darwin") return read("ps", ["-p", pid, "-o", "comm="]) || null;
  try { return fs.readlinkSync(`/proc/${pid}/exe`); } catch { return null; }
}

// True as soon as the plugin accepts connections on its local channel.
async function pluginAnswers(socket, wait) {
  const end = Date.now() + wait;
  for (;;) {
    const ok = await new Promise((resolve) => {
      const c = net.connect(socket);
      const done = (value) => { c.destroy(); resolve(value); };
      c.once("connect", () => done(true)).once("error", () => done(false));
      c.setTimeout(1000, () => done(false));
    });
    if (ok || Date.now() >= end) return ok;
    await new Promise((r) => setTimeout(r, 500));
  }
}

async function run({ name, claudeDir, socket }) {
  const todo = [];
  console.log("\n== Claude Code command line (needed by the Limits key)");
  let claude = findClaude();
  if (!claude) {
    console.log("Not found. The desktop app alone is not enough.");
    console.log(`Anthropic's official installer would run:\n  ${CLI_INSTALL[2]}`);
    if (await confirm("Download and run it now?", false)) {
      if (exec(CLI_INSTALL[0], CLI_INSTALL[1], { stdio: "inherit" }).status !== 0) console.log("The installer reported an error.");
      claude = findClaude();
    }
  }

  let login = false;
  if (!claude) todo.push(`Install the Claude Code command line (${CLI_INSTALL[2]}), then run this setup again.`);
  else {
    console.log("Found:", claude);
    login = loggedIn(claude);
    if (!login && (await confirm("You are not logged in. Log in now? Your browser will open.", true))) {
      exec(claude, ["auth", "login"], { stdio: "inherit" });
      login = loggedIn(claude);
    }
    const command = `${windows ? "& " : ""}"${claude}" auth login`;
    if (!login) todo.push(`Log in with your Claude subscription: ${command}`);
    // On macOS the login is stored in the Keychain: it is not touched here.
    else if (process.platform !== "darwin" && !fs.existsSync(path.join(claudeDir, ".credentials.json"))) {
      login = false;
      todo.push(`The Limits key needs a login with a Claude subscription (not an API key): ${command}`);
    } else if (process.platform === "darwin") console.log("macOS may ask to access the \"Claude Code-credentials\" Keychain item: the plugin reads it to show your limits.");
  }

  console.log("\n== OpenDeck");
  const app = runningOpenDeck();
  let reloaded = false;
  if (!app) todo.push("Start OpenDeck (if it is already open, quit it from its tray icon and start it again).");
  else if (await confirm("OpenDeck is running. Reload the plugin now?", true)) {
    // A second launch hands the request to the running OpenDeck and exits.
    reloaded = exec(app, ["--reload-plugin", name], { stdio: "ignore", timeout: 20_000 }).status === 0;
    if (!reloaded) todo.push("Quit OpenDeck from its tray icon and start it again.");
  } else todo.push("Quit OpenDeck from its tray icon and start it again.");
  const answers = app ? await pluginAnswers(socket, reloaded ? 15_000 : 0) : false;
  if (reloaded && !answers) todo.push("The plugin did not answer: restart OpenDeck and check the plugin log.");

  console.log("\n== Summary");
  console.log("[ok] Plugin and hooks installed");
  console.log(login ? "[ok] Claude Code login" : "[--] Claude Code login (only the Limits key needs it)");
  console.log(answers ? "[ok] Plugin running" : "[--] Plugin not verified as running");
  todo.push("Drag the keys of the ClaudeCode Dashboard category onto your profile, if you have not yet.", "Open a new Claude Code session.");
  console.log("\nTo do:");
  todo.forEach((step, i) => console.log(`  ${i + 1}. ${step}`));
}

module.exports = { run };

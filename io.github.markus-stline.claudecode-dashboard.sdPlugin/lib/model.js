// Model key.
// Short press: changes the "model" field of settings.json, the default of new terminal sessions
// (the desktop app passes its own model to the sessions it starts).
// Long press, macOS and Windows: brings the Claude desktop app to the front and sends its own
// shortcut that opens the model menu. Nothing is sent unless Claude is the front application, and
// the keys are fixed on purpose: the deck is not a generic keyboard.
// Linux: no reliable way to send keys (Wayland).
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");

const platform = process.env.CLAUDE_DECK_PLATFORM || process.platform;
const menu = platform === "darwin" || platform === "win32";

const MAC = `tell application "System Events"
  if not (exists process "Claude") then error "claude-not-running"
  set frontmost of process "Claude" to true
  delay 0.3
  if not (frontmost of process "Claude") then error "claude-not-front"
  keystroke "i" using {command down, shift down}
end tell`;

// One statement per line: the script is read from standard input. Exit codes: 2 closed, 3 not in front.
const WINDOWS = `$ErrorActionPreference = 'Stop'
Add-Type -Namespace Deck -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint id);'
$app = Get-Process claude -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $app) { exit 2 }
$shell = New-Object -ComObject WScript.Shell
$null = $shell.AppActivate($app.Id)
Start-Sleep -Milliseconds 300
$front = [uint32]0
$null = [Deck.Win]::GetWindowThreadProcessId([Deck.Win]::GetForegroundWindow(), [ref]$front)
if ((Get-Process -Id $front).ProcessName -ne 'claude') { exit 3 }
$shell.SendKeys('^+i')
exit 0
`;

// Resolves to "ok", "closed", "background", "denied" or "failed".
function open() {
  const runner = process.env.CLAUDE_DECK_MENU_RUNNER; // used by the tests
  const [file, args, input] = runner ? [process.execPath, [runner]]
    : platform === "darwin" ? ["/usr/bin/osascript", ["-e", MAC]]
    : ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "-"], WINDOWS];
  return new Promise((resolve) => {
    const child = execFile(file, args, { timeout: 30_000, windowsHide: true }, (error, stdout, stderr) => {
      if (!error) return resolve("ok");
      const result = error.code === 2 || /claude-not-running/.test(stderr) ? "closed"
        : error.code === 3 || /claude-not-front/.test(stderr) ? "background"
        : /assistive|not allowed|not authori[sz]ed|-1719|-1743|\(1002\)/i.test(stderr) ? "denied" : "failed";
      console.error(`model menu: ${result}`, String(stderr).trim().slice(0, 500));
      resolve(result);
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

const FILE = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "settings.json");
const MODELS = ["default", "opus", "sonnet", "haiku", "fable"];

// Throws if the file exists but cannot be read: better not to overwrite it.
function read() {
  let raw;
  try { raw = fs.readFileSync(FILE, "utf8"); } catch (e) { if (e.code === "ENOENT") return {}; throw e; }
  return JSON.parse(raw);
}

function current() {
  try { return read().model || "default"; } catch { return null; }
}

// Switches to the next model. "list" (key setting) narrows or extends the choice.
function next(list) {
  const models = Array.isArray(list) && list.length ? list : MODELS;
  const settings = read();
  const value = models[(models.indexOf(settings.model || "default") + 1) % models.length];
  if (value === "default") delete settings.model;
  else settings.model = value;
  const target = fs.existsSync(FILE) ? fs.realpathSync(FILE) : FILE;
  const mode = fs.existsSync(target) ? fs.statSync(target).mode & 0o777 : 0o600;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target + ".deck-tmp", JSON.stringify(settings, null, 2) + "\n", { mode });
  fs.renameSync(target + ".deck-tmp", target);
}

module.exports = { menu, open, current, next };

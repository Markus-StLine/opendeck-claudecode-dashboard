# opendeck-claudecode-dashboard

An unofficial OpenDeck plugin to watch your Claude Code (Pro) usage limits and answer Claude's permission prompts and questions from your deck.

![Preview of the keys](docs/preview.png)

## Installation

Requires [OpenDeck](https://github.com/nekename/OpenDeck), Claude Code and Node 22+.

### Guided setup (Windows and macOS)

1. Install OpenDeck and Node.js, then download `opendeck-claudecode-dashboard-<version>-setup.zip` from the [latest release](https://github.com/Markus-StLine/opendeck-claudecode-dashboard/releases/latest) and extract it.
2. Double-click `setup-windows.cmd` (Windows) or `setup-macos.command` (macOS).

It installs the plugin and the hooks, then offers to install the Claude Code command line if it is missing, to log you in and to reload the plugin in OpenDeck. It asks before each of these steps; you complete the login in your browser, and passwords and tokens are handled by Claude Code only. At the end it lists what is left to do, such as dragging the keys onto your profile.

Because the files come from the internet, Windows SmartScreen or macOS Gatekeeper may stop the first launch. Check where you downloaded them from, then allow it (Windows: **More info → Run anyway**; macOS: **System Settings → Privacy & Security → Open Anyway**), or run `node install.js --setup` from a terminal in the extracted folder.

### From a clone (any system)

```bash
git clone https://github.com/Markus-StLine/opendeck-claudecode-dashboard.git
```

```bash
node opendeck-claudecode-dashboard/install.js --setup
```

Follow the final list: restart or reload OpenDeck, drag the actions of the **ClaudeCode Dashboard** category onto your keys and open a new Claude Code session. Leave out `--setup` to only install.

The installer copies the plugin to the OpenDeck plugins folder, copies the hook scripts to `~/.claude/claude-deck/` and adds the hooks to `~/.claude/settings.json` (with a backup, leaving your existing hooks untouched). To remove everything, run the same script with `--uninstall`. If your plugins folder is not the default one, use `--plugins-dir`.

### From OpenDeck

The release also has a `.streamDeckPlugin` file: install it from OpenDeck, then install the hooks (needed for requests, sessions and the Mode key) with the script inside the plugin (add `--setup` for the guided steps):

```bash
node ~/.config/opendeck/plugins/io.github.markus-stline.claudecode-dashboard.sdPlugin/setup/install.js --setup
```

That path is the Linux one; see below for macOS and Windows. Release v0.1 (0.1.0) is the older, Italian-only, Linux-only build.

The plugin identifier changed after 0.1.0: the installer removes the old folder, and you need to drag the keys onto your profile again.

## Language

The keys are available in **English** and **Italian**. By default the plugin follows your system language and falls back to English. To choose it yourself, select any key of this plugin in OpenDeck and use the **Language** menu below it; the choice applies to all keys, and to the messages the deck sends to Claude Code. Action names and tooltips in the OpenDeck list are in English.

### Adding a language

1. Copy `lib/locales/en.json` (inside the plugin folder) to `lib/locales/<code>.json` and translate the values. Keys are small, so keep the texts short.
2. List it in `lib/i18n.js` and add an `<option>` in `pi/settings.html`.
3. Run `node test/e2e.js`: it checks that no key or placeholder is missing.

Pull requests with new languages are welcome.

## Supported systems

| System | Status |
|---|---|
| Linux | tested on real hardware (0.1.0; in 0.1.1 the Allow key and the language menu) |
| Windows | tested on real hardware (0.1.1; in 0.1.2 also the guided setup and the long press on Model): installation of the `.streamDeckPlugin` from OpenDeck, hooks, Allow, Deny, Always allow, single and multiple choice questions, Limits, Sessions, Mode, Model and language |
| macOS | tried on an Intel machine (0.1.2): guided setup, Allow, Deny, Always allow, single and multiple choice questions, Limits, Mode and opening the model menu with a long press; not tried on Apple Silicon |

Only [OpenDeck](https://github.com/nekename/OpenDeck) is supported: the official Elgato Stream Deck software is not supported. Close that software before using OpenDeck.

Plugin folders used by the installer: `~/.config/opendeck/plugins` (Linux), `~/Library/Application Support/opendeck/plugins` (macOS), `%APPDATA%\opendeck\plugins` (Windows). They come from OpenDeck's configuration (identifier `opendeck`). On macOS and Windows, `node` (22+) must be in the PATH seen by OpenDeck. On macOS the limits are read from the `Claude Code-credentials` Keychain item (undocumented name): the system asks for permission on first access.

## Keys

| Action | Short press | Long press |
|---|---|---|
| Limits | switch 5 hours / 7 days | refresh |
| Request | next page of text | go to the next request |
| Allow | allow (or confirm a multiple choice) | |
| Deny | deny | |
| Always allow | allow and save the rule suggested by Claude Code (off if it suggests none) | |
| Answer option | choose / select the option | |
| Sessions | clear "waiting" and "done" | |
| Mode | turn forced manual mode on / off | |
| Model | next default model (terminal) | macOS, Windows: open the model menu of the Claude app |

Suggested layout (5×3): `Limits 5h, Limits 7d, Sessions, Request` / `Allow, Deny, Always allow` / 4 `Answer option` keys. Option keys number themselves, left to right and top to bottom. Each Limits key remembers its own window.

Requests are forwarded only if the visible profile has Allow or Deny (for questions, Answer option keys).

## Mode key

- **MANUAL, forced** (yellow): Claude Code asks for confirmation before commands, file changes, web access and MCP tools, even in a session running in auto mode.
- **Off**: the mode chosen in the app applies; the key shows **FROM APP** and below it the last mode received (`now: auto`, `now: manual`…).

To alternate between the two, leave the session in auto mode and use the key. The deck can only add confirmations: it never switches a manual session to auto. The state applies to all sessions, stays active with OpenDeck closed and is stored in `~/.claude/claude-deck/manual`.

## Model key

Cycles through `default`, `opus`, `sonnet`, `haiku`, `fable` by writing the `model` field of `~/.claude/settings.json`. It applies to **new terminal sessions**: open sessions don't change and the desktop app uses its own selector. Model availability depends on your plan. The list can be changed with the key's `models` setting.

**Desktop app:** a short press does not affect it, not even for new chats, because the app chooses the model of the sessions it starts. On **macOS and Windows**, hold the key instead: the Claude app comes to the front and the key sends its shortcut for the model menu (`Cmd+Shift+I` / `Ctrl+Shift+I`); you then pick the model there. In our macOS test the app did not keep that choice for new chats. Nothing is typed unless Claude is the front application; otherwise the key says why. On macOS the first time asks for permission: allow OpenDeck to control **System Events** and enable it under **System Settings → Privacy & Security → Accessibility**. That permission lets OpenDeck, including its plugins, send keys to your Mac. On Linux a long press behaves like a short one.

## Where the limits come from

The Claude desktop app does not expose its login, so one of these two sources is needed:

1. **Terminal login** (recommended): run `claude auth login` once. The plugin reads `~/.claude/.credentials.json` and queries `api.anthropic.com/api/oauth/usage` every 2 minutes. When the token expires, the plugin renews it like Claude Code does (file logins only, not the macOS Keychain) and saves it back to the same file. If the key still shows EXPIRED, run `claude auth login` again. The endpoint is undocumented and may change.
2. **Statusline** (terminal Claude Code only): `node install.js --statusline`. The limits update while you use the CLI.

The Claude desktop app alone is not enough for either source. If the `claude` command is not found, install the Claude Code CLI; on Windows, in PowerShell:

```powershell
irm https://claude.ai/install.ps1 | iex
```

Then open a new PowerShell window and run `claude auth login`. If `claude` is still not found, it is usually at `%USERPROFILE%\.local\bin\claude.exe`.

## Security

- The plugin only listens locally (Unix socket on Linux and macOS, named pipe on Windows), with no network ports. Replies are signed with a secret stored in `~/.claude/claude-deck/token`: hooks ignore replies without a valid signature.
- If the plugin is off, the hooks do nothing. After about 10 minutes without an answer, the request leaves the deck without a decision.
- Presses in the first 0.7 s of a new request are ignored.
- The red border and the DANGEROUS label (a short press is still enough) rely on a list of known commands (`rm -rf`, `sudo`, `git push --force`…): it is a hint, not a guarantee. Read all the pages before allowing.
- For file changes the key shows the path, not the content: check it on screen.

## Known limitations

- Automated test with simulated OpenDeck and hooks: `node test/e2e.js`. What has been confirmed on real hardware is listed under [Supported systems](#supported-systems).
- According to the documentation, in the desktop app the deck and the on-screen dialog work in parallel (the first answer wins). This is not stated for the interactive CLI.
- If you deny a request on screen, it may stay on the deck until the end of the turn.
- Other `PermissionRequest` hooks remain active in parallel: the first one to decide wins.

## Development

Developed with AI assistance (Claude Code).

## License

[MIT](LICENSE). Unofficial project, not affiliated with Anthropic.

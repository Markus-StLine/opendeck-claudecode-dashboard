# Security Policy

This is an unofficial, community project, developed with AI assistance. It is not affiliated with Anthropic, and it has not had an independent security audit.

## Supported versions

Security fixes go into new releases only.

| Version | Supported |
|---|---|
| Latest release (0.1.3) | yes |
| Older releases | no, please upgrade |

## Reporting a vulnerability

If the repository's **Security** tab offers **Report a vulnerability**, use it: the report is private. If it does not, open an [issue](https://github.com/Markus-StLine/opendeck-claudecode-dashboard/issues) that only asks for a private contact, **without any technical detail**.

Please include the version, your operating system, what you did and what happened. Never send tokens, credentials or the content of your `settings.json`. This is a spare-time project: there is no guaranteed response time.

## What the plugin can do

Understand this before installing it.

| Capability | Details |
|---|---|
| Answer permission requests | The deck can **allow** a command or a file change, **always allow** it (saving the rule Claude Code suggests) or deny it, and it answers Claude's questions. Anyone who can touch your deck can do the same. |
| Read your Claude Code login | The Limits key reads the OAuth token from `~/.claude/.credentials.json` (macOS: the `Claude Code-credentials` Keychain item). When it expires, the plugin renews it with the refresh token (`platform.claude.com`, file logins only) and rewrites that file, keeping its permissions at `0600`. The macOS Keychain item is never written. |
| Change Claude Code settings | The installer adds hooks to `~/.claude/settings.json`; a short press on Model writes its `model` field. |
| Send keys (macOS, Windows) | A long press on Model brings the Claude app to the front and sends the model menu shortcut, only if Claude is the front application. On macOS this needs the Accessibility permission, which allows OpenDeck, **including its other plugins**, to control your Mac. |
| Run an installer | The guided setup can run Anthropic's official Claude Code installer, only after you confirm. |

## Network

- The plugin opens no network port. Hooks talk to it through a Unix socket (Linux, macOS) or a named pipe (Windows); it talks to OpenDeck on `127.0.0.1`.
- Its only outgoing request is the usage query to `https://api.anthropic.com/api/oauth/usage`, carrying your token, about every 2 minutes while a Limits key is shown. Redirects are refused. The `CLAUDE_DECK_USAGE_URL` environment variable, meant for development, changes this address **and therefore where the token is sent**: do not set it.

## Protections

- Replies to the hooks are signed (HMAC-SHA256) with a random secret stored in `~/.claude/claude-deck/token`. Hooks ignore unsigned or wrongly signed replies, so a program that takes over the channel without the secret cannot approve anything.
- On Linux and macOS the socket is accessible to your user only.
- If the plugin is not running, or does not answer, the hooks decide nothing and the normal on-screen dialog applies.
- Key presses in the first 0.7 s of a new request are ignored.
- The installer backs up `settings.json` and leaves other hooks untouched.

## Known limits

- **The signature protects replies only.** The plugin does not authenticate who sends it requests: a local program able to reach the channel can show fake requests or fake status on the deck. Answering a fake request does not approve anything in Claude Code. Access to the Windows named pipe by other users of the same PC has not been checked.
- Programs running under your own user account can read the secret and your Claude credentials: the plugin cannot protect against them.
- The **DANGEROUS** label relies on a list of known commands. It is a hint, not a guarantee, and a short press is enough to allow. Read the whole request first; for file changes the deck shows only the path.
- **Forced manual** (Mode key) covers commands, file changes, web access and MCP tools through a hook. If the hook cannot run (for example Node.js was moved or removed), it has no effect.
- Backups named `settings.json.bak-deck-*` contain everything your settings contained. Delete the ones you no longer need.
- Other `PermissionRequest` hooks stay active: the first one to decide wins.

## Removing the plugin

Run the installer with `--uninstall`: it removes the hooks, the plugin and `~/.claude/claude-deck/` (including the secret). Backups, rules saved with **Always allow** and the macOS Accessibility permission stay: remove them yourself if you wish.

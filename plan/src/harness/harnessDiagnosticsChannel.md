# `src/harness/harnessDiagnosticsChannel.ts`

## Purpose
Provides an always-on VS Code `LogOutputChannel` (`"Zolari: Agent Harness"`) with secret redaction so harness discovery, spawn failures, lifecycle transitions, and child-process `stderr` remain inspectable in packaged production builds where the dev logger (`src/utils/logger/logger.ts`) is stripped.

## Exports
- `redactSecrets(input: string): string` — redacts Bearer tokens, API keys (`sk-...`, `AIza...`, `ghp_...`, `gho_...`, `github_pat_...`, `xox...`, `AKIA...`), JSON credential fields (`apiKey`, `token`, `authorization`, `password`, `secret`, `csrf_token`), and `*_API_KEY=` / `*_TOKEN=` assignments.
- `export class HarnessDiagnosticsChannel implements vscode.Disposable`:
  - `constructor(channelName?: string)` — creates `vscode.window.createOutputChannel(name, { log: true })` (defaults to `HARNESS_CONFIG.DIAGNOSTICS_CHANNEL_NAME`).
  - `trace(scope, message, details?)`, `debug(...)`, `info(...)`, `warn(...)`, `error(...)` — writes secret-redacted lines to the `LogOutputChannel` and mirrors to dev `logger` under `LOG_SCOPES.HARNESS`.
  - `logStderr(harnessId, text)` — logs trimmed, redacted child-process `stderr` lines at warning level.
  - `show(preserveFocus?)` — reveals the output channel in VS Code.
  - `dispose()` — disposes the underlying output channel.

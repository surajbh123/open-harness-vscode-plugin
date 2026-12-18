---
source: src/harness/harnessDiagnosticsChannel.ts
runtime: extension-host
layer: util
domain: harness
tier: standard
status: active
stability: public-api
summary: Provides an always-on VS Code LogOutputChannel ("Zolari: Agent Harness") with regex-based secret redaction for production-visible harness diagnostics and child-process stderr.
keywords: [diagnostics, output-channel, secret-redaction, stderr, logging, harness]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - redactSecrets
  - redactPayload
  - HarnessDiagnosticsChannel
depends_on:
  - src/constants.ts
  - src/utils/logger/logger.ts
used_by:
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/adapters/agyStreamJsonAdapter.ts
  - src/harness/adapters/antigravityMetadataSync.ts
  - src/harness/adapters/claudeStreamJsonAdapter.ts
  - src/harness/adapters/codexAppServerAdapter.ts
  - src/harness/adapters/cursorStreamJsonAdapter.ts
  - src/harness/adapters/vscodeLmAdapter.ts
  - src/harness/arenaRunner.ts
  - src/harness/harnessRegistry.ts
  - src/harness/harnessSessionManager.ts
doc_hash: 905efd9e44f4
---

# `src/harness/harnessDiagnosticsChannel.ts`

## Purpose
Provides an always-on VS Code `LogOutputChannel` (`"Zolari: Agent Harness"`) with automatic secret redaction so harness discovery, spawn errors, lifecycle transitions, and child-process `stderr` remain inspectable even in packaged production builds where the dev logger is stripped.
- **Out of scope:** Development-only file/console logging (`src/utils/logger/logger.ts`) and user-facing toast/webview error rendering (`src/ui/sidePanel/*`).

## Data Flow
`Harness modules / child_process stderr` --> `HarnessDiagnosticsChannel.{trace|debug|info|warn|error|logStderr}()` --> `redactSecrets()` --> `vscode.LogOutputChannel ("Zolari: Agent Harness")` + mirrored dev `logger` (`LOG_SCOPES.HARNESS`)

## Public Contract & References
### Behaviour & Side Effects
- `redactSecrets(input)`: Pure string sanitizer that scrubs Bearer tokens, known API/token prefixes (`sk-...`, `AIza...`, `ghp_`/`gho_`/`ghu_`, `github_pat_`, `xox[baprs]-`, `AKIA...`), JSON credential fields (`api_?key`, `access_?token`, `refresh_?token`, `auth_?token`, `authorization`, `password`, `secret`, `csrf_?token`), and `KEY=value` environment assignments (`API_KEY`, `ACCESS_TOKEN`, `REFRESH_TOKEN`, `AUTH_TOKEN`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `GITHUB_TOKEN`, `ANTIGRAVITY_CSRF_TOKEN`).
- `redactPayload(payload)`: Sanitizes arbitrary JSON-serializable payloads for dev-only wire/event logging by applying `redactSecrets()` and collapsing long inline `data:...;base64,...` strings into `[BASE64:<length> chars]` placeholders before parsing back to a loggable value (falling back to a redacted string on serialization errors).
- `HarnessDiagnosticsChannel`: Creates a VS Code `LogOutputChannel` (`{ log: true }`) on construction (default name `HARNESS_CONFIG.DIAGNOSTICS_CHANNEL_NAME`). All level methods redact both `message` and serialized `details` (including `Error.stack` / `Error.message`) before writing to the channel and mirroring the redacted message to dev `logger` under `LOG_SCOPES.HARNESS`.
- `HarnessDiagnosticsChannel.logStderr(harnessId, text)`: Trims whitespace, ignores blank lines, and writes redacted child-process `stderr` at `warn` level prefixed with `[<harnessId>:stderr]` (does not mirror to dev `logger`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `redactSecrets` | `(input: string) -> string` | _entry point / internal_ |
| `redactPayload` | `(payload: unknown) -> unknown` | `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.handleStdoutLine()`, `AgyStreamJsonAdapter.sendTurn()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.handleStdoutLine()`, `ClaudeStreamJsonAdapter.writeJsonLine()`); `src/harness/adapters/cursorStreamJsonAdapter.ts` (`CursorStreamJsonAdapter.handleStdoutLine()`, `CursorStreamJsonAdapter.sendTurn()`); `src/harness/adapters/vscodeLmAdapter.ts` (`VsCodeLmAdapter.sendTurn()`, `VsCodeLmAdapter.streamResponse()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.handleAdapterEvent()`, `HarnessSessionManager.resolveInteraction()`); `src/harness/jsonRpcStdioTransport.ts` (`JsonRpcStdioTransport.handleStdoutLine()`, `JsonRpcStdioTransport.writeFrame()`) |
| `HarnessDiagnosticsChannel` | class | `src/extension.ts` (`activate()`); `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter`, `AcpHarnessAdapter.constructor()`); `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter`, `AgyStreamJsonAdapter.constructor()`); `src/harness/adapters/antigravityMetadataSync.ts` (`AntigravityMetadataSync`, `AntigravityMetadataSync.constructor()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter`, `ClaudeStreamJsonAdapter.constructor()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter`, `CodexAppServerAdapter.constructor()`); *(+7 more files)* |
| `.trace` | `(scope: string, message: string, details?: unknown) -> void` | `src/harness/jsonRpcStdioTransport.ts` (`JsonRpcStdioTransport.writeFrame()`) |
| `.debug` | `(scope: string, message: string, details?: unknown) -> void` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.handleNotification()`, `AcpHarnessAdapter.setSessionOption()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.handleStdoutLine()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`); `src/harness/jsonRpcStdioTransport.ts` (`JsonRpcStdioTransport.handleStdoutLine()`) |
| `.info` | `(scope: string, message: string, details?: unknown) -> void` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.connect()`); `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.connect()`); `src/harness/adapters/vscodeLmAdapter.ts` (`VsCodeLmAdapter.connect()`); `src/harness/arenaRunner.ts` (`ArenaRunner.runComparison()`); *(+4 more files)* |
| `.warn` | `(scope: string, message: string, details?: unknown) -> void` | `src/extension.ts` (`activate()`); `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/antigravityMetadataSync.ts` (`AntigravityMetadataSync.invokeConnect()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.refreshModels()`); `src/harness/adapters/cursorStreamJsonAdapter.ts` (`CursorStreamJsonAdapter.sendTurn()`); *(+1 more files)* |
| `.error` | `(scope: string, message: string, details?: unknown) -> void` | `src/extension.ts` (`activate()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.spawnProcess()`); `src/harness/jsonRpcStdioTransport.ts` (`JsonRpcStdioTransport.attachProcessListeners()`, `JsonRpcStdioTransport.handleStdoutLine()`) |
| `.logStderr` | `(harnessId: string, text: string) -> void` | `src/harness/jsonRpcStdioTransport.ts` (`JsonRpcStdioTransport.drainStderrLines()`) |
| `.show` | `(preserveFocus?) -> void` | _internal / unused_ |
| `.dispose` | `() -> void` | _internal / unused_ |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal dependencies:**
  - `src/constants.ts` — `HARNESS_CONFIG`, `LOG_SCOPES`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.window.createOutputChannel(channelName, { log: true })` (`"Zolari: Agent Harness"`).
- **Lifecycle & Disposables:** Implements `vscode.Disposable`; owner (`src/extension.ts`) must register the instance in `context.subscriptions` so the output channel is disposed on deactivation.

## Error Handling
- **Throws:** Never throws during detail formatting; `JSON.stringify` failures (e.g., circular references) fall back to `redactSecrets(String(details))`.
- **Surfaces to user:** Writes to the `"Zolari: Agent Harness"` Output panel; `show(preserveFocus = true)` reveals the panel on demand.
- **Logging:** Dual-writes structured messages to `LogOutputChannel` and dev `logger` (`LOG_SCOPES.HARNESS`).

## Security
- **Secrets:** Every logged message, serialized detail object, `Error` stack trace, and raw child-process `stderr` line passes through `redactSecrets()` before hitting VS Code's output channel or dev logs.
- **Untrusted input:** External CLI `stderr` and arbitrary JSON-RPC payloads are treated as potentially containing credentials or unserializable objects.

## Design Decisions (Why)
- **Separate from dev `logger`:** Because `src/utils/logger/logger.ts` is stripped in `--production` builds (`__DEV__ = false`), harness spawn/auth/protocol failures would be invisible to end users without an always-on `LogOutputChannel`.
- **`trace()` mirrors to `logger.debug`:** VS Code's `LogOutputChannel` supports `trace`, whereas dev `logger` bottoms out at `debug`, so trace events downgrade cleanly when mirrored.

## Invariants & Gotchas
- **Single-pass regex order:** `SECRET_PATTERNS` are applied sequentially; regexes with `/g` are stateless across `String.prototype.replace`, so `redactSecrets` is safe for repeated calls.
- **`logStderr` does not mirror to dev `logger`:** Noisy child-process `stderr` goes solely to `"Zolari: Agent Harness"` at `warn` level to avoid flooding `zolari-dev.log`.
- **Channel name coupling:** Default channel name comes from `HARNESS_CONFIG.DIAGNOSTICS_CHANNEL_NAME` in `src/constants.ts`.

## Change Coupling
- **Code siblings:** Constructed in `src/extension.ts` and injected into `HarnessRegistry`, `HarnessSessionManager`, `ArenaRunner`, `JsonRpcStdioTransport`, `ZolariIdeMcpServer`, and all adapters under `src/harness/adapters/`.
- **Constants:** Channel name is defined in `src/constants.ts` (`HARNESS_CONFIG.DIAGNOSTICS_CHANNEL_NAME`, `LOG_SCOPES.HARNESS`).

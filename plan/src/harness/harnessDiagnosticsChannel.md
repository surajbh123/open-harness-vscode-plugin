---
source: src/harness/harnessDiagnosticsChannel.ts
runtime: extension-host
layer: util
domain: harness
tier: standard
status: active
stability: public-api
summary: Secret-redacting harness diagnostics facade over Zolari's unified logger, scrubbing credentials and base64 payloads before writing to the single Zolari OutputChannel and session log file.
keywords: [diagnostics, secret-redaction, stderr, logging, harness, unified-logger]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - redactSecrets
  - redactPayload
  - HarnessDiagnosticsChannel
depends_on:
  - src/constants.ts
  - src/utils/logger/logger.ts
used_by_count: 14
used_by:
  - src/extension.ts
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/adapters/agyStreamJsonAdapter.ts
  - src/harness/adapters/antigravityMetadataSync.ts
  - src/harness/adapters/claudeStreamJsonAdapter.ts
  - src/harness/adapters/codexAppServerAdapter.ts
  - src/harness/adapters/cursorStreamJsonAdapter.ts
  - src/harness/adapters/vscodeLmAdapter.ts
  - src/harness/arenaRunner.ts
  - src/harness/harnessRegistry.ts
doc_hash: c17e0c6bed9c
---

# `src/harness/harnessDiagnosticsChannel.ts`

## Purpose
Provides regex-based secret redaction (`redactSecrets`, `redactPayload`) and a `HarnessDiagnosticsChannel` facade over Zolari's single unified `logger` (`src/utils/logger/logger.ts`) so harness discovery, spawn commands/args, lifecycle transitions, protocol errors, and child-process `stderr` all land chronologically in the single `Zolari` Output Channel and workspace-scoped timestamped session log file (with automatic 3 MiB rotation).
- **Out of scope:** Output Channel/file sink management (`src/utils/logger/logger.ts`) and user-facing toast/webview error rendering (`src/ui/sidePanel/*`).

## Data Flow
`Harness modules / child_process stderr` --> `HarnessDiagnosticsChannel.{trace|debug|info|warn|error|logStderr}()` --> lazy `() => redactSecrets()` / `() => redactPayload()` --> unified `logger` (`LOG_SCOPES.HARNESS`) --> `Zolari` Output Channel + `<storageUri>/logs/<prefix>-YYYYMMDD-HHmmss.log`

## Public Contract & References
### Behaviour & Side Effects
- `redactSecrets(input)`: Pure string sanitizer that scrubs Bearer tokens, known API/token prefixes (`sk-...`, `AIza...`, `ghp_`/`gho_`/`ghu_`, `github_pat_`, `xox[baprs]-`, `AKIA...`), JSON credential fields (`api_?key`, `access_?token`, `refresh_?token`, `auth_?token`, `authorization`, `password`, `secret`, `csrf_?token`), and `KEY=value` environment assignments (`API_KEY`, `ACCESS_TOKEN`, `REFRESH_TOKEN`, `AUTH_TOKEN`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `GITHUB_TOKEN`, `ANTIGRAVITY_CSRF_TOKEN`).
- `redactPayload(payload)`: Sanitizes arbitrary JSON-serializable payloads (and `Error` stack/message strings) for structured logging by applying `redactSecrets()` and collapsing long inline `data:...;base64,...` strings into `[BASE64:<length> chars]` placeholders before parsing back to a loggable value (falling back to a redacted string on serialization errors).
- `HarnessDiagnosticsChannel`: Thin `vscode.Disposable` facade over `logger` (does not create a separate Output Channel or log file). All level methods (`trace` -> `debug`, `debug`, `info`, `warn`, `error`) pass lazy `() => ...` callbacks to `logger` under `LOG_SCOPES.HARNESS`, preserving full redacted `details` alongside the `[<scope>] <message>` prefix.
- `HarnessDiagnosticsChannel.logStderr(harnessId, text)`: Trims whitespace, ignores blank lines, and writes redacted child-process `stderr` to `logger.warn` prefixed with `[<harnessId>:stderr]`.
- `HarnessDiagnosticsChannel.show(preserveFocus = true)`: Delegates to `showLoggerOutput(preserveFocus)` to reveal the unified `Zolari` Output Channel.
- `HarnessDiagnosticsChannel.dispose()`: No-op kept for `vscode.Disposable` compatibility (channel lifecycle is owned by `initLogger`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `redactSecrets` | `(input: string) -> string` | _entry point / internal_ |
| `redactPayload` | `(payload: unknown) -> unknown` | `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.handleStdoutLine()`, `AgyStreamJsonAdapter.sendTurn()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.handleStdoutLine()`, `ClaudeStreamJsonAdapter.writeJsonLine()`); `src/harness/adapters/cursorStreamJsonAdapter.ts` (`CursorStreamJsonAdapter.handleStdoutLine()`, `CursorStreamJsonAdapter.sendTurn()`); `src/harness/adapters/vscodeLmAdapter.ts` (`VsCodeLmAdapter.sendTurn()`, `VsCodeLmAdapter.streamResponse()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.handleAdapterEvent()`, `HarnessSessionManager.resolveInteraction()`, `HarnessSessionManager.sendPrompt()`); `src/harness/jsonRpcStdioTransport.ts` (`JsonRpcStdioTransport.handleStdoutLine()`, `JsonRpcStdioTransport.writeFrame()`) |
| `HarnessDiagnosticsChannel` | class (implements `vscode.Disposable`) | `src/extension.ts` (`activate()`); `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter`, `AcpHarnessAdapter.constructor()`); `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter`, `AgyStreamJsonAdapter.constructor()`); `src/harness/adapters/antigravityMetadataSync.ts` (`AntigravityMetadataSync`, `AntigravityMetadataSync.constructor()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter`, `ClaudeStreamJsonAdapter.constructor()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter`, `CodexAppServerAdapter.constructor()`); *(+7 more files)* |
| `.constructor` | `(_channelName?: string)` | *constructed via `HarnessDiagnosticsChannel`* |
| `.trace` | `(scope: string, message: string, details?: unknown) -> void` | `src/harness/jsonRpcStdioTransport.ts` (`JsonRpcStdioTransport.writeFrame()`) |
| `.debug` | `(scope: string, message: string, details?: unknown) -> void` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.handleNotification()`, `AcpHarnessAdapter.setSessionOption()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.handleStdoutLine()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`); `src/harness/jsonRpcStdioTransport.ts` (`JsonRpcStdioTransport.handleStdoutLine()`) |
| `.info` | `(scope: string, message: string, details?: unknown) -> void` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.connect()`); `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.handleProcessExit()`); `src/harness/adapters/vscodeLmAdapter.ts` (`VsCodeLmAdapter.connect()`); `src/harness/arenaRunner.ts` (`ArenaRunner.runComparison()`); *(+4 more files)* |
| `.warn` | `(scope: string, message: string, details?: unknown) -> void` | `src/extension.ts` (`activate()`); `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/antigravityMetadataSync.ts` (`AntigravityMetadataSync.invokeConnect()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.refreshModels()`); `src/harness/adapters/cursorStreamJsonAdapter.ts` (`CursorStreamJsonAdapter.sendTurn()`); *(+1 more files)* |
| `.error` | `(scope: string, message: string, details?: unknown) -> void` | `src/extension.ts` (`activate()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.spawnProcess()`); `src/harness/jsonRpcStdioTransport.ts` (`JsonRpcStdioTransport.attachProcessListeners()`, `JsonRpcStdioTransport.handleStdoutLine()`) |
| `.logStderr` | `(harnessId: string, text: string) -> void` | `src/harness/jsonRpcStdioTransport.ts` (`JsonRpcStdioTransport.drainStderrLines()`) |
| `.show` | `(preserveFocus?) -> void` | _internal / unused_ |
| `.dispose` | `() -> void` | *implements `vscode.Disposable`* |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/utils/logger/logger.ts` — `logger`, `showLoggerOutput`
- **External type-only packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** Type-only `vscode.Disposable` contract; delegates Output Channel operations to `src/utils/logger/logger.ts`.
- **Lifecycle & Disposables:** Implements `vscode.Disposable` as a no-op because the single `Zolari` Output Channel is owned by `initLogger(context)`.

## Error Handling
- **Throws:** Never throws during payload redaction; `JSON.stringify` failures (e.g., circular references) fall back to `redactSecrets(String(payload))`.
- **Surfaces to user:** Writes to the unified `Zolari` Output panel and session log file when logging is enabled; `show(preserveFocus = true)` reveals the panel on demand.
- **Logging:** Routes all harness messages, details, and `stderr` lines lazily into `logger` (`LOG_SCOPES.HARNESS`).

## Security
- **Secrets:** Every logged message, serialized detail object, `Error` stack trace, and raw child-process `stderr` line passes through `redactSecrets()` / `redactPayload()` before hitting `logger`.
- **Untrusted input:** External CLI `stderr` and arbitrary JSON-RPC payloads are treated as potentially containing credentials or unserializable objects.

## Design Decisions (Why)
- **Single unified logger stream:** Routing `HarnessDiagnosticsChannel` directly into `src/utils/logger/logger.ts` instead of creating a second `LogOutputChannel` keeps all extension lifecycle, IPC, harness spawn, `stderr`, and wire-frame traces in one chronological workspace session log file (with automatic 3 MiB rotation) and avoids creating extra log files when production logging is disabled.
- **Lazy redaction callbacks:** Passing `() => ...` thunks to `logger` ensures `redactSecrets()` and `redactPayload()` incur zero runtime cost when `zolari.logging.enabled` is `false` in production.
- **`trace()` maps to `logger.debug`:** `logger` bottoms out at `debug`, so trace events downgrade cleanly.

## Invariants & Gotchas
- **Single-pass regex order:** `SECRET_PATTERNS` are applied sequentially; regexes with `/g` are stateless across `String.prototype.replace`, so `redactSecrets` is safe for repeated calls.
- **Backwards-compatible constructor:** Accepts an optional unused `_channelName` parameter so callers constructing `new HarnessDiagnosticsChannel(...)` remain source-compatible.

## Change Coupling
- **Code siblings:** Constructed in `src/extension.ts` and injected into `HarnessRegistry`, `HarnessSessionManager`, `ArenaRunner`, `JsonRpcStdioTransport`, `ZolariIdeMcpServer`, and all adapters under `src/harness/adapters/`.
- **Logger:** Delegates all output and `.show()` to `src/utils/logger/logger.ts` under `LOG_SCOPES.HARNESS`.

---
source: src/utils/logger/logger.ts
runtime: extension-host
layer: util
domain: core
tier: standard
status: active
stability: public-api
summary: Structured development-only logger emitting timestamped entries to OutputChannel, console, and context.logUri/zolari-dev.log, stripped completely in production builds.
keywords: [logger, dev-flag, output-channel, log-file, diagnostics, production-strip]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - initLogger
  - logger
depends_on:
  - src/constants.ts
used_by:
  - src/chunkSelector/storeSelectedLines.ts
  - src/extension.ts
  - src/harness/adapters/agyStreamJsonAdapter.ts
  - src/harness/adapters/claudeStreamJsonAdapter.ts
  - src/harness/adapters/cursorStreamJsonAdapter.ts
  - src/harness/adapters/vscodeLmAdapter.ts
  - src/harness/harnessDiagnosticsChannel.ts
  - src/harness/harnessSessionManager.ts
  - src/harness/jsonRpcStdioTransport.ts
  - src/stateStore/bookmarkStore.ts
doc_hash: 2c15eb53f7d5
---

# `src/utils/logger/logger.ts`

## Purpose
Provides structured development logging (`debug`, `info`, `warn`, `error`) to the VS Code `Zolari` Output Channel, Debug Console, and `<context.logUri>/zolari-dev.log` while being completely dead-code eliminated in production builds.
- **Out of scope:** Always-on production harness diagnostics and secret redaction (`src/harness/harnessDiagnosticsChannel.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `initLogger(context)`: In `__DEV__` builds only, creates the `Zolari` `vscode.OutputChannel`, pushes it onto `context.subscriptions`, creates `context.logUri.fsPath` via `fs.mkdirSync`, sets `logFilePath` to `zolari-dev.log`, and logs initialization.
- `logger.{debug,info,warn,error}(scope, message, data?)`: Formats `[HH:MM:SS] [LEVEL] [scope] message` plus serialized payload (`Error.stack ?? Error.message`, pretty JSON, or `String(data)` fallback), writes to Output Channel, `console`, and synchronously appends to `zolari-dev.log`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `initLogger` | `(context: vscode.ExtensionContext) -> void` | `src/extension.ts` (`activate()`) |
| `logger` | const | `src/chunkSelector/storeSelectedLines.ts`, `src/extension.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/harnessDiagnosticsChannel.ts`, `src/harness/harnessSessionManager.ts`, *(+13 more)* |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal dependencies:**
  - `src/constants.ts` — `APP_NAME`, `DEV_LOG_FILE_NAME`, `LOG_SCOPES`
- **External packages:** `fs`, `path`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.window.createOutputChannel(APP_NAME)`, `context.logUri`, `context.subscriptions`.
- **Subprocesses & External I/O:** Synchronous file appends via `fs.mkdirSync` / `fs.appendFileSync` into VS Code's per-session log directory (`<context.logUri>/zolari-dev.log`).
- **Lifecycle & Disposables:** Output channel registered into `context.subscriptions` inside `initLogger`.

## Error Handling
- **Throws:** Never throws; directory creation and file append errors are caught internally so logging cannot crash commands.
- **Surfaces to user:** Silent in UI; outputs to VS Code Output Panel (`Zolari`) and Debug Console (`F5`) in dev builds only.

## Design Decisions (Why)
- **Compile-time `__DEV__` guard on every entry point & global declaration:** Declares `const __DEV__: boolean | undefined` on `declare global` so extension-host modules can wrap dev-only logging and payload summarization in `if (typeof __DEV__ !== 'undefined' && __DEV__)`, letting `esbuild --production` dead-code eliminate both call sites and helper functions completely while remaining safe in unit tests where `__DEV__` is undefined.
- **Per-session `context.logUri` directory:** Keeps dev log files out of the user's workspace and git working tree.

## Invariants & Gotchas
- **Repository logging rule:** Extension code must use `logger` instead of raw `console.*` calls (except inside this logger's own dev output/fallback paths).
- **Dev-only visibility:** Anything users must see in production (such as CLI spawn/auth failures) belongs in `HarnessDiagnosticsChannel`, not `logger`.
- **Synchronous I/O:** Uses `fs.appendFileSync` in dev mode; avoid logging huge multi-megabyte payloads on hot loops.

## Change Coupling
- **Build (`esbuild.js`):** Relies on `define: { __DEV__: JSON.stringify(!production) }` and `drop: production ? ['console'] : []`.
- **Constants (`src/constants.ts`):** Uses `APP_NAME`, `DEV_LOG_FILE_NAME`, and `LOG_SCOPES.LOGGER`.

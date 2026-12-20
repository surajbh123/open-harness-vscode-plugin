---
source: src/utils/logger/logger.ts
runtime: extension-host
layer: util
domain: core
tier: standard
status: active
stability: public-api
summary: Buffered async structured logger writing workspace-scoped timestamped session logs with 3 MB rotation and 60-file retention; always enabled in dev builds and opt-in in production via zolari.logging.enabled.
keywords: [logger, dev-flag, output-channel, log-file, log-rotation, retention, async-buffering, workspace-storage, diagnostics, production-logging, configuration]
manifest_refs:
  - contributes.configuration: zolari.logging.enabled
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - LogMessage
  - LogData
  - initLogger
  - getLogDirectoryPath
  - flushLogger
  - showLoggerOutput
  - logger
depends_on:
  - src/constants.ts
used_by_count: 29
used_by:
  - src/chunkSelector/storeSelectedLines.ts
  - src/extension.ts
  - src/harness/adapters/agyStreamJsonAdapter.ts
  - src/harness/adapters/claudeStreamJsonAdapter.ts
  - src/harness/adapters/cursorStreamJsonAdapter.ts
  - src/harness/adapters/gooseStreamJsonAdapter.ts
  - src/harness/adapters/vscodeLmAdapter.ts
  - src/harness/executableResolver.ts
  - src/harness/harnessDiagnosticsChannel.ts
  - src/harness/harnessSessionManager.ts
doc_hash: e12be6e095df
---

# `src/utils/logger/logger.ts`

## Purpose
Provides Zolari's single unified structured logger (`debug`, `info`, `warn`, `error`) writing to the VS Code `Zolari` Output Channel, buffered async workspace-scoped timestamped session log files under `<context.storageUri>/logs/` (falling back to `<context.logUri>/logs/` when no workspace is open) with automatic 3 MiB rollover and 60-file retention pruning, and Debug Console (dev only). Always enabled in development builds (`__DEV__ === true`); disabled by default in production builds and toggleable live via `zolari.logging.enabled` without reloading VS Code.
- **Out of scope:** Secret-redaction patterns for harness wire/stderr payloads (`src/harness/harnessDiagnosticsChannel.ts`, which delegates its output into this logger).

## Public Contract & References
### Behaviour & Side Effects
- `initLogger(context)`:
  - Resolves the workspace-scoped log directory (`<context.storageUri>/logs/`, falling back to `<context.logUri>/logs/` when `storageUri` is unavailable).
  - In dev builds (`__DEV__ === true`), immediately initializes the `Zolari` `vscode.OutputChannel`, allocates a fresh timestamped session log file (`zolari-dev-YYYYMMDD-HHmmss.log`), kicks off async retention pruning (`MAX_RETAINED_FILES = 60`), pushes the channel onto `context.subscriptions`, and logs initialization.
  - In production builds, reads `zolari.logging.enabled` (default `false`), lazily initializes the `Zolari` Output Channel and a fresh timestamped session log file (`zolari-YYYYMMDD-HHmmss.log`) only when enabled, and subscribes to `vscode.workspace.onDidChangeConfiguration` (pushed onto `context.subscriptions`) so toggling the setting enables/disables logging live (flushing pending lines immediately when disabled) with zero disk/channel overhead while disabled.
- `getLogDirectoryPath()`: Returns the resolved workspace logs directory path (used by `zolari.logging.openLogsFolder` in `src/extension.ts`).
- `flushLogger()`: Dispatches all buffered chunks onto the serialized async `writeChain` and awaits completion (called from `deactivate()` in `src/extension.ts`).
- `showLoggerOutput(preserveFocus = true)`: Reveals the unified `Zolari` Output Channel in VS Code if it has been initialized.
- `logger.{debug,info,warn,error}(scope, message, data?)`: Centralizes the dev/production enabled check internally (`isLoggingEnabled()` is private). Accepts eager values or lazy thunks (`LogMessage = string | (() => string)`, `LogData = unknown | (() => unknown)`) and short-circuits before evaluating thunks when logging is inactive, so call sites never need wrapper `if` guards to avoid expensive `redactPayload()` or summarization work. Formats `[HH:MM:SS] [LEVEL] [scope] message` plus serialized payload (`Error.stack ?? Error.message`, pretty JSON, or `String(data)` fallback), writes immediately to Output Channel (and `console` in dev builds), and queues file appends onto a buffered async writer (`fs.promises.appendFile`, flushed every `2 min`, at `64 KiB`, or immediately on `ERROR`), rolling over to a new timestamped file and pruning oldest files beyond 60 whenever writing an entry would exceed 3 MiB (`LOGGING_CONFIG.MAX_FILE_SIZE_BYTES`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `LogMessage` | type | _local / re-exported_ |
| `LogData` | type | _local / re-exported_ |
| `initLogger` | `(context: vscode.ExtensionContext) -> void` | `src/extension.ts` (`activate()`) |
| `getLogDirectoryPath` | `() -> string \| undefined` | `src/extension.ts` (`activate()`) |
| `flushLogger` | `() -> Promise<void>` | `src/extension.ts` (`activate()`, `deactivate()`) |
| `showLoggerOutput` | `(preserveFocus?) -> void` | `src/harness/harnessDiagnosticsChannel.ts` (`HarnessDiagnosticsChannel.show()`) |
| `logger` | const | `src/chunkSelector/storeSelectedLines.ts`, `src/extension.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/executableResolver.ts`, *(+21 more)* |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `APP_NAME`, `LOG_SCOPES`, `LOGGING_CONFIG`
- **External packages:** `fs`, `path`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.window.createOutputChannel(APP_NAME)`, `vscode.workspace.getConfiguration`, `vscode.workspace.onDidChangeConfiguration`, `context.storageUri`, `context.logUri`, `context.subscriptions`.
- **Subprocesses & External I/O:** Creates `<context.storageUri>/logs/` (or `<context.logUri>/logs/` fallback) on first activation of sinks, then performs serialized non-blocking `fs.promises.appendFile` writes batched at `2 min` / `64 KiB` (immediate flush on `ERROR`, setting disable, rollover, `Zolari: Open Logs Folder`, and `flushLogger()`). Each session starts a unique `<prefix>-YYYYMMDD-HHmmss.log` file (tracking `createdSessionPaths` + `fs.existsSync` with `-2`, `-3`, … suffixes), rotates past 3 MiB (`LOGGING_CONFIG.MAX_FILE_SIZE_BYTES`), and asynchronously prunes oldest managed log files beyond 60 (`fs.promises.readdir`/`stat`/`unlink`). Zero disk I/O occurs in production while `zolari.logging.enabled` is `false`.
- **Lifecycle & Disposables:** Output channel (when lazily created) and configuration watcher are registered into `context.subscriptions` inside `initLogger`.

## Configuration
| Setting | Type | Default | Read by |
|---|---|---|---|
| `zolari.logging.enabled` | `boolean` | `false` | `initLogger()` & `onDidChangeConfiguration` listener |

- **Reacts to `onDidChangeConfiguration`:** yes (live toggle in production builds; dev builds remain always enabled).
- **Requires reload:** no.

## Error Handling
- **Throws:** Never throws; lazy `message`/`data` thunk errors, directory creation failures, and file append errors are caught internally and reported to the Output Channel (and `console.error` in dev builds) so logging cannot crash commands.
- **Surfaces to user:** Silent in UI; outputs to VS Code Output Panel (`Zolari`) and per-session log file when active (plus Debug Console in dev builds).

## Design Decisions (Why)
- **Centralized dev-default + opt-in production gating with lazy thunks:** Keeping `isLoggingEnabled()` private inside `logger.ts` and accepting lazy `() => ...` callbacks for `message` and `data` eliminates scattered `if` guards at call sites while guaranteeing zero OutputChannel, disk, or payload-redaction overhead in production when `zolari.logging.enabled` is `false`.
- **Keep `__DEV__` compile-time flag for dev-only behavior:** `isDevBuild()` still evaluates `typeof __DEV__ !== 'undefined' && __DEV__` so `esbuild --production` continues stripping `console.*` calls (`drop: ['console']`) while preserving the runtime `zolari.logging.enabled` OutputChannel/file path.
- **Workspace-scoped `context.storageUri/logs/` directory with session timestamps, 3 MiB rollover, and 60-file retention:** Keeps all session logs for a given workspace grouped together without dirtying the workspace git tree, prevents sessions from overwriting each other via `YYYYMMDD-HHmmss` filenames, caps individual log files at 3 MiB for fast inspection, and prunes oldest files beyond 60 to bound workspace disk usage.
- **Buffered serialized async file writes:** Batching `fs.promises.appendFile` onto a single Promise chain keeps high-frequency agent streaming off the extension-host event loop while guaranteeing strict chronological order across rotations; immediate flush on `ERROR` and `await flushLogger()` in `deactivate()` preserve crash/shutdown diagnostics.

## Invariants & Gotchas
- **Repository logging rule:** Extension code must use `logger` (passing `() => ...` lazy callbacks for expensive payload summarization/redaction) instead of raw `console.*` calls (except inside this logger's own dev-only `console` output).
- **Single unified log stream per workspace session:** All extension-host modules and `HarnessDiagnosticsChannel` route into this logger so every execution trace lands chronologically in one Output Channel (`Zolari`) and the workspace's timestamped session log file (`zolari-dev-YYYYMMDD-HHmmss.log` in dev, `zolari-YYYYMMDD-HHmmss.log` in opt-in production, rotating past 3 MiB and retaining up to 60 files).
- **Single oversized entry safety:** Rotation checks `currentLogFileSizeBytes > 0` before rolling over so a single entry larger than 3 MiB writes once to a fresh file without looping infinitely.
- **Shutdown flush required:** `src/extension.ts` must `await flushLogger()` at the end of `deactivate()` so buffered writes finish before the Extension Host exits.

## Change Coupling
- **Build (`esbuild.js`):** Relies on `define: { __DEV__: JSON.stringify(!production) }` and `drop: production ? ['console'] : []`.
- **Manifest (`package.json`):** Contributes `zolari.logging.enabled` (`boolean`, default `false`) and `zolari.logging.openLogsFolder` (`Zolari: Open Logs Folder`).
- **Constants (`src/constants.ts`):** Uses `APP_NAME`, `LOGGING_CONFIG` (`SETTINGS_SECTION`, `ENABLED_SETTING_KEY`, `FULL_SETTING_KEY`, `LOGS_DIR_NAME`, `DEV_FILE_PREFIX`, `PROD_FILE_PREFIX`, `FILE_EXTENSION`, `MAX_FILE_SIZE_BYTES`, `MAX_RETAINED_FILES`, `FLUSH_INTERVAL_MS`, `FLUSH_BUFFER_BYTES`), and `LOG_SCOPES.LOGGER`.

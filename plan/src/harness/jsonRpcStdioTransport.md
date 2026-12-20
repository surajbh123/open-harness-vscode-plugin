---
source: src/harness/jsonRpcStdioTransport.ts
runtime: extension-host
layer: transport
domain: harness
tier: full
status: active
stability: public-api
summary: Zero-dependency bidirectional JSON-RPC 2.0 transport over persistent child-process stdin/stdout pipes using UTF-8 line-buffered NDJSON framing.
keywords: [json-rpc, stdio-transport, ndjson, child-process, multiplexing, ipc]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - JsonRpcNotification
  - JsonRpcIncomingRequest
  - JsonRpcErrorObject
  - JsonRpcRemoteError
  - JsonRpcStdioTransportOptions
  - JsonRpcStdioTransport
depends_on:
  - src/constants.ts
  - src/harness/executableResolver.ts
  - src/harness/harnessDiagnosticsChannel.ts
  - src/utils/logger/logger.ts
used_by_count: 3
used_by:
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/adapters/codexAppServerAdapter.ts
  - src/harness/index.ts
doc_hash: 66286e4ca677
---

# `src/harness/jsonRpcStdioTransport.ts`

## Purpose
Implements a zero-dependency, bidirectional JSON-RPC 2.0 multiplexer over a persistent child process's `stdin`/`stdout` pipes using line-buffered NDJSON framing (`StringDecoder('utf8')`), supporting concurrent outbound requests with per-request timeouts, outbound notifications, inbound notifications, and inbound server-to-client RPC requests.
- **Out of scope:** Executable resolution and Windows shim unwrapping (`src/harness/executableResolver.ts`), protocol-specific RPC method semantics (`src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`), and session pooling (`src/harness/harnessSessionManager.ts`).

## Data Flow
```text
Outbound: Adapter --(sendRequest/sendNotification)--> writeFrame(JSON + "\n") --> child.stdin
Inbound:  child.stdout --(StringDecoder utf8)--> drainStdoutLines() --> handleStdoutLine():
            ├── (id + method)  --> requestHandler(req) --> writeFrame(result | error) --> child.stdin
            ├── (id, no method)--> pendingRequests.get(id) --> resolve(result) | reject(JsonRpcRemoteError)
            └── (method only)  --> notificationListeners(notification)
Stderr:   child.stderr --(StringDecoder utf8)--> drainStderrLines() --> HarnessDiagnosticsChannel.logStderr()
```

## State Machine & Lifecycle
- **States:** `alive` (spawned in constructor) -> `exited` (`child.exitCode !== null || child.killed`) | `disposed` (`dispose()` called)
- **Transitions & Guards:**
  - `isAlive()` returns `!this.disposed && this.child.exitCode === null && !this.child.killed`.
  - `sendRequest()` rejects immediately if `!isAlive()` or if `stdin` is closed/destroyed.
  - `sendNotification()` silently no-ops if `!isAlive()`.
  - On `child` `'error'` or `'exit'`, `rejectAllPending()` rejects every in-flight RPC promise and clears all request timers.
  - `dispose()` is idempotent: marks `disposed = true`, rejects all pending requests, calls `child.stdin.end()`, waits up to `GRACEFUL_CLOSE_WAIT_MS` (`500 ms`) for `'exit'`, and calls `child.kill()` if the child has not exited.

## Public Contract & References
### Behaviour & Side Effects
- `JsonRpcRemoteError`: `Error` subclass (`name = 'JsonRpcRemoteError'`) preserving JSON-RPC numeric `code` and optional `data` payload; thrown when a remote peer returns an error envelope and recognized in `handleIncomingRequest` to preserve custom error codes on outbound replies.
- `JsonRpcStdioTransport.constructor(options)`: Immediately spawns `options.spawnSpec` with `cwd`, `buildSpawnEnv(options.spawnSpec, options.env)` (always preserving `process.env` as the base, layering `options.env`, and enforcing any `spawnSpec.env` requirements such as `ELECTRON_RUN_AS_NODE=1`), `shell: false`, `windowsHide: true`, and `stdio: ['pipe', 'pipe', 'pipe']`, logs launch metadata to `diagnostics`, and attaches `stdout`/`stderr`/`error`/`exit` listeners.
- `JsonRpcStdioTransport.sendRequest(method, params?, timeoutMs?)`: Assigns a monotonic integer `id` starting at `1`, writes an NDJSON frame to `stdin`, and resolves with `message.result` or rejects on remote error, timeout (defaults to `defaultTimeoutMs` = `30000 ms`; pass `0` to disable timeout for long-running turns like `session/prompt`), or process exit.
- `JsonRpcStdioTransport.setRequestHandler(handler?)`: Registers a single async handler for server-to-client requests (e.g., ACP `session/request_permission`, `fs/read_text_file`, terminal callbacks). Automatically writes `{ jsonrpc: '2.0', id, result: result ?? null }` or `{ jsonrpc: '2.0', id, error }` (returns `-32601 Method not implemented` when no handler is registered, or `-32603` for non-`JsonRpcRemoteError` exceptions).
- `JsonRpcStdioTransport.onNotification(listener)` / `onExit(listener)`: Returns an unsubscribe closure `() => void`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `JsonRpcNotification` | interface | `src/harness/adapters/codexAppServerAdapter.ts` |
| `JsonRpcIncomingRequest` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts` |
| `JsonRpcErrorObject` | interface | _local / re-exported_ |
| `JsonRpcRemoteError` | class | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.assertReadableWorkspaceFile()`, `AcpHarnessAdapter.handleServerRequest()`, `AcpHarnessAdapter.maybeEmitAuthRequired()`, `AcpHarnessAdapter.setSessionOption()`) |
| `JsonRpcRemoteError.constructor` | `(error: JsonRpcErrorObject)` | *constructed via `JsonRpcRemoteError`* |
| `JsonRpcRemoteError.code` | `readonly number` | `src/harness/adapters/acpHarnessAdapter.ts` |
| `JsonRpcRemoteError.data` | `readonly unknown` | _internal / unused_ |
| `JsonRpcStdioTransportOptions` | interface | _local / re-exported_ |
| `JsonRpcStdioTransport` | class | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter`, `AcpHarnessAdapter.connect()`, `AcpHarnessAdapter.requireTransport()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter`, `CodexAppServerAdapter.connect()`, `CodexAppServerAdapter.requireTransport()`) |
| `JsonRpcStdioTransport.constructor` | `(options: JsonRpcStdioTransportOptions)` | *constructed via `JsonRpcStdioTransport`* |
| `JsonRpcStdioTransport.isAlive` | `() -> boolean` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.cancelTurn()`, `AcpHarnessAdapter.connect()`, `AcpHarnessAdapter.requireTransport()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.requireTransport()`) |
| `JsonRpcStdioTransport.onNotification` | `(listener: (notification: JsonRpcNotification) => void) -> () => void` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.connect()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.connect()`) |
| `JsonRpcStdioTransport.onExit` | `(listener: ...) -> () => void` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.connect()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.connect()`) |
| `JsonRpcStdioTransport.setRequestHandler` | `(handler?: ...) -> void` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.connect()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.connect()`) |
| `JsonRpcStdioTransport.sendRequest` | `(method: string, params?: unknown, timeoutMs?: number) -> Promise<TResult>` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.connect()`, `AcpHarnessAdapter.resumeSession()`, `AcpHarnessAdapter.sendTurn()`, `AcpHarnessAdapter.setSessionOption()`, `AcpHarnessAdapter.startSession()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.cancelTurn()`, `CodexAppServerAdapter.connect()`, `CodexAppServerAdapter.forkSession()`, `CodexAppServerAdapter.refreshModels()`, `CodexAppServerAdapter.resumeSession()`, `CodexAppServerAdapter.rollbackSession()`, +3) |
| `JsonRpcStdioTransport.sendNotification` | `(method: string, params?: unknown) -> void` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.cancelTurn()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.connect()`) |
| `JsonRpcStdioTransport.dispose` | `() -> Promise<void>` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.dispose()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.dispose()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/harness/executableResolver.ts` — `buildSpawnEnv`, `SpawnSpec`
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`, `redactPayload`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `child_process`, `string_decoder`
<!-- AUTO:DEPS:END -->

- **Subprocesses & External I/O:** Spawns and owns one persistent `child_process.ChildProcess` via `spawn(..., { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })` with UTF-8 NDJSON over `stdin`/`stdout` and line-buffered `stderr`.
- **State & Storage:** In-memory only (`pendingRequests` map, listener sets, UTF-8 decoders, line buffers).
- **Lifecycle & Disposables:** Callers must invoke `await transport.dispose()` to close `stdin`, flush/clear pending timers, and prevent orphaned child processes.

## Error Handling
- **Throws:** `sendRequest` rejects with `JsonRpcRemoteError` on remote JSON-RPC errors, or `Error` on timeout, dead process, closed `stdin`, child `'error'`, unexpected exit, or transport disposal.
- **Surfaces to user:** Does not show VS Code notifications directly; errors propagate to the owning adapter.
- **Logging:** Logs spawn info, process exit (`code`/`signal`), child errors, notification listener exceptions, ignored non-JSON stdout lines (`debug`), unknown response IDs (`debug`), outbound RPC frame `{ id, method }` (`trace`), and all `stderr` lines (`logStderr`) through `HarnessDiagnosticsChannel`. Also passes lazy `() => ...` callbacks to `logger.debug` (`LOG_SCOPES.HARNESS`) with `redactPayload()` to log full redacted outbound (`Wire -> <method|response>`) and inbound (`Wire <- <request|notification|response>`) JSON-RPC frames only when structured logging is active (always in dev builds, or opt-in in production via `zolari.logging.enabled`).

## Security
- **Process / I/O hardening:** Always spawns with `shell: false` using a validated `SpawnSpec` from `executableResolver.ts` and `windowsHide: true`.
- **Untrusted input:** External CLI `stdout` is parsed defensively inside `try/catch`; non-JSON lines (such as startup banners) and non-object JSON values are ignored rather than crashing the host, and notification listener exceptions are isolated per listener.
- **Secrets:** Always-on diagnostics `trace` logging only logs `{ id, method }` (never full `params` payloads), `stderr` flows through `HarnessDiagnosticsChannel.logStderr()` (`redactSecrets()`), and `Wire ->` / `Wire <-` frame logs pass through `redactPayload()` before hitting `logger`.

## Performance & Async Behaviour
- Uses `StringDecoder('utf8')` for both `stdout` and `stderr` so multi-byte UTF-8 characters split across `Buffer` chunks are decoded accurately without corruption.
- Supports concurrent out-of-order in-flight JSON-RPC requests keyed by `id` in `pendingRequests`, plus asynchronous server-to-client request handling (`void this.handleIncomingRequest(...)`) without blocking `stdout` draining.
- `timeoutMs = 0` disables request timers for arbitrarily long streaming turns (such as ACP `session/prompt`).

## Design Decisions (Why)
- **Zero-dependency NDJSON transport:** Avoids bundling heavy external JSON-RPC libraries and handles real-world CLI quirks cleanly (such as ignoring non-JSON startup banners on `stdout` and flushing trailing decoder buffers on process exit).
- **500 ms graceful close window (`GRACEFUL_CLOSE_WAIT_MS`):** Closing `stdin` before calling `child.kill()` lets CLI servers flush session state and exit cleanly while bounding shutdown latency.

## Invariants & Gotchas
- **Single request handler slot:** `setRequestHandler` replaces any previously registered handler (unlike `onNotification` and `onExit`, which support multiple subscribers).
- **Trailing line without newline on exit:** `drainStdoutLines` and `drainStderrLines` only emit lines terminated by `\n`; on `'exit'`, `stdoutDecoder.end()`/`stderrDecoder.end()` flushes incomplete multi-byte sequences into the buffer, so an unterminated final fragment without `\n` is not dispatched.
- **Response routing rule:** A parsed JSON object with both `id` (string/number) and `method` (string) is routed as an incoming server-to-client request; `id` without `method` is routed as a response to an outbound request; `method` without `id` is routed as a notification.
- **Broken pipe during incoming request reply:** If the child exits while an async `requestHandler` is running, `handleIncomingRequest` checks `isAlive()` before writing a response/error frame and ignores broken-pipe write errors so pending approvals rejected during teardown never trigger unhandled rejections.

## Change Coupling
- **Code siblings:** Consumed by `src/harness/adapters/acpHarnessAdapter.ts` and `src/harness/adapters/codexAppServerAdapter.ts`; depends on `SpawnSpec` from `src/harness/executableResolver.ts` and `HarnessDiagnosticsChannel` from `src/harness/harnessDiagnosticsChannel.ts`.

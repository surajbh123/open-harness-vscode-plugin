# `src/harness/jsonRpcStdioTransport.ts`

## Purpose
Zero-dependency bidirectional JSON-RPC 2.0 transport over a persistent child process's `stdin`/`stdout` pipes using line-buffered NDJSON framing (`StringDecoder('utf8')`).

## Data Structures & Errors
- `JsonRpcNotification`: `{ method: string; params?: unknown }`
- `JsonRpcIncomingRequest`: `{ id: string | number; method: string; params?: unknown }`
- `JsonRpcErrorObject`: `{ code: number; message: string; data?: unknown }`
- `JsonRpcRemoteError extends Error`: typed error preserving JSON-RPC `code` and `data`.
- `JsonRpcStdioTransportOptions`: `{ harnessId, spawnSpec, cwd, env?, diagnostics, defaultTimeoutMs? }`

## API — `export class JsonRpcStdioTransport`
- `constructor(options: JsonRpcStdioTransportOptions)` — spawns the child process with `shell: false`, `windowsHide: true`, and `stdio: ['pipe', 'pipe', 'pipe']`, attaching line-buffered `stdout`/`stderr`, `error`, and `exit` listeners.
- `isAlive(): boolean` — reports whether the child process is still running and writable.
- `onNotification(listener): () => void` — subscribes to inbound JSON-RPC notifications.
- `onExit(listener): () => void` — subscribes to process exit events.
- `setRequestHandler(handler?)` — registers an async handler for server-to-client JSON-RPC requests; writes back `result` or `error` frames automatically.
- `sendRequest<TResult>(method, params?, timeoutMs?): Promise<TResult>` — assigns a monotonic integer ID, writes an NDJSON request frame, and tracks timeout (`timeoutMs = 0` disables timeout for long-running turns).
- `sendNotification(method, params?): void` — sends a fire-and-forget JSON-RPC notification.
- `dispose(): Promise<void>` — rejects pending requests, closes `stdin`, waits briefly for graceful exit, and kills the child process if still alive.

## Edge Cases
- Non-JSON `stdout` lines (e.g. startup banners) are logged at debug level and ignored instead of crashing the session.
- All `stderr` output is line-buffered and routed to `HarnessDiagnosticsChannel.logStderr()`.
- Process crash or unexpected exit rejects every in-flight RPC promise cleanly.

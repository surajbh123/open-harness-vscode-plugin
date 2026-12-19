---
source: src/harness/mcp/zolariIdeMcpServer.ts
runtime: extension-host
layer: mcp
domain: harness
tier: full
status: active
stability: public-api
summary: Loopback-only HTTP JSON-RPC 2.0 MCP server with per-session Bearer auth exposing Zolari bookmarks and live VS Code diagnostics to connected agent harnesses.
keywords: [mcp-server, loopback-http, bearer-auth, bookmarks-tools, diagnostics-tool, json-rpc]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ZolariIdeMcpServerDeps
  - ZolariIdeMcpServer
depends_on: []
type_depends_on:
  - src/harness/harnessDiagnosticsChannel.ts
  - src/harness/harnessTypes.ts
  - src/stateStore/bookmarkStore.ts
used_by_count: 2
used_by:
  - src/extension.ts
  - src/harness/index.ts
doc_hash: 0adeb9e3f98c
---

# `src/harness/mcp/zolariIdeMcpServer.ts`

## Purpose
Runs a local `127.0.0.1` HTTP JSON-RPC 2.0 Model Context Protocol (MCP) server inside the VS Code extension host, auto-injected into connected agent harnesses that support HTTP `mcpServers` (`capabilities.mcpServerInjection`), giving agents authenticated access to Zolari Bookmarks and live VS Code language server diagnostics without requiring external binaries like `nc`.
- **Out of scope:** Bookmark persistence/state management (`src/stateStore/bookmarkStore.ts`), MCP server injection into harness sessions (`src/harness/harnessSessionManager.ts`), and protocol-specific `mcpServers` serialization (`src/harness/adapters/*`).

## Data Flow
```text
Connected Agent Harness --(HTTP POST http://127.0.0.1:<ephemeral>/mcp + Bearer <token>)-->
  ZolariIdeMcpServer.handleHttpRequest()
    ├── validate URL (/mcp), Authorization Bearer token, POST method, <= 1 MB body
    ├── JSON-RPC 2.0 dispatch:
    │     ├── (no id)      --> HTTP 204 (notification)
    │     ├── initialize   --> MCP 2024-11-05 capabilities ({ tools: {} })
    │     ├── tools/list   --> ZOLARI_MCP_TOOLS (4 schemas)
    │     └── tools/call   --> executeTool():
    │           ├── zolari_list_bookmarks  --> BookmarkStore.getSnapshot()
    │           ├── zolari_get_bookmark    --> BookmarkStore.getSnapshot()
    │           ├── zolari_add_bookmark    --> fs.readFile() + BookmarkStore.addBookmarks() + onBookmarksChanged()
    │           └── zolari_get_diagnostics --> vscode.languages.getDiagnostics() (max 100)
    └── JSON-RPC 2.0 response envelope (HTTP 200)
```

## State Machine & Lifecycle
- **States:** `stopped` (`server === undefined`, `port === undefined`) -> `listening` (`127.0.0.1:<ephemeralPort>`) -> `stopped` (via `stop()` or `dispose()`).
- **Transitions & Guards:**
  - `start()` is idempotent: returns the existing `HarnessMcpServerConfig` if already listening; otherwise binds to `127.0.0.1` port `0` (OS-assigned ephemeral port).
  - `getMcpServerConfig()` returns `undefined` while stopped and `{ name: 'zolari-ide', type: 'http', url, headers: { Authorization: 'Bearer <token>' } }` while listening.
  - `stop()` clears `this.server` and `this.port` immediately and awaits `srv.close()`; `dispose()` invokes `void this.stop()`.

## Public Contract & References
### Behaviour & Side Effects
- `ZolariIdeMcpServer.constructor(deps)`: Generates a fresh 48-hex-char (24 random bytes) `authToken` via `crypto.randomBytes(24).toString('hex')` scoped to the server instance lifetime.
- `ZolariIdeMcpServer.start()`: Starts an `http.Server` bound exclusively to `127.0.0.1` on an ephemeral port, logs the URL (without the Bearer token) to `diagnostics`, and returns `HarnessMcpServerConfig`.
- **Exposed MCP Tools (`POST /mcp`, method `tools/call`):**
  - `zolari_list_bookmarks({ categoryId?, tag? })`: Filters `BookmarkStore.getSnapshot().bookmarks` by exact `categoryId` and/or case-insensitive `tag` (matching both `tag` and `#tag`), returning `{ total, categories, bookmarks }` (metadata summary without full `lines`).
  - `zolari_get_bookmark({ bookmarkId })`: Returns the full bookmark record (including `lines`, `note`, `tags`) or `{ error }` if not found.
  - `zolari_add_bookmark({ filePath, startLine, endLine, note?, categoryId? })`: Resolves relative `filePath` against `workspaceFolders[0]`, reads the 1-based line slice from disk via `fs.readFile` (falling back to `[]` if unreadable), creates a bookmark in `BookmarkStore`, invokes `deps.onBookmarksChanged?.()`, and returns `{ created: true, bookmarkId, fileName, startLine, endLine, totalBookmarks }`.
  - `zolari_get_diagnostics({ filePath?, severity? })`: Iterates `vscode.languages.getDiagnostics()` with optional case-insensitive normalized path substring and exact severity (`error | warning | information | hint`) filters, returning 1-based `{ filePath, line, column, severity, source, message }` entries capped at `MAX_DIAGNOSTICS_RETURNED` (`100`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ZolariIdeMcpServerDeps` | interface | _local / re-exported_ |
| `ZolariIdeMcpServer` | class (implements `vscode.Disposable`) | `src/extension.ts` (`activate()`) |
| `.constructor` | `(deps: ZolariIdeMcpServerDeps)` | *constructed via `ZolariIdeMcpServer`* |
| `.start` | `() -> Promise<HarnessMcpServerConfig>` | `src/extension.ts` (`activate()`) |
| `.getMcpServerConfig` | `() -> HarnessMcpServerConfig \| undefined` | `src/extension.ts` (`activate()`) |
| `.stop` | `() -> Promise<void>` | _internal / unused_ |
| `.dispose` | `() -> void` | *implements `vscode.Disposable`* |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`
  - `src/harness/harnessTypes.ts` — `HarnessMcpServerConfig`
  - `src/stateStore/bookmarkStore.ts` — `BookmarkStore`
- **External packages:** `crypto`, `fs/promises`, `http`, `path`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.languages.getDiagnostics()`, `vscode.DiagnosticSeverity`, `vscode.workspace.workspaceFolders`, implements `vscode.Disposable`.
- **Subprocesses & External I/O:** Listens on loopback TCP `http://127.0.0.1:<ephemeral>/mcp` via Node `http.createServer`; reads target files via `fs/promises.readFile` in `zolari_add_bookmark`.
- **State & Storage:** Reads and mutates injected `BookmarkStore` (`getSnapshot`, `addBookmarks`); holds `authToken`, `server`, and `port` in memory only.
- **Lifecycle & Disposables:** Registered in `context.subscriptions` (`src/extension.ts`) so `dispose()` closes the loopback HTTP socket on extension deactivation.

## Error Handling
- **Throws:** `start()` rejects if the loopback socket fails to bind or returns a non-numeric address; `executeTool()` throws on unknown tool names (caught by `handleHttpRequest` and returned as JSON-RPC error `-32000`).
- **Surfaces to user:** HTTP and JSON-RPC error codes return directly to the calling agent harness (`404` wrong path, `401` invalid/missing Bearer token, `405` non-POST, `413` body > 1 MB, JSON-RPC `-32700` parse error, `-32601` method not found, `-32000` tool execution error).
- **Logging:** Logs server startup URL to `HarnessDiagnosticsChannel` under scope `'mcp'`.

## Security
- **Loopback-only binding:** Explicitly binds to `'127.0.0.1'` (never `0.0.0.0`) so remote hosts on the network cannot reach the MCP endpoint.
- **Per-session Bearer authentication:** Every request must present the exact `Authorization: Bearer <48-hex-char-token>` header generated via `crypto.randomBytes(24)`.
- **Bounded request body:** `readBody()` enforces `MAX_BODY_BYTES = 1 MB` (`1024 * 1024`) and destroys the incoming request stream immediately if exceeded, returning HTTP `413`.
- **Secrets:** `start()` logs only `http://127.0.0.1:<port>/mcp` (never logs `authToken`), and `HarnessDiagnosticsChannel.redactSecrets()` also scrubs Bearer tokens defensively.
- **Untrusted input (path containment note):** `zolari_add_bookmark` resolves relative paths against `workspaceFolders[0]` and accepts absolute paths; it performs read-only `fs.readFile` to populate bookmark `lines` (silently returning `[]` on read failure) and writes only to `BookmarkStore`, never modifying workspace files on disk.

## Performance & Async Behaviour
- Caps diagnostic output at `MAX_DIAGNOSTICS_RETURNED = 100` (with a `truncated: boolean` flag) to keep agent tool responses compact in large workspaces.
- `zolari_list_bookmarks` omits full `lines` arrays so agents can scan bookmarks cheaply and fetch full code selectively via `zolari_get_bookmark`.

## Design Decisions (Why)
- **Local HTTP MCP instead of stdio bridge (`nc` / wrapper script):** Works identically across Windows, macOS, and Linux without external netcat binaries or spawning extra bridge processes per harness session.
- **JSON-RPC 2.0 over HTTP with `204` for notifications:** Matches the MCP Streamable HTTP / JSON-RPC transport convention (`protocolVersion: '2024-11-05'`), allowing clients to send `notifications/initialized` without expecting a response body.

## Invariants & Gotchas
- **1-based line and column conversion:** `zolari_get_diagnostics` converts VS Code's 0-based `diag.range.start.line` and `character` to 1-based `line` and `column` to match editor display and `zolari_add_bookmark` coordinates.
- **`zolari_add_bookmark` line clamping:** Clamps `startLine >= 1` and `endLine >= startLine`; if `filePath` is unreadable or does not exist, still creates the bookmark with `lines: []`.
- **Token lifecycle:** `authToken` is generated once in the constructor and reused across `stop()`/`start()` calls on the same instance.
- **Strict URL match:** Only exact `req.url === '/mcp'` is accepted (query strings or trailing slashes return `404`).

## Change Coupling
- **Code siblings:** Wired in `src/extension.ts` into `HarnessSessionManager.setMcpServerProvider(() => ideMcpServer.getMcpServerConfig())`; consumes `BookmarkStore` (`src/stateStore/bookmarkStore.ts`) and `HarnessMcpServerConfig` (`src/harness/harnessTypes.ts`); serialized by adapters that support `capabilities.mcpServerInjection` (e.g., `src/harness/adapters/acpHarnessAdapter.ts`).

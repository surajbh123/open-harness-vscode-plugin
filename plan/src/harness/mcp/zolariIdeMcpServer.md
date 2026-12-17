# `src/harness/mcp/zolariIdeMcpServer.ts`

## Purpose
Local `127.0.0.1` HTTP JSON-RPC 2.0 MCP server auto-injected into connected agent harnesses (cross-platform without `nc`), protected by a per-session random Bearer token. Exposes Zolari Bookmarks and live VS Code Diagnostics directly to connected agents.

## Exports
- `ZolariIdeMcpServerDeps` — `{ bookmarkStore, diagnostics, onBookmarksChanged? }`
- `ZolariIdeMcpServer` (implements `vscode.Disposable`):
  - `start(): Promise<HarnessMcpServerConfig>` — binds on `127.0.0.1` ephemeral port and returns `{ name: 'zolari-ide', type: 'http', url, headers: { Authorization: 'Bearer ...' } }`.
  - `getMcpServerConfig(): HarnessMcpServerConfig | undefined`
  - `stop(): Promise<void>` / `dispose(): void`

## Exposed MCP Tools (`POST /mcp`)
- `zolari_list_bookmarks`: lists active bookmarks with optional `categoryId` / `tag` filters.
- `zolari_get_bookmark`: retrieves full lines, file path, range, tags, and note for a `bookmarkId`.
- `zolari_add_bookmark`: reads the target file range, creates a bookmark in `BookmarkStore`, and invokes `onBookmarksChanged()`.
- `zolari_get_diagnostics`: queries `vscode.languages.getDiagnostics()` with optional `filePath` and `severity` filters (capped at 100 entries).

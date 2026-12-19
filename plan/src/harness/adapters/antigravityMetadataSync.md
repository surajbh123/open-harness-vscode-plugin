---
source: src/harness/adapters/antigravityMetadataSync.ts
runtime: extension-host
layer: adapter
domain: harness
tier: standard
status: active
stability: internal
summary: Optional Connect HTTP+JSON client for Antigravity's local Language Server `ConversationService` to sync conversation titles, pins, stars, archives, and tags.
keywords: [antigravity, metadata-sync, connect-rpc, http-json, csrf, conversation-service]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - AntigravityConversationMetadata
  - AntigravityConversationPatch
  - AntigravityMetadataSyncOptions
  - AntigravityMetadataSync
depends_on: []
type_depends_on:
  - src/harness/harnessDiagnosticsChannel.ts
used_by_count: 1
used_by:
  - src/harness/index.ts
doc_hash: cd0fa2cbedf2
---

# `src/harness/adapters/antigravityMetadataSync.ts`

## Purpose
Optional Connect HTTP+JSON client for Antigravity's local Language Server `product.v1.ConversationService` (`ANTIGRAVITY_LS_ADDRESS` + `ANTIGRAVITY_CSRF_TOKEN`). Enables syncing conversation metadata (`title`, `pinned`, `starred`, `archived`, `tags`) when Zolari runs inside an Antigravity IDE environment.
- **Out of scope:** Streaming agent turns over ACP or `stream-json` (`src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`) and Zolari's local workspace thread persistence (`src/stateStore/conversationStore.ts`).

## Data Flow
`Caller` --> `AntigravityMetadataSync.{list,get,update,delete}Conversation()` --> `http.request` POST `/product.v1.ConversationService/<Method>` (Connect v1 JSON + `X-Codeium-Csrf-Token`) --> `Antigravity Local Language Server`

## Public Contract & References
### Behaviour & Side Effects
- `AntigravityMetadataSync.constructor(diagnostics?, options?)`: Reads `address` (`options.address ?? process.env.ANTIGRAVITY_LS_ADDRESS`), `csrfToken` (`options.csrfToken ?? process.env.ANTIGRAVITY_CSRF_TOKEN`), and `timeoutMs` (default `5_000` ms).
- `AntigravityMetadataSync.isAvailable()`: Returns `true` only when both `address` and `csrfToken` are non-empty.
- `AntigravityMetadataSync.listConversations()`: Returns `[]` when unavailable; otherwise calls `ListConversations`, normalizes each entry via `parseConversation()`, and filters out records without an `id`.
- `AntigravityMetadataSync.getConversation(conversationId)`: Returns `undefined` when unavailable or when no valid `id` is returned; otherwise calls `GetConversation`.
- `AntigravityMetadataSync.updateConversation(conversationId, patch)` / `deleteConversation(conversationId)`: Return `false` when unavailable; otherwise POST `UpdateConversation` / `DeleteConversation` and return `true` on HTTP 2xx.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `AntigravityConversationMetadata` | interface | _local / re-exported_ |
| `AntigravityConversationPatch` | interface | _local / re-exported_ |
| `AntigravityMetadataSyncOptions` | interface | _local / re-exported_ |
| `AntigravityMetadataSync` | class | _entry point / unused_ |
| `.constructor` | `(diagnostics?: HarnessDiagnosticsChannel, options?: AntigravityMetadataSyncOptions)` | *constructed via `AntigravityMetadataSync`* |
| `.isAvailable` | `() -> boolean` | _internal / unused_ |
| `.listConversations` | `() -> Promise<AntigravityConversationMetadata[]>` | _internal / unused_ |
| `.getConversation` | `(conversationId: string) -> Promise<AntigravityConversationMetadata \| undefined>` | _internal / unused_ |
| `.updateConversation` | `(conversationId: string, patch: AntigravityConversationPatch) -> Promise<boolean>` | _internal / unused_ |
| `.deleteConversation` | `(conversationId: string) -> Promise<boolean>` | _internal / unused_ |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`
- **External packages:** `http`
<!-- AUTO:DEPS:END -->

- **Subprocesses & External I/O:** Uses Node's `http.request` to POST Connect Protocol v1 JSON (`Content-Type: application/json`, `Connect-Protocol-Version: 1`, `X-Codeium-Csrf-Token`) to the local Antigravity Language Server address.
- **State & Storage:** Stateless HTTP client; reads `ANTIGRAVITY_LS_ADDRESS` and `ANTIGRAVITY_CSRF_TOKEN` environment variables when not passed via `options`.

## Error Handling
- **Throws:** `invokeConnect()` rejects on missing credentials, non-2xx HTTP status codes, network/socket errors, request timeouts (`DEFAULT_RPC_TIMEOUT_MS = 5_000`), or invalid JSON response bodies.
- **Surfaces to user:** Never invokes VS Code UI directly; public methods gracefully return empty/false values when `isAvailable()` is `false`, and propagate transport errors to callers when available.
- **Logging:** Logs non-2xx HTTP status warnings to optional `HarnessDiagnosticsChannel` under scope `'antigravity-metadata'` (never logs the CSRF token).

## Security
- **Secrets:** Transmits `X-Codeium-Csrf-Token` solely in the local HTTP request header and never logs it to `HarnessDiagnosticsChannel`.
- **Untrusted input:** Normalizes response payloads defensively in `parseConversation()` (`id` / `conversationId`, primitive type checks, filtering `tags` to strings).

## Invariants & Gotchas
- **HTTP-only transport:** `invokeConnect()` normalizes bare `host:port` addresses with `http://` and always uses Node's `http.request` (not `https.request`); passing an `https://` URL would still hit `http.request` on the parsed host/port.
- **Empty 2xx body handling:** Empty response bodies on HTTP 2xx resolve to `{}` so void RPCs (`UpdateConversation`, `DeleteConversation`) succeed cleanly.
- **Environment availability guard:** All four public CRUD methods short-circuit safely when `ANTIGRAVITY_LS_ADDRESS` or `ANTIGRAVITY_CSRF_TOKEN` is unset, keeping Zolari functional outside Antigravity IDE.

## Change Coupling
- **Code siblings:** Uses `HarnessDiagnosticsChannel` (`src/harness/harnessDiagnosticsChannel.ts`) for optional warning logs; complements `AcpHarnessAdapter` and `AgyStreamJsonAdapter` for Antigravity IDE integrations.

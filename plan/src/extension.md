---
source: src/extension.ts
runtime: extension-host
layer: activation
domain: core
tier: full
status: active
stability: public-api
summary: Extension entry point orchestrating activation, core store/harness wiring, local IDE MCP server startup, command registration, and clean deactivation teardown.
keywords: [activate, deactivate, entrypoint, bootstrap, commands, harness-discovery, mcp-server]
manifest_refs:
  - contributes.commands: Zolari.helloWorld, zolari.harness.login, zolari.harness.restart
activation_events:
  - onStartupFinished
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - activate
  - deactivate
depends_on:
  - src/chunkSelector/index.ts
  - src/constants.ts
  - src/harness/index.ts
  - src/stateStore/bookmarkStore.ts
  - src/stateStore/conversationStore.ts
  - src/ui/launcher/index.ts
  - src/ui/sidePanel/index.ts
  - src/utils/logger/logger.ts
used_by: []
doc_hash: a2439b3a5d10
---

# `src/extension.ts`

## Purpose
Serves as the VS Code extension entry point (`activate` and `deactivate`), instantiating shared stores and Universal Agent Harness services, registering the side panel, local IDE MCP server, chunk selector, launcher, and harness commands, and flushing/disposing resources on shutdown.
- **Out of scope:** Feature-internal UI rendering (`src/ui/sidePanel/sidePanelProvider.ts`), selection extraction (`src/chunkSelector/storeSelectedLines.ts`), and harness protocol transport (`src/harness/**`).

## Data Flow
`VS Code onStartupFinished` --> `activate(context)` --> `initLogger` + `BookmarkStore` / `ConversationStore` / `HarnessRegistry` / `HarnessSessionManager` --> `registerSidePanel` + `ZolariIdeMcpServer` + `registerChunkSelector` + `registerLauncher` --> non-blocking `bookmarkStore.initialize()` & `conversationStore.initialize() -> harnessRegistry.discoverAll() -> sidePanelProvider.notifyHarnessDiscoveryReady()`

## Public Contract & References
### Behaviour & Side Effects
- `activate(context)`: Synchronously constructs stores, registers commands (`Zolari.helloWorld`, `zolari.harness.login`, `zolari.harness.restart`), side panel, chunk selector, and launcher, pushes all disposables onto `context.subscriptions`, and kicks off three fire-and-forget async startup tasks (MCP server start, bookmark disk reload, conversation reload + CLI discovery).
- `deactivate()`: Concurrently flushes pending `activeBookmarkStore` writes and disposes all live child processes in `activeHarnessSessionManager`, clearing module-level references.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `activate` | `(context: vscode.ExtensionContext)` | _entry point / internal_ |
| `deactivate` | `() -> Promise<void>` | _entry point / internal_ |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal dependencies:**
  - `src/chunkSelector/index.ts` — `registerChunkSelector`
  - `src/constants.ts` — `COMMANDS`, `LOG_SCOPES`, `UI_TEXT`
  - `src/harness/index.ts` — `HarnessDiagnosticsChannel`, `HarnessRegistry`, `HarnessSessionManager`, `ZolariIdeMcpServer`
  - `src/stateStore/bookmarkStore.ts` — `BookmarkStore`
  - `src/stateStore/conversationStore.ts` — `ConversationStore`
  - `src/ui/launcher/index.ts` — `registerLauncher`
  - `src/ui/sidePanel/index.ts` — `openSidePanel`, `registerSidePanel`
  - `src/utils/logger/logger.ts` — `initLogger`, `logger`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** Registers `COMMANDS.HELLO_WORLD`, `COMMANDS.HARNESS_LOGIN` (QuickPick + terminal login), `COMMANDS.HARNESS_RESTART`; attaches disposables to `context.subscriptions`.
- **Subprocesses & External I/O:** Starts local `127.0.0.1` HTTP `ZolariIdeMcpServer`; triggers background local CLI probing via `harnessRegistry.discoverAll()`.
- **State & Storage:** Instantiates workspace-persisted `BookmarkStore` and `ConversationStore`; retains module-level `activeBookmarkStore` and `activeHarnessSessionManager` for `deactivate()`.
- **Lifecycle & Disposables:** Pushes `harnessDiagnostics`, a wrapper `Disposable` calling `harnessSessionManager.dispose()`, `ideMcpServer`, and all command disposables to `context.subscriptions`.

## Error Handling
- **Throws:** Neither `activate` nor background startup chains reject unhandled promises; background `.catch()` handlers route errors to `harnessDiagnostics` or dev `logger`.
- **Surfaces to user:** `Zolari.helloWorld` and `zolari.harness.restart` call `vscode.window.showInformationMessage`.
- **Logging:** Dev `logger` (`LOG_SCOPES.EXTENSION`) and always-on `HarnessDiagnosticsChannel` (`'extension'`, `'mcp'`).

## Performance & Async Behaviour
- **Non-blocking activation:** `ideMcpServer.start()`, `bookmarkStore.initialize()`, and `conversationStore.initialize().then(() => harnessRegistry.discoverAll())` are intentionally unawaited so `activate()` returns immediately on `onStartupFinished`.

## Invariants & Gotchas
- **Activation budget:** Never `await` disk I/O, HTTP bind, or CLI discovery inside `activate()`.
- **Single-source bookmark store:** Passes the same `bookmarkStore` instance into `registerSidePanel`, `ZolariIdeMcpServer` (via `sidePanelProvider.getBookmarkStore()`), and `registerChunkSelector` so editor selections, UI actions, and MCP writes stay synchronized.
- **Shutdown cleanup:** `deactivate()` must flush `BookmarkStore` and terminate `HarnessSessionManager` child processes so no orphaned agent CLIs survive VS Code reload/exit.

## Change Coupling
- **Manifest (`package.json`):** Command IDs (`Zolari.helloWorld`, `zolari.harness.login`, `zolari.harness.restart`) and `activationEvents` must match `package.json` and `src/constants.ts`.
- **Code siblings:** Changes to `registerSidePanel`, `registerChunkSelector`, or `registerLauncher` option signatures require matching wiring updates here.

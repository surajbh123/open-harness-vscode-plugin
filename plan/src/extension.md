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
  - contributes.commands: Zolari.helloWorld, Zolari.addResourceToChat, zolari.harness.login, zolari.harness.restart, zolari.logging.openLogsFolder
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
  - src/stateStore/conversationTitle.ts
  - src/stateStore/storage/index.ts
  - src/ui/launcher/index.ts
  - src/ui/sidePanel/context/index.ts
  - src/ui/sidePanel/index.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/stateStore/conversationSearchTypes.ts
used_by_count: 0
used_by: []
doc_hash: 130a8d110cef
---

# `src/extension.ts`

## Purpose
Serves as the VS Code extension entry point (`activate` and `deactivate`), instantiating shared stores and Universal Agent Harness services, registering the side panel, local IDE MCP server, chunk selector, launcher, and harness commands, and flushing/disposing resources on shutdown.
- **Out of scope:** Feature-internal UI rendering (`src/ui/sidePanel/sidePanelProvider.ts`), selection extraction (`src/chunkSelector/storeSelectedLines.ts`), and harness protocol transport (`src/harness/**`).

## Data Flow
`VS Code onStartupFinished` --> `activate(context)` --> `initLogger` + `BookmarkStore` / `ConversationStore` / `HarnessRegistry` / `HarnessSessionManager` --> `registerSidePanel` + `ZolariIdeMcpServer` + `registerChunkSelector` + `registerLauncher` --> non-blocking `bookmarkStore.initialize()` & `conversationStore.initialize() -> harnessRegistry.discoverAll() -> sidePanelProvider.notifyHarnessDiscoveryReady()`

## Public Contract & References
### Behaviour & Side Effects
- `activate(context)`: Synchronously constructs `WorkspaceStorageService`, `BookmarkStore`, `ConversationStore(context, workspaceStorageService)`, `HarnessRegistry`, and `HarnessSessionManager`, registers commands (`Zolari.helloWorld`, `Zolari.addResourceToChat`, `Zolari.newConversation`, `Zolari.searchConversations`, `Zolari.renameConversation`, `zolari.harness.login`, `zolari.harness.restart`, `zolari.logging.openLogsFolder`), side panel (passing `workspaceStorageService`), native `Drop to Attach` `TreeView` (`registerDropZoneTreeView`), chunk selector, and launcher, pushes disposables onto `context.subscriptions` (without any fire-and-forget `harnessSessionManager.dispose()`), and kicks off non-blocking async startup tasks.
- `deactivate()`: Executes a strict 3-phase `< 3,500 ms` shutdown sequence:
  1. Phase 1 (synchronous): `harnessSessionManager.prepareShutdownSync()` + `sidePanelProvider.flushPersistenceSync()`.
  2. Phase 2 (`2,200 ms` cap via `Promise.race`): parallel `Promise.allSettled` flushing `conversationStore.flush({ shutdownMode: true })`, `bookmarkStore.flush()`, and `workspaceStorageService.flush({ shutdownMode: true })`.
  3. Phase 3 (`600 ms` cap via `Promise.race`): parallel `harnessSessionManager.awaitProcessExit(500)` + `flushLogger()`, then `conversationStore.dispose()`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `activate` | `(context: vscode.ExtensionContext)` | _entry point / internal_ |
| `deactivate` | `() -> Promise<void>` | _entry point / internal_ |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/chunkSelector/index.ts` — `registerChunkSelector`
  - `src/constants.ts` — `COMMANDS`, `LOG_SCOPES`, `UI_TEXT`
  - `src/harness/index.ts` — `HarnessDiagnosticsChannel`, `HarnessRegistry`, `HarnessSessionManager`, `ZolariIdeMcpServer`
  - `src/stateStore/bookmarkStore.ts` — `BookmarkStore`
  - `src/stateStore/conversationStore.ts` — `ConversationStore`
  - `src/stateStore/conversationTitle.ts` — `escapeQuickPickCodicons`
  - `src/stateStore/storage/index.ts` — `WorkspaceStorageService`
  - `src/ui/launcher/index.ts` — `registerLauncher`
  - `src/ui/sidePanel/context/index.ts` — `registerDropZoneTreeView`
  - `src/ui/sidePanel/index.ts` — `openSidePanel`, `registerSidePanel`, `ZolariSidePanelProvider`
  - `src/utils/logger/logger.ts` — `flushLogger`, `getLogDirectoryPath`, `initLogger`, `logger`
- **Internal type-only dependencies:**
  - `src/stateStore/conversationSearchTypes.ts` — `ConversationSearchHit`
- **External packages:** `fs/promises`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** Registers `COMMANDS.HELLO_WORLD`, `COMMANDS.HARNESS_LOGIN` (QuickPick + terminal login), `COMMANDS.HARNESS_RESTART`, and `COMMANDS.OPEN_LOGS_FOLDER` (flushes buffered logs via `flushLogger()` and creates/opens workspace logs directory via `vscode.env.openExternal`); attaches disposables to `context.subscriptions`.
- **Subprocesses & External I/O:** Starts local `127.0.0.1` HTTP `ZolariIdeMcpServer`; triggers background local CLI probing via `harnessRegistry.discoverAll()`.
- **State & Storage:** Instantiates workspace-persisted `BookmarkStore` and `ConversationStore`; retains module-level `activeBookmarkStore` and `activeHarnessSessionManager` for `deactivate()`.
- **Lifecycle & Disposables:** Pushes `harnessDiagnostics`, a wrapper `Disposable` calling `harnessSessionManager.dispose()`, `ideMcpServer`, and all command disposables to `context.subscriptions`.

## Error Handling
- **Throws:** Neither `activate` nor background startup chains reject unhandled promises; background `.catch()` handlers route errors to `harnessDiagnostics` or dev `logger`.
- **Surfaces to user:** `Zolari.helloWorld` and `zolari.harness.restart` call `vscode.window.showInformationMessage`.
- **Logging:** Unified `logger` (`LOG_SCOPES.EXTENSION`) and secret-redacting `HarnessDiagnosticsChannel` facade (`'extension'`, `'mcp'`, routed into the same `logger`).

## Performance & Async Behaviour
- **Non-blocking activation:** `ideMcpServer.start()`, `bookmarkStore.initialize()`, and `conversationStore.initialize().then(() => harnessRegistry.discoverAll())` are intentionally unawaited so `activate()` returns immediately on `onStartupFinished`.

## Invariants & Gotchas
- **Activation budget:** Never `await` disk I/O, HTTP bind, or CLI discovery inside `activate()`.
- **Single-source bookmark store:** Passes the same `bookmarkStore` instance into `registerSidePanel`, `ZolariIdeMcpServer` (via `sidePanelProvider.getBookmarkStore()`), and `registerChunkSelector` so editor selections, UI actions, and MCP writes stay synchronized.
- **Shutdown cleanup:** `deactivate()` must flush `BookmarkStore`, terminate `HarnessSessionManager` child processes, and await `flushLogger()` so no orphaned agent CLIs survive or buffered log entries are lost on VS Code reload/exit.

## Change Coupling
- **Manifest (`package.json`):** Command IDs (`Zolari.helloWorld`, `zolari.harness.login`, `zolari.harness.restart`, `zolari.logging.openLogsFolder`) and `activationEvents` must match `package.json` and `src/constants.ts`.
- **Code siblings:** Changes to `registerSidePanel`, `registerChunkSelector`, or `registerLauncher` option signatures require matching wiring updates here.

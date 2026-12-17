# `src/extension.ts`

## Purpose
Main entry point for the **Zolari** VS Code extension (`activate` and `deactivate` lifecycle hooks).

## Responsibilities
- Initialize the dev logger via `initLogger(context)` (`src/utils/logger/logger.ts`) and log extension activation using `LOG_SCOPES.EXTENSION` (`src/constants.ts`).
- Instantiate persisted stores and Universal Agent Harness backend services:
  - `HarnessDiagnosticsChannel` (`"Zolari: Agent Harness"` always-on `LogOutputChannel`)
  - `BookmarkStore` (workspace-persisted bookmark store backed by `context.storageUri/bookmarks.json`)
  - `ConversationStore` (persisted multi-thread store)
  - `HarnessRegistry` (built-in presets, `zolari.harnesses` overrides, Workspace Trust `.zolari/harnesses.json`, and CLI auto-discovery)
  - `HarnessSessionManager` (session pooling, ~40 ms delta coalescing, and child-process lifecycle management)
- Register the Zolari Secondary Side Bar view provider via `registerSidePanel(context, { bookmarkStore, conversationStore, harnessRegistry, harnessSessionManager })` (`src/ui/sidePanel/index.ts`), injecting the persisted bookmark store and harness services for end-to-end streaming chat.
- Start `ZolariIdeMcpServer` (`src/harness/mcp/zolariIdeMcpServer.ts`) on `127.0.0.1` exposing Zolari Bookmarks & VS Code Diagnostics, register its config provider via `harnessSessionManager.setMcpServerProvider(...)`, sync bookmarks on agent writes, and dispose it via `context.subscriptions`.
- Kick off non-blocking `bookmarkStore.initialize().then(() => sidePanelProvider.syncBookmarks(false))` so persisted bookmarks reload from disk on IDE startup and immediately sync to the side panel.
- Kick off non-blocking `conversationStore.initialize().then(() => harnessRegistry.discoverAll()).then(() => sidePanelProvider.notifyHarnessDiscoveryReady())` on activation so discovered CLIs are logged to `"Zolari: Agent Harness"` and immediately synced to the side panel without delaying extension startup.
- Register commands:
  - `COMMANDS.HELLO_WORLD` (`Zolari.helloWorld`) showing `UI_TEXT.HELLO_WORLD_MESSAGE`
  - `COMMANDS.HARNESS_LOGIN` (`zolari.harness.login`) presenting a QuickPick of enabled harnesses and opening an interactive login terminal via `harnessRegistry.openLoginTerminal()`
  - `COMMANDS.HARNESS_RESTART` (`zolari.harness.restart`) calling `harnessSessionManager.restartAllSessions()` and notifying the user
- Register the `chunkSelector` feature via `registerChunkSelector(context, ...)` and the plugin launcher UI via `registerLauncher(context)`.
- Implement `async deactivate(): Promise<void>` to flush pending `activeBookmarkStore` writes and cleanly dispose `activeHarnessSessionManager` on VS Code reload or shutdown.

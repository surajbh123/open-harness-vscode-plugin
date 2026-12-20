---
source: src/constants.ts
runtime: shared
layer: config
domain: core
tier: standard
status: active
stability: public-api
summary: Single source of truth for branding, command/view/storage IDs, UI copy, logger scopes/settings, and harness configuration keys shared across extension host and webview.
keywords: [constants, command-ids, view-ids, ui-text, log-scopes, logging-config, harness-config, storage-keys]
manifest_refs:
  - contributes.commands: Zolari.helloWorld, Zolari.addSelectionToChat, Zolari.addSelectionToBookmarks, Zolari.addResourceToChat, Zolari.openWindow, zolari.harness.login, zolari.harness.restart, zolari.logging.openLogsFolder
  - contributes.viewsContainers: secondarySidebar:zolari-side-panel
  - contributes.views: Zolari.sidePanelView, Zolari.dropZoneView
  - contributes.configuration: zolari.logging.enabled, zolari.harnesses
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - APP_NAME
  - LOGGING_CONFIG
  - COMMANDS
  - SELECTION_TARGETS
  - SelectionTarget
  - SELECTION_TARGET_LABELS
  - STATUS_BAR
  - SIDE_PANEL
  - TOP_BAR_ITEM_IDS
  - TOP_BAR_LABELS
  - DEFAULT_BOOKMARK_CATEGORY
  - BOOKMARKS_FILTER_IDS
  - BOOKMARK_STORAGE
  - WORKSPACE_STORAGE
  - COMPOSER_LIMITS
  - UI_TEXT
  - LOG_SCOPES
  - HARNESS_CONFIG
depends_on: []
used_by_count: 56
used_by:
  - src/chunkSelector/storeSelectedLines.ts
  - src/extension.ts
  - src/harness/adapters/agyStreamJsonAdapter.ts
  - src/harness/adapters/claudeStreamJsonAdapter.ts
  - src/harness/adapters/codexAppServerAdapter.ts
  - src/harness/adapters/cursorStreamJsonAdapter.ts
  - src/harness/adapters/gooseStreamJsonAdapter.ts
  - src/harness/adapters/vscodeLmAdapter.ts
  - src/harness/executableResolver.ts
  - src/harness/harnessDiagnosticsChannel.ts
doc_hash: d8c2172336a0
---

# `src/constants.ts`

## Purpose
Provides a zero-dependency central registry of string constants, identifiers, labels, storage keys, logger scopes, and default harness timeouts shared by both extension-host modules and browser-bundled webview scripts.
- **Out of scope:** Runtime VS Code API calls, dynamic configuration reading (`src/harness/harnessRegistry.ts`), and mutable UI/session state (`src/stateStore/**`).

## Public Contract & References
### Behaviour & Side Effects
- Pure constant definitions and the derived `SelectionTarget` union type; zero side effects.
- Groups exported tokens by domain: `APP_NAME`, `LOGGING_CONFIG`, `COMMANDS`, `SELECTION_TARGETS`, `SELECTION_TARGET_LABELS`, `STATUS_BAR`, `SIDE_PANEL`, `TOP_BAR_ITEM_IDS`, `TOP_BAR_LABELS`, `DEFAULT_BOOKMARK_CATEGORY`, `BOOKMARKS_FILTER_IDS`, `BOOKMARK_STORAGE`, `WORKSPACE_STORAGE`, `COMPOSER_LIMITS`, `UI_TEXT`, `LOG_SCOPES`, and `HARNESS_CONFIG`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `APP_NAME` | const | `src/utils/logger/logger.ts` |
| `LOGGING_CONFIG` | const | `src/utils/logger/logger.ts` |
| `COMMANDS` | const | `src/chunkSelector/storeSelectedLines.ts`, `src/extension.ts`, `src/ui/launcher/index.ts` |
| `SELECTION_TARGETS` | const | `src/chunkSelector/storeSelectedLines.ts` |
| `SelectionTarget` | type | `src/chunkSelector/storeSelectedLines.ts` |
| `SELECTION_TARGET_LABELS` | const | `src/chunkSelector/storeSelectedLines.ts` |
| `STATUS_BAR` | const | `src/ui/launcher/index.ts`, `src/ui/launcher/statusBar.ts` |
| `SIDE_PANEL` | const | `src/ui/sidePanel/bookmarksMessageHandler.ts`, `src/ui/sidePanel/components/topBar/client.ts`, `src/ui/sidePanel/components/topBar/config.ts`, `src/ui/sidePanel/context/dropZoneTreeView.ts`, `src/ui/sidePanel/conversationMessageHandler.ts`, `src/ui/sidePanel/harnessMessageHandler.ts`, `src/ui/sidePanel/index.ts`, `src/ui/sidePanel/sidePanelProvider.ts`, *(+1 more)* |
| `TOP_BAR_ITEM_IDS` | const | `src/ui/sidePanel/components/bookmarks/client.ts`, `src/ui/sidePanel/components/conversationHistory/client.ts`, `src/ui/sidePanel/components/promptInput/client.ts`, `src/ui/sidePanel/components/topBar/client.ts`, `src/ui/sidePanel/components/topBar/config.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `TOP_BAR_LABELS` | const | `src/ui/sidePanel/components/topBar/config.ts` |
| `DEFAULT_BOOKMARK_CATEGORY` | const | `src/stateStore/bookmarkStore.ts`, `src/ui/sidePanel/components/bookmarks/client/state.ts` |
| `BOOKMARKS_FILTER_IDS` | const | `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts`, `src/ui/sidePanel/components/bookmarks/client/state.ts`, `src/ui/sidePanel/components/bookmarks/client/toolbarController.ts`, `src/ui/sidePanel/components/bookmarks/markup.ts` |
| `BOOKMARK_STORAGE` | const | `src/stateStore/bookmarkStore.ts` |
| `WORKSPACE_STORAGE` | const | `src/stateStore/conversationSerializer.ts`, `src/stateStore/conversationStore.ts`, `src/stateStore/storage/workspaceStorageService.ts`, `src/ui/sidePanel/context/attachmentStagingService.ts`, `src/ui/sidePanel/harnessMessageHandler.ts` |
| `COMPOSER_LIMITS` | const | `src/stateStore/storage/workspaceStorageService.ts`, `src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts`, `src/ui/sidePanel/context/attachmentStagingService.ts` |
| `UI_TEXT` | const | `src/extension.ts`, `src/ui/sidePanel/components/bookmarks/config.ts`, `src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts`, `src/ui/sidePanel/components/conversationHistory/config.ts`, `src/ui/sidePanel/components/promptInput/client.ts`, `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`, `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts`, `src/ui/sidePanel/components/promptInput/client/contextTray/compactChipsRenderer.ts`, *(+5 more)* |
| `LOG_SCOPES` | const | `src/chunkSelector/storeSelectedLines.ts`, `src/extension.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/executableResolver.ts`, *(+24 more)* |
| `HARNESS_CONFIG` | const | `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/harnessRegistry.ts`, `src/harness/harnessSessionManager.ts`, `src/stateStore/conversationRuntimeRegistry.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

- **State & Storage:** Defines canonical persistence keys (`BOOKMARK_STORAGE`, `WORKSPACE_STORAGE`, `HARNESS_CONFIG.TRUSTED_COMMAND_HASHES_KEY`, `HARNESS_CONFIG.CONVERSATIONS_STATE_KEY`, `HARNESS_CONFIG.ACTIVE_CONVERSATION_STATE_KEY`).

## Invariants & Gotchas
- **Runtime boundary:** Must NEVER import `vscode` or Node built-in modules (`fs`, `path`, `crypto`, etc.), because browser webview client bundles (`tsconfig.webview.json`) import directly from this file.
- **Static manifest mirror:** VS Code requires static literal strings in `package.json`; renaming any ID in `COMMANDS`, `SIDE_PANEL`, `LOGGING_CONFIG`, or `HARNESS_CONFIG` breaks contribution wiring unless `package.json` is updated identically.
- **Persisted key stability:** Renaming `BOOKMARK_STORAGE` or `HARNESS_CONFIG.*_KEY` strings orphans existing user `workspaceState` / `globalState` / `bookmarks.json` data unless a migration is added.

## Change Coupling
- **Manifest (`package.json`):** `COMMANDS`, `SIDE_PANEL.CONTAINER_ID`, `SIDE_PANEL.VIEW_ID`, `LOGGING_CONFIG.FULL_SETTING_KEY`, and `HARNESS_CONFIG.SETTINGS_SECTION` / `HARNESSES_SETTING_KEY` must stay byte-for-byte identical to `package.json`.
- **High fan-in:** Imported across extension host and webview modules; check `used_by` / run symbol search before renaming or deleting any key.

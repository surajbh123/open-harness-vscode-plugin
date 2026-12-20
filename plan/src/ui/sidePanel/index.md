---
source: src/ui/sidePanel/index.ts
runtime: extension-host
layer: activation
domain: side-panel
tier: standard
status: active
stability: public-api
summary: Registers the Zolari Secondary Side Bar webview view provider, manages open/close/toggle visibility commands, and re-exports side-panel stores and component configs.
keywords: [side-panel, webview-view, registration, lifecycle, secondary-sidebar, barrel]
manifest_refs:
  - contributes.viewsContainers.secondarySidebar: zolari-side-panel
  - contributes.views: Zolari.sidePanelView
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - SIDE_PANEL_CONTAINER_ID
  - SIDE_PANEL_VIEW_ID
  - SIDE_PANEL_FOCUS_COMMAND
  - SIDE_PANEL_CLOSE_COMMAND
  - SidePanelOptions
  - registerSidePanel
  - openSidePanel
  - closeSidePanel
  - toggleSidePanel
  - BookmarkItem
  - BookmarkStore
  - ContextReference
  - ContextReferenceKind
  - ContextStore
  - FileContextReference
  - FolderContextReference
  - InlineMentionSpan
  - LinesContextReference
  - LineStore
  - SelectedLineChunk
  - MessageStore
  - PromptOptionValue
  - UserMessage
  - BookmarksConfig
  - DEFAULT_BOOKMARKS_CONFIG
  - DEFAULT_PROMPT_INPUT_CONFIG
  - PromptHeaderHint
  - PromptInputConfig
  - PromptOptionItem
  - PromptOptionVariant
  - DEFAULT_TOP_BAR_CONFIG
  - TopBarConfig
  - TopBarItem
  - TopBarItemVariant
  - SidePanelHarnessServices
  - ZolariSidePanelProvider
depends_on:
  - src/constants.ts
  - src/stateStore/bookmarkStore.ts
  - src/stateStore/context/index.ts
  - src/stateStore/lineStore.ts
  - src/stateStore/messageStore.ts
  - src/ui/sidePanel/components/bookmarks/index.ts
  - src/ui/sidePanel/components/promptInput/index.ts
  - src/ui/sidePanel/components/topBar/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/harness/index.ts
  - src/stateStore/conversationStore.ts
  - src/stateStore/storage/index.ts
used_by_count: 2
used_by:
  - src/extension.ts
  - src/ui/launcher/index.ts
doc_hash: 72e281a7e5d1
---

# `src/ui/sidePanel/index.ts`

## Purpose
Entry point and lifecycle manager for the Zolari Secondary Side Bar view (`registerSidePanel`, `openSidePanel`, `closeSidePanel`, `toggleSidePanel`) and public barrel re-exporting side-panel stores, component configs, and `ZolariSidePanelProvider`.
- **Out of scope:** Webview HTML shell, CSP, and message routing (`src/ui/sidePanel/sidePanelProvider.ts`), extension-level command wiring (`src/extension.ts`), and harness bridge messaging (`src/ui/sidePanel/harnessMessageHandler.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `registerSidePanel(context, options?)`: Creates a session-scoped `MessageStore`, defaults `bookmarkStore` to `options.bookmarkStore ?? new BookmarkStore(context)`, builds `SidePanelHarnessServices` (attaching `workspaceStorageService` and `storageUri: context.storageUri`) only when all three of `conversationStore`, `harnessRegistry`, and `harnessSessionManager` are provided, instantiates `ZolariSidePanelProvider`, registers it via `vscode.window.registerWebviewViewProvider(SIDE_PANEL_VIEW_ID, provider, { webviewOptions: { retainContextWhenHidden: true } })`, tracks `activeSidePanelProvider`, and pushes the registration, `provider`, and cleanup disposable onto `context.subscriptions`.
- `openSidePanel()` / `closeSidePanel()`: Execute VS Code built-in focus/close commands (`SIDE_PANEL_FOCUS_COMMAND` / `SIDE_PANEL_CLOSE_COMMAND`) via `vscode.commands.executeCommand`.
- `toggleSidePanel()`: Checks `activeSidePanelProvider?.isVisible()`; closes the Secondary Side Bar when visible, otherwise opens and focuses the Zolari view.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `SIDE_PANEL_CONTAINER_ID` | const | _local / re-exported_ |
| `SIDE_PANEL_VIEW_ID` | const | _local / re-exported_ |
| `SIDE_PANEL_FOCUS_COMMAND` | const | _local / re-exported_ |
| `SIDE_PANEL_CLOSE_COMMAND` | const | _local / re-exported_ |
| `SidePanelOptions` | interface | _local / re-exported_ |
| `registerSidePanel` | `(context: vscode.ExtensionContext, options?: SidePanelOptions) -> ZolariSidePanelProvider` | `src/extension.ts` (`activate()`) |
| `openSidePanel` | `() -> Promise<void>` | `src/extension.ts` (`activate()`, `showSearchConversationsQuickPick()`) |
| `closeSidePanel` | `() -> Promise<void>` | _entry point / internal_ |
| `toggleSidePanel` | `() -> Promise<void>` | `src/ui/launcher/index.ts` (`registerLauncher()`) |

**Re-exports:**
- From `src/stateStore/bookmarkStore.ts`: `BookmarkItem`, `BookmarkStore`
- From `src/stateStore/context/index.ts`: `ContextReference`, `ContextReferenceKind`, `ContextStore`, `FileContextReference`, `FolderContextReference`, `InlineMentionSpan`, `LinesContextReference`
- From `src/stateStore/lineStore.ts`: `LineStore`, `SelectedLineChunk`
- From `src/stateStore/messageStore.ts`: `MessageStore`, `PromptOptionValue`, `UserMessage`
- From `src/ui/sidePanel/components/bookmarks/index.ts`: `BookmarksConfig`, `DEFAULT_BOOKMARKS_CONFIG`
- From `src/ui/sidePanel/components/promptInput/index.ts`: `DEFAULT_PROMPT_INPUT_CONFIG`, `PromptHeaderHint`, `PromptInputConfig`, `PromptOptionItem`, `PromptOptionVariant`
- From `src/ui/sidePanel/components/topBar/index.ts`: `DEFAULT_TOP_BAR_CONFIG`, `TopBarConfig`, `TopBarItem`, `TopBarItemVariant`
- From `src/ui/sidePanel/sidePanelProvider.ts`: `SidePanelHarnessServices`, `ZolariSidePanelProvider`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`, `SIDE_PANEL`
  - `src/stateStore/bookmarkStore.ts` — `BookmarkItem`, `BookmarkStore`
  - `src/stateStore/context/index.ts` — `ContextReference`, `ContextReferenceKind`, `ContextStore`, `FileContextReference`, `FolderContextReference`, `InlineMentionSpan`, `LinesContextReference`
  - `src/stateStore/lineStore.ts` — `LineStore`, `SelectedLineChunk`
  - `src/stateStore/messageStore.ts` — `MessageStore`, `PromptOptionValue`, `UserMessage`
  - `src/ui/sidePanel/components/bookmarks/index.ts` — `BookmarksConfig`, `DEFAULT_BOOKMARKS_CONFIG`
  - `src/ui/sidePanel/components/promptInput/index.ts` — `DEFAULT_PROMPT_INPUT_CONFIG`, `PromptHeaderHint`, `PromptInputConfig`, `PromptOptionItem`, `PromptOptionVariant`
  - `src/ui/sidePanel/components/topBar/index.ts` — `DEFAULT_TOP_BAR_CONFIG`, `TopBarConfig`, `TopBarItem`, `TopBarItemVariant`
  - `src/ui/sidePanel/sidePanelProvider.ts` — `SidePanelHarnessServices`, `ZolariSidePanelProvider`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/harness/index.ts` — `HarnessRegistry`, `HarnessSessionManager`
  - `src/stateStore/conversationStore.ts` — `ConversationStore`
  - `src/stateStore/storage/index.ts` — `WorkspaceStorageService`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.window.registerWebviewViewProvider`, `vscode.commands.executeCommand`; bound to view container `zolari-side-panel` and webview view `Zolari.sidePanelView` (`SIDE_PANEL_VIEW_ID`).
- **State & Storage:** Holds module-scoped singleton reference `activeSidePanelProvider`; passes `context.storageUri` through to `SidePanelHarnessServices` for image attachment staging.
- **Lifecycle & Disposables:** Pushes `providerDisposable`, `provider`, and a singleton-reset disposable into `context.subscriptions`.

## Invariants & Gotchas
- **`retainContextWhenHidden: true`:** Enabled on view registration so webview DOM, draft composer text, and streaming UI state survive Secondary Side Bar hide/show cycles without full reload.
- **All-or-nothing harness wiring:** `SidePanelHarnessServices` is only constructed when `conversationStore`, `harnessRegistry`, and `harnessSessionManager` are all supplied in `SidePanelOptions`; omitting any one runs the side panel in standalone message-store mode.
- **Single active provider tracking:** `toggleSidePanel()` relies on module-scoped `activeSidePanelProvider`, which is cleared by the subscription disposable when the provider is disposed.

## Change Coupling
- **Manifest (`package.json`):** `SIDE_PANEL_CONTAINER_ID` (`zolari-side-panel`) and `SIDE_PANEL_VIEW_ID` (`Zolari.sidePanelView`) in `src/constants.ts` must stay aligned with `contributes.viewsContainers.secondarySidebar` and `contributes.views` in `package.json`.
- **Code siblings:** Called by `src/extension.ts` during `activate()` and by toggle commands in `src/ui/launcher/index.ts`.

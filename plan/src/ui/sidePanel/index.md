# `src/ui/sidePanel/index.ts`

## Purpose
Entry point and lifecycle manager for the Zolari Secondary Side Bar view (`registerSidePanel`, `openSidePanel`, `closeSidePanel`, `toggleSidePanel`) and barrel exports for stores and component configs.

## Exports
- Constants: `SIDE_PANEL_CONTAINER_ID`, `SIDE_PANEL_VIEW_ID`, `SIDE_PANEL_FOCUS_COMMAND`, `SIDE_PANEL_CLOSE_COMMAND`.
- Interfaces: `SidePanelOptions` (`chatSelectionStore?`, `bookmarkStore?`, `conversationStore?`, `harnessRegistry?`, `harnessSessionManager?`).
- Stores & types: `BookmarkItem`, `BookmarkStore`, `ContextReference`, `ContextReferenceKind`, `ContextStore`, `FileContextReference`, `FolderContextReference`, `InlineMentionSpan`, `LinesContextReference`, `LineStore`, `SelectedLineChunk`, `MessageStore`, `PromptOptionValue`, `UserMessage`.
- Component configs & provider: `BookmarksConfig`, `DEFAULT_BOOKMARKS_CONFIG`, `DEFAULT_PROMPT_INPUT_CONFIG`, `PromptHeaderHint`, `PromptInputConfig`, `PromptOptionItem`, `PromptOptionVariant`, `DEFAULT_TOP_BAR_CONFIG`, `TopBarConfig`, `TopBarItem`, `TopBarItemVariant`, `SidePanelHarnessServices`, `ZolariSidePanelProvider`.
- Functions:
  - `registerSidePanel(context, options?)`: creates `MessageStore`, defaults `bookmarkStore` to `options.bookmarkStore ?? new BookmarkStore(context)`, and constructs `ZolariSidePanelProvider` (passing `SidePanelHarnessServices` including `storageUri: context.storageUri` when `conversationStore`, `harnessRegistry`, and `harnessSessionManager` are provided), registers `WebviewViewProvider` with `retainContextWhenHidden: true`, pushes both the view registration and `provider` onto `context.subscriptions`, and returns the provider.
  - `openSidePanel()`, `closeSidePanel()`, `toggleSidePanel()`.

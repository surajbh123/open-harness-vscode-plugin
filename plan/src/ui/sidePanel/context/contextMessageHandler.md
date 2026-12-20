---
source: src/ui/sidePanel/context/contextMessageHandler.ts
runtime: extension-host
layer: messaging
domain: context
tier: standard
status: active
stability: public-api
summary: Routes context-related webview messages on the extension host to workspace search, metadata resolution, clipboard image staging, QuickPick attachment, ContextStore, and IDE navigation.
keywords: [context, webview-messaging, image-staging, quick-pick, drag-and-drop, mention-picker]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ContextMessageHandlerDeps
  - handleContextWebviewMessage
depends_on:
  - src/chunkSelector/storeSelectedLines.ts
  - src/constants.ts
  - src/ui/sidePanel/context/attachmentStagingService.ts
  - src/ui/sidePanel/context/contextNavigator.ts
  - src/ui/sidePanel/context/contextSearchService.ts
  - src/ui/sidePanel/context/metadataResolver.ts
  - src/ui/sidePanel/context/workspaceIndex.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/stateStore/context/index.ts
  - src/stateStore/storage/index.ts
  - src/ui/sidePanel/components/promptInput/config.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/context/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: adf37c81e389
---

# `src/ui/sidePanel/context/contextMessageHandler.ts`

## Purpose
Routes all context-related webview messages (`searchContext`, `attachContextItem`, `attachDroppedUris`, `attachImageData`, `openImagePicker`, `attachPastedText`, `attachDroppedFileData`, `openAddContextPicker`, `removeContextItem`, `clearContextItems`, `openContextItem`, `openExternalUrl`) on the extension host, coordinating workspace search, metadata resolution, clipboard/dropped/picked image staging, large pasted text auto-file staging, native QuickPick attachment, `ContextStore` mutations, and IDE/external navigation.
- **Out of scope:** Non-context side panel messages (`src/ui/sidePanel/sidePanelProvider.ts`, `src/ui/sidePanel/bookmarksMessageHandler.ts`), search scoring (`src/ui/sidePanel/context/contextSearchService.ts`), file/URI metadata inspection (`src/ui/sidePanel/context/metadataResolver.ts`), and editor navigation primitives (`src/ui/sidePanel/context/contextNavigator.ts`).

## Data Flow
`Prompt Input Webview UI` --(msg: `WebviewToExtensionMessage`)--> `handleContextWebviewMessage()` --> `searchContext()` / `resolveContextAttachment()` / `resolveDroppedUri()` / `handleAttachImageData()` / `handleOpenAddContextPicker()` / `ContextStore` / `openContextItem()` --(msg: `contextSearchResults` / `contextItemAttached` / `syncAttachedContext()`)--> `Webview UI`

## Public Contract & References
### Behaviour & Side Effects
- `handleContextWebviewMessage(message, deps)`: Synchronously returns `true` for the 12 context/navigation message types and `false` otherwise; asynchronous operations are launched with `void` and delegate image staging (`attachBase64ImageData`), image picking (`openImagePickerAndAttach`), large-paste auto-file staging (`attachPastedTextAsFile`), and dropped/picked URI resolution (`attachResourceUrisToContext`) to `./attachmentStagingService.ts`.
- `openAddContextPicker` (`handleOpenAddContextPicker`): Displays a native `vscode.window.showQuickPick` flow for attaching a workspace file, workspace folder, active editor selection (`extractSelectedLineChunks`), image (`openImagePickerAndAttach`), or any file from the computer (`vscode.window.showOpenDialog` -> `attachResourceUrisToContext`), mutates `ContextStore`, syncs attached context, and emits `contextItemAttached`.
- `removeContextItem` / `clearContextItems`: Call `deps.syncAttachedContext()` only when `ContextStore` reports an actual removal.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ContextMessageHandlerDeps` | interface | _local / re-exported_ |
| `handleContextWebviewMessage` | `(message: WebviewToExtensionMessage, deps: ContextMessageHandlerDeps) -> boolean` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleWebviewMessage()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/chunkSelector/storeSelectedLines.ts` — `extractSelectedLineChunks`
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/ui/sidePanel/context/attachmentStagingService.ts` — `attachBase64ImageData`, `attachPastedTextAsFile`, `attachResourceUrisToContext`, `openImagePickerAndAttach`
  - `src/ui/sidePanel/context/contextNavigator.ts` — `openContextItem`, `openExternalUrl`
  - `src/ui/sidePanel/context/contextSearchService.ts` — `searchContext`
  - `src/ui/sidePanel/context/metadataResolver.ts` — `resolveContextAttachment`
  - `src/ui/sidePanel/context/workspaceIndex.ts` — `toWorkspaceRelativePath`, `WorkspaceIndex`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/stateStore/context/index.ts` — `ContextReference`, `ContextStore`
  - `src/stateStore/storage/index.ts` — `WorkspaceStorageService`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `ExtensionToWebviewMessage`, `WebviewToExtensionMessage`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.window.showQuickPick`, `vscode.window.activeTextEditor`, `vscode.window.showInformationMessage`.
- **Subprocesses & External I/O:** Delegates validated raster image staging to `deps.workspaceStorageService.stageImageAttachment()` under `<storageRoot>/attachments/_staging/` (never writing to `os.tmpdir()`).
- **State & Storage:** Mutates injected `ContextStore`; reads `WorkspaceIndex`.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `searchContext` | `{ requestId, trigger, query }` | `handleContextWebviewMessage()` |
| `webview -> host` | `attachContextItem` | `{ item, insertInline?, pendingMentionId? }` | `handleContextWebviewMessage()` |
| `webview -> host` | `attachDroppedUris` | `{ uris }` | `handleContextWebviewMessage()` |
| `webview -> host` | `attachImageData` | `{ displayName, mimeType, base64Data, width?, height? }` | `handleAttachImageData()` |
| `webview -> host` | `openImagePicker` | `{ conversationId? }` | `handleOpenImagePicker()` |
| `webview -> host` | `attachPastedText` | `{ conversationId?, text }` | `handleAttachPastedText()` |
| `webview -> host` | `attachDroppedFileData` | `{ conversationId?, displayName, content }` | `attachPastedTextAsFile()` |
| `webview -> host` | `openAddContextPicker` | `{}` | `handleOpenAddContextPicker()` |
| `webview -> host` | `removeContextItem` | `{ itemId }` | `handleContextWebviewMessage()` |
| `webview -> host` | `clearContextItems` | `{}` | `handleContextWebviewMessage()` |
| `webview -> host` | `openContextItem` | `{ kind, path, startLine?, endLine? }` | `handleContextWebviewMessage()` |
| `webview -> host` | `openExternalUrl` | `{ url }` | `handleContextWebviewMessage()` -> `openExternalUrl()` |
| `host -> webview` | `contextSearchResults` | `{ requestId, trigger, folders, files, lines }` | `deps.postToWebview()` |
| `host -> webview` | `contextItemAttached` | `{ item, insertInline, pendingMentionId? }` | `deps.postToWebview()` |

*(Also triggers `syncAttachedContext` outbound updates via the injected `deps.syncAttachedContext()` callback.)*

## Error Handling
- **Throws:** Does not throw synchronously from `handleContextWebviewMessage()`. All async dispatches (`searchContext`, `attachContextItem`, `attachDroppedUris`, `attachImageData`, `openAddContextPicker`) attach `.catch()` handlers so unexpected search or filesystem errors are captured cleanly instead of rejecting unobserved.
- **Surfaces to user:** `handleOpenAddContextPicker` calls `vscode.window.showInformationMessage` if the user chooses "Add Active Editor Selection" with no active editor or no selected lines.
- **Logging:** Uses `logger` under `LOG_SCOPES.WORKSPACE_CONTEXT` with lazy `() => ...` payloads: logs `debug` when staging clipboard/dropped images to disk and `error` when any async context handler rejects.

## Security
- **Untrusted input:** All webview message payloads are treated as untrusted.
- **Process / I/O hardening:** `handleAttachImageData` enforces a strict raster MIME allowlist, pre-decode 15 MiB cap, and magic-byte verification (`detectRasterImageMime`) before delegating content-addressed staging to `WorkspaceStorageService`. Inline `dataUrlPreview` is capped at `256 KiB` to avoid bloating webview messages/DOM.
- **URI filtering:** `attachDroppedUris` delegates every URI to `resolveDroppedUri`, which rejects non-`file:` schemes and `#` comment lines.

## Invariants & Gotchas
- **Out-of-order search protection:** `searchContext` echoes `message.requestId` and `message.trigger` in `contextSearchResults` so the webview can discard stale responses.
- **Pending inline mention reconciliation:** `attachContextItem` forwards `pendingMentionId` and `insertInline: message.insertInline ?? false` in `contextItemAttached` so the composer can replace a provisional inline mention token with the resolved item.
- **Multi-cursor QuickPick emission:** In `handleOpenAddContextPicker`'s `'selection'` branch, all extracted chunks are added to `ContextStore` and synced via `deps.syncAttachedContext()`, while `contextItemAttached` is emitted only for `added[0]`.
- **Content-addressed image staging:** Re-attaching an identical image overwrites the same `<sha256-16>.<ext>` path idempotently without creating duplicate staged files.

## Change Coupling
- **Code siblings:** Message shapes are defined in `src/ui/sidePanel/components/promptInput/config.ts` (`WebviewToExtensionMessage`, `ExtensionToWebviewMessage`) and handled on the webview side by `src/ui/sidePanel/components/promptInput/*`. Re-exported via `src/ui/sidePanel/context/index.ts` and wired by `src/ui/sidePanel/sidePanelProvider.ts`.

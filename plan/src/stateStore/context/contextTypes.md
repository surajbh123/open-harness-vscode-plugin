---
source: src/stateStore/context/contextTypes.ts
runtime: shared
layer: shared-types
domain: context
tier: standard
status: active
stability: public-api
summary: Browser-safe unified context reference types and path, mention, and deduplication helpers shared by host and webview.
keywords: [context, shared-types, mentions, deduplication, line-range, images]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ContextReferenceKind
  - ImageContextMimeType
  - ContextTrigger
  - ChatMessageRole
  - BaseContextReference
  - FolderContextReference
  - FileContextSource
  - FileContextReference
  - LinesContextReference
  - ImageContextReference
  - ContextReference
  - ContextSearchCandidate
  - ContextAttachmentCandidate
  - ContextNavigationTarget
  - InlineMentionSpan
  - getFileBaseName
  - formatLineRange
  - normalizePathForKey
  - getContextDedupeKey
  - extractSnippetPreview
  - formatMentionToken
depends_on: []
used_by_count: 36
used_by:
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/conversationHistoryTransfer.ts
  - src/harness/harnessSessionManager.ts
  - src/harness/harnessTypes.ts
  - src/harness/promptContextTranslator.ts
  - src/stateStore/context/contextStore.ts
  - src/stateStore/context/index.ts
  - src/stateStore/conversationSearchIndex.ts
  - src/stateStore/conversationSerializer.ts
  - src/stateStore/messageStore.ts
doc_hash: 75e9ec599bfd
---

# `src/stateStore/context/contextTypes.ts`

## Purpose
Defines the discriminated `ContextReference` data contracts (`folder`, `file`, `lines`, `image`), `ChatMessageRole` (`'user' | 'assistant' | 'system'`), mention/search/navigation payloads, and pure formatting and deduplication helpers shared identically by both the extension host and browser-bundled webview scripts.
- **Out of scope:** Stateful context storage (`src/stateStore/context/contextStore.ts`), workspace file/folder search (`src/ui/sidePanel/context/contextSearchService.ts`), and harness prompt serialization (`src/harness/promptContextTranslator.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `getFileBaseName(filePath)`: Strips trailing POSIX/Windows slashes and returns the final path segment (falling back to `filePath` if empty).
- `formatLineRange(startLine, endLine)`: Formats 1-based inclusive line ranges as `L46` when `startLine === endLine`, or `L46-50` otherwise.
- `normalizePathForKey(filePath)`: Converts backslashes to `/`, strips trailing slashes, and lowercases Windows drive-letter paths (`/^[a-zA-Z]:\//`) for deterministic cross-platform keys.
- `getContextDedupeKey(item)`: Computes canonical keys — `image:${sha256}` when `kind === 'image'` and `sha256` is present, `pasted:${sha256}` when `kind === 'file'`, `source === 'pasted'`, and `sha256` is present, `lines:${normalizedPath}:${start}-${end}` for line ranges (defaulting missing bounds to `1`), and `${kind}:${normalizedPath}` for folders/files (or images without `sha256`).
- `extractSnippetPreview(lines, note?, maxLength = 28)`: Prefers trimmed `note`, otherwise uses the first non-empty trimmed line from `lines`, truncating past `maxLength` with a trailing `…`.
- `formatMentionToken(item)`: Formats inline mention tokens as `@${relativePath || displayName}` for folders, `@${displayName}:L<range>` for line ranges with defined bounds, and `@${displayName}` otherwise.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ContextReferenceKind` | type | `src/ui/sidePanel/components/promptInput/config.ts` |
| `ImageContextMimeType` | type | `src/harness/promptContextTranslator.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/storage/pathSecurity.ts`, `src/stateStore/storage/storageTypes.ts`, `src/stateStore/storage/workspaceStorageService.ts`, `src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts`, `src/ui/sidePanel/context/attachmentStagingService.ts` |
| `ContextTrigger` | type | `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts`, `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts`, `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts`, `src/ui/sidePanel/components/promptInput/client/state/composerState.ts`, `src/ui/sidePanel/components/promptInput/config.ts`, `src/ui/sidePanel/context/contextSearchService.ts` |
| `ChatMessageRole` | type | `src/stateStore/conversationSerializer.ts`, `src/stateStore/messageTypes.ts` |
| `BaseContextReference` | interface | _local / re-exported_ |
| `FolderContextReference` | interface | `src/harness/promptContextTranslator.ts`, `src/stateStore/context/contextStore.ts` |
| `FileContextSource` | type | _local / re-exported_ |
| `FileContextReference` | interface | `src/harness/promptContextTranslator.ts`, `src/stateStore/context/contextStore.ts` |
| `LinesContextReference` | interface | `src/harness/promptContextTranslator.ts`, `src/stateStore/context/contextStore.ts`, `src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts` |
| `ImageContextReference` | interface | `src/stateStore/context/contextStore.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/storage/workspaceStorageService.ts`, `src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts` |
| `ContextReference` | type | `src/harness/conversationHistoryTransfer.ts`, `src/harness/harnessTypes.ts`, `src/harness/promptContextTranslator.ts`, `src/stateStore/context/contextStore.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/messageStore.ts`, `src/stateStore/messageTypes.ts`, `src/stateStore/storage/workspaceStorageService.ts`, *(+11 more)* |
| `ContextSearchCandidate` | interface | `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts`, `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts`, `src/ui/sidePanel/components/promptInput/client/state/composerState.ts`, `src/ui/sidePanel/components/promptInput/config.ts`, `src/ui/sidePanel/context/contextSearchService.ts` |
| `ContextAttachmentCandidate` | interface | `src/ui/sidePanel/components/promptInput/config.ts`, `src/ui/sidePanel/context/metadataResolver.ts` |
| `ContextNavigationTarget` | interface | `src/ui/sidePanel/context/contextNavigator.ts` |
| `InlineMentionSpan` | interface | `src/harness/harnessTypes.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/messageStore.ts`, `src/stateStore/messageTypes.ts`, `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts`, `src/ui/sidePanel/components/promptInput/config.ts` |
| `getFileBaseName` | `(filePath: string) -> string` | `src/stateStore/context/contextStore.ts` (`ContextStore.addLineChunks()`); `src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts` (`buildFilePillLabel()`); `src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts` (`formatFileRowLabel()`); `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`buildMessageElement()`); `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` (`renderToolCallCard()`); `src/ui/sidePanel/context/attachmentStagingService.ts` (`attachResourceUrisToContext()`, `openImagePickerAndAttach()`); *(+2 more files)* |
| `formatLineRange` | `(startLine: number, endLine: number) -> string` | `src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts` (`renderFileLinkPill()`); `src/ui/sidePanel/components/promptInput/client/contextTray/compactChipsRenderer.ts` (`formatChipLabel()`, `formatChipTitle()`); `src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts` (`buildInlineRefPill()`, `formatInlinePillLabel()`); `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`buildMessageElement()`); `src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts` (`formatReferenceLabel()`, `formatReferenceTitle()`); `src/ui/sidePanel/context/contextSearchService.ts` (`referenceToCandidate()`) |
| `normalizePathForKey` | `(filePath: string) -> string` | _entry point / internal_ |
| `getContextDedupeKey` | `(item: ...) -> string` | `src/stateStore/context/contextStore.ts` (`ContextStore.addItem()`, `ContextStore.removeItem()`); `src/ui/sidePanel/context/contextSearchService.ts` (`searchContext()`) |
| `extractSnippetPreview` | `(lines: readonly string[], note?: string, maxLength?) -> string` | `src/stateStore/context/contextStore.ts` (`ContextStore.addLineChunks()`); `src/ui/sidePanel/context/attachmentStagingService.ts` (`attachPastedTextAsFile()`); `src/ui/sidePanel/context/metadataResolver.ts` (`resolveContextAttachment()`) |
| `formatMentionToken` | `(item: ...) -> string` | `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts` (`selectCandidate()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- **Runtime boundary:** Must remain 100% free of `vscode` and Node-only imports; webview client bundles import directly from this file (not `src/stateStore/context/index.ts`).
- **Windows path normalization:** `normalizePathForKey` lowercases the entire path only when it starts with a Windows drive letter (`C:/...`), preserving case sensitivity on POSIX filesystems.
- **Image & pasted-file attachment metadata:** Image attachments deduplicate by content hash (`image:${sha256}`) and auto-converted large pasted files (`FileContextReference` with `source: 'pasted'`) deduplicate by `pasted:${sha256}` so duplicate pastes collapse cleanly. Both `ImageContextReference` and `FileContextReference` may carry `attachmentRelPath` (relative to `attachments/`), while `ImageContextReference` also carries transient `webviewUri` (computed on sync only, never persisted) and `missing` (when the backing file is absent on disk).
- **Binary/unreadable file sentinel:** `FileContextReference.lineCount` uses `-1` to signal binary or unreadable files.
- **1-based inclusive lines & exclusive mention end:** `LinesContextReference.startLine`/`endLine` are 1-based inclusive, whereas `InlineMentionSpan.start`/`end` are 0-based `[start, end)` character offsets into `message.text`.

## Change Coupling
- **Code siblings:** Consumed across `src/stateStore/context/contextStore.ts`, `src/stateStore/messageStore.ts`, `src/harness/promptContextTranslator.ts`, and side-panel webview/host context handlers under `src/ui/sidePanel/context/` and `src/ui/sidePanel/webview/`.
- **Re-exports:** Re-exported for extension-host callers via `src/stateStore/context/index.ts`.

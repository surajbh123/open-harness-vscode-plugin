---
source: src/stateStore/conversationStore.ts
runtime: extension-host
layer: state
domain: state
tier: standard
status: active
stability: public-api
summary: Workspace-persisted multi-thread conversation store splitting metadata in workspaceState and transcripts on disk.
keywords: [conversations, threads, state-store, persistence, workspace-state, transcripts]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ConversationThread
  - CreateConversationOptions
  - UpdateConversationMetadata
  - ConversationMementoContext
  - ConversationStorageBackend
  - ConversationStore
depends_on:
  - src/constants.ts
  - src/stateStore/conversationSerializer.ts
  - src/stateStore/conversationTitle.ts
  - src/stateStore/messageStore.ts
  - src/stateStore/storage/pathSecurity.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/stateStore/storage/storageTypes.ts
used_by_count: 8
used_by:
  - src/extension.ts
  - src/harness/harnessSessionManager.ts
  - src/stateStore/conversationRuntimeRegistry.ts
  - src/stateStore/conversationSearchIndex.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
  - src/ui/sidePanel/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 29f6b4a97c9d
---

# `src/stateStore/conversationStore.ts`

## Purpose
Persists multiple Zolari conversation threads and active thread selection across VS Code reloads using a durable v2 disk-authoritative architecture backed by `WorkspaceStorageService`: a lightweight metadata index at `<storageRoot>/conversations/index.json` (protected by a cross-process `.index.lock` advisory lockfile and single `.bak` recovery copy) and lazy-loaded per-thread v2 transcripts at `<storageRoot>/conversations/<id>.json`.
- **Out of scope:** High-frequency in-memory streaming delta updates for the active thread (`src/stateStore/messageStore.ts`), pure-Node transcript serialization/migration (`src/stateStore/conversationSerializer.ts`), and harness session connection/resume orchestration (`src/harness/harnessSessionManager.ts`).

## Data Flow
`SidePanel / MessageStore hooks` --> `ConversationStore.upsertMessage() / checkpointMessage()` --> `conversationSerializer.sanitizeMessageForDisk()` --> `WorkspaceStorageService.writeJsonAtomic(conversations/<id>.json)` (+ `conversations/index.json` under `.index.lock` on non-checkpoint writes)

## Public Contract & References
### Behaviour & Side Effects
- `initialize()`: Single-flight async initialization that awaits `storageService.initialize()`, loads disk-authoritative `conversations/index.json` (with `.bak` fallback) under `withConversationsIndexLock()`, migrates legacy v1 `workspaceState` (`zolari.conversations.index`) to v2 on disk while clearing the legacy key and recording `migrationVersion = 2`, merges any pre-init in-memory threads, and restores `activeThreadId` without eagerly reading every transcript file.
- `createThread(options?)`: Creates a lowercase UUID-backed thread (default title `'New chat'`, `titleSource: 'default' | 'manual'`), marks it active, persists both transcript and index, and emits `{ kind: 'created', conversationId }`.
- `loadThread(threadId)` / `getOrCreateActiveThread(defaultHarnessId?)`: Deduplicated lazy loader reading `<storageRoot>/conversations/<id>.json` with corrupt-file quarantine, v1->v2 migration, and crash recovery (`'streaming' -> 'interrupted'`), persisting repaired transcripts automatically.
- `setActiveThread(threadId)`: Loads the target thread, updates `activeThreadId`, persists `index.json` + tiny `ACTIVE_CONVERSATION_ID` pointer, and emits `{ kind: 'activeChanged', conversationId }`.
- `listThreads(options?)` / `listThreadMetadata(options?)`: Filters out `archived` threads unless `options?.includeArchived` is `true`, sorts `pinned` threads first and then by `updatedAt` descending.
- `updateThreadMetadata(threadId, patch)`: Updates `title`/`titleSource`, harness/session bindings, `lastModelId`/`lastModeId`/`lastEffortId`, `harnessSessions`, `lastContextWindow`, `pinned`, `archived`, and `tags`, persisting `index.json` (and `<id>.json` if `lastContextWindow` changed).
- `saveMessages(threadId, messages)` / `upsertMessage(threadId, message)`: Awaits `initialize()` and lazy transcript load (preventing pre-hydration overwrites), deep-clones messages, updates `messageCount` and `lastMessagePreview` (excluding `role === 'system'`), auto-derives `title` (`titleSource: 'auto'`) from the first user prompt while `titleSource === 'default'`, and persists `<id>.json` + `index.json`.
- `checkpointMessage(threadId, message)`: Durable 2 s mid-stream checkpoint writing ONLY `conversations/<id>.json` (skipping `index.json` and `workspaceState` to eliminate write amplification).
- `deleteThread(threadId)`: Tombstones `threadId` immediately to block queued zombie writes, waits for any in-flight write queue on `threadId`, deletes `<id>.json` and `attachments/<id>/`, persists `index.json`, and emits `{ kind: 'deleted', conversationId }`.
- `flush(options?)`: Drains all coalesced per-thread and index write queues cleanly, propagating `shutdownMode: true` for bounded 2-retry shutdown writes.
- `reloadIndexFromDisk()` + `startIndexWatcher()`: Watches `conversations/` with non-persistent `fs.watch` (250 ms debounce) to reload newer `index.json` revisions written by sibling VS Code windows while preserving local in-flight streaming turn counters and emitting `{ kind: 'reloaded' }`.
- `runOrphanGc(options?)`: Scheduled non-blocking after `initialize()` (and callable directly); re-reads fresh disk `conversations/index.json` first and deletes orphaned `<id>.json` transcripts and `attachments/<id>/` directories (excluding `_staging/` and known/active/loaded threads) older than `ORPHAN_GC_GRACE_MS` (24 hours).
- `dispose()`: Closes the `index.json` watcher, clears pending debounce/GC timers, and disposes `changeEmitter`.
- `onDidChange`: VS Code-compatible event emitting `ConversationChangeEvent` on mutations (implemented with a zero-VSCode-runtime emitter).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ConversationThread` | interface | `src/stateStore/conversationRuntimeRegistry.ts` |
| `CreateConversationOptions` | interface | _local / re-exported_ |
| `UpdateConversationMetadata` | interface | _local / re-exported_ |
| `ConversationMementoContext` | interface | _local / re-exported_ |
| `ConversationStorageBackend` | interface | _local / re-exported_ |
| `ConversationStore` | class | `src/extension.ts` (`activate()`, `module`, `showSearchConversationsQuickPick()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager`, `HarnessSessionManager.constructor()`); `src/stateStore/conversationSearchIndex.ts` (`ConversationSearchIndex.constructor()`); `src/ui/sidePanel/conversationMessageHandler.ts`; `src/ui/sidePanel/harnessMessageHandler.ts`; `src/ui/sidePanel/index.ts`; *(+1 more files)* |
| `.constructor` | `(context: ConversationMementoContext, storageService: ConversationStorageBackend)` | *constructed via `ConversationStore`* |
| `.onDidChange` | `readonly vscode.Event<ConversationChangeEvent>` | _internal / unused_ |
| `.initialize` | `() -> Promise<void>` | `src/extension.ts` (`activate()`, `showSearchConversationsQuickPick()`); `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleCreateConversation()`, `ConversationMessageHandler.handleDeleteConversation()`, `ConversationMessageHandler.handleExecuteLocalSlashCommand()`, `ConversationMessageHandler.handleRenameConversation()`, `ConversationMessageHandler.handleRequestRenameConversation()`, `ConversationMessageHandler.handleSearchConversations()`, +2); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.performHydration()`) |
| `.createThread` | `(options?: CreateConversationOptions) -> Promise<ConversationThread>` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.activateFallbackConversation()`, `ConversationMessageHandler.handleCreateConversation()`) |
| `.getActiveThread` | `() -> ConversationThread \| undefined` | _internal / unused_ |
| `.getActiveThreadId` | `() -> string \| undefined` | `src/extension.ts` (`runSearch()`); `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleCreateConversation()`, `ConversationMessageHandler.handleExecuteLocalSlashCommand()`, `ConversationMessageHandler.handleRenameConversation()`, `ConversationMessageHandler.handleRequestRenameConversation()`, `ConversationMessageHandler.handleSearchConversations()`, `ConversationMessageHandler.notifyConversationStatusChanged()`, +2) |
| `.loadThread` | `(threadId: string) -> Promise<ConversationThread \| undefined>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.activateConversation()`, `HarnessMessageHandler.ensureConversationHydrated()`) |
| `.getOrCreateActiveThread` | `(defaultHarnessId?: string) -> Promise<ConversationThread>` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleExecuteLocalSlashCommand()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.ensureActiveConversationId()`, `HarnessMessageHandler.performHydration()`) |
| `.getThread` | `(threadId: string) -> ConversationThread \| undefined` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.ensureSession()`, `HarnessSessionManager.handleAdapterEvent()`, `HarnessSessionManager.performEnsureSession()`, `HarnessSessionManager.sendPrompt()`) |
| `.getThreadMetadata` | `(threadId: string) -> ConversationThreadMetadataV2 \| undefined` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleCreateConversation()`, `ConversationMessageHandler.handleDeleteConversation()`, `ConversationMessageHandler.handleRequestRenameConversation()`, `ConversationMessageHandler.notifyConversationStatusChanged()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.resolveTargetHarnessId()`) |
| `.setActiveThread` | `(threadId: string) -> Promise<ConversationThread \| undefined>` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.activateFallbackConversation()`, `ConversationMessageHandler.handleSwitchConversation()`) |
| `.listThreads` | `(options?: { includeArchived?: boolean; }) -> readonly ConversationThread[]` | _internal / unused_ |
| `.listThreadMetadata` | `(options?: { includeArchived?: boolean; }) -> readonly ConversationThreadMetadataV2[]` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.activateFallbackConversation()`, `ConversationMessageHandler.handleRequestRenameConversation()`, `ConversationMessageHandler.notifyConversationStatusChanged()`, `ConversationMessageHandler.postTopBarMeta()`, `ConversationMessageHandler.syncConversationList()`) |
| `.updateThreadMetadata` | `(threadId: string, patch: UpdateConversationMetadata) -> Promise<ConversationThread \| undefined>` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`); `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleTogglePinConversation()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleHarnessEvent()`, `HarnessMessageHandler.handleSetHarnessOption()`) |
| `.renameThread` | `(threadId: string, rawTitle: string) -> Promise<ConversationThread \| undefined>` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleRenameConversation()`) |
| `.updateHarnessSessionWatermark` | `(threadId: string, record: PersistedHarnessSession) -> Promise<void>` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.persistPooledWatermark()`) |
| `.removeMessage` | `(threadId: string, messageId: string) -> Promise<boolean>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.emitOrCollapseSwitchDivider()`) |
| `.saveMessages` | `(threadId: string, messages: readonly ChatMessage[]) -> Promise<void>` | _internal / unused_ |
| `.upsertMessage` | `(threadId: string, message: ChatMessage) -> Promise<void>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handlePromptSubmission()`, `HarnessMessageHandler.persistMessageAsync()`) |
| `.checkpointMessage` | `(threadId: string, message: ChatMessage) -> Promise<void>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.checkpointMessageAsync()`) |
| `.deleteThread` | `(threadId: string) -> Promise<boolean>` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.commitPermanentDelete()`) |
| `.flush` | `(options?: AtomicWriteOptions) -> Promise<void>` | `src/extension.ts` (`deactivate()`) |
| `.dispose` | `() -> void` | `src/extension.ts` (`deactivate()`) |
| `.runOrphanGc` | `(options?: { nowMs?: number; graceMs?: number; }) -> ...` | _internal / unused_ |
| `.reloadIndexFromDisk` | `() -> Promise<boolean>` | _internal / unused_ |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`, `WORKSPACE_STORAGE`
  - `src/stateStore/conversationSerializer.ts` — `buildLastMessagePreview`, `isSubstantiveMessage`, `normalizeRecoveredMessages`, `parseConversationIndex`, `parseConversationTranscript`, `sanitizeMessageForDisk`
  - `src/stateStore/conversationTitle.ts` — `DEFAULT_THREAD_TITLE`, `deriveTitleFromMessage`, `sanitizeConversationTitle`
  - `src/stateStore/messageStore.ts` — `ChatMessage`, `cloneChatMessage`
  - `src/stateStore/storage/pathSecurity.ts` — `isValidConversationId`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/stateStore/storage/storageTypes.ts` — `AtomicWriteOptions`, `ConversationChangeEvent`, `ConversationThreadMetadataV2`, `ConversationTitleSource`, `PersistedConversationIndexV2`, `PersistedConversationTranscriptV2`, `PersistedHarnessSession`, `ReadJsonOptions` *(+1 more)*
- **External packages:** `crypto`, `fs`, `fs/promises`, `path`
- **External type-only packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `ExtensionContext.workspaceState`, `ExtensionContext.storageUri`.
- **Subprocesses & External I/O:** Reads, writes, and unlinks per-thread JSON files under `<context.storageUri.fsPath>/conversations/<threadId>.json` via `fs/promises`.
- **State & Storage:**
  - `workspaceState`: Thread metadata index under `HARNESS_CONFIG.CONVERSATIONS_STATE_KEY` (`zolari.conversations.index`) and active thread ID under `HARNESS_CONFIG.ACTIVE_CONVERSATION_STATE_KEY` (`zolari.conversations.activeId`).
  - Disk: Full `ChatMessage[]` transcripts under `storageUri/conversations/<id>.json` when `context.storageUri` is available; falls back to storing `inlineMessages` inside the `workspaceState` index in untitled/folderless workspaces.

## Error Handling
- **Throws:** Does not throw on missing thread IDs (returns `undefined`, `false`, or no-ops). Disk read/unlink errors are caught internally; `workspaceState.update` rejections propagate to callers.
- **Surfaces to user:** Silent — disk transcript write failures are logged as warnings without user-facing modals.
- **Logging:** Dev `logger` under `LOG_SCOPES.CONVERSATION_STORE` (`info` on `initialize()`; `warn` when writing a thread transcript file fails).

## Design Decisions (Why)
- **Split metadata index vs. per-thread transcript files:** Keeping only lightweight `ConversationThreadMetadata` in `workspaceState` prevents bloating VS Code's state DB as conversation histories grow, while `inlineMessages` preserves persistence when no workspace folder (`storageUri`) exists.
- **Auto-derived titles with `DEFAULT_THREAD_TITLE` sentinel:** Threads start titled `'New chat'` and automatically adopt a collapsed single-line slice of the first user prompt (max 60 chars + `…`) on first `saveMessages`/`upsertMessage`, without overwriting user-renamed titles.

## Invariants & Gotchas
- **Must call `initialize()` before use:** `initialize()` is idempotent via `this.initialized`; reading threads before `initialize()` resolves returns an empty map.
- **Shallow message cloning:** `cloneThread()`, `saveMessages()`, and `upsertMessage()` shallow-clone each `ChatMessage` (`{ ...msg }`); nested arrays like `toolCalls` or `attachedContext` are not deep-cloned.
- **Untitled workspace storage switch:** `persistIndex()` embeds `inlineMessages` only when `context.storageUri?.fsPath` is falsy; `loadThreadMessages()` always tries disk first before falling back to `meta.inlineMessages`.

## Change Coupling
- **Code siblings:** Persists `ChatMessage` from `src/stateStore/messageStore.ts` and uses `HARNESS_CONFIG.CONVERSATIONS_STATE_KEY` / `ACTIVE_CONVERSATION_STATE_KEY` and `LOG_SCOPES.CONVERSATION_STORE` from `src/constants.ts`.
- **Migration:** Changes to `ChatMessage` or `ConversationThreadMetadata` fields must remain backward-compatible with previously persisted `workspaceState` entries and `conversations/*.json` files.

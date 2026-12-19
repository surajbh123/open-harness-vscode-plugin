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
  - ConversationStore
depends_on:
  - src/constants.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/stateStore/messageStore.ts
used_by_count: 5
used_by:
  - src/extension.ts
  - src/harness/harnessSessionManager.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
  - src/ui/sidePanel/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 576f099fec69
---

# `src/stateStore/conversationStore.ts`

## Purpose
Persists multiple Zolari conversation threads and active thread selection across VS Code reloads, storing a lightweight metadata index in `ExtensionContext.workspaceState` and offloading per-thread `ChatMessage[]` transcripts to `ExtensionContext.storageUri/conversations/<id>.json`.
- **Out of scope:** High-frequency in-memory streaming delta updates for the active thread (`src/stateStore/messageStore.ts`) and harness session connection/resume orchestration (`src/harness/harnessSessionManager.ts`).

## Data Flow
`SidePanel / MessageStore` --> `ConversationStore.saveMessages() / upsertMessage()` --> `fs.writeFile(storageUri/conversations/<id>.json)` + `workspaceState.update(zolari.conversations.index & activeId)`

## Public Contract & References
### Behaviour & Side Effects
- `initialize()`: Idempotently loads `ConversationThreadMetadata[]` from `workspaceState` (`HARNESS_CONFIG.CONVERSATIONS_STATE_KEY`), reads each thread's transcript from disk (falling back to `meta.inlineMessages`), restores `activeThreadId` from `HARNESS_CONFIG.ACTIVE_CONVERSATION_STATE_KEY` if still present in the loaded map, and logs summary counts.
- `createThread(options?)`: Creates a UUID-backed thread (default title `'New chat'`), marks it as `activeThreadId`, persists both transcript file and index, and returns a cloned snapshot.
- `getOrCreateActiveThread(defaultHarnessId?)`: Returns the cloned active thread if one exists, otherwise creates and persists a new thread bound to `defaultHarnessId`.
- `setActiveThread(threadId)`: Updates `activeThreadId` and persists `HARNESS_CONFIG.ACTIVE_CONVERSATION_STATE_KEY` in `workspaceState`; returns `undefined` if `threadId` does not exist.
- `listThreads(options?)`: Filters out `archived` threads unless `options?.includeArchived` is `true`, sorts `pinned` threads first and then by `updatedAt` descending, and returns cloned snapshots.
- `updateThreadMetadata(threadId, patch)`: Applies `title` (falling back to `'New chat'` if blank), `harnessId`, `externalSessionId`, `pinned`, and `archived`, bumps `updatedAt`, and persists the workspace index (does not rewrite the transcript JSON file).
- `saveMessages(threadId, messages)` / `upsertMessage(threadId, message)`: Replaces all messages or inserts/updates one message by `id`, auto-derives `thread.title` from the first non-empty user message (up to 60 characters with `…`) while `title === 'New chat'`, bumps `updatedAt`, and persists both transcript and index.
- `deleteThread(threadId)`: Removes the thread from the in-memory `Map`, clears `activeThreadId` if deleted, unlinks `storageUri/conversations/<id>.json` (ignoring missing files), and persists the updated index.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ConversationThread` | interface | _local / re-exported_ |
| `CreateConversationOptions` | interface | _local / re-exported_ |
| `UpdateConversationMetadata` | interface | _local / re-exported_ |
| `ConversationStore` | class | `src/extension.ts` (`activate()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager`, `HarnessSessionManager.constructor()`); `src/ui/sidePanel/harnessMessageHandler.ts`; `src/ui/sidePanel/index.ts`; `src/ui/sidePanel/sidePanelProvider.ts` |
| `.constructor` | `(context: vscode.ExtensionContext)` | *constructed via `ConversationStore`* |
| `.initialize` | `() -> Promise<void>` | `src/extension.ts` (`activate()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.hydrateConversationIfNeeded()`) |
| `.createThread` | `(options?: CreateConversationOptions) -> Promise<ConversationThread>` | _internal / unused_ |
| `.getActiveThread` | `() -> ConversationThread \| undefined` | _internal / unused_ |
| `.getOrCreateActiveThread` | `(defaultHarnessId?: string) -> Promise<ConversationThread>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.ensureActiveConversationId()`, `HarnessMessageHandler.hydrateConversationIfNeeded()`) |
| `.getThread` | `(threadId: string) -> ConversationThread \| undefined` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.ensureSession()`) |
| `.setActiveThread` | `(threadId: string) -> Promise<ConversationThread \| undefined>` | _internal / unused_ |
| `.listThreads` | `(options?: { includeArchived?: boolean; }) -> readonly ConversationThread[]` | _internal / unused_ |
| `.updateThreadMetadata` | `(threadId: string, patch: UpdateConversationMetadata) -> Promise<ConversationThread \| undefined>` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.ensureSession()`) |
| `.saveMessages` | `(threadId: string, messages: readonly ChatMessage[]) -> Promise<void>` | _internal / unused_ |
| `.upsertMessage` | `(threadId: string, message: ChatMessage) -> Promise<void>` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.handleAdapterEvent()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handlePromptSubmission()`, `HarnessMessageHandler.handleRunArenaCompare()`, `HarnessMessageHandler.recordErrorAssistantMessage()`) |
| `.deleteThread` | `(threadId: string) -> Promise<boolean>` | _internal / unused_ |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `HARNESS_CONFIG`, `LOG_SCOPES`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/stateStore/messageStore.ts` — `ChatMessage`
- **External packages:** `crypto`, `fs/promises`, `path`, `vscode`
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

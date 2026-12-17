# `src/stateStore/conversationStore.ts`

## Purpose
Persisted multi-thread conversation store backed by `ExtensionContext.workspaceState` (for the thread index and active thread ID) and `ExtensionContext.storageUri/conversations/<id>.json` (for full message transcripts when workspace storage is available, falling back to inline `workspaceState` persistence in untitled workspaces).

## Data Structures
- `ConversationThread`:
  - `id: string`
  - `title: string` (defaults to `'New chat'`, auto-derived from the first user message up to 60 characters)
  - `createdAt: number`, `updatedAt: number`
  - `harnessId?: string`, `externalSessionId?: string`
  - `pinned?: boolean`, `archived?: boolean`
  - `messages: ChatMessage[]`
- `CreateConversationOptions`: `{ title?, harnessId?, externalSessionId? }`
- `UpdateConversationMetadata`: `{ title?, harnessId?, externalSessionId?, pinned?, archived? }`

## API — `export class ConversationStore`
- `constructor(context: vscode.ExtensionContext)`
- `initialize(): Promise<void>` — loads persisted thread metadata from `workspaceState` and message transcripts from disk (or inline fallback).
- `createThread(options?: CreateConversationOptions): Promise<ConversationThread>` — creates, activates, and persists a new conversation thread.
- `getActiveThread(): ConversationThread | undefined` — returns a cloned snapshot of the active thread.
- `getOrCreateActiveThread(defaultHarnessId?: string): Promise<ConversationThread>` — returns the active thread or creates one if none exists.
- `getThread(threadId: string): ConversationThread | undefined` — returns a cloned thread by ID.
- `setActiveThread(threadId: string): Promise<ConversationThread | undefined>` — switches and persists the active thread ID.
- `listThreads(options?: { includeArchived?: boolean }): readonly ConversationThread[]` — lists threads sorted by `pinned` first, then `updatedAt` descending.
- `updateThreadMetadata(threadId: string, patch: UpdateConversationMetadata): Promise<ConversationThread | undefined>` — updates harness binding, external session ID, title, or pin/archive flags.
- `saveMessages(threadId: string, messages: readonly ChatMessage[]): Promise<void>` — replaces and persists all messages for a thread.
- `upsertMessage(threadId: string, message: ChatMessage): Promise<void>` — inserts or updates a single message in a thread and persists the transcript.
- `deleteThread(threadId: string): Promise<boolean>` — deletes the thread from memory, disk, and the workspace index.

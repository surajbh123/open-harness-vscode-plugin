# `src/stateStore/messageStore.ts`

## Purpose
In-memory message store in `stateStore` holding both user messages and live-streaming assistant turns for the active conversation thread, with streaming-safe mutation helpers that avoid high-frequency full-array logging during token deltas.

## Data Structures
- `PromptOptionValue = string | boolean`
- `ChatMessageStatus = 'streaming' | 'completed' | 'cancelled' | 'error'`
- `ToolCallKind = 'read' | 'edit' | 'command' | 'search' | 'mcp' | 'subagent' | 'other'`
- `ToolCallStatus = 'pending' | 'running' | 'completed' | 'failed'`
- `ToolCallLocation`: `{ path: string; line?: number }`
- `ToolCallDiff`: `{ filePath: string; oldText?: string; newText?: string; patch?: string }`
- `ToolCallRecord`: `{ toolCallId, kind, title, status, input?, output?, locations?, diff? }`
- `PlanStepRecord`: `{ title: string; status: string }`
- `MessageUsageRecord`: `{ inputTokens, cachedInputTokens, outputTokens, reasoningTokens?, costUsd? }`
- `ChatMessage`: unified message shape preserving all legacy `UserMessage` fields (`id`, `role`, `text`, `timestamp`, `selectedOptions`, `attachedSelections`, `attachedContext`, `inlineMentions`, `references`) plus optional harness turn metadata (`harnessId`, `externalSessionId`, `turnId`, `modelId`, `status`, `errorMessage`, `thoughts`, `toolCalls`, `planSteps`, `usage`).
- `UserMessage = ChatMessage` — backward-compatible type alias used by existing side-panel modules.
- `AddMessageContextOptions`, `AssistantPlaceholderMeta`, `MessageTurnStatePatch`.

## API — `export class MessageStore`
- `setOnMessageFinalized(listener?: (message: ChatMessage) => void): void` — registers an optional hook invoked whenever `finalizeMessage()` completes a turn.
- `addMessage(text, selectedOptions?, attachedSelections?, contextOptions?): ChatMessage` — trims `text`, normalizes `inlineMentions`, defensively clones context/selections, stores a `status: 'completed'` message, logs a compact summary via `logger.info(LOG_SCOPES.MESSAGE_STORE, ...)`, and throws if trimmed text is empty.
- `createAssistantPlaceholder(meta: AssistantPlaceholderMeta): ChatMessage` — creates and appends an empty `role: 'assistant'`, `status: 'streaming'` message without failing on empty text.
- `appendMessageDelta(messageId: string, kind: 'text' | 'thought', delta: string): void` — appends a streamed delta in place with zero per-delta logging.
- `updateMessageTurnState(messageId: string, patch: MessageTurnStatePatch): void` — defensively merges updated `toolCalls`, `planSteps`, `usage`, and `references` onto a stored message.
- `finalizeMessage(messageId: string, status: Exclude<ChatMessageStatus, 'streaming'>, errorMessage?: string): ChatMessage` — updates `status` and optional `errorMessage`, emits a single summary log entry, invokes `onMessageFinalized`, and returns the finalized message.
- `getMessageById(messageId: string): ChatMessage | undefined` — looks up a message by ID.
- `replaceMessages(messages: readonly ChatMessage[]): void` — replaces the active message list when hydrating a persisted conversation thread.
- `getMessages(): readonly ChatMessage[]` — returns a shallow copy of stored messages.
- `clearMessages(): void` — empties the store in place.

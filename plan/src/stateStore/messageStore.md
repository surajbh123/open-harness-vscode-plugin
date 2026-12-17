# `src/stateStore/messageStore.ts`

## Purpose
Central in-memory store in `stateStore` that collects and holds messages submitted by the user from the Zolari Side Panel prompt composer during the current session, including unified context snapshots and inline mention spans.

## Data Structure
```ts
export type PromptOptionValue = string | boolean;

export interface UserMessage {
  id: string;                                          // Unique message ID (crypto.randomUUID())
  role?: ChatMessageRole;                              // 'user' | 'assistant' (defaults to 'user')
  text: string;                                        // Trimmed message text
  timestamp: number;                                   // Unix timestamp in milliseconds (Date.now())
  selectedOptions?: Record<string, PromptOptionValue>; // Optional snapshot of active composer options
  attachedSelections?: SelectedLineChunk[];            // Legacy line-only selections snapshot
  attachedContext?: ContextReference[];                // Unified folder/file/lines context snapshot
  inlineMentions?: InlineMentionSpan[];                // Non-overlapping character spans linking text to context items
  references?: ContextReference[];                     // Quick-action references (e.g. assistant responses)
}

export interface AddMessageContextOptions {
  role?: ChatMessageRole;
  attachedContext?: readonly ContextReference[];
  inlineMentions?: readonly InlineMentionSpan[];
  references?: readonly ContextReference[];
}
```

## API — `export class MessageStore`
- `private readonly storedMessages: UserMessage[]` — session-scoped array storing each submitted message in insertion order.
- `addMessage(text: string, selectedOptions?: Record<string, PromptOptionValue>, attachedSelections?: readonly SelectedLineChunk[], contextOptions?: AddMessageContextOptions): UserMessage` — trims `text`, adjusts and validates `inlineMentions` offsets against leading whitespace trimming (dropping out-of-bounds or overlapping spans), defensively clones `attachedSelections`, `attachedContext`, and `references`, appends the message, logs via `logger.info('stateStore:messageStore', ...)`, and returns the stored `UserMessage`. Throws `Error('Cannot store an empty message.')` if trimmed text is empty.
- `getMessages(): readonly UserMessage[]` — returns a shallow copy of all stored messages.
- `clearMessages(): void` — empties the store in place.

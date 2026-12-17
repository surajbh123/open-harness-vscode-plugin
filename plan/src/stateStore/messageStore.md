# `src/stateStore/messageStore.ts`

## Purpose
Central in-memory store in `stateStore` that collects and holds messages submitted by the user from the Zolari Side Panel prompt composer during the current session.

## Data Structure
```ts
export type PromptOptionValue = string | boolean;

export interface UserMessage {
  id: string;                                          // Unique message ID (crypto.randomUUID())
  text: string;                                        // Trimmed user input text
  timestamp: number;                                   // Unix timestamp in milliseconds (Date.now())
  selectedOptions?: Record<string, PromptOptionValue>; // Optional snapshot of active composer options
  attachedSelections?: SelectedLineChunk[];            // Optional snapshot of editor selections attached to the message
}
```

## API — `export class MessageStore`
- `private readonly storedMessages: UserMessage[]` — session-scoped array storing each submitted message in insertion order.
- `addMessage(text: string, selectedOptions?: Record<string, PromptOptionValue>, attachedSelections?: readonly SelectedLineChunk[]): UserMessage` — trims `text`, creates a `UserMessage` with a unique `id`, current `timestamp`, optional shallow-copied `selectedOptions`, and optional cloned `attachedSelections` (omitted when empty), appends it to `storedMessages`, logs `{ message, messages: this.getMessages() }` via `logger.info('stateStore:messageStore', 'Stored user message', ...)` (emits to console, Output Channel, and dev log file in `__DEV__` builds), and returns the newly created `UserMessage`. Throws `Error('Cannot store an empty message.')` if the trimmed text is empty.
- `getMessages(): readonly UserMessage[]` — returns a shallow copy of all stored messages to prevent external mutation.
- `clearMessages(): void` — empties the store in place.

## Notes & Edge Cases
- Mirrors the design and immutability conventions of `src/stateStore/lineStore.ts` (`LineStore`).
- Whitespace-only submissions are rejected and not stored.

## Future Considerations
- Optionally persist messages across sessions using `context.workspaceState`.

---
source: src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts
runtime: webview
layer: webview-ui
domain: context
tier: standard
status: active
stability: internal
summary: Coordinates @, @F:, and @@ trigger detection, debounced searchContext IPC with stale-response filtering, keyboard navigation, and inline mention attachment.
keywords: [mention-picker, controller, debounce, request-id, keyboard-navigation, webview-ipc]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - MentionPickerController
  - createMentionPickerController
depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts
  - src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client.ts
  - src/ui/sidePanel/components/promptInput/client/mentionPicker/index.ts
doc_hash: 4354476fd03f
---

# `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts`

## Purpose
Orchestrates the floating `@`, `@F:`, and `@@` mention picker lifecycle in the webview: detects triggers on input, dispatches debounced `searchContext` requests with monotonic `requestId` tracking, filters stale host responses, handles keyboard navigation and outside-click dismissal, and inserts/attaches selected candidates.
- **Out of scope:** Text parsing and offset math (`src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts`), DOM rendering (`src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts`), and extension-host workspace/context search execution (`src/ui/sidePanel/context/contextSearchService.ts`, `src/ui/sidePanel/context/contextMessageHandler.ts`).

## Data Flow
`#prompt-input (input)` --> `handleInput()` --> `detectMentionTrigger()` --> `scheduleSearch() [60ms debounce]` --(msg: `searchContext`)--> `ContextMessageHandler` --(msg: `contextSearchResults`)--> `handleSearchResults()` --> `renderMentionPickerView()`

`Candidate Select (Enter/Tab/Mouse)` --> `selectCandidate()` --> `insertMentionToken()` + `onTextareaMutated()` + `closePicker()` --(msg: `attachContextItem`)--> `ContextMessageHandler` --(msg: `contextItemAttached`)--> `handleContextItemAttached()` --> `resolvePendingMentionId()`

## State Machine & Lifecycle
- **States:** `closed` -> `open-loading` (debounced/in-flight `searchContext`) -> `open-results` -> `closed`
- **Transitions & Guards:**
  - `closed` -> `open-loading`: `handleInput()` detects an active `@`/`@F:`/`@@` token; sets `state.picker.isOpen = true`, increments `state.picker.requestId`, renders immediately, and arms the 60ms timer.
  - `open-loading` -> `open-results`: `handleSearchResults()` accepts results **only** when `state.picker.isOpen && requestId === state.picker.requestId`; resets `activeIndex = 0` and re-renders.
  - `open-*` -> `closed`: triggered by no active trigger on `handleInput()`, `Escape`, `Tab` on empty results, candidate selection, outside `document` click, or explicit `closePicker()` (e.g., on form submit). Always cancels any pending `debounceTimer`.

## Public Contract & References
### Behaviour & Side Effects
- `createMentionPickerController(state, pickerEl, textarea, vscode, onTextareaMutated)`: Creates the controller closure, registers a `document` click listener for outside-click dismissal, and returns a `MentionPickerController`.
- `MentionPickerController.handleInput()`: Reconciles `state.trackedMentions` from `state.lastTextareaValue` to `textarea.value`, updates `state.lastTextareaValue`, and either closes the picker or opens/updates it and schedules a debounced search.
- `MentionPickerController.handleKeyDown(event)`: Returns `false` when closed. When open, consumes `Escape` (closes), `ArrowDown`/`ArrowUp` (wraps `activeIndex` across flattened candidates), `Enter`/`Tab` without `Shift` when candidates exist (selects active candidate), and `Tab` without `Shift` when empty (closes). Returns `false` for `Enter` when empty so normal composer submission/input is not trapped.
- `MentionPickerController.handleSearchResults(requestId, trigger, folders, files, lines)`: Drops responses whose `requestId` does not match `state.picker.requestId` or that arrive after close; otherwise updates picker buckets and re-renders.
- `MentionPickerController.handleContextItemAttached(item, pendingMentionId?)`: Resolves a temporary `pending-<N>` mention ID in `state.trackedMentions` to the host's deduplicated `ContextReference.id`.
- `MentionPickerController.closePicker()`: Clears any pending debounce timer unconditionally, then resets `state.picker` fields and hides the popover if open.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `MentionPickerController` | interface | _local / re-exported_ |
| `createMentionPickerController` | `(state, pickerEl, textarea, vscode, onTextareaMutated) -> MentionPickerController` | `src/ui/sidePanel/components/promptInput/client.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ContextReference`, `ContextSearchCandidate`, `ContextTrigger`, `formatMentionToken`
  - `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts` — `detectMentionTrigger`, `insertMentionToken`, `reconcileTrackedMentions`, `resolvePendingMentionId`
  - `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts` — `getFlattenedCandidates`, `renderMentionPickerView`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`, `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Mutates `state.picker`, `state.trackedMentions`, and `state.lastTextareaValue` in shared in-memory `ComposerState`; maintains private `debounceTimer` and `pendingMentionSeq` counters in closure scope.
- **Lifecycle & Disposables:** Attaches one `document.addEventListener('click', ...)` listener on creation with no `dispose()` hook; relies on webview document destruction for cleanup.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `searchContext` | `{ requestId, trigger, query }` | `scheduleSearch()` |
| `webview -> host` | `attachContextItem` | `{ item, insertInline: true, pendingMentionId }` | `selectCandidate()` |
| `host -> webview` | `contextSearchResults` | `{ requestId, trigger, folders, files, lines }` | `handleSearchResults()` (routed from `client.ts`) |
| `host -> webview` | `contextItemAttached` | `{ item, pendingMentionId }` | `handleContextItemAttached()` (routed from `client.ts`) |

## Performance & Async Behaviour
- **60ms search debounce (`SEARCH_DEBOUNCE_MS = 60`):** Coalesces rapid typing before posting `searchContext` to the extension host; closing the picker clears the timer immediately so cancelled triggers never fire unnecessary workspace searches.
- **Stale-response filtering:** Incrementing `state.picker.requestId` before scheduling and gating `handleSearchResults` on `requestId === state.picker.requestId` guarantees slow earlier responses cannot overwrite newer results or reopen a closed picker.

## Design Decisions (Why)
- **Optimistic inline insertion with `pendingMentionId`:** When selecting a workspace file/folder that has no existing `contextId`, the controller inserts the mention token immediately using `pending-<seq>` and reconciles it asynchronously upon `contextItemAttached`, eliminating input lag while still deduplicating IDs with the host store.
- **Lines basename normalization:** For `kind === 'lines'` candidates, `selectCandidate` derives the display name from the last segment of `relativePath` (falling back to `displayName`) so inline mention tokens stay concise (`@file.ts:10-20`).

## Invariants & Gotchas
- **Runtime boundary:** Never import `vscode` here; communicate with the extension host solely through the injected `VsCodeWebviewApi`.
- **Keyboard precedence:** `textareaController.ts` invokes `optionsController.handleKeyDown` and `slashPickerController.handleKeyDown` before `mentionPickerController.handleKeyDown`; `handleKeyDown` must return `true` only when it consumes the event.
- **Timer cancellation before early return:** `closePicker()` clears `debounceTimer` even if `!state.picker.isOpen`, preventing orphaned timers from posting `searchContext`.
- **Non-disposable document listener:** Calling `createMentionPickerController` more than once per webview lifetime would stack `document` click listeners; instantiate once in `client.ts`.

## Change Coupling
- **Code siblings:** Message payload contracts in `src/ui/sidePanel/components/promptInput/config.ts`, host handlers in `src/ui/sidePanel/context/contextMessageHandler.ts`, client message routing in `src/ui/sidePanel/components/promptInput/client.ts`, and textarea hook wiring in `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts`.

---
source: src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: public-api
summary: Manages prompt textarea auto-resizing, Send/Stop button toggling, keyboard coordination with pickers, clipboard image paste, and prompt submission.
keywords: [textarea-controller, send-stop-button, auto-resize, clipboard-image-paste, inline-mentions, keyboard-hooks]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - TextareaMentionHooks
  - TextareaDropdownHooks
  - TextareaController
  - createTextareaController
depends_on:
  - src/constants.ts
  - src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts
  - src/ui/sidePanel/components/promptInput/localSlashCommands.ts
type_depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client.ts
  - src/ui/sidePanel/components/promptInput/client/composer/index.ts
doc_hash: 2663b0fd6f6c
---

# `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts`

## Purpose
Manages prompt textarea auto-resizing (up to 160 px), Send (`↑`) vs. Stop (`■`) button state during active turns, `Enter`/`Shift+Enter` submission, `Escape` mid-turn cancellation, clipboard image pasting, and inline mention span serialization.
- **Out of scope:** Mention autocomplete parsing and UI (`client/mentionPicker/*`), slash command autocomplete (`client/slashPicker/*`), toolbar option dropdowns (`./optionsController.ts`), and drag-and-drop file/image ingestion (`client/contextTray/dropZoneHandler.ts`).

## State Machine & Lifecycle
- **Send/Stop button states:**
  - `activeTurn` active AND textarea empty -> **Stop mode** (`.is-stop`, enabled, stop icon `■`, tooltip `Stop generating (Esc)`). Submitting cancels the active turn.
  - `activeTurn` active AND textarea non-empty -> **Disabled Send mode** (`↑`, disabled; prevents mid-turn submission).
  - No `activeTurn` -> **Send mode** (`↑`, enabled iff trimmed textarea value is non-empty OR `state.attachedContext.length > 0`).
- **Keydown delegation priority:** `dropdownHooks.handleKeyDown` -> `slashHooks.handleKeyDown` -> `mentionHooks.handleKeyDown` -> `Escape` (cancels `state.harness.activeTurn`) -> `Enter` without `Shift` (calls `submitPrompt()`).

## Public Contract & References
### Behaviour & Side Effects
- `createTextareaController(state, promptForm, promptInput, sendButton, vscode, mentionHooks, dropdownHooks?, slashHooks?)`: Registers `submit` on `promptForm`, and `input`, `paste`, and `keydown` listeners on `promptInput`, then initializes button state via `updateSendButtonState()`.
- `autoResize()`: Resets `promptInput.style.height` to `'auto'` and sets it to `Math.min(promptInput.scrollHeight, 160) + 'px'`.
- `updateSendButtonState()`: Switches `#send-button` between Send (`↑`) and Stop (`■`) icons, disabled state, `.is-stop` class, and accessible labels based on `state.harness.activeTurn` and trimmed input text.
- `submitPrompt()`: When a turn is active and input is empty, calls `cancelActiveTurn()` (`cancelActiveTurn` IPC); when idle and either textarea is non-empty or `state.attachedContext.length > 0`, closes mention/slash/dropdown popups, filters `state.trackedMentions` into valid `inlineMentions`, posts `sendMessage`, dispatches `hk-prompt-message-sent` on `window` (so an open split-mode Bookmarks pane collapses to reveal the harness response), clears input/mention tracking state, resizes, refreshes `#send-button`, and restores focus to `promptInput`.
- Clipboard `paste` handler: Delegates to `handleComposerPaste(event, vscode, state.activeConversationId ?? undefined)` in `client/contextTray/attachmentIngestor.ts` for clipboard images, copied Explorer files/URIs, and large plain-text pastes.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `TextareaMentionHooks` | interface | _local / re-exported_ |
| `TextareaDropdownHooks` | interface | _local / re-exported_ |
| `TextareaController` | interface | _local / re-exported_ |
| `createTextareaController` | `(state, promptForm, promptInput, sendButton, vscode, mentionHooks, dropdownHooks?, slashHooks?) -> TextareaController` | `src/ui/sidePanel/components/promptInput/client.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `UI_TEXT`
  - `src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts` — `handleComposerPaste`
  - `src/ui/sidePanel/components/promptInput/localSlashCommands.ts` — `parseLocalSlashCommand`
- **Internal type-only dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `InlineMentionSpan`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`, `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->

- **Browser APIs:** `FileReader.readAsDataURL`, `ClipboardEvent`, `KeyboardEvent`, `SubmitEvent`.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `sendMessage` | `{ text, inlineMentions?, selectedOptions }` | `submitPrompt()` |
| `webview -> host` | `cancelActiveTurn` | `{ turnId }` | `cancelActiveTurn()` via Stop button submit or `Escape` |
| `webview -> host` | `attachImageData` | `{ displayName, mimeType, base64Data }` | `paste` event handler for clipboard image files |
| `webview -> host` | `attachPastedText` | `{ conversationId?, text }` | `paste` event handler when plain text exceeds large-paste char/line threshold |
| `webview <-> webview` | `hk-prompt-message-sent` (CustomEvent) | *(none)* | Dispatched on `window` by `submitPrompt()` after posting `sendMessage` |

## Invariants & Gotchas
- **Runtime boundary:** Webview-only module; never import `vscode`.
- **Input listener ordering:** On `input`, `autoResize()` and `updateSendButtonState()` execute before `slashHooks?.handleInput()` and `mentionHooks.handleInput()`.
- **Inline mention filtering:** Only tracked mentions with `span.end > span.start && span.contextId.length > 0` are included; the `inlineMentions` property is omitted from `sendMessage` when empty.
- **No mid-turn prompt send:** When `state.harness.activeTurn` is set and the textarea contains text, `submitPrompt()` returns early without sending or cancelling.
- **Shift+Enter newline preservation:** `Enter` with `event.shiftKey === true` is intentionally not intercepted so users can insert newlines.

## Change Coupling
- **Code siblings:** Wired in `src/ui/sidePanel/components/promptInput/client.ts` with `optionsController.ts`, `client/mentionPicker/mentionPickerController.ts`, and `client/slashPicker/slashPickerController.ts`; shares the supported image MIME list concept with `client/contextTray/dropZoneHandler.ts` and message contracts in `config.ts`.
- **Companion assets:** `.is-stop` and `.hk-send-btn` styles and textarea max-height (`160px`) live in `src/ui/sidePanel/components/promptInput/styles/layout.css`.

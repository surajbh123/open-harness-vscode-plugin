---
source: src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: full
status: active
stability: public-api
summary: Manages composer toolbar options, floating dropdown menus with keyboard navigation, harness readiness gating, and context-window telemetry.
keywords: [options-controller, harness-dropdown, model-selector, effort-selector, context-meter, compact-button, composer-toolbar]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - OptionsControllerElements
  - OptionsController
  - createOptionsController
depends_on:
  - src/constants.ts
type_depends_on:
  - src/stateStore/messageTypes.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
  - src/ui/sidePanel/components/promptInput/config.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client.ts
  - src/ui/sidePanel/components/promptInput/client/composer/index.ts
doc_hash: 2cd8dc3629ab
---

# `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`

## Purpose
Manages declarative composer toolbar controls (`+ Add`, `Agent`, `Default`, `Model`, `Effort`, settings, mic), the floating `#option-dropdown` menu with keyboard navigation, harness readiness gating, and live connection/context-window telemetry in `#hint-bar`.
- **Out of scope:** Initial HTML button/hint skeleton (`src/ui/sidePanel/components/promptInput/markup.ts`), prompt textarea and Send/Stop submission (`./textareaController.ts`), and extension-host harness discovery or connection lifecycle (`src/ui/sidePanel/harnessMessageHandler.ts`).

## State Machine & Lifecycle
- **Dropdown states:** `closed` (`state.openOptionDropdownId === null`) <-> `open(optionId)` (`'agent' | 'default' | 'efficiency' | 'effort' | <custom>`).
- **Harness readiness guard:** `isHarnessReady()` requires `Boolean(state.harness.activeHarnessId) && state.harness.connectionState === 'ready'`. While false, `efficiency` (Model) and `effort` (Effort) buttons render disabled with guidance tooltips, and any open `efficiency` or `effort` dropdown is automatically closed on `applyHarnessState()`.
- **Sibling pane coordination:** Syncs `body.hk-harness-dropdown-open` while the `agent` dropdown is open (blurring the Bookmarks bar), and dispatches `hk-prompt-message-sent` on `window` when `#compact-trigger-btn` submits `/compact` so an open split-mode Bookmarks pane collapses.
- **In-place live refresh:** When `applyHarnessState()` arrives while a dropdown is open (and still permitted), `openDropdown()` re-renders the menu in place so scanning spinners, per-harness connection test badges, and newly fetched model/mode/effort lists update live.

## Public Contract & References
### Behaviour & Side Effects
- `createOptionsController(state, elements, vscode, onDisplayModeChange)`: Seeds initial `state.optionValues`, syncs body harness classes, attaches delegated `click` on `elements.promptForm`, `click` on `elements.compactTriggerBtn`, and a `document`-level outside-click dismissal listener.
- `applyConfig(config)`: Updates `state.config`, updates `state.contextDisplayMode` (invoking `onDisplayModeChange()` when present), seeds missing option values, updates textarea placeholder and `#hint-bar` text/shortcut, and re-renders `#top-options`, `#footer-left-options`, and `#footer-right-actions`.
- `applyHarnessState(snapshot)`: Syncs `state.harness` and dropdown `state.optionValues` (`agent`, `default`, `efficiency`, `effort`), updates `#hint-status-dot` (`hk-status-dot--<connectionState>`), `#hint-text` (`formatConnectionStatus`), and `#context-meter` progress bar (`is-warning` >= 75%, `is-danger` >= 90%) alongside `#compact-trigger-btn` (visible >= 75%, hiding `#hint-shortcut` while the meter is shown; falls back to showing `usedK / sizeK` in `#hint-shortcut` if meter nodes are absent). Re-renders all option slots (omitting `effort` once ready if `effortLevels` is empty), syncs body classes, and closes or refreshes the active dropdown.
- `closeDropdown()`: Resets `state.openOptionDropdownId`, active entries, and `focusedIndex`, hides/clears `#option-dropdown`, and updates `.is-open`, `aria-expanded`, and body classes.
- `handleKeyDown(event)`: Intercepts `Escape`, wrapping `ArrowDown` / `ArrowUp` (scrolling focused rows with `scrollIntoView({ block: 'nearest' })`), and `Enter` when a dropdown is open; returns `true` when consumed.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `OptionsControllerElements` | interface | _local / re-exported_ |
| `OptionsController` | interface | _local / re-exported_ |
| `createOptionsController` | `(state, elements, vscode, onDisplayModeChange) -> OptionsController` | `src/ui/sidePanel/components/promptInput/client.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `UI_TEXT`
- **Internal type-only dependencies:**
  - `src/stateStore/messageTypes.ts` — `PromptOptionValue`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`, `VsCodeWebviewApi`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `HarnessItemConnectionStatus`, `HarnessStateSnapshot`, `PromptInputConfig`, `PromptOptionItem`
<!-- AUTO:DEPS:END -->

- **DOM & Event Listeners:** Delegated `click` on `elements.promptForm`, `click` on `elements.compactTriggerBtn`, `click` on `document` (outside-click close), `window` `hk-prompt-message-sent` CustomEvent dispatch on `/compact`, and mutations to `document.body.classList` (`hk-harness-dropdown-open`).

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `openAddContextPicker` | `{ conversationId? }` | Clicking `+ Add` (`optionId === 'add'`) |
| `webview -> host` | `openImagePicker` | `{ conversationId? }` | Clicking the Attach Image icon button (`optionId === 'image'`) |
| `webview -> host` | `refreshHarnesses` | `{}` | Agent dropdown header `Refresh` button |
| `webview -> host` | `testHarnessConnection` | `{ harnessId }` | Per-harness inline refresh/retry icon button |
| `webview -> host` | `selectHarness` | `{ harnessId }` | Selecting an available harness row in `agent` dropdown |
| `webview -> host` | `setHarnessOption` | `{ key: 'mode' \| 'model' \| 'effort', value }` | Selecting an entry in `default`, `efficiency`, or `effort` dropdown |
| `webview -> host` | `optionAction` | `{ optionId, value? }` | Toggling pill/icon options or selecting fallback static dropdown `choices` |
| `webview -> host` | `sendMessage` | `{ text: '/compact', selectedOptions }` | Clicking `#compact-trigger-btn` when no turn is active |

## Security
- **Webview hardening:** All dynamic strings (`displayName`, CLI `version`, `connectionError`, model/mode/effort labels and descriptions, hint telemetry) are written via `textContent` and `title`/`aria-label` attributes; `innerHTML` and `insertAdjacentHTML` are used solely for static SVG strings from `state.icons`.

## Invariants & Gotchas
- **Runtime boundary:** Webview-only module; never import `vscode`.
- **Available-only Agent list:** The `agent` dropdown filters `state.harness.availableHarnesses` to `status === 'available'` only; uninstalled or failed-discovery entries are omitted from selectable rows.
- **Toolbar ID to harness mapping:** Declarative option IDs map to live harness state as `agent` -> harness, `default` -> execution mode, `efficiency` -> model (falling back to static `option.choices` when `state.harness.models` is empty), and `effort` -> reasoning effort (hidden once ready if `effortLevels.length === 0`).
- **Active-turn guard on `/compact`:** Clicking `#compact-trigger-btn` returns early while `state.harness.activeTurn` is truthy so it cannot collide with a streaming turn.
- **Outside-click propagation:** Dropdown toggle buttons, header `Refresh`, inline test-connection buttons, and menu rows call `event.stopPropagation()` so the `document` click handler does not immediately dismiss the menu.

## Change Coupling
- **Code siblings:** Option IDs, `HarnessStateSnapshot`, and outbound message shapes must match `src/ui/sidePanel/components/promptInput/config.ts`, `markup.ts`, `textareaController.ts` (delegates `keydown` to `handleKeyDown`), and extension-host harness handlers.
- **Companion assets:** CSS classes and state modifiers (`.hk-option-dropdown*`, `.hk-context-meter*`, `.is-warning`, `.is-danger`, `.is-spinning`, `body.hk-harness-dropdown-open`) are coupled with `src/ui/sidePanel/components/promptInput/styles/optionDropdown.css`, `styles/layout.css`, and sibling Bookmarks styles.

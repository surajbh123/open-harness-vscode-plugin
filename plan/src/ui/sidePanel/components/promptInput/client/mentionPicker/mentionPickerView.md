---
source: src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts
runtime: webview
layer: webview-ui
domain: context
tier: standard
status: active
stability: internal
summary: Renders the floating mention-picker popover with categorized FOLDERS/FILES/LINES sections, ARIA listbox state, and XSS-safe candidate rows.
keywords: [mention-picker, popover, dom-renderer, aria-listbox, xss-safe, autocomplete]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getFlattenedCandidates
  - renderMentionPickerView
depends_on:
  - src/constants.ts
type_depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client/mentionPicker/index.ts
  - src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts
doc_hash: 63e58e42e601
---

# `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts`

## Purpose
Builds and updates the floating `#mention-picker` popover DOM above the composer with categorized `FOLDERS`, `FILES`, and `LINES` sections, empty states, keyboard hints, and synchronized ARIA listbox attributes on `#prompt-input`.
- **Out of scope:** Search request debouncing, state transitions, and keyboard event handling (`src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts`), trigger parsing (`src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts`), and popover CSS rules (`src/ui/sidePanel/components/promptInput/styles/mentionPicker.css`).

## Public Contract & References
### Behaviour & Side Effects
- `getFlattenedCandidates(state)`: Returns a single flat array ordered `[...folders, ...files, ...lines]` matching the exact vertical render order so keyboard index navigation aligns with visual rows.
- `renderMentionPickerView(pickerEl, textarea, state, onHoverIndex, onSelectCandidate)`:
  - When `!state.picker.isOpen`, adds `is-hidden` to `pickerEl`, clears children with `replaceChildren()`, sets `aria-expanded="false"`, and removes `aria-activedescendant` on `textarea`.
  - When open, removes `is-hidden`, rebuilds header (trigger badge + trigger-specific hint), scrollable body (non-empty `FOLDERS`, `FILES`, `LINES` sections or trigger-specific empty copy), and keyboard footer hints (`UI_TEXT.MENTION_FOOTER_*`).
  - Assigns each option `<button type="button" role="option">` a deterministic ID `hk-mention-option-${index}`, `aria-selected`, `data-index`, `mouseenter` hover sync (guarded by `state.picker.activeIndex !== currentIndex`), and `mousedown` selection (`event.preventDefault()` so clicking does not blur `#prompt-input`).
  - Syncs `textarea`'s `aria-expanded="true"` and `aria-activedescendant`, and calls `scrollIntoView({ block: 'nearest' })` on the active option.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getFlattenedCandidates` | `(state: ComposerState) -> ContextSearchCandidate[]` | `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts` (`handleKeyDown()`) |
| `renderMentionPickerView` | `(pickerEl, textarea, state, onHoverIndex, onSelectCandidate) -> void` | `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts` (`render()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `UI_TEXT`
- **Internal type-only dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ContextSearchCandidate`, `ContextTrigger`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`
<!-- AUTO:DEPS:END -->

- **DOM contract:** Expects `pickerEl` (`#mention-picker` with `role="listbox"`) and `textarea` (`#prompt-input` with `aria-controls="mention-picker"`) created by `src/ui/sidePanel/components/promptInput/markup.ts`.

## Security
- **Untrusted input:** Candidate `displayName`, `subtitle` (relative workspace paths or line snippets), and `badge` originate from workspace paths and saved notes; all are rendered strictly via `.textContent` to prevent HTML/XSS injection.
- **Webview hardening:** Only `iconWrap.innerHTML = state.icons[candidate.kind] ?? ''` uses `.innerHTML`, consuming trusted static SVG markup bootstrapped from `src/ui/sidePanel/components/promptInput/icons.ts`.

## Invariants & Gotchas
- **Runtime boundary:** Never import `vscode` in webview UI modules.
- **Section order lockstep:** `getFlattenedCandidates` and the `sections` array inside `renderMentionPickerView` must keep identical ordering (`FOLDERS` -> `FILES` -> `LINES`); changing one without the other breaks `ArrowUp`/`ArrowDown` selection mapping.
- **Focus preservation on click:** Option rows bind `mousedown` with `event.preventDefault()` instead of `click` so the textarea retains focus and caret position during candidate selection.
- **Full rebuild on activeIndex change:** Each render calls `pickerEl.replaceChildren()` and recreates row listeners; DOM listeners are garbage-collected automatically when detached, avoiding listener accumulation.

## Change Coupling
- **Code siblings:** `UI_TEXT.MENTION_*` copy constants in `src/constants.ts`, `ContextSearchCandidate` / `ContextTrigger` in `src/stateStore/context/contextTypes.ts`, and `renderMentionPickerView` callers in `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts`.
- **Companion assets:** `.hk-mention-*` and `.is-hidden` / `.is-active` class names in `src/ui/sidePanel/components/promptInput/styles/mentionPicker.css` and container `#mention-picker` / `#prompt-input` ARIA attributes in `src/ui/sidePanel/components/promptInput/markup.ts`.

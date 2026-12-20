---
source: src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerView.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Renders the floating slash-picker popover listing filtered harness-advertised slash commands with XSS-safe labels and keyboard highlight.
keywords: [slash-picker, slash-commands, popover, dom-renderer, xss-safe]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - SlashCommandEntry
  - renderSlashPickerView
depends_on:
  - src/constants.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client/slashPicker/index.ts
  - src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts
doc_hash: 1811b4242696
---

# `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerView.ts`

## Purpose
Renders the floating `#slash-picker` popover DOM above the prompt composer displaying filtered harness-advertised slash commands and skills, an empty-state message when no commands match, and keyboard/hover highlight state.
- **Out of scope:** Opening/closing lifecycle, filtering, and keyboard handling (`src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts`), trigger parsing (`src/ui/sidePanel/components/promptInput/client/slashPicker/slashParser.ts`), and shared popover styles (`src/ui/sidePanel/components/promptInput/styles/mentionPicker.css`).

## Public Contract & References
### Behaviour & Side Effects
- `renderSlashPickerView(pickerEl, commands, activeIndex, query, state, onSelect, onHover)`:
  - No-ops if `pickerEl` is `null`.
  - Clears `pickerEl` via `replaceChildren()`, builds a header (`/` trigger badge + query-aware hint), and builds a body with either an empty-state row or one `<button type="button" role="option" aria-selected="...">` row per command.
  - Normalizes each displayed command label to start with `'/'`, renders optional `cmd.description` as `.hk-mention-row-subtitle`, applies `.is-active` when `index === activeIndex`, binds `mouseenter` -> `onHover(index)` and `mousedown` -> `event.preventDefault(); onSelect(cmd)`, and removes `is-hidden` from `pickerEl`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `SlashCommandEntry` | interface | `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts` |
| `renderSlashPickerView` | `(pickerEl, promptInput, commands, activeIndex, query, state, onSelect, onHover) -> void` | `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts` (`render()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `UI_TEXT`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`
<!-- AUTO:DEPS:END -->

- **DOM contract:** Targets `#slash-picker` (`role="listbox"`) defined in `src/ui/sidePanel/components/promptInput/markup.ts` and reuses `.hk-mention-*` CSS classes from `src/ui/sidePanel/components/promptInput/styles/mentionPicker.css`.

## Security
- **Untrusted input:** Harness-advertised `cmd.name`, `cmd.description`, and user-typed `query` are rendered exclusively via `.textContent` to prevent XSS injection from external CLI/ACP slash-command metadata.
- **Webview hardening:** Only `iconSpan.innerHTML = state.icons.slash` uses `.innerHTML`, consuming trusted static SVG markup from `src/ui/sidePanel/components/promptInput/icons.ts`.

## Invariants & Gotchas
- **Runtime boundary:** Never import `vscode` in webview UI modules.
- **Show-only view:** `renderSlashPickerView` always removes `is-hidden` at the end; hiding and clearing `#slash-picker` on dismissal is owned by `slashPickerController.closePicker()`.
- **Focus preservation on click:** Row selection uses `mousedown` with `event.preventDefault()` so clicking a slash command does not steal focus from `#prompt-input`.
- **Re-renders on hover:** `mouseenter` calls `onHover(index)` unconditionally; callers should be aware this rebuilds the list via `replaceChildren()` on hover transitions.

## Change Coupling
- **Code siblings:** `SlashCommandEntry` shape matches `HarnessSlashCommand` in `state.harness.slashCommands` (`src/ui/sidePanel/components/promptInput/config.ts`) and is invoked by `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts`.
- **Companion assets:** Shares `.hk-mention-header`, `.hk-mention-body`, `.hk-mention-row`, `.hk-mention-empty`, and `.is-hidden`/`.is-active` styles in `src/ui/sidePanel/components/promptInput/styles/mentionPicker.css` and `#slash-picker` markup in `src/ui/sidePanel/components/promptInput/markup.ts`.

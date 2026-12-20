---
source: src/ui/sidePanel/components/promptInput/markup.ts
runtime: extension-host
layer: markup
domain: side-panel
tier: standard
status: active
stability: public-api
summary: Generates the initial HTML skeleton for the side-panel chat view, message list, floating pickers, telemetry hint bar, and prompt composer card.
keywords: [prompt-input, html-markup, composer-dom, chat-view, aria-listbox, html-escaping]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getPromptInputMarkup
depends_on:
  - src/constants.ts
  - src/ui/sidePanel/components/promptInput/config.ts
  - src/ui/sidePanel/components/promptInput/icons.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: c5c5c1fda852
---

# `src/ui/sidePanel/components/promptInput/markup.ts`

## Purpose
Generates the initial HTML markup for the Chat view (`#chat-view`), scrollable message list (`#message-list`), floating pickers (`#mention-picker`, `#slash-picker`, `#option-dropdown`), drag-and-drop telemetry header (`#hint-bar` with `#hint-status-dot`, `#context-meter`, and `#compact-trigger-btn`), and bottom-pinned prompt composer card (`#prompt-form` with `#chat-context-chips` and declarative option slots).
- **Out of scope:** Styling rules (`src/ui/sidePanel/components/promptInput/styles.ts` and `styles/*.css`), webview script bootstrapping (`src/ui/sidePanel/components/promptInput/script.ts`), and interactive DOM updates (`src/ui/sidePanel/components/promptInput/client.ts` and `client/*`).

## Public Contract & References
### Behaviour & Side Effects
- `getPromptInputMarkup(config?)`: Pure HTML string builder using `DEFAULT_PROMPT_INPUT_CONFIG` when omitted. Renders `topOptions`, `footerLeftOptions`, and `footerRightActions` via internal `renderOptionMarkup()` (skipping items with `enabled === false`, mapping `icon`, `dropdown`, `dashed`, and `pill` variants to `.hk-icon-btn`, `.hk-dropdown-btn`, `.hk-pill.hk-pill-dashed`, and `.hk-pill`, and injecting SVGs from `getPromptInputIconSvg()`).
- Emits the DOM element IDs required by the webview client: `#chat-view`, `#chat-thread-header`, `#message-list`, `#empty-state`, `#local-command-feedback`, `#mention-picker`, `#slash-picker`, `#option-dropdown`, `#composer-priority-banner`, `#composer-drop-zone`, `#hint-bar`, `#hint-status-dot`, `#hint-text`, `#context-meter`, `#context-meter-fill`, `#context-meter-label`, `#compact-trigger-btn`, `#hint-shortcut`, `#prompt-form`, `#chat-context-chips`, `#top-options`, `#prompt-input`, `#footer-left-options`, `#footer-right-actions`, and `#send-button`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getPromptInputMarkup` | `(config?: PromptInputConfig) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `UI_TEXT`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `DEFAULT_PROMPT_INPUT_CONFIG`, `PromptInputConfig`, `PromptOptionItem`
  - `src/ui/sidePanel/components/promptInput/icons.ts` — `getPromptInputIconSvg`
<!-- AUTO:DEPS:END -->

- **Runtime behavior:** Pure string builder executed on the extension host when assembling the side-panel webview HTML; performs no I/O or VS Code API calls.

## Security
- **Webview hardening:** Escapes all interpolated option IDs, labels, tooltips, placeholder text, empty-state text, drop hint text, and header hint values through internal `escapeHtml()` (`&`, `<`, `>`, `"`, `'`) to prevent HTML/attribute injection.
- **Icon SVG trust boundary:** Inline `<svg>` strings come strictly from the static `getPromptInputIconSvg()` lookup in `src/ui/sidePanel/components/promptInput/icons.ts`.

## Invariants & Gotchas
- **Required DOM IDs:** `client.ts` aborts webview bootstrap if `#message-list`, `#prompt-form`, `#prompt-input`, or `#send-button` are missing from the rendered markup.
- **Delegated option attributes:** Every option button must emit `data-option-id` and `data-variant` attributes so `optionsController.ts` can handle delegated clicks and sync dropdown open states.
- **Initial button state:** `#send-button` renders with `disabled` set by default until `textareaController.ts` evaluates input text and active-turn state.
- **Hidden-by-default overlays:** `#mention-picker`, `#slash-picker`, `#option-dropdown`, `#context-meter`, and `#compact-trigger-btn` render with `.is-hidden`; `#hint-bar` also adds `.is-hidden` when `config.headerHint` is absent.

## Change Coupling
- **Code siblings:** Renaming element IDs, `data-option-id`/`data-variant` attributes, or ARIA hooks requires matching updates in `src/ui/sidePanel/components/promptInput/client.ts`, `client/composer/optionsController.ts`, `client/composer/textareaController.ts`, `client/contextTray/compactChipsRenderer.ts`, `client/contextTray/dropZoneHandler.ts`, and `config.ts`.
- **Companion assets:** `.hk-*`, `.is-hidden`, and `.is-active` class names are shared with `src/ui/sidePanel/components/promptInput/styles.css` and `src/ui/sidePanel/components/promptInput/styles/*.css`.

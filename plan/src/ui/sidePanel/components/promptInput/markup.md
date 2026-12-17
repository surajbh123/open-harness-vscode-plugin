# `src/ui/sidePanel/components/promptInput/markup.ts`

## Purpose
Generates the HTML structure for the scrollable message list and bottom-pinned prompt composer card from a declarative `PromptInputConfig`.

## Exports
- `getPromptInputMarkup(config?: PromptInputConfig): string` — builds the HTML fragment (defaulting to `DEFAULT_PROMPT_INPUT_CONFIG`, with static labels, tooltips, and empty-state copy sourced from `UI_TEXT` in `src/constants.ts`) containing:
  - `#chat-view` (`.hk-panel-view`) wrapping:
    - `<main id="message-list">` with `#empty-state`.
    - `<section class="hk-composer-wrapper">` → `.hk-composer-outer` containing:
      - `#hint-bar` (gets `.is-hidden` when `config.headerHint` is absent; optional status dot, `#hint-text`, `#hint-shortcut`).
      - `#prompt-form` with `#chat-selection-chips`, `#top-options`, `<textarea id="prompt-input">`, `#footer-left-options`, `#footer-right-actions`, and circular `#send-button` (starts `disabled`, rendering the inline `arrow-up` SVG via `getPromptInputIconSvg('arrow-up')`).
  - `#bookmarks-view` (`.hk-panel-view.hk-bookmarks-view.is-hidden`) containing:
    - Bookmarks header with `#bookmarks-count` badge and `#clear-bookmarks-btn` (starts `.is-hidden`).
    - `#bookmarks-list` with `#bookmarks-empty-state`.

## Internal Helpers
- `escapeHtml(value: string): string` — escapes `&`, `<`, `>`, `"`, `'` for safe HTML attribute and text interpolation.
- `renderOptionMarkup(item: PromptOptionItem): string` — renders a single option button (`dashed`, `pill`, `dropdown`, or `icon`), omitting items where `enabled === false`, resolving option icons and dropdown chevrons via `getPromptInputIconSvg`, using string `value` as the dropdown display label when set, and applying `.is-active` only for `icon` and `pill` (not `dashed`) variants when `value === true`.

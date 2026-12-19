---
source: src/ui/sidePanel/components/promptInput/icons.ts
runtime: shared
layer: markup
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Inline SVG icon registry and lookup helper for promptInput toolbar, context chips, dropdowns, and turn cards.
keywords: [prompt-input, icons, svg, webview-markup]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - PROMPT_INPUT_ICONS
  - getPromptInputIconSvg
depends_on: []
used_by_count: 3
used_by:
  - src/ui/sidePanel/components/promptInput/index.ts
  - src/ui/sidePanel/components/promptInput/markup.ts
  - src/ui/sidePanel/components/promptInput/script.ts
doc_hash: 95fd9f4c2c66
---

# `src/ui/sidePanel/components/promptInput/icons.ts`

## Purpose
Centralizes inline SVG icon markup strings (`PROMPT_INPUT_ICONS`) and a safe lookup helper (`getPromptInputIconSvg`) shared by the host-side `markup.ts` builder and `promptInput` webview renderers with zero external icon dependencies.
- **Out of scope:** Icon sizing and spin/color styles (`src/ui/sidePanel/components/promptInput/styles/layout.css`, `optionDropdown.css`) and Bookmarks icons (`src/ui/sidePanel/components/bookmarks/icons.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `PROMPT_INPUT_ICONS`: Readonly map of 30 inline `<svg class="hk-icon ...">` strings (`plus`, `chat`, `code`, `monitor`, `shield`, `bolt`, `sliders`, `mic`, `chevron`, `arrow-up`, `folder`, `file`, `lines`, `paperclip`, `arrow-up-right`, `close`, `stop`, `check`, `terminal`, `alert`, `image`, `diff`, `slash`, `refresh`, `gauge`, `copy`, `download`, `clock`, `chart`, `file-text`).
- `getPromptInputIconSvg(icon?)`: Returns the registered SVG string for `icon`, or `''` when omitted or unknown.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `PROMPT_INPUT_ICONS` | const | `src/ui/sidePanel/components/promptInput/script.ts` |
| `getPromptInputIconSvg` | `(icon?: string) -> string` | `src/ui/sidePanel/components/promptInput/markup.ts` (`getPromptInputMarkup()`, `renderOptionMarkup()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

## Change Coupling
- **Code siblings:** Icon keys are referenced by `DEFAULT_PROMPT_INPUT_CONFIG` (`config.ts`), `markup.ts`, and `promptInput/client/*` renderers; CSS classes `.hk-icon`, `.hk-icon-xs`, and `.hk-chevron` are styled in `styles/layout.css`.

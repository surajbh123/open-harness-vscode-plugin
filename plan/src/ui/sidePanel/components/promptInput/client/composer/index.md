---
source: src/ui/sidePanel/components/promptInput/client/composer/index.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Barrel re-exporting composer toolbar options and textarea controllers for the promptInput webview client.
keywords: [composer, barrel-export, options-controller, textarea-controller, prompt-input]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - OptionsController
  - OptionsControllerElements
  - createOptionsController
  - TextareaController
  - TextareaDropdownHooks
  - TextareaMentionHooks
  - createTextareaController
depends_on:
  - src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts
  - src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/components/promptInput/client.ts
doc_hash: 387926c65e5e
---

# `src/ui/sidePanel/components/promptInput/client/composer/index.ts`

## Purpose
Barrel module re-exporting the composer toolbar options controller and prompt textarea controller symbols for `promptInput/client.ts`.
- **Out of scope:** Controller implementations (`./optionsController.ts` and `./textareaController.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`: `OptionsController`, `OptionsControllerElements`, `createOptionsController`
- From `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts`: `TextareaController`, `TextareaDropdownHooks`, `TextareaMentionHooks`, `createTextareaController`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts` — `createOptionsController`, `OptionsController`, `OptionsControllerElements`
  - `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts` — `createTextareaController`, `TextareaController`, `TextareaDropdownHooks`, `TextareaMentionHooks`
<!-- AUTO:DEPS:END -->

---
source: src/ui/sidePanel/components/promptInput/client/slashPicker/index.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Barrel re-exports for the floating / slash-command parser, view, and controller.
keywords: [slash-picker, slash-commands, barrel, autocomplete, webview]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ActiveSlashTrigger
  - detectSlashTrigger
  - SlashPickerController
  - createSlashPickerController
  - SlashCommandEntry
  - renderSlashPickerView
depends_on:
  - src/ui/sidePanel/components/promptInput/client/slashPicker/slashParser.ts
  - src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts
  - src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerView.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/components/promptInput/client.ts
doc_hash: d9498ab2bf71
---

# `src/ui/sidePanel/components/promptInput/client/slashPicker/index.ts`

## Purpose
Re-exports the public symbols of the floating `/` slash-command and skill picker module (`slashParser`, `slashPickerController`, and `slashPickerView`) for the prompt composer client.
- **Out of scope:** Trigger parsing (`src/ui/sidePanel/components/promptInput/client/slashPicker/slashParser.ts`), DOM rendering (`src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerView.ts`), and filtering/keyboard orchestration (`src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/promptInput/client/slashPicker/slashParser.ts`: `ActiveSlashTrigger`, `detectSlashTrigger`
- From `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts`: `SlashPickerController`, `createSlashPickerController`
- From `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerView.ts`: `SlashCommandEntry`, `renderSlashPickerView`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/slashPicker/slashParser.ts` — `ActiveSlashTrigger`, `detectSlashTrigger`
  - `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts` — `createSlashPickerController`, `SlashPickerController`
  - `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerView.ts` — `renderSlashPickerView`, `SlashCommandEntry`
<!-- AUTO:DEPS:END -->

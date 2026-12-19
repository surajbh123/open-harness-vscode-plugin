---
source: src/ui/sidePanel/components/conversationHistory/icons.ts
runtime: shared
layer: markup
domain: side-panel-host
tier: minimal
status: active
stability: internal
summary: Inline SVG icon registry for the Conversation History header, attention banner, and thread card actions.
keywords: [icons, svg, conversation-history]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - CONVERSATION_HISTORY_ICONS
depends_on: []
used_by_count: 3
used_by:
  - src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts
  - src/ui/sidePanel/components/conversationHistory/index.ts
  - src/ui/sidePanel/components/conversationHistory/markup.ts
doc_hash: 9607be053577
---

# `src/ui/sidePanel/components/conversationHistory/icons.ts`

## Purpose
Centralizes inline SVG icon strings (`plus`, `close`, `pin`, `edit`, `trash`, `alert`, `undo`, `chat`) shared by Conversation History markup and webview client rendering.

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `CONVERSATION_HISTORY_ICONS` | const | `src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts`, `src/ui/sidePanel/components/conversationHistory/markup.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

---
source: src/ui/sidePanel/components/bookmarks/icons.ts
runtime: shared
layer: markup
domain: bookmarks
tier: minimal
status: active
stability: public-api
summary: Centralizes inline SVG icon strings for the Bookmarks workspace header, toolbar, cards, and preview pane.
keywords: [bookmarks, icons, svg, webview-assets]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - BOOKMARKS_ICONS
depends_on: []
used_by_count: 4
used_by:
  - src/ui/sidePanel/components/bookmarks/client/listRenderer.ts
  - src/ui/sidePanel/components/bookmarks/client/previewPane.ts
  - src/ui/sidePanel/components/bookmarks/index.ts
  - src/ui/sidePanel/components/bookmarks/markup.ts
doc_hash: 3a04de8e4a4f
---

# `src/ui/sidePanel/components/bookmarks/icons.ts`

## Purpose
Centralizes the 14 lightweight inline SVG icon strings (`BOOKMARKS_ICONS`: `bookmark`, `search`, `folder`, `chevronDown`, `jump`, `trash`, `restore`, `codeFile`, `wordWrap`, `copy`, `check`, `note`, `chat`, `close`) shared by `markup.ts`, `client/listRenderer.ts`, and `client/previewPane.ts` with zero external asset dependencies.
- **Out of scope:** Icon dimensions, colors, and chevron rotation transitions (`src/ui/sidePanel/components/bookmarks/styles/layout.css`, `styles/list.css`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `BOOKMARKS_ICONS` | const | `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts`, `src/ui/sidePanel/components/bookmarks/client/previewPane.ts`, `src/ui/sidePanel/components/bookmarks/markup.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

## Change Coupling
- **Companion assets:** SVG classes `.hk-bm-icon` and `.hk-bm-chevron` are targeted by sizing and collapse-rotation rules in `src/ui/sidePanel/components/bookmarks/styles/layout.css` and `src/ui/sidePanel/components/bookmarks/styles/list.css`.

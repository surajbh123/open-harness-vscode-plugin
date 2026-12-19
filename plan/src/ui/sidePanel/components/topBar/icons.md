---
source: src/ui/sidePanel/components/topBar/icons.ts
runtime: extension-host
layer: markup
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Provides the inline SVG icon registry (plus, chat, history, bookmark, cloud, more) and lookup helper for the side panel topBar.
keywords: [top-bar, side-panel, icons, svg, markup]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - TOP_BAR_ICONS
  - getTopBarIconSvg
depends_on: []
used_by_count: 3
used_by:
  - src/ui/sidePanel/components/topBar/index.ts
  - src/ui/sidePanel/components/topBar/markup.ts
  - src/ui/sidePanel/components/topBar/script.ts
doc_hash: f1b2d6344691
---

# `src/ui/sidePanel/components/topBar/icons.ts`

## Purpose
Provides lightweight inline SVG icon strings (`TOP_BAR_ICONS`) and the `getTopBarIconSvg()` resolver for the `topBar` component with zero external font or asset dependencies.
- **Out of scope:** Top bar item definitions (`src/ui/sidePanel/components/topBar/config.ts`), button HTML markup (`src/ui/sidePanel/components/topBar/markup.ts`), and icon styling (`src/ui/sidePanel/components/topBar/styles.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `getTopBarIconSvg(icon?)`: Returns `''` when `icon` is missing or unknown, passes through trimmed strings starting with `<svg` directly to allow custom inline SVG icons, or resolves built-in keys (`plus`, `chat`, `history`, `bookmark`, `cloud`, `more`) from `TOP_BAR_ICONS`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `TOP_BAR_ICONS` | const | `src/ui/sidePanel/components/topBar/script.ts` |
| `getTopBarIconSvg` | `(icon?: string) -> string` | `src/ui/sidePanel/components/topBar/markup.ts` (`renderTopBarItemMarkup()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

## Change Coupling
- **Companion assets:** Every built-in SVG carries `class="hk-topbar-icon"`, styled by `src/ui/sidePanel/components/topBar/styles.css`.
- **Code siblings:** Icon key names must match the `icon` values configured in `src/ui/sidePanel/components/topBar/config.ts`; `TOP_BAR_ICONS` is also serialized into bootstrap JSON by `src/ui/sidePanel/components/topBar/script.ts` for `client.ts`.

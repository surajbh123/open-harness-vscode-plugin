---
source: src/ui/sidePanel/components/topBar/markup.ts
runtime: extension-host
layer: markup
domain: side-panel
tier: standard
status: active
stability: public-api
summary: Builds initial server-rendered HTML markup for the side panel top bar header from a declarative TopBarConfig.
keywords: [top-bar, markup, html, aria, xss-escaping]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getTopBarMarkup
depends_on:
  - src/ui/sidePanel/components/topBar/config.ts
  - src/ui/sidePanel/components/topBar/icons.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/topBar/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 3a96e79c4acd
---

# `src/ui/sidePanel/components/topBar/markup.ts`

## Purpose
Builds the initial server-rendered `<header id="hk-topbar" class="hk-topbar">` HTML markup for the side panel top bar from a declarative `TopBarConfig`, rendering the left title and right-aligned action buttons and vertical dividers.
- **Out of scope:** Client-side re-rendering and click handling (`src/ui/sidePanel/components/topBar/client.ts`), default item definitions (`src/ui/sidePanel/components/topBar/config.ts`), icon registry (`src/ui/sidePanel/components/topBar/icons.ts`), and styling (`src/ui/sidePanel/components/topBar/styles.css`).

## Public Contract & References
### Behaviour & Side Effects
- `getTopBarMarkup(config?)`: Pure HTML builder defaulting to `DEFAULT_TOP_BAR_CONFIG`. Skips items with `enabled === false`; renders `divider` items as `<span class="hk-topbar-divider" data-topbar-divider="..." role="separator" aria-orientation="vertical">`; renders `action`, `tab`, and `toggle` items as `<button type="button">` elements with `data-topbar-id`, `data-variant`, `title`, `aria-label`, `is-active` class when `active === true`, `aria-pressed` (for `tab` and `toggle` only), and inline SVG from `getTopBarIconSvg(item.icon)`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getTopBarMarkup` | `(config?: TopBarConfig) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/topBar/config.ts` — `DEFAULT_TOP_BAR_CONFIG`, `TopBarConfig`, `TopBarItem`
  - `src/ui/sidePanel/components/topBar/icons.ts` — `getTopBarIconSvg`
<!-- AUTO:DEPS:END -->

## Security
- **Webview hardening:** Internal `escapeHtml()` escapes `&`, `<`, `>`, `"`, and `'` for `config.title`, `item.id`, and resolved tooltips (`item.tooltip ?? item.label ?? item.id`). Icon markup from `getTopBarIconSvg()` is interpolated directly as trusted SVG.

## Invariants & Gotchas
- **DOM parity with client:** Element IDs (`#hk-topbar`, `#hk-topbar-title`, `#hk-topbar-actions`), `data-topbar-id`, `data-variant`, and `data-topbar-divider` attributes must remain identical to `buildTopBarNode()` in `src/ui/sidePanel/components/topBar/client.ts` so server-rendered HTML and runtime re-renders behave identically.
- **ARIA pressed semantics:** Only `tab` and `toggle` variants emit `aria-pressed`; stateless `action` buttons omit it.

## Change Coupling
- **Code siblings:** `src/ui/sidePanel/components/topBar/client.ts` (delegated event selectors and dynamic DOM reconstruction) and `src/ui/sidePanel/components/topBar/config.ts` (`TopBarConfig`, `TopBarItem`).
- **Companion assets:** `src/ui/sidePanel/components/topBar/styles.css` (`.hk-topbar`, `.hk-topbar-title`, `.hk-topbar-actions`, `.hk-topbar-btn`, `.is-active`, `.hk-topbar-divider`).

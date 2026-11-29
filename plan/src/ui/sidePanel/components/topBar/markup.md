# `src/ui/sidePanel/components/topBar/markup.ts`

## Purpose
Builds the initial server-rendered HTML markup for the side panel `<header class="hk-topbar">` from a declarative `TopBarConfig`. Renders the left title and injects all enabled right-side buttons and vertical dividers.

## Exports
- `getTopBarMarkup(config: TopBarConfig = DEFAULT_TOP_BAR_CONFIG): string` — escapes text/attributes safely, skips items with `enabled === false`, renders dividers as `<span class="hk-topbar-divider" role="separator">`, and renders action/tab/toggle items as `<button>` elements with `data-topbar-id`, `data-variant`, `aria-label`, `aria-pressed` (for tabs/toggles), and `is-active` class.

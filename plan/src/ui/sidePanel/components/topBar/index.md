---
source: src/ui/sidePanel/components/topBar/index.ts
runtime: extension-host
layer: webview-host
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Barrel entry point for the side panel topBar component re-exporting config, icons, markup, script, and styles builders.
keywords: [top-bar, side-panel, barrel, webview-component]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - DEFAULT_TOP_BAR_CONFIG
  - TopBarConfig
  - TopBarExtensionToWebviewMessage
  - TopBarItem
  - TopBarItemVariant
  - TopBarWebviewToExtensionMessage
  - TOP_BAR_ICONS
  - getTopBarIconSvg
  - getTopBarMarkup
  - getTopBarScript
  - getTopBarStyles
depends_on:
  - src/ui/sidePanel/components/topBar/config.ts
  - src/ui/sidePanel/components/topBar/icons.ts
  - src/ui/sidePanel/components/topBar/markup.ts
  - src/ui/sidePanel/components/topBar/script.ts
  - src/ui/sidePanel/components/topBar/styles.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: b15c899bf2d9
---

# `src/ui/sidePanel/components/topBar/index.ts`

## Purpose
Public barrel entry point for the `topBar` side panel UI component, re-exporting its configuration types, default config, SVG icon registry, HTML markup builder, script loader, and styles loader.
- **Out of scope:** Browser-side top bar DOM controller (`src/ui/sidePanel/components/topBar/client.ts`) and side panel action dispatch (`src/ui/sidePanel/sidePanelProvider.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/topBar/config.ts`: `DEFAULT_TOP_BAR_CONFIG`, `TopBarConfig`, `TopBarExtensionToWebviewMessage`, `TopBarItem`, `TopBarItemVariant`, `TopBarWebviewToExtensionMessage`
- From `src/ui/sidePanel/components/topBar/icons.ts`: `TOP_BAR_ICONS`, `getTopBarIconSvg`
- From `src/ui/sidePanel/components/topBar/markup.ts`: `getTopBarMarkup`
- From `src/ui/sidePanel/components/topBar/script.ts`: `getTopBarScript`
- From `src/ui/sidePanel/components/topBar/styles.ts`: `getTopBarStyles`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/topBar/config.ts` — `DEFAULT_TOP_BAR_CONFIG`, `TopBarConfig`, `TopBarExtensionToWebviewMessage`, `TopBarItem`, `TopBarItemVariant`, `TopBarWebviewToExtensionMessage`
  - `src/ui/sidePanel/components/topBar/icons.ts` — `getTopBarIconSvg`, `TOP_BAR_ICONS`
  - `src/ui/sidePanel/components/topBar/markup.ts` — `getTopBarMarkup`
  - `src/ui/sidePanel/components/topBar/script.ts` — `getTopBarScript`
  - `src/ui/sidePanel/components/topBar/styles.ts` — `getTopBarStyles`
<!-- AUTO:DEPS:END -->

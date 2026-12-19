---
source: src/ui/sidePanel/components/bookmarks/index.ts
runtime: extension-host
layer: webview-host
domain: bookmarks
tier: minimal
status: active
stability: public-api
summary: Public barrel re-exporting Bookmarks configuration types, defaults, SVG icons, markup, script, and style builders.
keywords: [bookmarks, barrel, side-panel, webview-component]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - BookmarksConfig
  - BookmarksExtensionToWebviewMessage
  - BookmarksGroupBy
  - BookmarksViewMode
  - BookmarksWebviewToExtensionMessage
  - DEFAULT_BOOKMARKS_CONFIG
  - BOOKMARKS_ICONS
  - getBookmarksMarkup
  - getBookmarksScript
  - getBookmarksStyles
depends_on:
  - src/ui/sidePanel/components/bookmarks/config.ts
  - src/ui/sidePanel/components/bookmarks/icons.ts
  - src/ui/sidePanel/components/bookmarks/markup.ts
  - src/ui/sidePanel/components/bookmarks/script.ts
  - src/ui/sidePanel/components/bookmarks/styles.ts
used_by_count: 3
used_by:
  - src/ui/sidePanel/bookmarksMessageHandler.ts
  - src/ui/sidePanel/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 2e35970b0cf7
---

# `src/ui/sidePanel/components/bookmarks/index.ts`

## Purpose
Public barrel module re-exporting the Bookmarks component's configuration types/defaults, inline SVG icon dictionary, HTML markup builder, script loader, and stylesheet link builder for extension-host consumers.
- **Out of scope:** Component implementation details (`./config.ts`, `./icons.ts`, `./markup.ts`, `./script.ts`, `./styles.ts`) and browser-side webview scripts (`./client/`).

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/bookmarks/config.ts`: `BookmarksConfig`, `BookmarksExtensionToWebviewMessage`, `BookmarksGroupBy`, `BookmarksViewMode`, `BookmarksWebviewToExtensionMessage`, `DEFAULT_BOOKMARKS_CONFIG`
- From `src/ui/sidePanel/components/bookmarks/icons.ts`: `BOOKMARKS_ICONS`
- From `src/ui/sidePanel/components/bookmarks/markup.ts`: `getBookmarksMarkup`
- From `src/ui/sidePanel/components/bookmarks/script.ts`: `getBookmarksScript`
- From `src/ui/sidePanel/components/bookmarks/styles.ts`: `getBookmarksStyles`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/bookmarks/config.ts` — `BookmarksConfig`, `BookmarksExtensionToWebviewMessage`, `BookmarksGroupBy`, `BookmarksViewMode`, `BookmarksWebviewToExtensionMessage`, `DEFAULT_BOOKMARKS_CONFIG`
  - `src/ui/sidePanel/components/bookmarks/icons.ts` — `BOOKMARKS_ICONS`
  - `src/ui/sidePanel/components/bookmarks/markup.ts` — `getBookmarksMarkup`
  - `src/ui/sidePanel/components/bookmarks/script.ts` — `getBookmarksScript`
  - `src/ui/sidePanel/components/bookmarks/styles.ts` — `getBookmarksStyles`
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- **Runtime boundary:** Do not import this barrel from webview client scripts because `./script.ts` and `./styles.ts` import `vscode`; import `./config` or `./icons` directly in webview code.

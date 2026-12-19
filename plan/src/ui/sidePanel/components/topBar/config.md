---
source: src/ui/sidePanel/components/topBar/config.ts
runtime: shared
layer: config
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Defines declarative topBar item/config types, webview-host message contracts, and DEFAULT_TOP_BAR_CONFIG header controls.
keywords: [top-bar, side-panel, config, webview-messaging, tabs, navigation]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - TopBarItemVariant
  - TopBarItem
  - TopBarConfig
  - TopBarWebviewToExtensionMessage
  - TopBarConversationMeta
  - TopBarExtensionToWebviewMessage
  - DEFAULT_TOP_BAR_CONFIG
depends_on:
  - src/constants.ts
type_depends_on:
  - src/ui/sidePanel/components/bookmarks/config.ts
used_by_count: 7
used_by:
  - src/ui/sidePanel/components/promptInput/client.ts
  - src/ui/sidePanel/components/topBar/client.ts
  - src/ui/sidePanel/components/topBar/index.ts
  - src/ui/sidePanel/components/topBar/markup.ts
  - src/ui/sidePanel/components/topBar/script.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: bf4a616dc975
---

# `src/ui/sidePanel/components/topBar/config.ts`

## Purpose
Defines the declarative configuration types (`TopBarItemVariant`, `TopBarItem`, `TopBarConfig`), bidirectional message protocol (`TopBarWebviewToExtensionMessage`, `TopBarExtensionToWebviewMessage`), and `DEFAULT_TOP_BAR_CONFIG` header items (`new-chat`, `divider-primary`, `chat`, `history`, `bookmarks`, `cloud`, `more`) for the side panel top bar.
- **Out of scope:** Icon SVG markup (`src/ui/sidePanel/components/topBar/icons.ts`), HTML rendering (`src/ui/sidePanel/components/topBar/markup.ts`), webview click/state handling (`src/ui/sidePanel/components/topBar/client.ts`), and action execution (`src/ui/sidePanel/sidePanelProvider.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `TopBarItemVariant` | type | _local / re-exported_ |
| `TopBarItem` | interface | `src/ui/sidePanel/components/topBar/client.ts`, `src/ui/sidePanel/components/topBar/markup.ts` |
| `TopBarConfig` | interface | `src/ui/sidePanel/components/topBar/client.ts`, `src/ui/sidePanel/components/topBar/markup.ts`, `src/ui/sidePanel/components/topBar/script.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `TopBarWebviewToExtensionMessage` | type | `src/ui/sidePanel/components/topBar/client.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `TopBarConversationMeta` | interface | `src/ui/sidePanel/components/promptInput/client.ts`, `src/ui/sidePanel/components/topBar/client.ts`, `src/ui/sidePanel/conversationMessageHandler.ts` |
| `TopBarExtensionToWebviewMessage` | type | `src/ui/sidePanel/components/topBar/client.ts`, `src/ui/sidePanel/conversationMessageHandler.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `DEFAULT_TOP_BAR_CONFIG` | const | `src/ui/sidePanel/components/topBar/markup.ts`, `src/ui/sidePanel/components/topBar/script.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `SIDE_PANEL`, `TOP_BAR_ITEM_IDS`, `TOP_BAR_LABELS`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/bookmarks/config.ts` — `BookmarksViewMode`
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- **Runtime boundary:** Imported directly by both the extension host and the bundled webview client (`src/ui/sidePanel/components/topBar/client.ts`); never import `vscode` or Node built-ins here.
- **Constant-sourced defaults:** `DEFAULT_TOP_BAR_CONFIG` pulls its title, item IDs, and tooltips from `SIDE_PANEL`, `TOP_BAR_ITEM_IDS`, and `TOP_BAR_LABELS` in `src/constants.ts`, with `chat` active by default.

## Change Coupling
- **Code siblings:** Changing `TopBarConfig`, `TopBarWebviewToExtensionMessage`, or `TopBarExtensionToWebviewMessage` requires matching updates in `src/ui/sidePanel/components/topBar/markup.ts`, `script.ts`, `client.ts`, and `src/ui/sidePanel/sidePanelProvider.ts`.
- **Bookmarks view mode:** `bookmarksMode` reuses `BookmarksViewMode` from `src/ui/sidePanel/components/bookmarks/config.ts`.

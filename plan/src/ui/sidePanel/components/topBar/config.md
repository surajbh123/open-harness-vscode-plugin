# `src/ui/sidePanel/components/topBar/config.ts`

## Purpose
Defines the declarative configuration types, webview ↔ extension message protocol, and default top bar items for the `topBar` component. Centralizes all customizable header controls (`+`, divider, `chat`, `history`, `bookmarks`, `cloud`, `more`) so items can be injected, reordered, toggled (`enabled: false`), added, or removed without editing markup or script logic.

## Exports
- `TopBarItemVariant = 'action' | 'tab' | 'toggle' | 'divider'`
- `TopBarItem` — `{ id, variant, icon?, label?, tooltip?, active?, enabled? }`
- `TopBarConfig` — `{ title, items }`
- `TopBarWebviewToExtensionMessage`:
  - `{ type: 'topBarAction'; actionId: string; active?: boolean; bookmarksMode?: BookmarksViewMode }`
- `TopBarExtensionToWebviewMessage`:
  - `{ type: 'updateTopBarConfig'; config: TopBarConfig }`
  - `{ type: 'setTopBarActiveItem'; actionId: string; bookmarksMode?: BookmarksViewMode }`
- `DEFAULT_TOP_BAR_CONFIG: TopBarConfig` (values sourced from `SIDE_PANEL`, `TOP_BAR_ITEM_IDS`, and `TOP_BAR_LABELS` in `src/constants.ts`):
  - `title`: `SIDE_PANEL.TITLE` (`'Zolari'`)
  - `items`:
    - `TOP_BAR_ITEM_IDS.NEW_CHAT` (`'new-chat'`, `action`, `plus` icon, tooltip `TOP_BAR_LABELS.NEW_CHAT`)
    - `TOP_BAR_ITEM_IDS.DIVIDER_PRIMARY` (`'divider-primary'`, `divider`)
    - `TOP_BAR_ITEM_IDS.CHAT` (`'chat'`, `tab`, `chat` icon, tooltip `TOP_BAR_LABELS.CHAT`, `active: true`)
    - `TOP_BAR_ITEM_IDS.HISTORY` (`'history'`, `tab`, `history` icon, tooltip `TOP_BAR_LABELS.HISTORY`, `active: false`)
    - `TOP_BAR_ITEM_IDS.BOOKMARKS` (`'bookmarks'`, `tab`, `bookmark` icon, tooltip `TOP_BAR_LABELS.BOOKMARKS`, `active: false`)
    - `TOP_BAR_ITEM_IDS.CLOUD` (`'cloud'`, `tab`, `cloud` icon, tooltip `TOP_BAR_LABELS.CLOUD`, `active: false`)
    - `TOP_BAR_ITEM_IDS.MORE` (`'more'`, `action`, `more` icon, tooltip `TOP_BAR_LABELS.MORE`)

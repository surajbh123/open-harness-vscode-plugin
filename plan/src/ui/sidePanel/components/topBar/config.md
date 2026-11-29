# `src/ui/sidePanel/components/topBar/config.ts`

## Purpose
Defines the declarative configuration types, webview ↔ extension message protocol, and default top bar items for the `topBar` component. Centralizes all customizable header controls (`+`, divider, `chat`, `history`, `bookmarks`, `cloud`, `more`) so items can be injected, reordered, toggled (`enabled: false`), added, or removed without editing markup or script logic.

## Exports
- `TopBarItemVariant = 'action' | 'tab' | 'toggle' | 'divider'`
- `TopBarItem` — `{ id, variant, icon?, label?, tooltip?, active?, enabled? }`
- `TopBarConfig` — `{ title, items }`
- `TopBarWebviewToExtensionMessage`:
  - `{ type: 'topBarAction'; actionId: string; active?: boolean }`
- `TopBarExtensionToWebviewMessage`:
  - `{ type: 'updateTopBarConfig'; config: TopBarConfig }`
  - `{ type: 'setTopBarActiveItem'; actionId: string }`
- `DEFAULT_TOP_BAR_CONFIG: TopBarConfig`:
  - `title`: `'HarnessKit'`
  - `items`:
    - `new-chat` (`action`, `plus` icon, tooltip `'New chat'`)
    - `divider-primary` (`divider`)
    - `chat` (`tab`, `chat` icon, tooltip `'Chat'`, `active: true`)
    - `history` (`tab`, `history` icon, tooltip `'History'`, `active: false`)
    - `bookmarks` (`tab`, `bookmark` icon, tooltip `'Bookmarks'`, `active: false`)
    - `cloud` (`tab`, `cloud` icon, tooltip `'Cloud'`, `active: false`)
    - `more` (`action`, `more` icon, tooltip `'More actions'`)

# `src/constants.ts`

## Purpose
Central source of truth for shared string constants, identifiers, labels, UI text, and logger scopes across the **Zolari** extension. Keeps branding, tab/selection targets (`chat`, `bookmarks`), command IDs, status bar properties, and UI copy editable from a single file.

## Design Constraints
- Must remain free of `vscode` and Node-only imports so both extension host modules (`tsconfig.json`) and browser-bundled webview scripts (`tsconfig.webview.json`) can import from it directly.
- VS Code requires static string literals in `package.json` for contributed commands, menus, and views; any changes to those IDs in `src/constants.ts` must also be mirrored in `package.json`.

## Exports
- `APP_NAME = 'Zolari'` — extension display name reused across status bar, side panel title, top bar, output channel, and messages.
- `DEV_LOG_FILE_NAME = 'zolari-dev.log'` — development log filename inside `context.logUri`.
- `COMMANDS` — command identifiers (`HELLO_WORLD`, `ADD_SELECTION_TO_CHAT`, `ADD_SELECTION_TO_BOOKMARKS`, `OPEN_WINDOW`, `CLOSE_AUXILIARY_BAR`).
- `SELECTION_TARGETS` — destination identifiers (`CHAT: 'chat'`, `BOOKMARKS: 'bookmarks'`).
- `SelectionTarget` — union type derived from `SELECTION_TARGETS` (`'chat' | 'bookmarks'`).
- `SELECTION_TARGET_LABELS` — `Record<SelectionTarget, string>` mapping each target (`chat`, `bookmarks`) to its user-facing lowercase label.
- `STATUS_BAR` — status bar launcher settings (`ID`, `PRIORITY`, `NAME`, `TEXT`, `TOOLTIP`, `TOGGLE_ERROR_MESSAGE`).
- `SIDE_PANEL` — Secondary Side Bar settings (`CONTAINER_ID`, `VIEW_ID`, `FOCUS_COMMAND`, `CLOSE_COMMAND`, `TITLE`).
- `TOP_BAR_ITEM_IDS` — top bar action/tab/divider IDs (`NEW_CHAT`, `DIVIDER_PRIMARY`, `CHAT`, `HISTORY`, `BOOKMARKS`, `CLOUD`, `MORE`).
- `TOP_BAR_LABELS` — display labels/tooltips for top bar items (`NEW_CHAT`, `CHAT`, `HISTORY`, `BOOKMARKS`, `CLOUD`, `MORE`).
- `DEFAULT_BOOKMARK_CATEGORY` — built-in default category metadata (`ID: 'general'`, `NAME: 'General'`).
- `BOOKMARKS_FILTER_IDS` — sentinel filter IDs (`ALL: '__all__'`, `TRASH: '__trash__'`) shared between bookmarks toolbar and client state selectors.
- `UI_TEXT` — centralized UI strings for notifications, prompt composer placeholder/hints, empty states, full/split Bookmarks workspace labels/tooltips (categories, search, grouping, Trash recovery, Code Preview, notes), and bookmark/selection actions.
- `LOG_SCOPES` — structured logger scope identifiers (`EXTENSION`, `LOGGER`, `CHUNK_SELECTOR`, `BOOKMARK_STORE`, `LAUNCHER`, `SIDE_PANEL`).

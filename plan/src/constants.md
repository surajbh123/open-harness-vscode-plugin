# `src/constants.ts`

## Purpose
Central source of truth for shared string constants, identifiers, labels, UI text, logger scopes, and harness configuration keys across the **Zolari** extension. Keeps branding, tab/selection targets (`chat`, `bookmarks`), command IDs, status bar properties, and UI copy editable from a single file.

## Design Constraints
- Must remain free of `vscode` and Node-only imports so both extension host modules (`tsconfig.json`) and browser-bundled webview scripts (`tsconfig.webview.json`) can import from it directly.
- VS Code requires static string literals in `package.json` for contributed commands, menus, and views; any changes to those IDs in `src/constants.ts` must also be mirrored in `package.json`.

## Exports
- `APP_NAME = 'Zolari'` — extension display name reused across status bar, side panel title, top bar, output channel, and messages.
- `DEV_LOG_FILE_NAME = 'zolari-dev.log'` — development log filename inside `context.logUri`.
- `COMMANDS` — command identifiers (`HELLO_WORLD`, `ADD_SELECTION_TO_CHAT`, `ADD_SELECTION_TO_BOOKMARKS`, `OPEN_WINDOW`, `CLOSE_AUXILIARY_BAR`, `HARNESS_LOGIN: 'zolari.harness.login'`, `HARNESS_RESTART: 'zolari.harness.restart'`).
- `SELECTION_TARGETS` — destination identifiers (`CHAT: 'chat'`, `BOOKMARKS: 'bookmarks'`).
- `SelectionTarget` — union type derived from `SELECTION_TARGETS` (`'chat' | 'bookmarks'`).
- `SELECTION_TARGET_LABELS` — `Record<SelectionTarget, string>` mapping each target (`chat`, `bookmarks`) to its user-facing lowercase label.
- `STATUS_BAR` — status bar launcher settings (`ID`, `PRIORITY`, `NAME`, `TEXT`, `TOOLTIP`, `TOGGLE_ERROR_MESSAGE`).
- `SIDE_PANEL` — Secondary Side Bar settings (`CONTAINER_ID`, `VIEW_ID`, `FOCUS_COMMAND`, `CLOSE_COMMAND`, `TITLE`).
- `TOP_BAR_ITEM_IDS` — top bar action/tab/divider IDs (`NEW_CHAT`, `DIVIDER_PRIMARY`, `CHAT`, `HISTORY`, `BOOKMARKS`, `CLOUD`, `MORE`).
- `TOP_BAR_LABELS` — display labels/tooltips for top bar items (`NEW_CHAT`, `CHAT`, `HISTORY`, `BOOKMARKS`, `CLOUD`, `MORE`).
- `DEFAULT_BOOKMARK_CATEGORY` — built-in default category metadata (`ID: 'general'`, `NAME: 'General'`).
- `BOOKMARKS_FILTER_IDS` — sentinel filter IDs (`ALL: '__all__'`, `TRASH: '__trash__'`) shared between bookmarks toolbar and client state selectors.
- `BOOKMARK_STORAGE` — persistence constants for `BookmarkStore` (`FILE_NAME: 'bookmarks.json'`, `STATE_KEY: 'zolari.bookmarks.snapshot'`, `SCHEMA_VERSION: 1`).
- `UI_TEXT` — centralized UI strings for notifications, prompt composer placeholder/hints, empty states, Attached Context tray (`CONTEXT_TRAY_TITLE`, `CONTEXT_CLEAR_ALL`, `CONTEXT_COMPACT_LABEL`, `CONTEXT_EXPAND_LABEL`, `CONTEXT_DROP_HINT`), `@`/`@F:`/`@@` mention picker hints/empty states/footer shortcuts, quick-action reference labels (`ACTION_JUMP_TO_FOLDER`, `ACTION_JUMP_SHORT`, `ACTION_OPEN`, `ACTION_PREVIEW_LINES`, `ACTION_PREVIEW_SHORT`), full/split Bookmarks workspace labels/tooltips, and bookmark/selection actions.
- `LOG_SCOPES` — structured logger scope identifiers (`EXTENSION`, `LOGGER`, `CHUNK_SELECTOR`, `BOOKMARK_STORE`, `CONTEXT_STORE`, `CONVERSATION_STORE`, `MESSAGE_STORE`, `LAUNCHER`, `SIDE_PANEL`, `WORKSPACE_CONTEXT`, `HARNESS`).
- `HARNESS_CONFIG` — universal agent harness constants (`DIAGNOSTICS_CHANNEL_NAME: 'Zolari: Agent Harness'`, `SETTINGS_SECTION: 'zolari'`, `HARNESSES_SETTING_KEY: 'harnesses'`, `WORKSPACE_CONFIG_REL_PATH: '.zolari/harnesses.json'`, `TRUSTED_COMMAND_HASHES_KEY`, `CONVERSATIONS_STATE_KEY`, `ACTIVE_CONVERSATION_STATE_KEY`, `DEFAULT_CONNECT_TIMEOUT_MS: 15_000`, `DEFAULT_IDLE_TIMEOUT_MS: 1_800_000`, `DELTA_FLUSH_INTERVAL_MS: 40`).

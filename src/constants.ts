/**
 * Central application constants for Zolari.
 *
 * Kept free of `vscode` and Node-only imports so both extension host modules
 * and browser-bundled webview scripts can share a single source of truth.
 * Note: VS Code requires static string literals in `package.json` for contributed
 * command, menu, and view IDs, so changes to those IDs here must also be mirrored
 * in `package.json`.
 */

/** Display name of the extension shown across the status bar, side panel, logs, and notifications. */
export const APP_NAME = 'Zolari';

/** Configuration section, setting keys, directory, naming, buffering, and retention limits for Zolari diagnostic logging. */
export const LOGGING_CONFIG = {
	SETTINGS_SECTION: 'zolari',
	ENABLED_SETTING_KEY: 'logging.enabled',
	FULL_SETTING_KEY: 'zolari.logging.enabled',
	LOGS_DIR_NAME: 'logs',
	DEV_FILE_PREFIX: 'zolari-dev',
	PROD_FILE_PREFIX: 'zolari',
	FILE_EXTENSION: '.log',
	MAX_FILE_SIZE_BYTES: 3 * 1024 * 1024,
	MAX_RETAINED_FILES: 60,
	FLUSH_INTERVAL_MS: 2 * 60 * 1000,
	FLUSH_BUFFER_BYTES: 64 * 1024,
} as const;

/** Extension and VS Code command identifiers (extension commands must match `package.json`). */
export const COMMANDS = {
	HELLO_WORLD: 'Zolari.helloWorld',
	ADD_SELECTION_TO_CHAT: 'Zolari.addSelectionToChat',
	ADD_SELECTION_TO_BOOKMARKS: 'Zolari.addSelectionToBookmarks',
	ADD_RESOURCE_TO_CHAT: 'Zolari.addResourceToChat',
	OPEN_WINDOW: 'Zolari.openWindow',
	NEW_CONVERSATION: 'Zolari.newConversation',
	SEARCH_CONVERSATIONS: 'Zolari.searchConversations',
	RENAME_CONVERSATION: 'Zolari.renameConversation',
	CLOSE_AUXILIARY_BAR: 'workbench.action.closeAuxiliaryBar',
	HARNESS_LOGIN: 'zolari.harness.login',
	HARNESS_RESTART: 'zolari.harness.restart',
	OPEN_LOGS_FOLDER: 'zolari.logging.openLogsFolder',
} as const;

/** Destination identifiers for captured editor selections. */
export const SELECTION_TARGETS = {
	CHAT: 'chat',
	BOOKMARKS: 'bookmarks',
} as const;

/** Union of valid selection destination identifiers. */
export type SelectionTarget = (typeof SELECTION_TARGETS)[keyof typeof SELECTION_TARGETS];

/** User-facing lowercase labels for each selection destination used in notifications and logs. */
export const SELECTION_TARGET_LABELS: Record<SelectionTarget, string> = {
	[SELECTION_TARGETS.CHAT]: 'chat',
	[SELECTION_TARGETS.BOOKMARKS]: 'bookmarks',
};

/** Status bar launcher identifiers, priority, and display text. */
export const STATUS_BAR = {
	ID: 'Zolari.statusBar',
	PRIORITY: 200,
	NAME: APP_NAME,
	TEXT: APP_NAME,
	TOOLTIP: `Toggle ${APP_NAME}`,
	TOGGLE_ERROR_MESSAGE: `Failed to toggle ${APP_NAME}.`,
} as const;

const SIDE_PANEL_VIEW_ID = 'Zolari.sidePanelView';
const DROP_ZONE_VIEW_ID = 'Zolari.dropZoneView';

/** Secondary Side Bar container/view identifiers and related commands. */
export const SIDE_PANEL = {
	CONTAINER_ID: 'zolari-side-panel',
	VIEW_ID: SIDE_PANEL_VIEW_ID,
	DROP_ZONE_VIEW_ID,
	FOCUS_COMMAND: `${SIDE_PANEL_VIEW_ID}.focus`,
	CLOSE_COMMAND: COMMANDS.CLOSE_AUXILIARY_BAR,
	TITLE: APP_NAME,
} as const;

/** Top bar item identifiers shared across config, side panel host, and webview scripts. */
export const TOP_BAR_ITEM_IDS = {
	NEW_CHAT: 'new-chat',
	DIVIDER_PRIMARY: 'divider-primary',
	CHAT: SELECTION_TARGETS.CHAT,
	HISTORY: 'history',
	BOOKMARKS: SELECTION_TARGETS.BOOKMARKS,
	CLOUD: 'cloud',
	MORE: 'more',
} as const;

/** Display labels and tooltips for top bar items. */
export const TOP_BAR_LABELS = {
	NEW_CHAT: 'New chat',
	CHAT: 'Chat',
	HISTORY: 'History',
	BOOKMARKS: 'Bookmarks',
	CLOUD: 'Cloud',
	MORE: 'More actions',
} as const;

/** Built-in default bookmark category metadata used when no custom category is active. */
export const DEFAULT_BOOKMARK_CATEGORY = {
	ID: 'general',
	NAME: 'General',
} as const;

/** Special category filter sentinels shared between bookmarks toolbar and state selectors. */
export const BOOKMARKS_FILTER_IDS = {
	ALL: '__all__',
	TRASH: '__trash__',
} as const;

/** Disk and workspaceState persistence settings for BookmarkStore. */
export const BOOKMARK_STORAGE = {
	FILE_NAME: 'bookmarks.json',
	STATE_KEY: 'zolari.bookmarks.snapshot',
	SCHEMA_VERSION: 1,
} as const;

/** Disk and memento persistence constants for workspace-scoped storage and conversations. */
export const WORKSPACE_STORAGE = {
	WORKSPACE_META_FILE: 'workspace.json',
	CONVERSATIONS_DIR: 'conversations',
	CONVERSATIONS_INDEX_FILE: 'index.json',
	CONVERSATIONS_INDEX_LOCK_FILE: '.index.lock',
	CORRUPT_DIR: '.corrupt',
	ATTACHMENTS_DIR: 'attachments',
	STAGING_SUBDIR: '_staging',
	HANDOFFS_DIR: 'handoffs',
	LEGACY_CLIPBOARD_IMAGES_DIR: 'clipboard-images',
	NO_WORKSPACE_ROOT_DIR: 'no-ws',
	SCHEMA_VERSION: 2,
	WORKSPACE_META_SCHEMA_VERSION: 1,
	/** WorkspaceState keys (tiny pointers only; never full transcripts). */
	STATE_KEYS: {
		EPHEMERAL_WINDOW_ID: 'zolari.storage.ephemeralWindowId',
		MIGRATION_VERSION: 'zolari.storage.migrationVersion',
		ACTIVE_CONVERSATION_ID: 'zolari.conversations.activeId',
		/** Legacy key read once during v1 -> v2 migration, then cleared. */
		LEGACY_CONVERSATIONS_INDEX: 'zolari.conversations.index',
	},
	/** Quotas, lock timeouts, and retention thresholds. */
	LIMITS: {
		MAX_CONVERSATIONS_SOFT: 200,
		MAX_TRANSCRIPT_BYTES: 10 * 1024 * 1024,
		MAX_TOOL_PREVIEW_PERSIST_BYTES: 16 * 1024,
		MAX_DIFF_PERSIST_BYTES: 512 * 1024,
		MAX_ATTACHMENT_BYTES: 15 * 1024 * 1024,
		MAX_WORKSPACE_STORAGE_BYTES: 150 * 1024 * 1024,
		MAX_EPHEMERAL_STORAGE_BYTES: 25 * 1024 * 1024,
		STAGING_TTL_MS: 24 * 60 * 60 * 1000,
		EPHEMERAL_WINDOW_TTL_MS: 7 * 24 * 60 * 60 * 1000,
		ORPHAN_GC_GRACE_MS: 24 * 60 * 60 * 1000,
		INDEX_LOCK_STALE_MS: 15_000,
		MAX_CORRUPT_BACKUPS: 5,
		CORRUPT_BACKUP_TTL_MS: 14 * 24 * 60 * 60 * 1000,
		STREAM_CHECKPOINT_INTERVAL_MS: 2_000,
		TURN_STATE_DEBOUNCE_MS: 500,
		ENRICHMENT_DEBOUNCE_MS: 250,
	},
} as const;

/** Thresholds and byte limits for prompt composer paste and attachment ingestion. */
export const COMPOSER_LIMITS = {
	LARGE_PASTE_CHAR_THRESHOLD: 4_000,
	LARGE_PASTE_LINE_THRESHOLD: 80,
	MAX_PASTED_TEXT_BYTES: 5 * 1024 * 1024,
} as const;

/** Centralized UI text copy for the prompt composer, bookmarks view, and notifications. */
export const UI_TEXT = {
	HELLO_WORLD_MESSAGE: `Hello World from ${APP_NAME}!`,
	DEFAULT_PLACEHOLDER: 'Describe what to build',
	HEADER_HINT_TEXT: 'Click "+ Add" to attach sample code chips',
	HEADER_HINT_SHORTCUT: '⌘K',
	EMPTY_MESSAGES: 'No messages yet. Type below and press Enter to send.',
	BOOKMARKS_TITLE: TOP_BAR_LABELS.BOOKMARKS,
	BOOKMARKS_FULL_TITLE: `${APP_NAME} ${TOP_BAR_LABELS.BOOKMARKS}`,
	BOOKMARKS_NEW_CATEGORY_LABEL: '+ New Category',
	BOOKMARKS_NEW_CATEGORY_PLACEHOLDER: 'Category name (e.g. Bug Fix, PR Review)...',
	BOOKMARKS_CLEAR_ALL: 'Clear all',
	BOOKMARKS_CLEAR_ALL_TOOLTIP: 'Move visible bookmarks to Trash',
	BOOKMARKS_RESTORE_ALL: 'Restore all',
	BOOKMARKS_RESTORE_ALL_TOOLTIP: 'Restore all bookmarks from Trash',
	BOOKMARKS_SEARCH_PLACEHOLDER: 'Search bookmarks, code, or tags...',
	BOOKMARKS_ALL_CATEGORIES_LABEL: 'All Categories',
	BOOKMARKS_TRASH_LABEL: 'Trash',
	BOOKMARKS_ACTIVE_CATEGORY_LABEL: 'Active Category:',
	BOOKMARKS_ACTIVE_CATEGORY_HINT: 'New bookmarks save here',
	BOOKMARKS_SET_ACTIVE_LABEL: 'Set Active',
	BOOKMARKS_ACTIVE_BADGE_LABEL: 'Active',
	BOOKMARKS_GROUP_BY_FILE: 'File',
	BOOKMARKS_GROUP_BY_NONE: '(None)',
	BOOKMARKS_JUMP_TO_FILE_LABEL: 'Jump to file',
	BOOKMARKS_JUMP_TO_LINE_LABEL: 'Jump to line',
	BOOKMARKS_EMPTY: `No bookmarks yet. Select lines in an editor, right-click, and choose ${APP_NAME} → Add Selection to ${TOP_BAR_LABELS.BOOKMARKS}.`,
	BOOKMARKS_EMPTY_FILTERED: 'No bookmarks match the current filter or search query.',
	BOOKMARKS_EMPTY_TRASH: 'Trash is empty. Removed bookmarks appear here so you can recover them later.',
	BOOKMARK_ADD_TO_CHAT_LABEL: `+ ${TOP_BAR_LABELS.CHAT}`,
	BOOKMARK_ADD_TO_CHAT_TOOLTIP: `Add this bookmark to ${TOP_BAR_LABELS.CHAT}`,
	BOOKMARK_REMOVE_TOOLTIP: 'Move bookmark to Trash',
	BOOKMARK_RESTORE_LABEL: 'Restore',
	BOOKMARK_RESTORE_TOOLTIP: 'Restore bookmark from Trash',
	BOOKMARK_PREVIEW_TITLE: 'Code Preview',
	BOOKMARK_PREVIEW_EMPTY: 'Select a bookmark above to inspect its code, edit notes, or send to Chat.',
	BOOKMARK_NOTE_PLACEHOLDER: 'Add a note (e.g., Check version before upgrade)...',
	BOOKMARK_OPEN_IN_EDITOR_LABEL: 'Open in Editor',
	BOOKMARK_SEND_SELECTED_LABEL: 'Send Selected to Chat',
	SELECTION_REMOVE_TOOLTIP: 'Remove selection',
	SEND_MESSAGE_TOOLTIP: 'Send message',
	CONTEXT_CLEAR_ALL: 'Clear All',
	CONTEXT_CLEAR_ALL_TOOLTIP: 'Remove all attached context items',
	CONTEXT_REMOVE_TOOLTIP: 'Remove from context',
	CONTEXT_DROP_HINT: 'Drop files, folders, or images to attach (hold Shift from Explorer)',
	ATTACH_IMAGE_TOOLTIP: 'Attach image',
	MESSAGE_CONTEXT_LABEL: 'Context',
	MENTION_HINT_AT: 'Reference workspace file... (type @F: for folders, @@ for context)',
	MENTION_HINT_FOLDER: 'Reference workspace folder... (@F:)',
	MENTION_HINT_CONTEXT: 'Reference from attached context... (@@)',
	MENTION_EMPTY_FILES: 'No matching workspace files found.',
	MENTION_EMPTY_FOLDERS: 'No matching workspace folders found.',
	MENTION_EMPTY_CONTEXT: 'No attached context yet. Attach files, folders, or editor selections first.',
	MENTION_FOOTER_NAV: '↑↓ Navigate',
	MENTION_FOOTER_SELECT: '↵/Tab Select',
	MENTION_FOOTER_CLOSE: 'Esc Close',
	ACTION_JUMP_TO_FOLDER: 'Jump to folder',
	ACTION_JUMP_SHORT: 'Jump',
	ACTION_OPEN: 'Open',
	ACTION_PREVIEW_LINES: 'Preview lines',
	ACTION_PREVIEW_SHORT: 'Preview',
	HISTORY_TITLE: 'Conversations',
	HISTORY_NEW_CHAT: 'New',
	HISTORY_EMPTY: 'No conversations yet. Start a new chat to begin.',
	HISTORY_EMPTY_PINNED: 'No pinned conversations yet.',
	HISTORY_PIN_TOOLTIP: 'Pin conversation',
	HISTORY_UNPIN_TOOLTIP: 'Unpin conversation',
	HISTORY_RENAME_TOOLTIP: 'Rename conversation',
	HISTORY_DELETE_TOOLTIP: 'Delete conversation',
	HISTORY_CONFIRM_STOP_DELETE: 'Stop & Delete?',
	HISTORY_UNDO: 'Undo',
	HISTORY_SEARCH_PLACEHOLDER: 'Search title, messages, harness, or files...',
	HISTORY_SEARCH_EMPTY: 'No conversations match your search.',
	HISTORY_SEARCH_CLEAR: 'Clear search',
	SLASH_SECTION_ZOLARI: 'ZOLARI COMMANDS',
	SLASH_SECTION_HARNESS: 'HARNESS COMMANDS',
	SLASH_FOOTER_RENAME_HINT: '↵ again on bare /rename to open input box',
} as const;

/** Structured logger scope identifiers used across extension modules. */
export const LOG_SCOPES = {
	EXTENSION: 'extension',
	LOGGER: 'logger',
	CHUNK_SELECTOR: 'chunkSelector',
	BOOKMARK_STORE: 'stateStore:bookmarkStore',
	CONTEXT_STORE: 'stateStore:contextStore',
	CONVERSATION_STORE: 'stateStore:conversationStore',
	CONVERSATION_RUNTIME: 'stateStore:conversationRuntime',
	MESSAGE_STORE: 'stateStore:messageStore',
	WORKSPACE_STORAGE: 'stateStore:workspaceStorage',
	LAUNCHER: 'ui:launcher',
	SIDE_PANEL: 'ui:sidePanel',
	CONVERSATION_SEARCH: 'ui:sidePanel:conversationSearch',
	WORKSPACE_CONTEXT: 'ui:sidePanel:context',
	HARNESS: 'harness',
} as const;

/** Configuration and persistence keys for the universal agent harness runtime. */
export const HARNESS_CONFIG = {
	SETTINGS_SECTION: 'zolari',
	HARNESSES_SETTING_KEY: 'harnesses',
	WORKSPACE_CONFIG_REL_PATH: '.zolari/harnesses.json',
	TRUSTED_COMMAND_HASHES_KEY: 'zolari.harness.trustedCommandHashes',
	CONVERSATIONS_STATE_KEY: 'zolari.conversations.index',
	ACTIVE_CONVERSATION_STATE_KEY: 'zolari.conversations.activeId',
	DEFAULT_CONNECT_TIMEOUT_MS: 15_000,
	DEFAULT_IDLE_TIMEOUT_MS: 30 * 60 * 1000,
	DELTA_FLUSH_INTERVAL_MS: 40,
	MAX_POOLED_SESSIONS: 4,
	MAX_CACHED_RUNTIMES: 20,
} as const;

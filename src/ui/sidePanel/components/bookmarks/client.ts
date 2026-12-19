import { TOP_BAR_ITEM_IDS } from '../../../../constants';
import {
	DEFAULT_BOOKMARKS_CONFIG,
	type BookmarksConfig,
	type BookmarksExtensionToWebviewMessage,
	type BookmarksViewMode,
	type BookmarksWebviewToExtensionMessage,
} from './config';
import { createListRenderer } from './client/listRenderer';
import { createPreviewPane } from './client/previewPane';
import {
	createInitialBookmarksState,
	reconcileStateAfterSync,
} from './client/state';
import { createToolbarController } from './client/toolbarController';

interface VsCodeWebviewApi<TMessage = unknown> {
	postMessage(message: TMessage): void;
}

interface BookmarksBootstrapData {
	config?: BookmarksConfig;
}

declare function acquireVsCodeApi<TMessage = unknown>(): VsCodeWebviewApi<TMessage>;

declare global {
	interface Window {
		__hkVsCodeApi?: VsCodeWebviewApi<unknown>;
		__hkBookmarksBootstrap?: BookmarksBootstrapData;
	}
}

(function () {
	const vscode = (window.__hkVsCodeApi ||
		(window.__hkVsCodeApi = acquireVsCodeApi())) as VsCodeWebviewApi<BookmarksWebviewToExtensionMessage>;
	const bootstrap = window.__hkBookmarksBootstrap ?? {};
	const bookmarksViewEl = document.getElementById('bookmarks-view');
	const bookmarksHeaderEl = bookmarksViewEl?.querySelector<HTMLElement>('.hk-bookmarks-header') ?? null;
	const collapseBtn = document.getElementById('bookmarks-collapse-btn') as HTMLButtonElement | null;
	const closeBtn = document.getElementById('bookmarks-close-btn') as HTMLButtonElement | null;
	const bookmarksListEl = document.getElementById('bookmarks-list');
	const bookmarksEmptyStateEl = document.getElementById('bookmarks-empty-state');

	if (!bookmarksViewEl || !bookmarksListEl) {
		return;
	}

	const viewEl = bookmarksViewEl;
	const listEl = bookmarksListEl;
	const state = createInitialBookmarksState(bootstrap.config ?? DEFAULT_BOOKMARKS_CONFIG);
	let isCollapsed = false;

	/** Syncs the collapsed class and aria metadata on the Bookmarks header collapse toggle. */
	function setCollapsed(collapsed: boolean): void {
		isCollapsed = collapsed;
		viewEl.classList.toggle('is-collapsed', collapsed);
		if (collapseBtn) {
			const label = collapsed ? 'Expand bookmarks' : 'Collapse bookmarks';
			collapseBtn.title = label;
			collapseBtn.setAttribute('aria-label', label);
			collapseBtn.setAttribute('aria-expanded', String(!collapsed));
		}
	}

	/** Posts a typed message from the Bookmarks webview component to the extension host. */
	function postMessage(message: BookmarksWebviewToExtensionMessage): void {
		vscode.postMessage(message);
	}

	const toolbar = createToolbarController(state, {
		postMessage,
		onStateChanged: renderAll,
	});

	const previewPane = createPreviewPane(state, {
		postMessage,
	});

	const listRenderer = createListRenderer(listEl, bookmarksEmptyStateEl, {
		postMessage,
		onStateChanged: renderAll,
		onFilterByTag: (tag: string) => {
			toolbar.setSearchValue(state.searchQuery === tag ? '' : tag);
			renderAll();
		},
	});

	/** Re-renders toolbar, bookmarks list, and bottom Code Preview pane from current state. */
	function renderAll(): void {
		toolbar.render(state);
		listRenderer.render(state);
		previewPane.render(state);
	}

	/** Updates the Bookmarks view display classes for hidden, half-height split, or full-window mode. */
	function setViewMode(mode: BookmarksViewMode): void {
		state.mode = mode;
		viewEl.classList.toggle('is-hidden', mode === 'hidden');
		viewEl.classList.toggle('is-split', mode === 'split');
		if (mode === 'hidden' || mode === 'full') {
			setCollapsed(false);
		}
		reconcileStateAfterSync(state);
		renderAll();
	}

	/** Applies updated copy and tooltip configuration to the Bookmarks workspace. */
	function applyConfig(config: BookmarksConfig): void {
		state.config = config;
		viewEl.setAttribute('aria-label', config.title);
		renderAll();
	}

	collapseBtn?.addEventListener('click', (event: MouseEvent) => {
		event.stopPropagation();
		const nextCollapsed = !isCollapsed;
		if (nextCollapsed && state.mode === 'full') {
			window.dispatchEvent(
				new CustomEvent<{ mode: BookmarksViewMode }>('hk-bookmarks-mode-request', {
					detail: { mode: 'split' },
				})
			);
		}
		setCollapsed(nextCollapsed);
	});

	closeBtn?.addEventListener('click', (event: MouseEvent) => {
		event.stopPropagation();
		setCollapsed(false);
		window.dispatchEvent(
			new CustomEvent<{ mode: BookmarksViewMode }>('hk-bookmarks-mode-request', {
				detail: { mode: 'hidden' },
			})
		);
	});

	bookmarksHeaderEl?.addEventListener('dblclick', (event: MouseEvent) => {
		const target = event.target;
		if (target instanceof Element && target.closest('button')) {
			return;
		}
		const nextMode: BookmarksViewMode = state.mode === 'full' ? 'split' : 'full';
		window.dispatchEvent(
			new CustomEvent<{ mode: BookmarksViewMode }>('hk-bookmarks-mode-request', {
				detail: { mode: nextMode },
			})
		);
	});

	window.addEventListener('hk-topbar-tab-change', (event: Event) => {
		const customEvent = event as CustomEvent<{
			actionId?: string;
			bookmarksMode?: BookmarksViewMode;
		}>;
		const actionId = customEvent.detail?.actionId;
		if (!actionId) {
			return;
		}
		if (actionId === TOP_BAR_ITEM_IDS.BOOKMARKS) {
			setViewMode(customEvent.detail?.bookmarksMode ?? 'split');
		} else {
			setViewMode('hidden');
		}
	});

	window.addEventListener('hk-prompt-message-sent', () => {
		if (state.mode === 'split' && !isCollapsed) {
			setCollapsed(true);
		}
	});

	window.addEventListener('message', (event: MessageEvent<BookmarksExtensionToWebviewMessage>) => {
		const data = event.data;
		if (!data || typeof data.type !== 'string') {
			return;
		}
		if (data.type === 'syncBookmarks') {
			state.bookmarks = data.bookmarks ?? [];
			state.trashedBookmarks = data.trashedBookmarks ?? [];
			if (data.categories && data.categories.length > 0) {
				state.categories = data.categories;
			}
			if (data.activeCategoryId) {
				state.activeCategoryId = data.activeCategoryId;
			}
			reconcileStateAfterSync(state);
			renderAll();
		} else if (data.type === 'updateBookmarksConfig' && data.config) {
			applyConfig(data.config);
		}
	});
})();

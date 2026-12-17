import { TOP_BAR_ITEM_IDS } from '../../../../constants';
import type { BookmarkItem } from '../../../../stateStore/bookmarkStore';
import {
	DEFAULT_BOOKMARKS_CONFIG,
	type BookmarksConfig,
	type BookmarksExtensionToWebviewMessage,
	type BookmarksViewMode,
	type BookmarksWebviewToExtensionMessage,
} from './config';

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
	const bookmarksTitleEl = document.getElementById('bookmarks-title');
	const bookmarksListEl = document.getElementById('bookmarks-list');
	const bookmarksEmptyStateEl = document.getElementById('bookmarks-empty-state');
	const bookmarksCountEl = document.getElementById('bookmarks-count');
	const clearBookmarksBtn = document.getElementById('clear-bookmarks-btn') as HTMLButtonElement | null;

	if (!bookmarksViewEl || !bookmarksListEl) {
		return;
	}

	const viewEl = bookmarksViewEl;
	const listEl = bookmarksListEl;

	let currentConfig: BookmarksConfig = bootstrap.config ?? DEFAULT_BOOKMARKS_CONFIG;
	let currentBookmarks: readonly BookmarkItem[] = [];
	let currentMode: BookmarksViewMode = 'hidden';

	/** Extracts the filename portion from a full OS file path. */
	function getFileBaseName(filePath: string): string {
		const parts = filePath.split(/[/\\]/);
		return parts[parts.length - 1] || filePath;
	}

	/** Formats a 1-based inclusive line range for display in bookmark badges. */
	function formatLineRange(startLine: number, endLine: number): string {
		return startLine === endLine ? `L${startLine}` : `L${startLine}-${endLine}`;
	}

	/** Updates the Bookmarks view display classes for hidden, half-height split, or full-window mode. */
	function setViewMode(mode: BookmarksViewMode): void {
		currentMode = mode;
		viewEl.classList.toggle('is-hidden', mode === 'hidden');
		viewEl.classList.toggle('is-split', mode === 'split');
	}

	/** Applies updated copy and tooltip configuration to the Bookmarks header and cards. */
	function applyConfig(config: BookmarksConfig): void {
		currentConfig = config;
		viewEl.setAttribute('aria-label', config.title);
		if (bookmarksTitleEl) {
			bookmarksTitleEl.textContent = config.title;
		}
		if (clearBookmarksBtn) {
			clearBookmarksBtn.textContent = config.clearAllLabel;
			clearBookmarksBtn.title = config.clearAllTooltip;
		}
		if (bookmarksEmptyStateEl) {
			bookmarksEmptyStateEl.textContent = config.emptyStateText;
		}
		renderBookmarks(currentBookmarks);
	}

	/** Renders bookmarked editor line chunks inside `#bookmarks-list` with code previews and actions. */
	function renderBookmarks(bookmarks: readonly BookmarkItem[] | undefined): void {
		const items = bookmarks ?? [];
		currentBookmarks = items;
		const existingCards = listEl.querySelectorAll('.hk-bookmark-card');
		existingCards.forEach((node) => node.remove());

		if (bookmarksCountEl) {
			bookmarksCountEl.textContent = String(items.length);
		}
		if (clearBookmarksBtn) {
			clearBookmarksBtn.classList.toggle('is-hidden', items.length === 0);
		}

		if (items.length === 0) {
			if (bookmarksEmptyStateEl) {
				bookmarksEmptyStateEl.style.display = '';
			}
			return;
		}

		if (bookmarksEmptyStateEl) {
			bookmarksEmptyStateEl.style.display = 'none';
		}

		for (const bookmark of items) {
			const card = document.createElement('article');
			card.className = 'hk-bookmark-card';
			card.dataset.bookmarkId = bookmark.id;

			const header = document.createElement('div');
			header.className = 'hk-bookmark-card-header';

			const openBtn = document.createElement('button');
			openBtn.type = 'button';
			openBtn.className = 'hk-bookmark-open-btn';
			openBtn.title = `Open ${bookmark.fileName} (${formatLineRange(bookmark.startLine, bookmark.endLine)})`;
			openBtn.addEventListener('click', () => {
				vscode.postMessage({
					type: 'openSelection',
					fileName: bookmark.fileName,
					startLine: bookmark.startLine,
					endLine: bookmark.endLine,
				});
			});

			const fileSpan = document.createElement('span');
			fileSpan.className = 'hk-bookmark-file';
			fileSpan.textContent = getFileBaseName(bookmark.fileName);

			const rangeBadge = document.createElement('span');
			rangeBadge.className = 'hk-bookmark-lines-badge';
			rangeBadge.textContent = formatLineRange(bookmark.startLine, bookmark.endLine);

			openBtn.appendChild(fileSpan);
			openBtn.appendChild(rangeBadge);

			const actions = document.createElement('div');
			actions.className = 'hk-bookmark-actions';

			const toChatBtn = document.createElement('button');
			toChatBtn.type = 'button';
			toChatBtn.className = 'hk-bookmark-action-btn';
			toChatBtn.title = currentConfig.addToChatTooltip;
			toChatBtn.textContent = currentConfig.addToChatLabel;
			toChatBtn.addEventListener('click', () => {
				vscode.postMessage({
					type: 'addBookmarkToChat',
					bookmarkId: bookmark.id,
				});
			});

			const removeBtn = document.createElement('button');
			removeBtn.type = 'button';
			removeBtn.className = 'hk-bookmark-remove-btn';
			removeBtn.title = currentConfig.removeTooltip;
			removeBtn.setAttribute('aria-label', currentConfig.removeTooltip);
			removeBtn.textContent = '×';
			removeBtn.addEventListener('click', () => {
				vscode.postMessage({
					type: 'removeBookmark',
					bookmarkId: bookmark.id,
				});
			});

			actions.appendChild(toChatBtn);
			actions.appendChild(removeBtn);

			header.appendChild(openBtn);
			header.appendChild(actions);

			const codeEl = document.createElement('pre');
			codeEl.className = 'hk-bookmark-code';
			codeEl.textContent = bookmark.lines.join('\n');

			card.appendChild(header);
			card.appendChild(codeEl);
			listEl.appendChild(card);
		}
	}

	clearBookmarksBtn?.addEventListener('click', () => {
		vscode.postMessage({ type: 'clearBookmarks' });
	});

	bookmarksHeaderEl?.addEventListener('dblclick', (event: MouseEvent) => {
		const target = event.target;
		if (target instanceof Element && target.closest('button')) {
			return;
		}
		const nextMode: BookmarksViewMode = currentMode === 'full' ? 'split' : 'full';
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

	window.addEventListener('message', (event: MessageEvent<BookmarksExtensionToWebviewMessage>) => {
		const data = event.data;
		if (!data || typeof data.type !== 'string') {
			return;
		}
		if (data.type === 'syncBookmarks') {
			renderBookmarks(data.bookmarks);
		} else if (data.type === 'updateBookmarksConfig' && data.config) {
			applyConfig(data.config);
		}
	});
})();

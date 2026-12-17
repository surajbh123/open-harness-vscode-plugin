import type { BookmarkItem } from '../../../../../stateStore/bookmarkTypes';
import type { BookmarksWebviewToExtensionMessage } from '../config';
import { BOOKMARKS_ICONS } from '../icons';
import { buildHighlightedCodeFragment, formatLineRange, getFileBaseName } from './formatters';
import { type BookmarksClientState, isTrashViewActive } from './state';

/** Callbacks invoked by {@link createPreviewPane} to communicate with the extension host. */
export interface PreviewPaneCallbacks {
	postMessage: (message: BookmarksWebviewToExtensionMessage) => void;
}

/** Preview pane controller returned by {@link createPreviewPane}. */
export interface PreviewPaneController {
	render: (state: BookmarksClientState) => void;
}

/**
 * Wires and renders the bottom Code Preview Pane (Full Mode only), providing line-numbered
 * syntax-highlighted code, Word Wrap toggle, Copy button, debounced editable Note input,
 * `Open in Editor`, and single/batch `Send Selected to Chat`.
 */
export function createPreviewPane(
	state: BookmarksClientState,
	callbacks: PreviewPaneCallbacks
): PreviewPaneController {
	const paneEl = document.getElementById('bookmarks-preview-pane');
	const titleEl = document.getElementById('bookmarks-preview-title');
	const fileEl = document.getElementById('bookmarks-preview-file');
	const rangeEl = document.getElementById('bookmarks-preview-range');
	const wrapBtn = document.getElementById('bookmarks-preview-wrap-btn') as HTMLButtonElement | null;
	const copyBtn = document.getElementById('bookmarks-preview-copy-btn') as HTMLButtonElement | null;
	const codeEl = document.getElementById('bookmarks-preview-code');
	const noteInput = document.getElementById('bookmarks-preview-note-input') as HTMLInputElement | null;
	const openBtn = document.getElementById('bookmarks-preview-open-btn') as HTMLButtonElement | null;
	const sendBtn = document.getElementById('bookmarks-preview-send-btn') as HTMLButtonElement | null;
	const sendLabelEl = document.getElementById('bookmarks-preview-send-label');

	let activePreviewBookmark: BookmarkItem | undefined;
	let noteDebounceTimer: ReturnType<typeof setTimeout> | undefined;
	let copyResetTimer: ReturnType<typeof setTimeout> | undefined;

	/** Flushes any pending note edit to the extension host. */
	function commitNoteEdit(): void {
		if (noteDebounceTimer !== undefined) {
			clearTimeout(noteDebounceTimer);
			noteDebounceTimer = undefined;
		}
		if (!activePreviewBookmark || !noteInput) {
			return;
		}
		const nextNote = noteInput.value;
		if (nextNote === activePreviewBookmark.note) {
			return;
		}
		callbacks.postMessage({
			type: 'updateBookmarkNote',
			bookmarkId: activePreviewBookmark.id,
			note: nextNote,
		});
	}

	wrapBtn?.addEventListener('click', () => {
		state.wordWrap = !state.wordWrap;
		wrapBtn.classList.toggle('is-active', state.wordWrap);
		wrapBtn.setAttribute('aria-pressed', state.wordWrap ? 'true' : 'false');
		codeEl?.classList.toggle('is-wrap', state.wordWrap);
	});

	copyBtn?.addEventListener('click', () => {
		if (!activePreviewBookmark) {
			return;
		}
		const text = activePreviewBookmark.lines.join('\n');
		void navigator.clipboard?.writeText(text).then(() => {
			if (!copyBtn) {
				return;
			}
			copyBtn.innerHTML = BOOKMARKS_ICONS.check;
			if (copyResetTimer !== undefined) {
				clearTimeout(copyResetTimer);
			}
			copyResetTimer = setTimeout(() => {
				copyResetTimer = undefined;
				copyBtn.innerHTML = BOOKMARKS_ICONS.copy;
			}, 1200);
		});
	});

	noteInput?.addEventListener('input', () => {
		if (noteDebounceTimer !== undefined) {
			clearTimeout(noteDebounceTimer);
		}
		noteDebounceTimer = setTimeout(commitNoteEdit, 350);
	});

	noteInput?.addEventListener('blur', commitNoteEdit);
	noteInput?.addEventListener('keydown', (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			commitNoteEdit();
			noteInput.blur();
		}
	});

	openBtn?.addEventListener('click', () => {
		if (!activePreviewBookmark) {
			return;
		}
		callbacks.postMessage({
			type: 'openSelection',
			fileName: activePreviewBookmark.fileName,
			startLine: activePreviewBookmark.startLine,
			endLine: activePreviewBookmark.endLine,
		});
	});

	sendBtn?.addEventListener('click', () => {
		commitNoteEdit();
		const batchIds = Array.from(state.selectedBookmarkIds);
		if (batchIds.length > 0) {
			callbacks.postMessage({
				type: 'addBookmarksToChat',
				bookmarkIds: batchIds,
			});
			return;
		}
		if (activePreviewBookmark) {
			callbacks.postMessage({
				type: 'addBookmarkToChat',
				bookmarkId: activePreviewBookmark.id,
			});
		}
	});

	/** Renders line-numbered syntax-highlighted code lines inside `#bookmarks-preview-code`. */
	function renderCodeBlock(bookmark: BookmarkItem): void {
		if (!codeEl) {
			return;
		}
		codeEl.replaceChildren();
		codeEl.classList.toggle('is-wrap', state.wordWrap);

		bookmark.lines.forEach((line, index) => {
			const row = document.createElement('div');
			row.className = 'hk-bm-code-line';

			const gutter = document.createElement('span');
			gutter.className = 'hk-bm-code-gutter';
			gutter.textContent = String(bookmark.startLine + index);

			const text = document.createElement('span');
			text.className = 'hk-bm-code-text';
			text.appendChild(buildHighlightedCodeFragment(line));

			row.appendChild(gutter);
			row.appendChild(text);
			codeEl.appendChild(row);
		});
	}

	/** Synchronizes the bottom Code Preview Pane with the currently previewed and selected bookmarks. */
	function render(currentState: BookmarksClientState): void {
		if (!paneEl) {
			return;
		}

		const shouldHide =
			currentState.mode !== 'full' ||
			isTrashViewActive(currentState) ||
			!currentState.previewBookmarkId;

		if (shouldHide) {
			activePreviewBookmark = undefined;
			paneEl.classList.add('is-hidden');
			return;
		}

		const bookmark = currentState.bookmarks.find(
			(item) => item.id === currentState.previewBookmarkId
		);
		if (!bookmark) {
			activePreviewBookmark = undefined;
			paneEl.classList.add('is-hidden');
			return;
		}

		const isSameBookmark = activePreviewBookmark?.id === bookmark.id;
		activePreviewBookmark = bookmark;
		paneEl.classList.remove('is-hidden');

		if (titleEl) {
			titleEl.textContent = currentState.config.previewTitle;
		}
		if (fileEl) {
			fileEl.textContent = `• ${getFileBaseName(bookmark.fileName)}`;
			fileEl.title = bookmark.fileName;
		}
		if (rangeEl) {
			rangeEl.textContent = `• ${formatLineRange(bookmark.startLine, bookmark.endLine)}`;
		}
		if (openBtn) {
			openBtn.textContent = currentState.config.openInEditorLabel;
		}

		const selectedCount = currentState.selectedBookmarkIds.size;
		if (sendLabelEl) {
			sendLabelEl.textContent =
				selectedCount > 0
					? `${currentState.config.sendSelectedLabel} (${selectedCount})`
					: currentState.config.sendSelectedLabel;
		}

		if (noteInput) {
			noteInput.placeholder = currentState.config.notePlaceholder;
			if (!isSameBookmark || document.activeElement !== noteInput) {
				noteInput.value = bookmark.note;
			}
		}

		renderCodeBlock(bookmark);
	}

	return { render };
}

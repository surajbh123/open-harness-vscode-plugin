import { BOOKMARKS_FILTER_IDS } from '../../../../../constants';
import type { BookmarkItem, TrashedBookmarkItem } from '../../../../../stateStore/bookmarkTypes';
import type { BookmarksWebviewToExtensionMessage } from '../config';
import { BOOKMARKS_ICONS } from '../icons';
import { formatLineRange, getFileBaseName, getSnippetSummary } from './formatters';
import {
	type BookmarksClientState,
	getFilteredActiveBookmarks,
	getFilteredTrashedBookmarks,
	groupBookmarksByCategory,
	groupBookmarksByFile,
	isTrashViewActive,
} from './state';

/** Callbacks invoked by {@link createListRenderer} when bookmarks or filters are interacted with. */
export interface ListRendererCallbacks {
	postMessage: (message: BookmarksWebviewToExtensionMessage) => void;
	onStateChanged: () => void;
	onFilterByTag: (tag: string) => void;
}

/** Renderer handle returned by {@link createListRenderer}. */
export interface ListRenderer {
	render: (state: BookmarksClientState) => void;
}

/**
 * Renders the Bookmarks list container (`#bookmarks-list`).
 * - In **Split Mode**: renders only collapsible category cards with minimal bookmark rows.
 * - In **Full Mode**: supports Trash recovery view, `Group by: File` (category → file → rows),
 *   and `Group by: (None)` (flat chronological cards), with tags, multi-select, and preview selection.
 */
export function createListRenderer(
	listEl: HTMLElement,
	emptyStateEl: HTMLElement | null,
	callbacks: ListRendererCallbacks
): ListRenderer {
	/** Creates a small button with optional inline SVG icon and text label. */
	function createActionButton(
		label: string,
		tooltip: string,
		iconHtml: string | null,
		onClick: (event: MouseEvent) => void
	): HTMLButtonElement {
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'hk-bm-action-btn';
		btn.title = tooltip;
		if (iconHtml) {
			const iconSpan = document.createElement('span');
			iconSpan.setAttribute('aria-hidden', 'true');
			iconSpan.innerHTML = iconHtml;
			btn.appendChild(iconSpan);
		}
		const textSpan = document.createElement('span');
		textSpan.textContent = label;
		btn.appendChild(textSpan);
		btn.addEventListener('click', (event) => {
			event.stopPropagation();
			onClick(event);
		});
		return btn;
	}

	/** Creates the `×` Move-to-Trash button for an active bookmark. */
	function createRemoveButton(
		bookmarkId: string,
		tooltip: string
	): HTMLButtonElement {
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'hk-bm-remove-btn';
		btn.title = tooltip;
		btn.setAttribute('aria-label', tooltip);
		btn.textContent = '×';
		btn.addEventListener('click', (event) => {
			event.stopPropagation();
			callbacks.postMessage({ type: 'removeBookmark', bookmarkId });
		});
		return btn;
	}

	/** Renders tag pills and an inline `+ tag` input trigger for Full Mode bookmark rows. */
	function buildTagsRow(bookmark: BookmarkItem): HTMLElement {
		const row = document.createElement('div');
		row.className = 'hk-bm-tags-row';

		for (const tag of bookmark.tags) {
			const pill = document.createElement('span');
			pill.className = 'hk-bm-tag-pill';

			const filterBtn = document.createElement('button');
			filterBtn.type = 'button';
			filterBtn.className = 'hk-bm-tag-btn';
			filterBtn.title = `Filter by ${tag}`;
			filterBtn.textContent = tag;
			filterBtn.addEventListener('click', (event) => {
				event.stopPropagation();
				callbacks.onFilterByTag(tag);
			});

			const removeTagBtn = document.createElement('button');
			removeTagBtn.type = 'button';
			removeTagBtn.className = 'hk-bm-tag-remove';
			removeTagBtn.title = `Remove ${tag}`;
			removeTagBtn.setAttribute('aria-label', `Remove ${tag}`);
			removeTagBtn.textContent = '×';
			removeTagBtn.addEventListener('click', (event) => {
				event.stopPropagation();
				callbacks.postMessage({
					type: 'removeBookmarkTag',
					bookmarkId: bookmark.id,
					tag,
				});
			});

			pill.appendChild(filterBtn);
			pill.appendChild(removeTagBtn);
			row.appendChild(pill);
		}

		const addTagBtn = document.createElement('button');
		addTagBtn.type = 'button';
		addTagBtn.className = 'hk-bm-add-tag-btn';
		addTagBtn.textContent = '+ tag';
		addTagBtn.title = 'Add tag';
		addTagBtn.addEventListener('click', (event) => {
			event.stopPropagation();
			const input = document.createElement('input');
			input.type = 'text';
			input.className = 'hk-bm-add-tag-input';
			input.placeholder = '#tag';
			input.setAttribute('aria-label', 'New tag');

			let submitted = false;
			const commit = (): void => {
				if (submitted) {
					return;
				}
				submitted = true;
				const value = input.value.trim();
				if (value) {
					callbacks.postMessage({
						type: 'addBookmarkTag',
						bookmarkId: bookmark.id,
						tag: value,
					});
				} else {
					input.replaceWith(addTagBtn);
				}
			};

			input.addEventListener('click', (e) => e.stopPropagation());
			input.addEventListener('keydown', (e: KeyboardEvent) => {
				if (e.key === 'Enter') {
					e.preventDefault();
					commit();
				} else if (e.key === 'Escape') {
					e.preventDefault();
					submitted = true;
					input.replaceWith(addTagBtn);
				}
			});
			input.addEventListener('blur', commit);

			addTagBtn.replaceWith(input);
			input.focus();
		});
		row.appendChild(addTagBtn);
		return row;
	}

	/** Builds a single bookmark row for Full Mode (with checkbox, preview selection, jump-to-line, tags). */
	function buildFullBookmarkRow(
		bookmark: BookmarkItem,
		state: BookmarksClientState,
		showFileName: boolean
	): HTMLElement {
		const row = document.createElement('div');
		row.className = 'hk-bm-row';
		row.dataset.bookmarkId = bookmark.id;
		if (state.previewBookmarkId === bookmark.id) {
			row.classList.add('is-preview-selected');
		}

		row.addEventListener('click', () => {
			state.previewBookmarkId = bookmark.id;
			callbacks.onStateChanged();
		});

		const main = document.createElement('div');
		main.className = 'hk-bm-row-main';

		const left = document.createElement('div');
		left.className = 'hk-bm-row-left';

		const checkbox = document.createElement('input');
		checkbox.type = 'checkbox';
		checkbox.className = 'hk-bm-checkbox';
		checkbox.checked = state.selectedBookmarkIds.has(bookmark.id);
		checkbox.title = 'Select for batch send to Chat';
		checkbox.setAttribute('aria-label', `Select ${getFileBaseName(bookmark.fileName)} ${formatLineRange(bookmark.startLine, bookmark.endLine)}`);
		checkbox.addEventListener('click', (event) => event.stopPropagation());
		checkbox.addEventListener('change', () => {
			if (checkbox.checked) {
				state.selectedBookmarkIds.add(bookmark.id);
			} else {
				state.selectedBookmarkIds.delete(bookmark.id);
			}
			callbacks.onStateChanged();
		});
		left.appendChild(checkbox);

		if (showFileName) {
			const fileEl = document.createElement('span');
			fileEl.className = 'hk-bm-flat-file';
			fileEl.textContent = getFileBaseName(bookmark.fileName);
			fileEl.title = bookmark.fileName;
			left.appendChild(fileEl);
		}

		const rangeBadge = document.createElement('span');
		rangeBadge.className = 'hk-bm-range-badge';
		rangeBadge.textContent = formatLineRange(bookmark.startLine, bookmark.endLine);
		left.appendChild(rangeBadge);

		const snippet = document.createElement('span');
		snippet.className = 'hk-bm-snippet';
		snippet.textContent = `• ${getSnippetSummary(bookmark.lines)}`;
		snippet.title = bookmark.lines.join('\n');
		left.appendChild(snippet);

		const actions = document.createElement('div');
		actions.className = 'hk-bm-row-actions';
		actions.appendChild(
			createActionButton(
				state.config.jumpToLineLabel,
				`Open ${bookmark.fileName} (${formatLineRange(bookmark.startLine, bookmark.endLine)})`,
				BOOKMARKS_ICONS.jump,
				() => {
					callbacks.postMessage({
						type: 'openSelection',
						fileName: bookmark.fileName,
						startLine: bookmark.startLine,
						endLine: bookmark.endLine,
					});
				}
			)
		);
		actions.appendChild(
			createActionButton(
				state.config.addToChatLabel,
				state.config.addToChatTooltip,
				null,
				() => {
					callbacks.postMessage({
						type: 'addBookmarkToChat',
						bookmarkId: bookmark.id,
					});
				}
			)
		);
		actions.appendChild(createRemoveButton(bookmark.id, state.config.removeTooltip));

		main.appendChild(left);
		main.appendChild(actions);
		row.appendChild(main);
		row.appendChild(buildTagsRow(bookmark));
		return row;
	}

	/** Builds a minimal bookmark row for Split Mode (view-by-category only). */
	function buildSplitBookmarkRow(
		bookmark: BookmarkItem,
		state: BookmarksClientState
	): HTMLElement {
		const row = document.createElement('div');
		row.className = 'hk-bm-row';
		row.dataset.bookmarkId = bookmark.id;
		row.title = `Open ${bookmark.fileName} (${formatLineRange(bookmark.startLine, bookmark.endLine)})`;
		row.addEventListener('click', () => {
			callbacks.postMessage({
				type: 'openSelection',
				fileName: bookmark.fileName,
				startLine: bookmark.startLine,
				endLine: bookmark.endLine,
			});
		});

		const main = document.createElement('div');
		main.className = 'hk-bm-row-main';

		const left = document.createElement('div');
		left.className = 'hk-bm-row-left';

		const fileEl = document.createElement('span');
		fileEl.className = 'hk-bm-flat-file';
		fileEl.textContent = getFileBaseName(bookmark.fileName);
		left.appendChild(fileEl);

		const rangeBadge = document.createElement('span');
		rangeBadge.className = 'hk-bm-range-badge';
		rangeBadge.textContent = formatLineRange(bookmark.startLine, bookmark.endLine);
		left.appendChild(rangeBadge);

		const snippet = document.createElement('span');
		snippet.className = 'hk-bm-snippet';
		snippet.textContent = `• ${getSnippetSummary(bookmark.lines)}`;
		left.appendChild(snippet);

		const actions = document.createElement('div');
		actions.className = 'hk-bm-row-actions';
		actions.appendChild(
			createActionButton(
				state.config.addToChatLabel,
				state.config.addToChatTooltip,
				null,
				() => {
					callbacks.postMessage({
						type: 'addBookmarkToChat',
						bookmarkId: bookmark.id,
					});
				}
			)
		);
		actions.appendChild(createRemoveButton(bookmark.id, state.config.removeTooltip));

		main.appendChild(left);
		main.appendChild(actions);
		row.appendChild(main);
		return row;
	}

	/** Renders a collapsible Category card (with nested File headers in Full Mode, or flat rows in Split Mode). */
	function buildCategoryCard(
		categoryId: string,
		categoryName: string,
		bookmarks: BookmarkItem[],
		state: BookmarksClientState
	): HTMLElement {
		const isFull = state.mode === 'full';
		const isActive = categoryId === state.activeCategoryId;
		const card = document.createElement('article');
		card.className = 'hk-bm-category-card';
		if (isFull && isActive) {
			card.classList.add('is-active-category');
		}
		if (state.collapsedCategories.has(categoryId)) {
			card.classList.add('is-collapsed');
		}

		const header = document.createElement('div');
		header.className = 'hk-bm-category-header';

		const toggleBtn = document.createElement('button');
		toggleBtn.type = 'button';
		toggleBtn.className = 'hk-bm-category-toggle';
		toggleBtn.innerHTML = `${BOOKMARKS_ICONS.chevronDown}`;

		const nameSpan = document.createElement('span');
		nameSpan.className = 'hk-bm-category-name';
		nameSpan.textContent = categoryName;

		const countSpan = document.createElement('span');
		countSpan.className = 'hk-bm-category-count';
		countSpan.textContent = `(${bookmarks.length})`;

		toggleBtn.appendChild(nameSpan);
		toggleBtn.appendChild(countSpan);
		toggleBtn.addEventListener('click', () => {
			if (state.collapsedCategories.has(categoryId)) {
				state.collapsedCategories.delete(categoryId);
			} else {
				state.collapsedCategories.add(categoryId);
			}
			card.classList.toggle('is-collapsed');
		});
		header.appendChild(toggleBtn);

		if (isFull) {
			const headerActions = document.createElement('div');
			headerActions.className = 'hk-bm-category-actions';
			if (isActive) {
				const activeBadge = document.createElement('span');
				activeBadge.className = 'hk-bm-active-badge';
				activeBadge.textContent = `● ${state.config.activeBadgeLabel}`;
				headerActions.appendChild(activeBadge);
			} else {
				const setActiveBtn = document.createElement('button');
				setActiveBtn.type = 'button';
				setActiveBtn.className = 'hk-bm-set-active-btn';
				setActiveBtn.textContent = state.config.setActiveLabel;
				setActiveBtn.addEventListener('click', (event) => {
					event.stopPropagation();
					callbacks.postMessage({ type: 'setActiveCategory', categoryId });
				});
				headerActions.appendChild(setActiveBtn);
			}
			header.appendChild(headerActions);
		}

		const body = document.createElement('div');
		body.className = 'hk-bm-category-body';

		if (isFull) {
			const fileGroups = groupBookmarksByFile(bookmarks);
			for (const fileGroup of fileGroups) {
				const fileKey = `${categoryId}::${fileGroup.fileName}`;
				const fileSection = document.createElement('div');
				fileSection.className = 'hk-bm-file-group';
				if (state.collapsedFiles.has(fileKey)) {
					fileSection.classList.add('is-collapsed');
				}

				const fileHeader = document.createElement('div');
				fileHeader.className = 'hk-bm-file-header';

				const fileToggle = document.createElement('button');
				fileToggle.type = 'button';
				fileToggle.className = 'hk-bm-file-toggle';
				fileToggle.title = fileGroup.fileName;
				fileToggle.innerHTML = BOOKMARKS_ICONS.folder;
				const fileNameSpan = document.createElement('span');
				fileNameSpan.className = 'hk-bm-file-name';
				fileNameSpan.textContent = getFileBaseName(fileGroup.fileName);
				fileToggle.appendChild(fileNameSpan);
				fileToggle.addEventListener('click', () => {
					if (state.collapsedFiles.has(fileKey)) {
						state.collapsedFiles.delete(fileKey);
					} else {
						state.collapsedFiles.add(fileKey);
					}
					fileSection.classList.toggle('is-collapsed');
				});

				fileHeader.appendChild(fileToggle);
				fileHeader.appendChild(
					createActionButton(
						state.config.jumpToFileLabel,
						`Open ${fileGroup.fileName}`,
						BOOKMARKS_ICONS.jump,
						() => {
							callbacks.postMessage({
								type: 'openFile',
								fileName: fileGroup.fileName,
							});
						}
					)
				);

				const rowsWrap = document.createElement('div');
				rowsWrap.className = 'hk-bm-file-rows';
				for (const bookmark of fileGroup.bookmarks) {
					rowsWrap.appendChild(buildFullBookmarkRow(bookmark, state, false));
				}

				fileSection.appendChild(fileHeader);
				fileSection.appendChild(rowsWrap);
				body.appendChild(fileSection);
			}
		} else {
			for (const bookmark of bookmarks) {
				body.appendChild(buildSplitBookmarkRow(bookmark, state));
			}
		}

		card.appendChild(header);
		card.appendChild(body);
		return card;
	}

	/** Builds a Trash recovery card (Full Mode only) with a single `Restore` action. */
	function buildTrashCard(
		bookmark: TrashedBookmarkItem,
		state: BookmarksClientState
	): HTMLElement {
		const card = document.createElement('article');
		card.className = 'hk-bm-flat-card';

		const row = document.createElement('div');
		row.className = 'hk-bm-row';

		const main = document.createElement('div');
		main.className = 'hk-bm-row-main';

		const left = document.createElement('div');
		left.className = 'hk-bm-row-left';

		const fileEl = document.createElement('span');
		fileEl.className = 'hk-bm-flat-file';
		fileEl.textContent = getFileBaseName(bookmark.fileName);
		fileEl.title = bookmark.fileName;
		left.appendChild(fileEl);

		const rangeBadge = document.createElement('span');
		rangeBadge.className = 'hk-bm-range-badge';
		rangeBadge.textContent = formatLineRange(bookmark.startLine, bookmark.endLine);
		left.appendChild(rangeBadge);

		const snippet = document.createElement('span');
		snippet.className = 'hk-bm-snippet';
		snippet.textContent = `• ${getSnippetSummary(bookmark.lines)}`;
		left.appendChild(snippet);

		const actions = document.createElement('div');
		actions.className = 'hk-bm-row-actions';
		actions.appendChild(
			createActionButton(
				state.config.restoreLabel,
				state.config.restoreTooltip,
				BOOKMARKS_ICONS.restore,
				() => {
					callbacks.postMessage({
						type: 'restoreBookmark',
						bookmarkId: bookmark.id,
					});
				}
			)
		);

		main.appendChild(left);
		main.appendChild(actions);
		row.appendChild(main);
		card.appendChild(row);
		return card;
	}

	/** Shows or hides the empty state element with contextual copy. */
	function setEmptyState(visible: boolean, message?: string): void {
		if (!emptyStateEl) {
			return;
		}
		if (message !== undefined) {
			emptyStateEl.textContent = message;
		}
		emptyStateEl.style.display = visible ? '' : 'none';
	}

	/** Re-renders the entire bookmarks list according to the current mode, filters, and grouping. */
	function render(state: BookmarksClientState): void {
		const dynamicNodes = listEl.querySelectorAll('.hk-bm-category-card, .hk-bm-flat-card');
		dynamicNodes.forEach((node) => node.remove());

		if (isTrashViewActive(state)) {
			const trashed = getFilteredTrashedBookmarks(state);
			if (trashed.length === 0) {
				setEmptyState(
					true,
					state.trashedBookmarks.length === 0
						? state.config.emptyTrashText
						: state.config.emptyFilteredText
				);
				return;
			}
			setEmptyState(false);
			for (const item of trashed) {
				listEl.appendChild(buildTrashCard(item, state));
			}
			return;
		}

		const visible = getFilteredActiveBookmarks(state);
		if (visible.length === 0) {
			setEmptyState(
				true,
				state.bookmarks.length === 0 ? state.config.emptyStateText : state.config.emptyFilteredText
			);
			return;
		}

		setEmptyState(false);

		if (state.mode === 'full' && state.groupBy === 'none') {
			const chronological = [...visible].sort((a, b) => b.createdAt - a.createdAt);
			for (const bookmark of chronological) {
				const card = document.createElement('article');
				card.className = 'hk-bm-flat-card';
				card.appendChild(buildFullBookmarkRow(bookmark, state, true));
				listEl.appendChild(card);
			}
			return;
		}

		const explicitCategoryId =
			state.categoryFilter !== BOOKMARKS_FILTER_IDS.ALL &&
			state.categoryFilter !== BOOKMARKS_FILTER_IDS.TRASH
				? state.categoryFilter
				: null;
		const categoryGroups = groupBookmarksByCategory(state.categories, visible, explicitCategoryId);
		for (const group of categoryGroups) {
			if (group.bookmarks.length === 0) {
				continue;
			}
			listEl.appendChild(
				buildCategoryCard(group.category.id, group.category.name, group.bookmarks, state)
			);
		}
	}

	return { render };
}

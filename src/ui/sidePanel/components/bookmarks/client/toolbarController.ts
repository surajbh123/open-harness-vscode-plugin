import { BOOKMARKS_FILTER_IDS } from '../../../../../constants';
import type { BookmarksGroupBy, BookmarksWebviewToExtensionMessage } from '../config';
import {
	type BookmarksClientState,
	getFilteredActiveBookmarks,
	getFilteredTrashedBookmarks,
	isTrashViewActive,
} from './state';

/** Callbacks invoked by the toolbar controller when local UI state changes or host actions are triggered. */
export interface ToolbarControllerCallbacks {
	postMessage: (message: BookmarksWebviewToExtensionMessage) => void;
	onStateChanged: () => void;
}

/** DOM references and render hook managed by {@link createToolbarController}. */
export interface ToolbarController {
	render: (state: BookmarksClientState) => void;
	setSearchValue: (query: string) => void;
}

/**
 * Wires and renders the Bookmarks header (`+ New Category`, `Clear all`, `Restore all`),
 * Live Search input, Category Filter dropdown, `Group by` toggle, Trash toggle button,
 * and Active Category routing banner.
 */
export function createToolbarController(
	state: BookmarksClientState,
	callbacks: ToolbarControllerCallbacks
): ToolbarController {
	const titleEl = document.getElementById('bookmarks-title');
	const countEl = document.getElementById('bookmarks-count');
	const newCategoryBtn = document.getElementById('bookmarks-new-category-btn') as HTMLButtonElement | null;
	const restoreAllBtn = document.getElementById('bookmarks-restore-all-btn') as HTMLButtonElement | null;
	const clearBtn = document.getElementById('clear-bookmarks-btn') as HTMLButtonElement | null;
	const newCategoryBar = document.getElementById('bookmarks-new-category-bar');
	const newCategoryInput = document.getElementById('bookmarks-new-category-input') as HTMLInputElement | null;
	const newCategorySubmit = document.getElementById('bookmarks-new-category-submit') as HTMLButtonElement | null;
	const newCategoryCancel = document.getElementById('bookmarks-new-category-cancel') as HTMLButtonElement | null;
	const searchInput = document.getElementById('bookmarks-search-input') as HTMLInputElement | null;
	const categoryFilterSelect = document.getElementById('bookmarks-category-filter') as HTMLSelectElement | null;
	const groupBySelect = document.getElementById('bookmarks-group-by') as HTMLSelectElement | null;
	const trashToggleBtn = document.getElementById('bookmarks-trash-toggle') as HTMLButtonElement | null;
	const trashCountEl = document.getElementById('bookmarks-trash-count');
	const activeBannerEl = document.getElementById('bookmarks-active-banner');
	const activeCategorySelect = document.getElementById('bookmarks-active-category-select') as HTMLSelectElement | null;

	/** Shows or hides the inline category creation bar. */
	function toggleNewCategoryBar(show: boolean): void {
		if (!newCategoryBar) {
			return;
		}
		newCategoryBar.classList.toggle('is-hidden', !show);
		if (show && newCategoryInput) {
			newCategoryInput.value = '';
			newCategoryInput.focus();
		}
	}

	/** Submits the inline category creation input if non-empty. */
	function submitNewCategory(): void {
		const name = newCategoryInput?.value.trim() ?? '';
		if (!name) {
			return;
		}
		callbacks.postMessage({
			type: 'createCategory',
			name,
			setActive: true,
		});
		toggleNewCategoryBar(false);
	}

	newCategoryBtn?.addEventListener('click', () => {
		const isCurrentlyHidden = newCategoryBar?.classList.contains('is-hidden') ?? true;
		toggleNewCategoryBar(isCurrentlyHidden);
	});

	newCategorySubmit?.addEventListener('click', submitNewCategory);
	newCategoryCancel?.addEventListener('click', () => toggleNewCategoryBar(false));
	newCategoryInput?.addEventListener('keydown', (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			submitNewCategory();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			toggleNewCategoryBar(false);
		}
	});

	clearBtn?.addEventListener('click', () => {
		const categoryId =
			state.categoryFilter !== BOOKMARKS_FILTER_IDS.ALL &&
			state.categoryFilter !== BOOKMARKS_FILTER_IDS.TRASH
				? state.categoryFilter
				: undefined;
		callbacks.postMessage({ type: 'clearBookmarks', categoryId });
	});

	restoreAllBtn?.addEventListener('click', () => {
		callbacks.postMessage({ type: 'restoreAllFromTrash' });
	});

	searchInput?.addEventListener('input', () => {
		state.searchQuery = searchInput.value;
		callbacks.onStateChanged();
	});

	categoryFilterSelect?.addEventListener('change', () => {
		state.categoryFilter = categoryFilterSelect.value || BOOKMARKS_FILTER_IDS.ALL;
		callbacks.onStateChanged();
	});

	groupBySelect?.addEventListener('change', () => {
		const value = groupBySelect.value;
		state.groupBy = (value === 'none' ? 'none' : 'file') as BookmarksGroupBy;
		callbacks.onStateChanged();
	});

	trashToggleBtn?.addEventListener('click', () => {
		if (isTrashViewActive(state)) {
			state.categoryFilter = BOOKMARKS_FILTER_IDS.ALL;
		} else {
			state.categoryFilter = BOOKMARKS_FILTER_IDS.TRASH;
		}
		callbacks.onStateChanged();
	});

	activeCategorySelect?.addEventListener('change', () => {
		const categoryId = activeCategorySelect.value;
		if (categoryId) {
			callbacks.postMessage({ type: 'setActiveCategory', categoryId });
		}
	});

	/** Rebuilds `<option>` elements for the category filter dropdown. */
	function renderCategoryFilterOptions(currentState: BookmarksClientState): void {
		if (!categoryFilterSelect) {
			return;
		}
		categoryFilterSelect.replaceChildren();

		const allOpt = document.createElement('option');
		allOpt.value = BOOKMARKS_FILTER_IDS.ALL;
		allOpt.textContent = currentState.config.allCategoriesLabel;
		categoryFilterSelect.appendChild(allOpt);

		for (const category of currentState.categories) {
			const opt = document.createElement('option');
			opt.value = category.id;
			opt.textContent = category.name;
			categoryFilterSelect.appendChild(opt);
		}

		if (currentState.mode === 'full') {
			const trashOpt = document.createElement('option');
			trashOpt.value = BOOKMARKS_FILTER_IDS.TRASH;
			trashOpt.textContent = `${currentState.config.trashLabel} (${currentState.trashedBookmarks.length})`;
			categoryFilterSelect.appendChild(trashOpt);
		}

		const effectiveFilter =
			currentState.mode === 'split' && currentState.categoryFilter === BOOKMARKS_FILTER_IDS.TRASH
				? BOOKMARKS_FILTER_IDS.ALL
				: currentState.categoryFilter;
		categoryFilterSelect.value = effectiveFilter;
	}

	/** Rebuilds `<option>` elements for the Active Category routing selector. */
	function renderActiveCategoryOptions(currentState: BookmarksClientState): void {
		if (!activeCategorySelect) {
			return;
		}
		activeCategorySelect.replaceChildren();
		for (const category of currentState.categories) {
			const opt = document.createElement('option');
			opt.value = category.id;
			opt.textContent = category.name;
			activeCategorySelect.appendChild(opt);
		}
		activeCategorySelect.value = currentState.activeCategoryId;
	}

	/** Synchronizes all toolbar controls, badges, and visibility with the current client state. */
	function render(currentState: BookmarksClientState): void {
		const inTrash = isTrashViewActive(currentState);
		const visibleCount = inTrash
			? getFilteredTrashedBookmarks(currentState).length
			: getFilteredActiveBookmarks(currentState).length;

		if (titleEl) {
			titleEl.textContent =
				currentState.mode === 'full' ? currentState.config.fullTitle : currentState.config.title;
		}
		if (countEl) {
			countEl.textContent = String(visibleCount);
		}
		if (newCategoryBtn) {
			newCategoryBtn.textContent = currentState.config.newCategoryLabel;
		}
		if (searchInput) {
			searchInput.placeholder = currentState.config.searchPlaceholder;
		}
		if (clearBtn) {
			clearBtn.textContent = currentState.config.clearAllLabel;
			clearBtn.title = currentState.config.clearAllTooltip;
			clearBtn.classList.toggle('is-hidden', inTrash || visibleCount === 0);
		}
		if (restoreAllBtn) {
			restoreAllBtn.textContent = currentState.config.restoreAllLabel;
			restoreAllBtn.title = currentState.config.restoreAllTooltip;
			restoreAllBtn.classList.toggle(
				'is-hidden',
				!inTrash || currentState.trashedBookmarks.length === 0
			);
		}
		if (trashToggleBtn) {
			trashToggleBtn.classList.toggle('is-active', inTrash);
			trashToggleBtn.setAttribute('aria-pressed', inTrash ? 'true' : 'false');
			trashToggleBtn.title = `${currentState.config.trashLabel} (${currentState.trashedBookmarks.length})`;
		}
		if (trashCountEl) {
			trashCountEl.textContent = String(currentState.trashedBookmarks.length);
			trashCountEl.classList.toggle('is-hidden', currentState.trashedBookmarks.length === 0);
		}
		if (activeBannerEl) {
			activeBannerEl.classList.toggle('is-hidden', inTrash);
		}
		if (groupBySelect) {
			groupBySelect.value = currentState.groupBy;
			groupBySelect.disabled = inTrash;
		}

		renderCategoryFilterOptions(currentState);
		renderActiveCategoryOptions(currentState);
	}

	/** Programmatically updates the live search input (e.g., when clicking a `#tag` pill). */
	function setSearchValue(query: string): void {
		state.searchQuery = query;
		if (searchInput) {
			searchInput.value = query;
		}
	}

	return {
		render,
		setSearchValue,
	};
}

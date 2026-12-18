import { BOOKMARKS_FILTER_IDS } from '../../../../constants';
import { BookmarksConfig, DEFAULT_BOOKMARKS_CONFIG } from './config';
import { BOOKMARKS_ICONS } from './icons';

/** Escapes HTML special characters for safe attribute and text interpolation. */
function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/**
 * Builds the HTML markup for the side panel Bookmarks workspace (`<section id="bookmarks-view">`)
 * using the supplied {@link BookmarksConfig}. Elements tagged with `.hk-bookmarks-full-only`
 * are automatically hidden in `.is-split` mode so Split Mode remains strictly view-by-category.
 *
 * @example
 * const html = getBookmarksMarkup(DEFAULT_BOOKMARKS_CONFIG);
 */
export function getBookmarksMarkup(
	config: BookmarksConfig = DEFAULT_BOOKMARKS_CONFIG
): string {
	return `
	<section id="bookmarks-view" class="hk-bookmarks-view is-hidden" aria-label="${escapeHtml(config.title)}">
		<header class="hk-bookmarks-header">
			<div class="hk-bookmarks-title-group">
				<span class="hk-bookmarks-title-icon" aria-hidden="true">${BOOKMARKS_ICONS.bookmark}</span>
				<span id="bookmarks-title" class="hk-bookmarks-title">${escapeHtml(config.title)}</span>
				<span id="bookmarks-count" class="hk-bookmarks-count">0</span>
			</div>
			<div class="hk-bookmarks-header-actions">
				<button type="button" id="bookmarks-new-category-btn" class="hk-bookmarks-btn hk-bookmarks-full-only">${escapeHtml(config.newCategoryLabel)}</button>
				<button type="button" id="bookmarks-restore-all-btn" class="hk-bookmarks-clear hk-bookmarks-full-only is-hidden" title="${escapeHtml(config.restoreAllTooltip)}">${escapeHtml(config.restoreAllLabel)}</button>
				<button type="button" id="clear-bookmarks-btn" class="hk-bookmarks-clear is-hidden" title="${escapeHtml(config.clearAllTooltip)}">${escapeHtml(config.clearAllLabel)}</button>
				<button type="button" id="bookmarks-collapse-btn" class="hk-bookmarks-header-icon-btn" title="Collapse bookmarks" aria-label="Collapse bookmarks" aria-expanded="true">${BOOKMARKS_ICONS.chevronDown}</button>
				<button type="button" id="bookmarks-close-btn" class="hk-bookmarks-header-icon-btn" title="Close bookmarks" aria-label="Close bookmarks">${BOOKMARKS_ICONS.close}</button>
			</div>
		</header>

		<div id="bookmarks-new-category-bar" class="hk-bookmarks-new-category-bar hk-bookmarks-full-only is-hidden">
			<input type="text" id="bookmarks-new-category-input" class="hk-bookmarks-input" placeholder="${escapeHtml(config.newCategoryPlaceholder)}" aria-label="${escapeHtml(config.newCategoryLabel)}" />
			<button type="button" id="bookmarks-new-category-submit" class="hk-bookmarks-btn hk-bookmarks-btn-primary">Create</button>
			<button type="button" id="bookmarks-new-category-cancel" class="hk-bookmarks-btn">Cancel</button>
		</div>

		<div class="hk-bookmarks-controls">
			<div id="bookmarks-active-banner" class="hk-bookmarks-active-banner hk-bookmarks-full-only">
				<div class="hk-bookmarks-active-left">
					<span class="hk-bookmarks-active-dot" aria-hidden="true"></span>
					<span class="hk-bookmarks-active-label">${escapeHtml(config.activeCategoryLabel)}</span>
					<select id="bookmarks-active-category-select" class="hk-bookmarks-select hk-bookmarks-active-select" aria-label="${escapeHtml(config.activeCategoryLabel)}"></select>
				</div>
				<span class="hk-bookmarks-active-hint">${escapeHtml(config.activeCategoryHint)}</span>
			</div>

			<div class="hk-bookmarks-search-wrap hk-bookmarks-full-only">
				<span class="hk-bookmarks-search-icon" aria-hidden="true">${BOOKMARKS_ICONS.search}</span>
				<input type="search" id="bookmarks-search-input" class="hk-bookmarks-search-input" placeholder="${escapeHtml(config.searchPlaceholder)}" aria-label="${escapeHtml(config.searchPlaceholder)}" />
			</div>

			<div class="hk-bookmarks-filter-row">
				<label class="hk-bookmarks-select-pill">
					<span class="hk-bookmarks-select-icon" aria-hidden="true">${BOOKMARKS_ICONS.folder}</span>
					<span class="hk-bookmarks-select-prefix">Category:</span>
					<select id="bookmarks-category-filter" class="hk-bookmarks-select" aria-label="Filter by category">
						<option value="${BOOKMARKS_FILTER_IDS.ALL}">${escapeHtml(config.allCategoriesLabel)}</option>
					</select>
				</label>

				<label class="hk-bookmarks-select-pill hk-bookmarks-full-only">
					<span class="hk-bookmarks-select-prefix">Group by:</span>
					<select id="bookmarks-group-by" class="hk-bookmarks-select" aria-label="Group bookmarks by">
						<option value="file">${escapeHtml(config.groupByFileLabel)}</option>
						<option value="none">${escapeHtml(config.groupByNoneLabel)}</option>
					</select>
				</label>

				<button type="button" id="bookmarks-trash-toggle" class="hk-bookmarks-trash-btn hk-bookmarks-full-only" title="${escapeHtml(config.trashLabel)}" aria-pressed="false">
					<span aria-hidden="true">${BOOKMARKS_ICONS.trash}</span>
					<span id="bookmarks-trash-count" class="hk-bookmarks-trash-count is-hidden">0</span>
				</button>
			</div>
		</div>

		<div id="bookmarks-list" class="hk-bookmarks-list" aria-live="polite">
			<div id="bookmarks-empty-state" class="hk-bookmarks-empty-state">${escapeHtml(config.emptyStateText)}</div>
		</div>

		<section id="bookmarks-preview-pane" class="hk-bookmarks-preview hk-bookmarks-full-only is-hidden" aria-label="${escapeHtml(config.previewTitle)}">
			<div class="hk-bookmarks-preview-header">
				<div class="hk-bookmarks-preview-meta">
					<span class="hk-bookmarks-preview-icon" aria-hidden="true">${BOOKMARKS_ICONS.codeFile}</span>
					<span id="bookmarks-preview-title" class="hk-bookmarks-preview-title">${escapeHtml(config.previewTitle)}</span>
					<span id="bookmarks-preview-file" class="hk-bookmarks-preview-file"></span>
					<span id="bookmarks-preview-range" class="hk-bookmarks-preview-range"></span>
				</div>
				<div class="hk-bookmarks-preview-tools">
					<button type="button" id="bookmarks-preview-wrap-btn" class="hk-bookmarks-icon-btn" title="Toggle word wrap" aria-pressed="false">${BOOKMARKS_ICONS.wordWrap}</button>
					<button type="button" id="bookmarks-preview-copy-btn" class="hk-bookmarks-icon-btn" title="Copy snippet">${BOOKMARKS_ICONS.copy}</button>
				</div>
			</div>
			<div id="bookmarks-preview-code" class="hk-bookmarks-preview-code"></div>
			<div class="hk-bookmarks-preview-note-wrap">
				<span class="hk-bookmarks-preview-note-icon" aria-hidden="true">${BOOKMARKS_ICONS.note}</span>
				<input type="text" id="bookmarks-preview-note-input" class="hk-bookmarks-preview-note-input" placeholder="${escapeHtml(config.notePlaceholder)}" aria-label="Bookmark note" />
			</div>
			<div class="hk-bookmarks-preview-footer">
				<button type="button" id="bookmarks-preview-open-btn" class="hk-bookmarks-btn">${escapeHtml(config.openInEditorLabel)}</button>
				<button type="button" id="bookmarks-preview-send-btn" class="hk-bookmarks-btn hk-bookmarks-btn-primary">
					<span aria-hidden="true">${BOOKMARKS_ICONS.chat}</span>
					<span id="bookmarks-preview-send-label">${escapeHtml(config.sendSelectedLabel)}</span>
				</button>
			</div>
		</section>
	</section>`;
}

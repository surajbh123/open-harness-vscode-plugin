import { BookmarksConfig, DEFAULT_BOOKMARKS_CONFIG } from './config';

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
 * Builds the HTML markup for the side panel Bookmarks view (`<section id="bookmarks-view">`)
 * using the supplied {@link BookmarksConfig}. Starts hidden with `.is-hidden` until the
 * Bookmarks top bar tab becomes active.
 *
 * @example
 * const html = getBookmarksMarkup(DEFAULT_BOOKMARKS_CONFIG);
 */
export function getBookmarksMarkup(
	config: BookmarksConfig = DEFAULT_BOOKMARKS_CONFIG
): string {
	return `
	<section id="bookmarks-view" class="hk-bookmarks-view is-hidden" aria-label="${escapeHtml(config.title)}">
		<div class="hk-bookmarks-header">
			<div class="hk-bookmarks-title-group">
				<span id="bookmarks-title" class="hk-bookmarks-title">${escapeHtml(config.title)}</span>
				<span id="bookmarks-count" class="hk-bookmarks-count">0</span>
			</div>
			<button type="button" id="clear-bookmarks-btn" class="hk-bookmarks-clear is-hidden" title="${escapeHtml(config.clearAllTooltip)}">${escapeHtml(config.clearAllLabel)}</button>
		</div>
		<div id="bookmarks-list" class="hk-bookmarks-list" aria-live="polite">
			<div id="bookmarks-empty-state" class="hk-bookmarks-empty-state">${escapeHtml(config.emptyStateText)}</div>
		</div>
	</section>`;
}

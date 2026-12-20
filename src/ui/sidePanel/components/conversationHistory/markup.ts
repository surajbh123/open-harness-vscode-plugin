import {
	ConversationHistoryConfig,
	DEFAULT_CONVERSATION_HISTORY_CONFIG,
} from './config';
import { CONVERSATION_HISTORY_ICONS } from './icons';

/** Escapes HTML special characters for safe interpolation into static markup. */
function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/**
 * Builds the static HTML shell for the Conversation History full-pane view
 * (`#conversation-history-view`), reserving `#conversation-history-search-slot`
 * for Plan 05's search/filter toolbar and using WAI-ARIA `role="list"` containers.
 */
export function getConversationHistoryMarkup(
	config: ConversationHistoryConfig = DEFAULT_CONVERSATION_HISTORY_CONFIG
): string {
	return `<section id="conversation-history-view" class="hk-history-view is-hidden" aria-label="${escapeHtml(config.title)}">
	<header class="hk-history-header">
		<div class="hk-history-header-left">
			<span class="hk-history-title">${escapeHtml(config.title)}</span>
			<span id="history-count-badge" class="hk-history-count">0</span>
		</div>
		<div class="hk-history-header-actions">
			<button id="history-pinned-filter-btn" class="hk-history-pill-btn" type="button" aria-pressed="false" title="Show pinned conversations only">Pinned</button>
			<button id="history-new-chat-btn" class="hk-history-action-btn" type="button" title="New conversation">
				${CONVERSATION_HISTORY_ICONS.plus}
				<span>${escapeHtml(config.newChatLabel)}</span>
			</button>
			<button id="history-close-btn" class="hk-history-icon-btn" type="button" title="Back to Chat" aria-label="Close history">
				${CONVERSATION_HISTORY_ICONS.close}
			</button>
		</div>
	</header>
	<div id="conversation-history-search-slot" class="hk-history-search-slot">
		<div class="hk-history-search-wrap">
			<span class="hk-history-search-icon" aria-hidden="true">
				<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/></svg>
			</span>
			<input
				id="history-search-input"
				class="hk-history-search-input"
				type="search"
				role="combobox"
				aria-autocomplete="list"
				aria-expanded="true"
				aria-controls="history-list-container"
				placeholder="${escapeHtml(config.searchPlaceholder)}"
				autocomplete="off"
				spellcheck="false"
			/>
			<button id="history-search-clear-btn" class="hk-history-search-clear is-hidden" type="button" title="${escapeHtml(config.searchClearLabel)}" aria-label="${escapeHtml(config.searchClearLabel)}">
				${CONVERSATION_HISTORY_ICONS.close}
			</button>
		</div>
		<span id="history-search-live-count" class="hk-sr-only" aria-live="polite"></span>
	</div>
	<div id="history-attention-banner" class="hk-history-attention-banner is-hidden" role="status" aria-live="polite"></div>
	<div id="history-list-scroll" class="hk-history-list-scroll">
		<div id="history-list-container" class="hk-history-list-container"></div>
		<div id="history-empty-state" class="hk-history-empty-state is-hidden">${escapeHtml(config.emptyText)}</div>
	</div>
	<div id="history-undo-toast" class="hk-history-undo-toast is-hidden" role="status" aria-live="polite"></div>
</section>`;
}

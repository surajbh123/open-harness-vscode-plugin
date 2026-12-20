/**
 * Browser-safe TypeScript contracts for conversation search requests, filters,
 * ranked search hits, snippets, and XSS-safe highlight ranges shared between
 * extension host and webview bundles.
 */

/** Inclusive-start, exclusive-end UTF-16 code-unit highlight span within a target string. */
export interface HighlightRange {
	start: number;
	end: number;
}

/** Date range filter presets evaluated against `thread.updatedAt`. */
export type ConversationSearchDateRange = 'any' | 'today' | '7d' | '30d';

/** Optional multi-facet filter options for conversation search queries. */
export interface ConversationSearchFilters {
	scope?: 'all' | 'pinned' | 'archived';
	pinnedOnly?: boolean;
	harnessId?: string;
	dateRange?: ConversationSearchDateRange;
}

/** Contextual message excerpt and highlight spans for a matched conversation. */
export interface ConversationSearchSnippet {
	messageId: string;
	role: 'user' | 'assistant';
	/** Plain-text excerpt (~80–120 chars), prefixed/suffixed with `…` when truncated. */
	text: string;
	/** Sorted, non-overlapping highlight spans relative to `text`. */
	highlights: HighlightRange[];
}

/** Ranked search hit returned by {@link ConversationSearchService} to History UI and QuickPick. */
export interface ConversationSearchHit {
	conversationId: string;
	title: string;
	titleHighlights: HighlightRange[];
	titleSource: 'default' | 'auto' | 'manual';
	harnessId?: string;
	harnessDisplayName?: string;
	modelId?: string;
	updatedAt: number;
	createdAt: number;
	messageCount: number;
	pinned: boolean;
	archived: boolean;
	isActive: boolean;
	score: number;
	matchedSnippet?: ConversationSearchSnippet;
	matchedFile?: string;
	/** Fallback preview shown when query is empty or matched only on title/metadata. */
	previewText?: string;
}

/** Aggregate search response payload returned to the History webview and QuickPick. */
export interface ConversationSearchResponse {
	query: string;
	hits: ConversationSearchHit[];
	totalMatches: number;
}

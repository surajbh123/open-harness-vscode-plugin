import type {
	ConversationSearchIndex,
	IndexedConversationDoc,
	IndexedMessageEntry,
} from '../../stateStore/conversationSearchIndex';
import type {
	ConversationSearchFilters,
	ConversationSearchHit,
	ConversationSearchResponse,
	ConversationSearchSnippet,
	HighlightRange,
} from '../../stateStore/conversationSearchTypes';
import { safeSliceCodeUnits } from '../../stateStore/conversationTitle';
import type { ChatMessage } from '../../stateStore/messageTypes';

/** Maximum ranked search hits returned per query. */
export const MAX_SEARCH_RESULTS = 50;

/** Maximum whitespace-delimited terms evaluated per query. */
const MAX_QUERY_TERMS = 8;

/** Maximum query string length accepted from IPC or QuickPick. */
const MAX_QUERY_LENGTH = 256;

/** Target snippet length in UTF-16 code units. */
const SNIPPET_TARGET_LEN = 110;

/** Leading context before the first matched anchor in a snippet. */
const SNIPPET_LEADING_CONTEXT = 35;

/** Maximum top body-matched hits for which original-case transcripts are lazily read. */
const MAX_LAZY_SNIPPET_HYDRATIONS = 20;

/** Minimal store reader used by {@link ConversationSearchService} for lazy original-case snippets. */
export interface SearchSnippetLoader {
	loadThread(threadId: string): Promise<{ messages: ChatMessage[] } | undefined>;
}

/** Runtime context passed into {@link ConversationSearchService.search}. */
export interface ConversationSearchContext {
	activeConversationId?: string;
	activeHarnessId?: string;
	excludedConversationIds?: ReadonlySet<string>;
	nowMs?: number;
}

/**
 * Builds a lowercased string alongside a parallel `lowerToOrigStart` / `lowerToOrigEnd`
 * UTF-16 code-unit map so highlight offsets remain exact even when Unicode case folding
 * changes string length (e.g., Turkish `'İ'.toLowerCase() === 'i\u0307'`).
 */
function buildCaseFoldMap(original: string): {
	lower: string;
	lowerToOrigStart: number[];
	lowerToOrigEnd: number[];
} {
	const lowerParts: string[] = [];
	const lowerToOrigStart: number[] = [];
	const lowerToOrigEnd: number[] = [];

	let i = 0;
	while (i < original.length) {
		const cp = original.codePointAt(i)!;
		const origLen = cp > 0xffff ? 2 : 1;
		const charStr = original.slice(i, i + origLen);
		const folded = charStr.toLowerCase();
		lowerParts.push(folded);
		for (let j = 0; j < folded.length; j += 1) {
			lowerToOrigStart.push(i);
			lowerToOrigEnd.push(i + origLen);
		}
		i += origLen;
	}

	return {
		lower: lowerParts.join(''),
		lowerToOrigStart,
		lowerToOrigEnd,
	};
}

/** Merges overlapping or adjacent highlight spans into sorted disjoint ranges. */
export function mergeHighlightRanges(ranges: readonly HighlightRange[]): HighlightRange[] {
	if (ranges.length <= 1) {
		return ranges.map((r) => ({ ...r }));
	}
	const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
	const merged: HighlightRange[] = [{ ...sorted[0] }];
	for (let i = 1; i < sorted.length; i += 1) {
		const next = sorted[i];
		const last = merged[merged.length - 1];
		if (next.start <= last.end) {
			last.end = Math.max(last.end, next.end);
		} else {
			merged.push({ ...next });
		}
	}
	return merged;
}

/**
 * Computes case-folding-safe UTF-16 {@link HighlightRange}s for all occurrences of
 * `query` (or individual `terms`) inside `originalText`.
 */
export function computeHighlightRanges(
	originalText: string,
	lowerQuery: string,
	terms: readonly string[]
): HighlightRange[] {
	if (!originalText || !lowerQuery) {
		return [];
	}
	const { lower, lowerToOrigStart, lowerToOrigEnd } = buildCaseFoldMap(originalText);
	const needles = lower.includes(lowerQuery) ? [lowerQuery] : terms;
	const rawRanges: HighlightRange[] = [];

	for (const needle of needles) {
		if (!needle) {
			continue;
		}
		let searchFrom = 0;
		while (searchFrom < lower.length) {
			const idx = lower.indexOf(needle, searchFrom);
			if (idx < 0) {
				break;
			}
			const endIdx = idx + needle.length - 1;
			if (idx < lowerToOrigStart.length && endIdx < lowerToOrigEnd.length) {
				rawRanges.push({
					start: lowerToOrigStart[idx],
					end: lowerToOrigEnd[endIdx],
				});
			}
			searchFrom = idx + Math.max(1, needle.length);
		}
	}

	return mergeHighlightRanges(rawRanges);
}

/**
 * Checks whether `needle` is an ordered character subsequence of `haystack` and
 * returns the matched original-string {@link HighlightRange}s when matched.
 */
function matchSubsequenceRanges(
	originalText: string,
	lowerNeedle: string
): HighlightRange[] | null {
	if (!lowerNeedle || lowerNeedle.length < 2) {
		return null;
	}
	const { lower, lowerToOrigStart, lowerToOrigEnd } = buildCaseFoldMap(originalText);
	const ranges: HighlightRange[] = [];
	let needleIdx = 0;

	for (let i = 0; i < lower.length && needleIdx < lowerNeedle.length; i += 1) {
		if (lower[i] === lowerNeedle[needleIdx]) {
			ranges.push({
				start: lowerToOrigStart[i],
				end: lowerToOrigEnd[i],
			});
			needleIdx += 1;
		}
	}

	if (needleIdx < lowerNeedle.length) {
		return null;
	}
	return mergeHighlightRanges(ranges);
}

/**
 * Extracts a compact, UTF-16 surrogate-safe contextual snippet (~80–120 chars)
 * around the best match in `originalText` along with exact highlight ranges.
 */
export function extractMatchSnippet(
	messageId: string,
	role: 'user' | 'assistant',
	originalText: string,
	lowerQuery: string,
	terms: readonly string[]
): ConversationSearchSnippet {
	const collapsed = originalText.replace(/\s+/g, ' ').trim();
	const { lower, lowerToOrigStart } = buildCaseFoldMap(collapsed);

	let anchorLowerIdx = lower.indexOf(lowerQuery);
	if (anchorLowerIdx < 0) {
		const sortedTerms = [...terms].sort((a, b) => b.length - a.length);
		for (const term of sortedTerms) {
			const idx = lower.indexOf(term);
			if (idx >= 0) {
				anchorLowerIdx = idx;
				break;
			}
		}
	}
	const anchorOrigIdx =
		anchorLowerIdx >= 0 && anchorLowerIdx < lowerToOrigStart.length
			? lowerToOrigStart[anchorLowerIdx]
			: 0;

	let windowStart = Math.max(0, anchorOrigIdx - SNIPPET_LEADING_CONTEXT);
	let windowEnd = Math.min(collapsed.length, windowStart + SNIPPET_TARGET_LEN);

	// Snap windowStart forward to a word boundary within 12 chars when truncated on the left.
	if (windowStart > 0) {
		const spaceIdx = collapsed.indexOf(' ', windowStart);
		if (spaceIdx > windowStart && spaceIdx - windowStart <= 12 && spaceIdx < anchorOrigIdx) {
			windowStart = spaceIdx + 1;
		}
	}
	// Snap windowEnd backward to a word boundary within 12 chars when truncated on the right.
	if (windowEnd < collapsed.length) {
		const spaceIdx = collapsed.lastIndexOf(' ', windowEnd);
		if (spaceIdx > windowStart && windowEnd - spaceIdx <= 12) {
			windowEnd = spaceIdx;
		}
	}

	const sliced = safeSliceCodeUnits(collapsed, windowStart, windowEnd);
	const hasLeftEllipsis = sliced.start > 0;
	const hasRightEllipsis = sliced.end < collapsed.length;
	const excerptText = `${hasLeftEllipsis ? '…' : ''}${sliced.text}${hasRightEllipsis ? '…' : ''}`;

	const rawHighlights = computeHighlightRanges(sliced.text, lowerQuery, terms);
	const offset = hasLeftEllipsis ? 1 : 0;
	const highlights = rawHighlights.map((range) => ({
		start: range.start + offset,
		end: range.end + offset,
	}));

	return {
		messageId,
		role,
		text: excerptText,
		highlights,
	};
}

/** Evaluates scope, pinned, harness, and dateRange facet filters against a doc. */
function passesFilters(
	doc: IndexedConversationDoc,
	filters: ConversationSearchFilters | undefined,
	ctx: ConversationSearchContext
): boolean {
	if (ctx.excludedConversationIds?.has(doc.conversationId)) {
		return false;
	}
	const scope = filters?.scope ?? (filters?.pinnedOnly ? 'pinned' : 'all');
	if (scope === 'archived') {
		if (!doc.archived) {
			return false;
		}
	} else {
		if (doc.archived) {
			return false;
		}
		if (scope === 'pinned' || filters?.pinnedOnly) {
			if (!doc.pinned) {
				return false;
			}
		}
	}

	if (filters?.harnessId && filters.harnessId !== 'all') {
		const targetHarness =
			filters.harnessId === 'current' ? ctx.activeHarnessId : filters.harnessId;
		if (targetHarness) {
			const matchesHarness =
				doc.harnessId === targetHarness || doc.distinctHarnessIds.includes(targetHarness);
			if (!matchesHarness) {
				return false;
			}
		}
	}

	if (filters?.dateRange && filters.dateRange !== 'any') {
		const nowMs = ctx.nowMs ?? Date.now();
		const now = new Date(nowMs);
		const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
		if (filters.dateRange === 'today' && doc.updatedAt < startOfToday) {
			return false;
		}
		if (filters.dateRange === '7d' && doc.updatedAt < nowMs - 7 * 24 * 60 * 60 * 1000) {
			return false;
		}
		if (filters.dateRange === '30d' && doc.updatedAt < nowMs - 30 * 24 * 60 * 60 * 1000) {
			return false;
		}
	}

	return true;
}

interface ScoredCandidate {
	doc: IndexedConversationDoc;
	score: number;
	titleHighlights: HighlightRange[];
	matchedMessage?: IndexedMessageEntry;
	matchedFile?: string;
}

/**
 * Extension-host conversation search service performing deterministic multi-term
 * weighted scoring, facet filtering, and lazy original-case snippet extraction.
 */
export class ConversationSearchService {
	private readonly index: ConversationSearchIndex;
	private readonly snippetLoader?: SearchSnippetLoader;

	public constructor(
		index: ConversationSearchIndex,
		snippetLoader?: SearchSnippetLoader
	) {
		this.index = index;
		this.snippetLoader = snippetLoader;
	}

	/** Executes a ranked search across all indexed workspace conversations. */
	public async search(
		rawQuery: string,
		filters?: ConversationSearchFilters,
		ctx: ConversationSearchContext = {}
	): Promise<ConversationSearchResponse> {
		const trimmedQuery = rawQuery.slice(0, MAX_QUERY_LENGTH).trim();
		const lowerQuery = trimmedQuery.toLowerCase();
		const terms = lowerQuery
			? lowerQuery.split(/\s+/).filter(Boolean).slice(0, MAX_QUERY_TERMS)
			: [];

		const docs = await this.index.getDocuments();
		const eligible = docs.filter((doc) => passesFilters(doc, filters, ctx));

		// Empty query: return filtered conversations in default pinned -> recency order.
		if (!lowerQuery) {
			const sorted = [...eligible].sort((a, b) => {
				if (a.pinned !== b.pinned) {
					return a.pinned ? -1 : 1;
				}
				return b.updatedAt - a.updatedAt;
			});
			const hits: ConversationSearchHit[] = sorted
				.slice(0, MAX_SEARCH_RESULTS)
				.map((doc) => ({
					conversationId: doc.conversationId,
					title: doc.title,
					titleHighlights: [],
					titleSource: doc.titleSource,
					harnessId: doc.harnessId,
					harnessDisplayName: doc.harnessDisplayName,
					modelId: doc.modelId,
					updatedAt: doc.updatedAt,
					createdAt: doc.createdAt,
					messageCount: doc.messageCount,
					pinned: doc.pinned,
					archived: doc.archived,
					isActive: doc.conversationId === ctx.activeConversationId,
					score: doc.pinned ? 25 : 0,
					previewText: doc.lastMessagePreview,
				}));
			return {
				query: trimmedQuery,
				hits,
				totalMatches: sorted.length,
			};
		}

		// Skip expensive body scan for 1-character queries (P0-16).
		const allowBodyScan = lowerQuery.length >= 2;
		const scored: ScoredCandidate[] = [];

		for (const doc of eligible) {
			const candidate = this.scoreDocument(doc, lowerQuery, terms, allowBodyScan);
			if (candidate) {
				scored.push(candidate);
			}
		}

		scored.sort((a, b) => {
			if (b.score !== a.score) {
				return b.score - a.score;
			}
			if (b.doc.updatedAt !== a.doc.updatedAt) {
				return b.doc.updatedAt - a.doc.updatedAt;
			}
			return a.doc.title.localeCompare(b.doc.title);
		});

		const topCandidates = scored.slice(0, MAX_SEARCH_RESULTS);
		let lazyReadsRemaining = MAX_LAZY_SNIPPET_HYDRATIONS;

		const hits: ConversationSearchHit[] = await Promise.all(
			topCandidates.map(async (cand) => {
				let matchedSnippet: ConversationSearchSnippet | undefined;
				if (cand.matchedMessage) {
					let sourceText = cand.matchedMessage.lowerText;
					if (this.snippetLoader && lazyReadsRemaining > 0) {
						lazyReadsRemaining -= 1;
						try {
							const loaded = await this.snippetLoader.loadThread(
								cand.doc.conversationId
							);
							const origMsg = loaded?.messages.find(
								(m) => m.id === cand.matchedMessage!.messageId
							);
							if (origMsg?.text) {
								sourceText = origMsg.text;
							}
						} catch {
							// Fall back to lowerText if disk read fails.
						}
					}
					matchedSnippet = extractMatchSnippet(
						cand.matchedMessage.messageId,
						cand.matchedMessage.role,
						sourceText,
						lowerQuery,
						terms
					);
				}

				return {
					conversationId: cand.doc.conversationId,
					title: cand.doc.title,
					titleHighlights: cand.titleHighlights,
					titleSource: cand.doc.titleSource,
					harnessId: cand.doc.harnessId,
					harnessDisplayName: cand.doc.harnessDisplayName,
					modelId: cand.doc.modelId,
					updatedAt: cand.doc.updatedAt,
					createdAt: cand.doc.createdAt,
					messageCount: cand.doc.messageCount,
					pinned: cand.doc.pinned,
					archived: cand.doc.archived,
					isActive: cand.doc.conversationId === ctx.activeConversationId,
					score: cand.score,
					...(matchedSnippet ? { matchedSnippet } : {}),
					...(cand.matchedFile ? { matchedFile: cand.matchedFile } : {}),
					previewText: cand.doc.lastMessagePreview,
				};
			})
		);

		return {
			query: trimmedQuery,
			hits,
			totalMatches: scored.length,
		};
	}

	/** Evaluates multi-term AND semantics and deterministic weights for one indexed doc. */
	private scoreDocument(
		doc: IndexedConversationDoc,
		lowerQuery: string,
		terms: readonly string[],
		allowBodyScan: boolean
	): ScoredCandidate | null {
		let score = 0;
		let titleHighlights: HighlightRange[] = [];
		let matchedMessage: IndexedMessageEntry | undefined;
		let matchedFile: string | undefined;

		// 1. Title matching tiers
		if (doc.lowerTitle === lowerQuery) {
			score += 1000;
			titleHighlights = computeHighlightRanges(doc.title, lowerQuery, terms);
		} else if (doc.lowerTitle.startsWith(lowerQuery)) {
			score += 700;
			titleHighlights = computeHighlightRanges(doc.title, lowerQuery, terms);
		} else if (doc.lowerTitle.includes(lowerQuery)) {
			score += 500;
			titleHighlights = computeHighlightRanges(doc.title, lowerQuery, terms);
		} else if (terms.length > 1 && terms.every((t) => doc.lowerTitle.includes(t))) {
			score += 350;
			titleHighlights = computeHighlightRanges(doc.title, lowerQuery, terms);
		} else {
			const subseqRanges = matchSubsequenceRanges(doc.title, lowerQuery);
			if (subseqRanges) {
				score += 180;
				titleHighlights = subseqRanges;
			}
		}

		// 2. Message body matching (skipped for 1-char queries)
		let bestMsgScore = 0;
		const matchedTermsInMessages = new Set<string>();
		if (allowBodyScan) {
			for (const msg of doc.messages) {
				if (!msg.lowerText) {
					continue;
				}
				let msgScore = 0;
				if (msg.lowerText.includes(lowerQuery)) {
					msgScore = msg.role === 'user' ? 240 : 200;
				} else if (terms.length > 1 && terms.every((t) => msg.lowerText.includes(t))) {
					msgScore = 210; // 150 + 60 same-message bonus
				} else if (terms.length > 1) {
					let hitsInMsg = 0;
					for (const t of terms) {
						if (msg.lowerText.includes(t)) {
							matchedTermsInMessages.add(t);
							hitsInMsg += 1;
						}
					}
					if (hitsInMsg > 0) {
						msgScore = hitsInMsg * 20;
					}
				}

				if (msgScore > bestMsgScore) {
					bestMsgScore = msgScore;
					matchedMessage = msg;
				}
			}

			if (bestMsgScore >= 200) {
				score += bestMsgScore;
			} else if (terms.length > 1 && matchedTermsInMessages.size === terms.length) {
				score += 150;
			}
		}

		// 3. Harness / model metadata matching
		if (doc.lowerMetaTokens) {
			if (
				doc.lowerMetaTokens.includes(lowerQuery) ||
				(terms.length > 0 && terms.every((t) => doc.lowerMetaTokens.includes(t)))
			) {
				score += 120;
			}
		}

		// 4. Referenced file path matching
		if (doc.lowerReferencedFiles) {
			const fileMatch = doc.referencedFiles.find((filePath) => {
				const lowerPath = filePath.toLowerCase();
				return (
					lowerPath.includes(lowerQuery) ||
					(terms.length > 1 && terms.every((t) => lowerPath.includes(t)))
				);
			});
			if (fileMatch) {
				score += 100;
				matchedFile = fileMatch;
			}
		}

		// 5. Enforce multi-term AND semantics across all searchable fields
		if (score === 0) {
			if (terms.length > 1) {
				const allTermsCovered = terms.every(
					(t) =>
						doc.lowerTitle.includes(t) ||
						doc.lowerMetaTokens.includes(t) ||
						doc.lowerReferencedFiles.includes(t) ||
						matchedTermsInMessages.has(t)
				);
				if (!allTermsCovered) {
					return null;
				}
				score += 120;
				titleHighlights = computeHighlightRanges(doc.title, lowerQuery, terms);
			} else {
				return null;
			}
		} else if (terms.length > 1) {
			const allTermsCovered = terms.every(
				(t) =>
					doc.lowerTitle.includes(t) ||
					doc.lowerMetaTokens.includes(t) ||
					doc.lowerReferencedFiles.includes(t) ||
					matchedTermsInMessages.has(t) ||
					(matchedMessage?.lowerText.includes(t) ?? false)
			);
			if (!allTermsCovered) {
				return null;
			}
		}

		if (doc.pinned) {
			score += 25;
		}

		return {
			doc,
			score,
			titleHighlights,
			matchedMessage,
			matchedFile,
		};
	}
}

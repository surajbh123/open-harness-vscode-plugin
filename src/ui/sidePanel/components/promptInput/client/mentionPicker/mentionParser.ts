import type { ContextTrigger } from '../../../../../../stateStore/context/contextTypes';
import type { TrackedMention } from '../state/composerState';

/** Active trigger token parsed immediately before the textarea caret. */
export interface ActiveMentionMatch {
	trigger: ContextTrigger;
	query: string;
	start: number;
	end: number;
}

/**
 * Inspects the token immediately preceding `caretIndex` and returns the active
 * mention trigger (`@@`, `@F:`, or `@`) when preceded by whitespace or start of input.
 */
export function detectMentionTrigger(
	text: string,
	caretIndex: number
): ActiveMentionMatch | null {
	if (caretIndex <= 0 || caretIndex > text.length) {
		return null;
	}

	let tokenStart = caretIndex;
	while (tokenStart > 0 && !/\s/.test(text[tokenStart - 1])) {
		tokenStart -= 1;
	}

	const token = text.slice(tokenStart, caretIndex);
	if (!token.startsWith('@')) {
		return null;
	}

	// Longest prefix first: `@@` -> `@F:` (case-insensitive) -> `@`.
	if (token.startsWith('@@')) {
		return {
			trigger: '@@',
			query: token.slice(2),
			start: tokenStart,
			end: caretIndex,
		};
	}

	if (/^@[fF]:/.test(token)) {
		return {
			trigger: '@F:',
			query: token.slice(3),
			start: tokenStart,
			end: caretIndex,
		};
	}

	return {
		trigger: '@',
		query: token.slice(1),
		start: tokenStart,
		end: caretIndex,
	};
}

/**
 * Reconciles tracked inline mention offsets after a user edit in the textarea.
 * Shifts spans after the edit range and gracefully drops any span whose text was altered.
 */
export function reconcileTrackedMentions(
	previousText: string,
	nextText: string,
	mentions: readonly TrackedMention[]
): TrackedMention[] {
	if (mentions.length === 0) {
		return [];
	}
	if (previousText === nextText) {
		return [...mentions];
	}

	let prefixLen = 0;
	const minLen = Math.min(previousText.length, nextText.length);
	while (prefixLen < minLen && previousText[prefixLen] === nextText[prefixLen]) {
		prefixLen += 1;
	}

	let prevSuffix = previousText.length;
	let nextSuffix = nextText.length;
	while (
		prevSuffix > prefixLen &&
		nextSuffix > prefixLen &&
		previousText[prevSuffix - 1] === nextText[nextSuffix - 1]
	) {
		prevSuffix -= 1;
		nextSuffix -= 1;
	}

	const editStart = prefixLen;
	const editOldEnd = prevSuffix;
	const delta = nextText.length - previousText.length;

	const updated: TrackedMention[] = [];
	for (const mention of mentions) {
		if (mention.end <= editStart) {
			if (nextText.slice(mention.start, mention.end) === mention.rawText) {
				updated.push(mention);
			}
		} else if (mention.start >= editOldEnd) {
			const shiftedStart = mention.start + delta;
			const shiftedEnd = mention.end + delta;
			if (
				shiftedStart >= 0 &&
				shiftedEnd <= nextText.length &&
				nextText.slice(shiftedStart, shiftedEnd) === mention.rawText
			) {
				updated.push({
					...mention,
					start: shiftedStart,
					end: shiftedEnd,
				});
			}
		}
		// Edits overlapping a mention downgrade it to plain text automatically.
	}

	return updated;
}

/**
 * Replaces the active trigger token in the textarea with a formatted mention label
 * plus a trailing space, updates caret position, and records the tracked span.
 */
export function insertMentionToken(
	textarea: HTMLTextAreaElement,
	match: ActiveMentionMatch,
	tokenLabel: string,
	contextId: string,
	pendingMentionId: string | undefined,
	mentions: readonly TrackedMention[]
): TrackedMention[] {
	const before = textarea.value.slice(0, match.start);
	const after = textarea.value.slice(match.end);
	const needsTrailingSpace = after.length === 0 || !/^\s/.test(after);
	const insertedText = needsTrailingSpace ? `${tokenLabel} ` : tokenLabel;
	const nextValue = `${before}${insertedText}${after}`;

	const reconciled = reconcileTrackedMentions(textarea.value, nextValue, mentions);
	const nextMention: TrackedMention = {
		contextId,
		pendingMentionId,
		start: match.start,
		end: match.start + tokenLabel.length,
		rawText: tokenLabel,
	};

	textarea.value = nextValue;
	const nextCaret = match.start + insertedText.length;
	textarea.setSelectionRange(nextCaret, nextCaret);

	return [...reconciled, nextMention].sort((a, b) => a.start - b.start);
}

/** Updates a pending tracked mention with the final deduplicated `ContextReference.id` from the host. */
export function resolvePendingMentionId(
	mentions: readonly TrackedMention[],
	pendingMentionId: string,
	finalContextId: string
): TrackedMention[] {
	return mentions.map((mention) =>
		mention.pendingMentionId === pendingMentionId
			? { ...mention, contextId: finalContextId, pendingMentionId: undefined }
			: mention
	);
}

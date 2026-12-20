import type { HighlightRange } from '../../../../../stateStore/conversationSearchTypes';

/**
 * Appends `text` into `parent` with XSS-safe `<mark class="hk-search-highlight">`
 * spans for each UTF-16 {@link HighlightRange}, using `document.createTextNode`
 * exclusively (zero `innerHTML`).
 */
export function appendHighlightedText(
	parent: HTMLElement,
	text: string,
	ranges: readonly HighlightRange[]
): void {
	if (!text) {
		return;
	}
	if (ranges.length === 0) {
		parent.appendChild(document.createTextNode(text));
		return;
	}

	let cursor = 0;
	for (const range of ranges) {
		const start = Math.max(cursor, Math.min(range.start, text.length));
		const end = Math.max(start, Math.min(range.end, text.length));
		if (start > cursor) {
			parent.appendChild(document.createTextNode(text.slice(cursor, start)));
		}
		if (end > start) {
			const mark = document.createElement('mark');
			mark.className = 'hk-search-highlight';
			mark.textContent = text.slice(start, end);
			parent.appendChild(mark);
		}
		cursor = end;
	}
	if (cursor < text.length) {
		parent.appendChild(document.createTextNode(text.slice(cursor)));
	}
}

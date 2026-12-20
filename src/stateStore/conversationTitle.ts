/**
 * Browser-safe conversation title sanitization, validation, auto-derivation,
 * and UTF-16 surrogate-pair-safe slicing utilities shared by extension host
 * and webview components.
 */

/** Default title assigned to newly created, untitled conversations. */
export const DEFAULT_THREAD_TITLE = 'New chat';

/** Maximum Unicode code-point length for manually renamed conversation titles. */
export const MAX_CONVERSATION_TITLE_LENGTH = 120;

/** Maximum Unicode code-point length for auto-derived first-prompt titles. */
export const MAX_DERIVED_TITLE_LENGTH = 60;

/**
 * Strips C0/C1 control characters, zero-width formatting characters, and BiDi
 * override/isolate controls while replacing tabs/newlines with spaces.
 */
function stripUnsafeTitleControls(raw: string): string {
	return raw
		.replace(/[\r\n\t]+/g, ' ')
		.replace(
			/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g,
			''
		)
		.replace(/\s+/g, ' ')
		.trim();
}

/**
 * Truncates a string to at most `maxCodePoints` Unicode code points so surrogate
 * pairs (e.g., emoji) are never split mid-character.
 */
export function truncateCodePoints(text: string, maxCodePoints: number): string {
	if (maxCodePoints <= 0) {
		return '';
	}
	const points = Array.from(text);
	if (points.length <= maxCodePoints) {
		return text;
	}
	return points.slice(0, maxCodePoints).join('');
}

/**
 * Sanitizes a user-supplied conversation title: strips control/zero-width/BiDi
 * characters, collapses whitespace to single spaces, trims, and clamps to
 * {@link MAX_CONVERSATION_TITLE_LENGTH} Unicode code points.
 */
export function sanitizeConversationTitle(raw: string): string {
	const cleaned = stripUnsafeTitleControls(raw);
	if (!cleaned) {
		return '';
	}
	return truncateCodePoints(cleaned, MAX_CONVERSATION_TITLE_LENGTH).trim();
}

/**
 * Validates a raw conversation title for interactive inputs (e.g., VS Code InputBox
 * or inline History rename). Returns an error string when invalid, or `undefined`
 * when valid.
 */
export function validateConversationTitle(raw: string): string | undefined {
	const cleaned = stripUnsafeTitleControls(raw);
	if (!cleaned) {
		return 'Conversation title cannot be empty.';
	}
	if (Array.from(cleaned).length > MAX_CONVERSATION_TITLE_LENGTH) {
		return `Conversation title must be ${MAX_CONVERSATION_TITLE_LENGTH} characters or fewer.`;
	}
	return undefined;
}

/**
 * Derives a concise, sanitized title from the first user prompt when a thread
 * still has `titleSource === 'default'`.
 */
export function deriveTitleFromMessage(text: string): string {
	const cleaned = stripUnsafeTitleControls(text);
	if (!cleaned) {
		return DEFAULT_THREAD_TITLE;
	}
	const points = Array.from(cleaned);
	if (points.length <= MAX_DERIVED_TITLE_LENGTH) {
		return cleaned;
	}
	return `${points.slice(0, MAX_DERIVED_TITLE_LENGTH - 1).join('').trimEnd()}…`;
}

/**
 * Slices `text` using UTF-16 code-unit offsets `[start, end)` while shifting
 * boundaries off surrogate-pair midpoints so sliced excerpts never contain lone
 * surrogates.
 */
export function safeSliceCodeUnits(
	text: string,
	start: number,
	end: number
): { text: string; start: number; end: number } {
	let safeStart = Math.max(0, Math.min(start, text.length));
	let safeEnd = Math.max(safeStart, Math.min(end, text.length));

	// If safeStart lands on a low surrogate preceded by a high surrogate, step back 1.
	if (safeStart > 0 && safeStart < text.length) {
		const code = text.charCodeAt(safeStart);
		const prev = text.charCodeAt(safeStart - 1);
		if (code >= 0xdc00 && code <= 0xdfff && prev >= 0xd800 && prev <= 0xdbff) {
			safeStart -= 1;
		}
	}

	// If safeEnd lands immediately after a high surrogate followed by a low surrogate, step forward 1.
	if (safeEnd > safeStart && safeEnd < text.length) {
		const prev = text.charCodeAt(safeEnd - 1);
		const next = text.charCodeAt(safeEnd);
		if (prev >= 0xd800 && prev <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
			safeEnd += 1;
		}
	}

	return {
		text: text.slice(safeStart, safeEnd),
		start: safeStart,
		end: safeEnd,
	};
}

/**
 * Escapes VS Code Codicon syntax (`$(...)`) in untrusted strings before passing
 * them into `vscode.QuickPickItem.label` / `description` / `detail`.
 */
export function escapeQuickPickCodicons(text: string): string {
	return text.replace(/\$\(/g, '\\$(');
}

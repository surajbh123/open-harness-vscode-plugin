/** Result of incrementally normalizing a streamed assistant text chunk. */
export interface NormalizedStreamChunk {
	textDelta: string;
	thoughtDelta: string;
}

/** Result of splitting embedded `<think>` / `<thinking>` / `<thought>` blocks from a full response. */
export interface SplitEmbeddedThoughtsResult {
	visibleText: string;
	embeddedThoughts: string;
}

/** Stateful streaming normalizer that strips ANSI sequences and extracts embedded thought tags. */
export interface StreamingOutputNormalizer {
	push(delta: string): NormalizedStreamChunk;
	flush(): NormalizedStreamChunk;
}

const ANSI_ESCAPE_RE =
	/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b[@-Z\\-_]/g;

const OPEN_THINK_TAGS = ['<think>', '<thinking>', '<thought>'] as const;
const CLOSE_THINK_TAGS = ['</think>', '</thinking>', '</thought>'] as const;
const MAX_OPEN_TAG_LEN = Math.max(...OPEN_THINK_TAGS.map((t) => t.length));
const MAX_CLOSE_TAG_LEN = Math.max(...CLOSE_THINK_TAGS.map((t) => t.length));

/** Removes terminal ANSI CSI, OSC, and 2-byte escape sequences from harness output text. */
export function stripAnsiCodes(text: string): string {
	if (!text || !text.includes('\x1b')) {
		return text;
	}
	return text.replace(ANSI_ESCAPE_RE, '');
}

/**
 * Detects when an entire finalized harness response is a raw JSON object or array
 * (not already wrapped in Markdown fences) and formats it as a pretty-printed `json`
 * fenced code block for syntax highlighting and 1-click Copy.
 */
export function normalizeRawJsonResponse(text: string): string {
	const trimmed = text.trim();
	if (trimmed.length < 2) {
		return text;
	}
	const looksLikeObject = trimmed.startsWith('{') && trimmed.endsWith('}');
	const looksLikeArray = trimmed.startsWith('[') && trimmed.endsWith(']');
	if (!looksLikeObject && !looksLikeArray) {
		return text;
	}
	try {
		const parsed: unknown = JSON.parse(trimmed);
		if (parsed !== null && typeof parsed === 'object') {
			const pretty = JSON.stringify(parsed, null, 2);
			return `\`\`\`json\n${pretty}\n\`\`\``;
		}
	} catch {
		// Not valid JSON — keep original prose intact.
	}
	return text;
}

/** Finds the earliest case-insensitive match among `tags` inside `lowerText` starting at `fromIndex`. */
function findEarliestTag(
	lowerText: string,
	tags: readonly string[],
	fromIndex: number
): { index: number; tag: string } | null {
	let bestIndex = -1;
	let bestTag = '';
	for (const tag of tags) {
		const idx = lowerText.indexOf(tag, fromIndex);
		if (idx !== -1 && (bestIndex === -1 || idx < bestIndex)) {
			bestIndex = idx;
			bestTag = tag;
		}
	}
	return bestIndex === -1 ? null : { index: bestIndex, tag: bestTag };
}

/**
 * Checks whether the tail of `buffer` could be the start of a partial tag (e.g. `<thi` or `</thin`)
 * split across streaming delta boundaries, returning the safe prefix length to emit immediately.
 */
function getSafePrefixLength(buffer: string, tags: readonly string[], maxTagLen: number): number {
	const searchStart = Math.max(0, buffer.length - (maxTagLen - 1));
	const lastLt = buffer.lastIndexOf('<');
	if (lastLt === -1 || lastLt < searchStart) {
		return buffer.length;
	}
	const tailLower = buffer.slice(lastLt).toLowerCase();
	for (const tag of tags) {
		if (tag.startsWith(tailLower)) {
			return lastLt;
		}
	}
	return buffer.length;
}

/**
 * Creates a streaming normalizer that strips ANSI escape codes and extracts embedded
 * `<think>...</think>`, `<thinking>...</thinking>`, and `<thought>...</thought>` tags
 * into separate `thoughtDelta` chunks while ignoring tags inside fenced code blocks.
 */
export function createStreamingOutputNormalizer(): StreamingOutputNormalizer {
	let pending = '';
	let inThoughtTag: string | null = null;
	let inCodeFence = false;
	let atLineStart = true;

	/** Scans plain emitted text to track triple-backtick code fences so `<think>` inside code stays literal. */
	function updateFenceState(chunk: string): void {
		for (let i = 0; i < chunk.length; i += 1) {
			if (atLineStart) {
				let spaces = 0;
				while (i + spaces < chunk.length && chunk[i + spaces] === ' ' && spaces < 3) {
					spaces += 1;
				}
				if (chunk.startsWith('```', i + spaces) || chunk.startsWith('~~~', i + spaces)) {
					inCodeFence = !inCodeFence;
				}
			}
			atLineStart = chunk[i] === '\n';
		}
	}

	/** Drains complete text/thought segments from `pending`, retaining only an incomplete tag prefix unless `isFinal`. */
	function drain(isFinal: boolean): NormalizedStreamChunk {
		let textDelta = '';
		let thoughtDelta = '';

		while (pending.length > 0) {
			const lower = pending.toLowerCase();

			if (inThoughtTag !== null) {
				const closeTag = `</${inThoughtTag}>`;
				const closeIdx = lower.indexOf(closeTag);
				if (closeIdx !== -1) {
					thoughtDelta += pending.slice(0, closeIdx);
					pending = pending.slice(closeIdx + closeTag.length);
					// Trim a single leading newline immediately after `</think>` for clean prose spacing.
					if (pending.startsWith('\r\n')) {
						pending = pending.slice(2);
					} else if (pending.startsWith('\n')) {
						pending = pending.slice(1);
					}
					inThoughtTag = null;
					continue;
				}
				if (isFinal) {
					thoughtDelta += pending;
					pending = '';
					break;
				}
				const safeLen = getSafePrefixLength(pending, CLOSE_THINK_TAGS, MAX_CLOSE_TAG_LEN);
				if (safeLen === 0) {
					break;
				}
				thoughtDelta += pending.slice(0, safeLen);
				pending = pending.slice(safeLen);
				break;
			}

			if (inCodeFence) {
				// Emit line-by-line until the fence closes so we detect closing ``` immediately.
				const newlineIdx = pending.indexOf('\n');
				if (newlineIdx !== -1) {
					const lineSlice = pending.slice(0, newlineIdx + 1);
					textDelta += lineSlice;
					updateFenceState(lineSlice);
					pending = pending.slice(newlineIdx + 1);
					continue;
				}
				if (isFinal) {
					textDelta += pending;
					updateFenceState(pending);
					pending = '';
				}
				break;
			}

			const openMatch = findEarliestTag(lower, OPEN_THINK_TAGS, 0);
			if (openMatch) {
				const before = pending.slice(0, openMatch.index);
				if (before) {
					textDelta += before;
					updateFenceState(before);
				}
				if (inCodeFence) {
					// The open tag appeared after entering a code fence in `before`; emit it literally.
					const literalTag = pending.slice(openMatch.index, openMatch.index + openMatch.tag.length);
					textDelta += literalTag;
					updateFenceState(literalTag);
					pending = pending.slice(openMatch.index + openMatch.tag.length);
					continue;
				}
				inThoughtTag = openMatch.tag.slice(1, -1);
				pending = pending.slice(openMatch.index + openMatch.tag.length);
				if (pending.startsWith('\r\n')) {
					pending = pending.slice(2);
				} else if (pending.startsWith('\n')) {
					pending = pending.slice(1);
				}
				continue;
			}

			if (isFinal) {
				textDelta += pending;
				updateFenceState(pending);
				pending = '';
				break;
			}

			const safeLen = getSafePrefixLength(pending, OPEN_THINK_TAGS, MAX_OPEN_TAG_LEN);
			if (safeLen === 0) {
				break;
			}
			const safeSlice = pending.slice(0, safeLen);
			textDelta += safeSlice;
			updateFenceState(safeSlice);
			pending = pending.slice(safeLen);
			break;
		}

		return { textDelta, thoughtDelta };
	}

	return {
		push(delta: string): NormalizedStreamChunk {
			if (!delta) {
				return { textDelta: '', thoughtDelta: '' };
			}
			pending += stripAnsiCodes(delta);
			return drain(false);
		},

		flush(): NormalizedStreamChunk {
			return drain(true);
		},
	};
}

/**
 * Strips ANSI escape sequences and separates any embedded `<think>` / `<thinking>` / `<thought>`
 * blocks from a complete persisted assistant message for consistent hydration.
 */
export function splitEmbeddedThoughts(rawText: string): SplitEmbeddedThoughtsResult {
	if (!rawText) {
		return { visibleText: '', embeddedThoughts: '' };
	}
	const normalizer = createStreamingOutputNormalizer();
	const chunk = normalizer.push(rawText);
	const tail = normalizer.flush();
	return {
		visibleText: (chunk.textDelta + tail.textDelta).trimStart(),
		embeddedThoughts: (chunk.thoughtDelta + tail.thoughtDelta).trim(),
	};
}

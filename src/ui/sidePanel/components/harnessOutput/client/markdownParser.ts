/** Supported GitHub-style alert callout kinds inside blockquotes. */
export type MarkdownCalloutKind = 'note' | 'tip' | 'important' | 'warning' | 'caution';

/** Column text alignment parsed from a GFM table separator row. */
export type MarkdownTableAlignment = 'left' | 'center' | 'right' | null;

/** Parsed inline Markdown AST node. */
export type MarkdownInlineNode =
	| { type: 'text'; value: string }
	| { type: 'break' }
	| { type: 'code'; value: string }
	| { type: 'strong'; children: MarkdownInlineNode[] }
	| { type: 'em'; children: MarkdownInlineNode[] }
	| { type: 'del'; children: MarkdownInlineNode[] }
	| { type: 'link'; href: string; labelText: string; children: MarkdownInlineNode[] };

/** Single item within an ordered or unordered Markdown list. */
export interface MarkdownListItem {
	checked?: boolean;
	blocks: MarkdownBlock[];
}

/** Parsed top-level Markdown block AST node carrying its raw source slice for incremental diffing. */
export type MarkdownBlock =
	| { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; inlines: MarkdownInlineNode[]; source: string }
	| { type: 'paragraph'; inlines: MarkdownInlineNode[]; source: string }
	| { type: 'code'; language: string; code: string; closed: boolean; source: string }
	| { type: 'hr'; source: string }
	| {
			type: 'blockquote';
			callout?: MarkdownCalloutKind;
			blocks: MarkdownBlock[];
			source: string;
	  }
	| { type: 'list'; ordered: boolean; start: number; items: MarkdownListItem[]; source: string }
	| {
			type: 'details';
			summary: string;
			open: boolean;
			blocks: MarkdownBlock[];
			source: string;
	  }
	| {
			type: 'table';
			alignments: MarkdownTableAlignment[];
			headers: MarkdownInlineNode[][];
			rows: MarkdownInlineNode[][][];
			source: string;
	  };

const MAX_INLINE_DEPTH = 8;
const MAX_BLOCK_DEPTH = 6;

const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*#*$/;
const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`~]*).*$/;
const HR_RE = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const LIST_ITEM_RE = /^([ \t]*)(?:([-*+])|(\d{1,9})([.)]))[ \t]+(.*)$/;
const TASK_PREFIX_RE = /^\[([ xX])\][ \t]+(.*)$/;
const CALLOUT_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(.*)$/i;
const TABLE_SEP_CELL_RE = /^:?-{3,}:?$/;
const AUTOLINK_RE =
	/^(?:https?:\/\/|file:\/\/\/|vscode(?:-insiders)?:\/\/file\/)[^\s<>()]+(?:\([^\s<>()]*\)[^\s<>()]*)*/i;
const DETAILS_OPEN_RE = /^ {0,3}<details(?:\s+([^>]*))?>[ \t]*(.*)$/i;
const DETAILS_CLOSE_RE = /^ {0,3}<\/details>[ \t]*$/i;
const SUMMARY_TAG_RE = /^ {0,3}<summary>(.*?)<\/summary>[ \t]*(.*)$/i;
const INLINE_BR_RE = /^<br\s*\/?>/i;

/** Normalizes line endings to LF so block and inline offsets remain predictable across platforms. */
function normalizeNewlines(input: string): string {
	return input.replace(/\r\n?/g, '\n');
}

/** Measures visual leading indentation in spaces (counting tabs as 2 spaces for nested Markdown lists). */
function getIndentWidth(leadingWhitespace: string): number {
	let width = 0;
	for (let i = 0; i < leadingWhitespace.length; i += 1) {
		width += leadingWhitespace[i] === '\t' ? 2 : 1;
	}
	return width;
}

/** Splits a GFM table row into trimmed cell strings while respecting escaped pipes and inline code spans. */
function splitTableRow(line: string): string[] {
	let trimmed = line.trim();
	if (trimmed.startsWith('|')) {
		trimmed = trimmed.slice(1);
	}
	if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) {
		trimmed = trimmed.slice(0, -1);
	}

	const cells: string[] = [];
	let current = '';
	let inCode = false;

	for (let i = 0; i < trimmed.length; i += 1) {
		const ch = trimmed[i];
		if (ch === '\\' && i + 1 < trimmed.length && trimmed[i + 1] === '|') {
			current += '|';
			i += 1;
			continue;
		}
		if (ch === '`') {
			inCode = !inCode;
			current += ch;
			continue;
		}
		if (ch === '|' && !inCode) {
			cells.push(current.trim());
			current = '';
			continue;
		}
		current += ch;
	}
	cells.push(current.trim());
	return cells;
}

/** Parses a GFM table delimiter row into column alignments, or returns `null` if invalid. */
function parseTableSeparator(line: string): MarkdownTableAlignment[] | null {
	if (!line.includes('-')) {
		return null;
	}
	const cells = splitTableRow(line);
	if (cells.length === 0) {
		return null;
	}
	const alignments: MarkdownTableAlignment[] = [];
	for (const cell of cells) {
		const compact = cell.replace(/\s+/g, '');
		if (!TABLE_SEP_CELL_RE.test(compact)) {
			return null;
		}
		const startsColon = compact.startsWith(':');
		const endsColon = compact.endsWith(':');
		if (startsColon && endsColon) {
			alignments.push('center');
		} else if (endsColon) {
			alignments.push('right');
		} else if (startsColon) {
			alignments.push('left');
		} else {
			alignments.push(null);
		}
	}
	return alignments;
}

/** Returns whether a line starts a distinct block structure that should terminate an open paragraph. */
function startsNewBlock(lines: readonly string[], index: number): boolean {
	const line = lines[index];
	if (line.trim().length === 0) {
		return true;
	}
	if (
		FENCE_OPEN_RE.test(line) ||
		HEADING_RE.test(line) ||
		HR_RE.test(line) ||
		DETAILS_OPEN_RE.test(line) ||
		/^ {0,3}>/.test(line) ||
		LIST_ITEM_RE.test(line)
	) {
		return true;
	}
	if (
		index + 1 < lines.length &&
		line.includes('|') &&
		parseTableSeparator(lines[index + 1]) !== null
	) {
		return true;
	}
	return false;
}

/** Finds the matching closing bracket for a Markdown link label starting at `openBracketIdx`. */
function findMatchingBracket(text: string, openBracketIdx: number): number {
	let depth = 0;
	for (let i = openBracketIdx; i < text.length; i += 1) {
		const ch = text[i];
		if (ch === '\\' && i + 1 < text.length) {
			i += 1;
			continue;
		}
		if (ch === '`') {
			const endTick = text.indexOf('`', i + 1);
			if (endTick !== -1) {
				i = endTick;
				continue;
			}
		}
		if (ch === '[') {
			depth += 1;
		} else if (ch === ']') {
			depth -= 1;
			if (depth === 0) {
				return i;
			}
		}
	}
	return -1;
}

/** Finds the matching closing parenthesis for a Markdown link destination starting at `openParenIdx`. */
function findMatchingParen(text: string, openParenIdx: number): number {
	let depth = 0;
	for (let i = openParenIdx; i < text.length; i += 1) {
		const ch = text[i];
		if (ch === '\\' && i + 1 < text.length) {
			i += 1;
			continue;
		}
		if (ch === '(') {
			depth += 1;
		} else if (ch === ')') {
			depth -= 1;
			if (depth === 0) {
				return i;
			}
		} else if (ch === '\n') {
			return -1;
		}
	}
	return -1;
}

/** Strips trailing sentence punctuation from bare autolinks while keeping balanced parentheses intact. */
function trimAutolinkTrailingPunctuation(rawUrl: string): string {
	let url = rawUrl;
	while (url.length > 0) {
		const last = url[url.length - 1];
		if (last === '.' || last === ',' || last === ';' || last === ':' || last === '!' || last === '?') {
			url = url.slice(0, -1);
			continue;
		}
		if (last === ')') {
			const opens = (url.match(/\(/g) ?? []).length;
			const closes = (url.match(/\)/g) ?? []).length;
			if (closes > opens) {
				url = url.slice(0, -1);
				continue;
			}
		}
		break;
	}
	return url;
}

/** Finds a closing inline delimiter (such as `**`, `~~`, or `*`) skipping escaped characters and code spans. */
function findClosingDelimiter(
	text: string,
	delimiter: string,
	fromIndex: number,
	requireWordBoundary = false
): number {
	const delimLen = delimiter.length;
	for (let i = fromIndex; i <= text.length - delimLen; i += 1) {
		const ch = text[i];
		if (ch === '\\' && i + 1 < text.length) {
			i += 1;
			continue;
		}
		if (ch === '`') {
			let tickLen = 1;
			while (i + tickLen < text.length && text[i + tickLen] === '`') {
				tickLen += 1;
			}
			const closingTick = text.indexOf('`'.repeat(tickLen), i + tickLen);
			if (closingTick !== -1) {
				i = closingTick + tickLen - 1;
				continue;
			}
		}
		if (text.startsWith(delimiter, i)) {
			if (i === fromIndex) {
				continue;
			}
			// Avoid matching single `*` inside `**` when searching for `*`.
			if (delimLen === 1 && text[i + 1] === delimiter) {
				i += 1;
				continue;
			}
			const prev = text[i - 1];
			if (prev === ' ' || prev === '\t' || prev === '\n') {
				continue;
			}
			if (requireWordBoundary) {
				const next = text[i + delimLen];
				if (next && /[A-Za-z0-9]/.test(next)) {
					continue;
				}
			}
			return i;
		}
	}
	return -1;
}

/** Pushes plain text onto an inline node list, coalescing adjacent text nodes. */
function pushTextNode(nodes: MarkdownInlineNode[], value: string): void {
	if (!value) {
		return;
	}
	const prev = nodes[nodes.length - 1];
	if (prev && prev.type === 'text') {
		prev.value += value;
	} else {
		nodes.push({ type: 'text', value });
	}
}

/**
 * Parses inline Markdown syntax (escapes, inline code, links, bare URLs, bold,
 * italic, strikethrough, and line breaks) into a nested AST with bounded recursion.
 */
export function parseInlineMarkdown(text: string, depth = 0): MarkdownInlineNode[] {
	if (!text) {
		return [];
	}
	if (depth >= MAX_INLINE_DEPTH) {
		return [{ type: 'text', value: text }];
	}

	const nodes: MarkdownInlineNode[] = [];
	let i = 0;

	while (i < text.length) {
		const ch = text[i];

		// Backslash escapes for Markdown punctuation.
		if (ch === '\\' && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!|~>]/.test(text[i + 1])) {
			pushTextNode(nodes, text[i + 1]);
			i += 2;
			continue;
		}

		// Line breaks (preserve hard breaks, explicit newlines, and inline `<br>` / `<br/>` tags).
		if (ch === '\n') {
			nodes.push({ type: 'break' });
			i += 1;
			continue;
		}
		if (ch === '<') {
			const brMatch = INLINE_BR_RE.exec(text.slice(i));
			if (brMatch) {
				nodes.push({ type: 'break' });
				i += brMatch[0].length;
				continue;
			}
		}

		// Inline code spans (single or multi-backtick).
		if (ch === '`') {
			let tickLen = 1;
			while (i + tickLen < text.length && text[i + tickLen] === '`') {
				tickLen += 1;
			}
			const fence = '`'.repeat(tickLen);
			const closeIdx = text.indexOf(fence, i + tickLen);
			if (closeIdx !== -1) {
				let codeContent = text.slice(i + tickLen, closeIdx);
				if (
					codeContent.length >= 2 &&
					codeContent.startsWith(' ') &&
					codeContent.endsWith(' ') &&
					codeContent.trim().length > 0
				) {
					codeContent = codeContent.slice(1, -1);
				}
				nodes.push({ type: 'code', value: codeContent });
				i = closeIdx + tickLen;
				continue;
			}
		}

		// Markdown links: [label](destination)
		if (ch === '[') {
			const closeBracket = findMatchingBracket(text, i);
			if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
				const closeParen = findMatchingParen(text, closeBracket + 1);
				if (closeParen !== -1) {
					const rawLabel = text.slice(i + 1, closeBracket);
					let rawHref = text.slice(closeBracket + 2, closeParen).trim();
					if (rawHref.startsWith('<') && rawHref.endsWith('>')) {
						rawHref = rawHref.slice(1, -1).trim();
					}
					// Strip optional Markdown link title after whitespace ("title" or 'title').
					const titleMatch = rawHref.match(/^(\S+)\s+["'][^"']*["']$/);
					if (titleMatch) {
						rawHref = titleMatch[1];
					}
					if (rawHref.length > 0) {
						nodes.push({
							type: 'link',
							href: rawHref,
							labelText: rawLabel,
							children: parseInlineMarkdown(rawLabel, depth + 1),
						});
						i = closeParen + 1;
						continue;
					}
				}
			}
		}

		// Bare https://, http://, file:///, or vscode://file/ autolinks.
		if (
			(ch === 'h' || ch === 'H' || ch === 'f' || ch === 'F' || ch === 'v' || ch === 'V') &&
			(i === 0 || /[\s([{]/.test(text[i - 1]))
		) {
			const match = AUTOLINK_RE.exec(text.slice(i));
			if (match) {
				const cleanUrl = trimAutolinkTrailingPunctuation(match[0]);
				if (cleanUrl.length > 0) {
					nodes.push({
						type: 'link',
						href: cleanUrl,
						labelText: cleanUrl,
						children: [{ type: 'text', value: cleanUrl }],
					});
					i += cleanUrl.length;
					continue;
				}
			}
		}

		// Bold + italic: ***...***
		if (text.startsWith('***', i) && text[i + 3] && !/\s/.test(text[i + 3])) {
			const closeIdx = findClosingDelimiter(text, '***', i + 3);
			if (closeIdx !== -1) {
				const inner = text.slice(i + 3, closeIdx);
				nodes.push({
					type: 'strong',
					children: [{ type: 'em', children: parseInlineMarkdown(inner, depth + 1) }],
				});
				i = closeIdx + 3;
				continue;
			}
		}

		// Bold: **...** or __...__
		if (
			(text.startsWith('**', i) || text.startsWith('__', i)) &&
			text[i + 2] &&
			!/\s/.test(text[i + 2])
		) {
			const delim = text.slice(i, i + 2);
			const isWordBound = delim === '__';
			const prevChar = i > 0 ? text[i - 1] : '';
			if (!isWordBound || !/[A-Za-z0-9]/.test(prevChar)) {
				const closeIdx = findClosingDelimiter(text, delim, i + 2, isWordBound);
				if (closeIdx !== -1) {
					const inner = text.slice(i + 2, closeIdx);
					nodes.push({
						type: 'strong',
						children: parseInlineMarkdown(inner, depth + 1),
					});
					i = closeIdx + 2;
					continue;
				}
			}
		}

		// Strikethrough: ~~...~~
		if (text.startsWith('~~', i) && text[i + 2] && !/\s/.test(text[i + 2])) {
			const closeIdx = findClosingDelimiter(text, '~~', i + 2);
			if (closeIdx !== -1) {
				const inner = text.slice(i + 2, closeIdx);
				nodes.push({
					type: 'del',
					children: parseInlineMarkdown(inner, depth + 1),
				});
				i = closeIdx + 2;
				continue;
			}
		}

		// Italic: *...* or word-boundary _..._
		if ((ch === '*' || ch === '_') && text[i + 1] && !/\s/.test(text[i + 1]) && text[i + 1] !== ch) {
			const isUnderscore = ch === '_';
			const prevChar = i > 0 ? text[i - 1] : '';
			if (!isUnderscore || !/[A-Za-z0-9]/.test(prevChar)) {
				const closeIdx = findClosingDelimiter(text, ch, i + 1, isUnderscore);
				if (closeIdx !== -1) {
					const inner = text.slice(i + 1, closeIdx);
					nodes.push({
						type: 'em',
						children: parseInlineMarkdown(inner, depth + 1),
					});
					i = closeIdx + 1;
					continue;
				}
			}
		}

		pushTextNode(nodes, ch);
		i += 1;
	}

	return nodes;
}

/** Parses an indented Markdown list block (supporting nested sub-lists and task checkboxes). */
function parseListBlock(
	lines: readonly string[],
	startIndex: number,
	depth: number
): { block: Extract<MarkdownBlock, { type: 'list' }>; nextIndex: number } {
	const firstMatch = LIST_ITEM_RE.exec(lines[startIndex]);
	const baseIndent = firstMatch ? getIndentWidth(firstMatch[1]) : 0;
	const ordered = Boolean(firstMatch?.[3]);
	const startNum = ordered && firstMatch?.[3] ? Number.parseInt(firstMatch[3], 10) : 1;

	const items: MarkdownListItem[] = [];
	let i = startIndex;

	while (i < lines.length) {
		const line = lines[i];
		if (line.trim().length === 0) {
			// Look ahead to see if the list continues after a single blank line.
			let probe = i + 1;
			while (probe < lines.length && lines[probe].trim().length === 0) {
				probe += 1;
			}
			const nextMatch = probe < lines.length ? LIST_ITEM_RE.exec(lines[probe]) : null;
			if (
				nextMatch &&
				getIndentWidth(nextMatch[1]) === baseIndent &&
				Boolean(nextMatch[3]) === ordered
			) {
				i = probe;
				continue;
			}
			break;
		}

		const itemMatch = LIST_ITEM_RE.exec(line);
		if (!itemMatch) {
			break;
		}
		const itemIndent = getIndentWidth(itemMatch[1]);
		const itemOrdered = Boolean(itemMatch[3]);
		if (itemIndent !== baseIndent || itemOrdered !== ordered) {
			break;
		}

		let firstLineContent = itemMatch[5];
		let checked: boolean | undefined;
		const taskMatch = TASK_PREFIX_RE.exec(firstLineContent);
		if (taskMatch) {
			checked = taskMatch[1].toLowerCase() === 'x';
			firstLineContent = taskMatch[2];
		}

		const itemLines: string[] = [firstLineContent];
		i += 1;

		// Collect indented continuation lines and nested sub-lists belonging to this item.
		let inFence = false;
		let fenceChar = '';
		let fenceLen = 0;

		while (i < lines.length) {
			const nextLine = lines[i];

			if (nextLine.trim().length === 0) {
				let lookahead = i + 1;
				while (lookahead < lines.length && lines[lookahead].trim().length === 0) {
					lookahead += 1;
				}
				if (lookahead >= lines.length) {
					break;
				}
				const afterBlank = lines[lookahead];
				const afterIndent = getIndentWidth(afterBlank.match(/^[ \t]*/)?.[0] ?? '');
				if (inFence || afterIndent > baseIndent) {
					itemLines.push('');
					i += 1;
					continue;
				}
				break;
			}

			const nextIndent = getIndentWidth(nextLine.match(/^[ \t]*/)?.[0] ?? '');
			if (!inFence) {
				const siblingMatch = LIST_ITEM_RE.exec(nextLine);
				if (siblingMatch && getIndentWidth(siblingMatch[1]) <= baseIndent) {
					break;
				}
				if (nextIndent <= baseIndent && startsNewBlock(lines, i)) {
					break;
				}
			}

			// Strip at least `baseIndent + 2` spaces (or the item's indent) so nested blocks parse cleanly.
			const stripCols = Math.min(nextIndent, baseIndent + 2);
			let consumedCols = 0;
			let cutIdx = 0;
			while (cutIdx < nextLine.length && consumedCols < stripCols) {
				consumedCols += nextLine[cutIdx] === '\t' ? 2 : 1;
				cutIdx += 1;
			}
			const stripped = nextLine.slice(cutIdx);

			const fenceCheck = FENCE_OPEN_RE.exec(stripped);
			if (!inFence && fenceCheck) {
				inFence = true;
				fenceChar = fenceCheck[1][0];
				fenceLen = fenceCheck[1].length;
			} else if (inFence) {
				const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
				if (closeRe.test(stripped)) {
					inFence = false;
				}
			}

			itemLines.push(stripped);
			i += 1;
		}

		const itemBlocks = parseBlocksFromLines(itemLines, depth + 1);
		items.push({
			...(checked !== undefined ? { checked } : {}),
			blocks: itemBlocks,
		});
	}

	const source = lines.slice(startIndex, i).join('\n');
	return {
		block: { type: 'list', ordered, start: startNum, items, source },
		nextIndex: i,
	};
}

/** Parses a slice of normalized lines into top-level Markdown block AST nodes. */
function parseBlocksFromLines(lines: readonly string[], depth: number): MarkdownBlock[] {
	if (depth >= MAX_BLOCK_DEPTH) {
		const joined = lines.join('\n').trim();
		return joined
			? [{ type: 'paragraph', inlines: parseInlineMarkdown(joined), source: joined }]
			: [];
	}

	const blocks: MarkdownBlock[] = [];
	let i = 0;

	while (i < lines.length) {
		const line = lines[i];

		// Skip blank lines between blocks.
		if (line.trim().length === 0) {
			i += 1;
			continue;
		}

		// 1. Fenced code block (streaming-safe even when closing fence has not arrived yet).
		const fenceMatch = FENCE_OPEN_RE.exec(line);
		if (fenceMatch) {
			const startIdx = i;
			const fenceChar = fenceMatch[1][0];
			const fenceLen = fenceMatch[1].length;
			const language = (fenceMatch[2] || '').trim().toLowerCase();
			const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
			const codeLines: string[] = [];
			let closed = false;
			i += 1;
			while (i < lines.length) {
				if (closeRe.test(lines[i])) {
					closed = true;
					i += 1;
					break;
				}
				codeLines.push(lines[i]);
				i += 1;
			}
			blocks.push({
				type: 'code',
				language,
				code: codeLines.join('\n'),
				closed,
				source: lines.slice(startIdx, i).join('\n'),
			});
			continue;
		}

		// 2. ATX Heading (# .. ######).
		const headingMatch = HEADING_RE.exec(line);
		if (headingMatch) {
			const level = Math.min(6, Math.max(1, headingMatch[1].length)) as 1 | 2 | 3 | 4 | 5 | 6;
			const content = (headingMatch[2] ?? '').trim();
			blocks.push({
				type: 'heading',
				level,
				inlines: parseInlineMarkdown(content),
				source: line,
			});
			i += 1;
			continue;
		}

		// 3. Horizontal rule (---, ***, ___).
		if (HR_RE.test(line)) {
			blocks.push({ type: 'hr', source: line });
			i += 1;
			continue;
		}

		// 3b. Safe HTML <details><summary>...</summary>...</details> accordion blocks.
		const detailsOpenMatch = DETAILS_OPEN_RE.exec(line);
		if (detailsOpenMatch) {
			const startIdx = i;
			const attrs = detailsOpenMatch[1] ?? '';
			const open = /\bopen\b/i.test(attrs);
			let summaryText = 'Details';
			const innerLines: string[] = [];
			const trailingOnOpen = (detailsOpenMatch[2] ?? '').trim();
			if (trailingOnOpen) {
				const inlineSummary = SUMMARY_TAG_RE.exec(trailingOnOpen);
				if (inlineSummary) {
					summaryText = inlineSummary[1].trim() || 'Details';
					if (inlineSummary[2].trim()) {
						innerLines.push(inlineSummary[2].trim());
					}
				} else {
					innerLines.push(trailingOnOpen);
				}
			}
			i += 1;
			while (i < lines.length) {
				if (DETAILS_CLOSE_RE.test(lines[i])) {
					i += 1;
					break;
				}
				const sumMatch = innerLines.length === 0 ? SUMMARY_TAG_RE.exec(lines[i]) : null;
				if (sumMatch) {
					summaryText = sumMatch[1].trim() || 'Details';
					if (sumMatch[2].trim()) {
						innerLines.push(sumMatch[2].trim());
					}
					i += 1;
					continue;
				}
				innerLines.push(lines[i]);
				i += 1;
			}
			blocks.push({
				type: 'details',
				summary: summaryText,
				open,
				blocks: parseBlocksFromLines(innerLines, depth + 1),
				source: lines.slice(startIdx, i).join('\n'),
			});
			continue;
		}

		// 4. Blockquote & GitHub-style alert callouts (> [!NOTE], etc.).
		if (/^ {0,3}>/.test(line)) {
			const startIdx = i;
			const innerLines: string[] = [];
			while (i < lines.length && /^ {0,3}>/.test(lines[i])) {
				innerLines.push(lines[i].replace(/^ {0,3}> ?/, ''));
				i += 1;
			}
			let callout: MarkdownCalloutKind | undefined;
			if (innerLines.length > 0) {
				const calloutMatch = CALLOUT_RE.exec(innerLines[0].trim());
				if (calloutMatch) {
					callout = calloutMatch[1].toLowerCase() as MarkdownCalloutKind;
					const remainder = calloutMatch[2].trim();
					if (remainder) {
						innerLines[0] = remainder;
					} else {
						innerLines.shift();
					}
				}
			}
			blocks.push({
				type: 'blockquote',
				...(callout ? { callout } : {}),
				blocks: parseBlocksFromLines(innerLines, depth + 1),
				source: lines.slice(startIdx, i).join('\n'),
			});
			continue;
		}

		// 5. GFM Table (header row + separator row + 0+ body rows).
		if (i + 1 < lines.length && line.includes('|')) {
			const alignments = parseTableSeparator(lines[i + 1]);
			if (alignments) {
				const startIdx = i;
				const headerCells = splitTableRow(line);
				const colCount = Math.max(headerCells.length, alignments.length);
				const normalizedAlignments: MarkdownTableAlignment[] = [];
				const headers: MarkdownInlineNode[][] = [];
				for (let c = 0; c < colCount; c += 1) {
					normalizedAlignments.push(alignments[c] ?? null);
					headers.push(parseInlineMarkdown(headerCells[c] ?? ''));
				}
				i += 2;
				const rows: MarkdownInlineNode[][][] = [];
				while (
					i < lines.length &&
					lines[i].trim().length > 0 &&
					lines[i].includes('|') &&
					!FENCE_OPEN_RE.test(lines[i])
				) {
					const rowCells = splitTableRow(lines[i]);
					const parsedRow: MarkdownInlineNode[][] = [];
					for (let c = 0; c < colCount; c += 1) {
						parsedRow.push(parseInlineMarkdown(rowCells[c] ?? ''));
					}
					rows.push(parsedRow);
					i += 1;
				}
				blocks.push({
					type: 'table',
					alignments: normalizedAlignments,
					headers,
					rows,
					source: lines.slice(startIdx, i).join('\n'),
				});
				continue;
			}
		}

		// 6. Ordered or unordered list (including nested lists & task checkboxes).
		if (LIST_ITEM_RE.test(line)) {
			const { block, nextIndex } = parseListBlock(lines, i, depth);
			blocks.push(block);
			i = nextIndex;
			continue;
		}

		// 7. Paragraph: consume consecutive plain lines until the next blank line or block boundary.
		const startIdx = i;
		const paraLines: string[] = [line];
		i += 1;
		while (i < lines.length && !startsNewBlock(lines, i)) {
			paraLines.push(lines[i]);
			i += 1;
		}
		const source = lines.slice(startIdx, i).join('\n');
		blocks.push({
			type: 'paragraph',
			inlines: parseInlineMarkdown(paraLines.join('\n').trim()),
			source,
		});
	}

	return blocks;
}

/**
 * Parses a full or partially streamed Markdown string into top-level {@link MarkdownBlock} AST nodes.
 * Preserves each block's raw `source` slice so the incremental renderer can freeze completed blocks
 * without re-creating DOM nodes on subsequent streaming deltas.
 */
export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
	if (!markdown) {
		return [];
	}
	const normalized = normalizeNewlines(markdown);
	return parseBlocksFromLines(normalized.split('\n'), 0);
}

/** Extracts the filename portion from a full OS file path. */
export function getFileBaseName(filePath: string): string {
	const parts = filePath.split(/[/\\]/);
	return parts[parts.length - 1] || filePath;
}

/** Formats a 1-based inclusive line range for display in bookmark badges. */
export function formatLineRange(startLine: number, endLine: number): string {
	return startLine === endLine ? `L${startLine}` : `L${startLine}-${endLine}`;
}

/** Returns the first non-empty trimmed line of a bookmark as a compact single-line summary. */
export function getSnippetSummary(lines: readonly string[]): string {
	for (const line of lines) {
		const trimmed = line.trim();
		if (trimmed) {
			return trimmed;
		}
	}
	return '(empty lines)';
}

const TOKEN_PATTERN =
	/(\/\/.*$|\/\*.*?\*\/|#.*$)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|\b(const|let|var|function|return|if|else|for|while|switch|case|break|continue|class|interface|type|export|import|from|async|await|try|catch|throw|new|public|private|protected|readonly|void|boolean|string|number|null|undefined|true|false|def|in|as|dependencies|implementation|plugins|apply)\b|\b(\d+(?:\.\d+)?)\b/g;

/**
 * Renders a single line of code into safe DOM nodes with lightweight CSP-compliant syntax
 * highlighting spans (comments, strings, keywords, and numeric literals).
 */
export function buildHighlightedCodeFragment(line: string): DocumentFragment {
	const fragment = document.createDocumentFragment();
	if (!line) {
		fragment.appendChild(document.createTextNode(' '));
		return fragment;
	}

	let lastIndex = 0;
	TOKEN_PATTERN.lastIndex = 0;
	let match: RegExpExecArray | null;

	while ((match = TOKEN_PATTERN.exec(line)) !== null) {
		if (match.index > lastIndex) {
			fragment.appendChild(document.createTextNode(line.slice(lastIndex, match.index)));
		}

		const span = document.createElement('span');
		if (match[1]) {
			span.className = 'hk-tok-comment';
		} else if (match[2]) {
			span.className = 'hk-tok-string';
		} else if (match[3]) {
			span.className = 'hk-tok-keyword';
		} else if (match[4]) {
			span.className = 'hk-tok-number';
		}
		span.textContent = match[0];
		fragment.appendChild(span);
		lastIndex = TOKEN_PATTERN.lastIndex;
	}

	if (lastIndex < line.length) {
		fragment.appendChild(document.createTextNode(line.slice(lastIndex)));
	}

	return fragment;
}

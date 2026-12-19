import type { MarkdownBlock } from './markdownParser';

type CodeBlockNode = Extract<MarkdownBlock, { type: 'code' }>;

/**
 * Broad multi-language tokenizer for CSP-safe DOM syntax highlighting (comments, strings,
 * annotations/decorators, keywords across TS/JS/Java/Python/Go/Rust/SQL/Shell, and numbers).
 */
const CODE_TOKEN_PATTERN =
	/(\/\/.*$|\/\*[\s\S]*?\*\/|#.*$|--\s.*$)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|(@[A-Za-z_][A-Za-z0-9_]*)|\b(abstract|as|async|await|boolean|break|case|catch|class|const|continue|def|default|delete|do|elif|else|enum|except|export|extends|false|final|finally|float|fn|for|from|func|function|if|implements|import|in|instanceof|int|interface|let|long|match|mut|new|none|null|override|package|private|protected|pub|public|raise|readonly|return|select|self|static|string|struct|super|switch|this|throw|throws|true|try|type|typeof|undefined|using|val|var|void|where|while|with|yield)\b|\b(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b/g;

/** Copies plain text to the system clipboard with a fallback for restricted webview focus states. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
	try {
		if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch {
		// Fall through to temporary textarea fallback.
	}

	try {
		const textarea = document.createElement('textarea');
		textarea.value = text;
		textarea.setAttribute('readonly', 'true');
		textarea.style.position = 'fixed';
		textarea.style.opacity = '0';
		textarea.style.pointerEvents = 'none';
		document.body.appendChild(textarea);
		textarea.select();
		const copied = document.execCommand('copy');
		textarea.remove();
		return copied;
	} catch {
		return false;
	}
}

/** Builds a CSP-safe syntax-highlighted `DocumentFragment` for a single line of code. */
function highlightCodeLine(line: string): DocumentFragment {
	const fragment = document.createDocumentFragment();
	if (!line) {
		return fragment;
	}

	let lastIndex = 0;
	CODE_TOKEN_PATTERN.lastIndex = 0;
	let match: RegExpExecArray | null;

	while ((match = CODE_TOKEN_PATTERN.exec(line)) !== null) {
		if (match.index > lastIndex) {
			fragment.appendChild(document.createTextNode(line.slice(lastIndex, match.index)));
		}

		const span = document.createElement('span');
		if (match[1]) {
			span.className = 'hk-md-tok-comment';
		} else if (match[2]) {
			span.className = 'hk-md-tok-string';
		} else if (match[3]) {
			span.className = 'hk-md-tok-annotation';
		} else if (match[4]) {
			span.className = 'hk-md-tok-keyword';
		} else if (match[5]) {
			span.className = 'hk-md-tok-number';
		}
		span.textContent = match[0];
		fragment.appendChild(span);
		lastIndex = CODE_TOKEN_PATTERN.lastIndex;
	}

	if (lastIndex < line.length) {
		fragment.appendChild(document.createTextNode(line.slice(lastIndex)));
	}

	return fragment;
}

/** Formats a concise human-readable language badge label for a fenced code block header. */
function formatLanguageLabel(language: string): string {
	if (!language) {
		return 'code';
	}
	const aliases: Record<string, string> = {
		ts: 'TypeScript',
		tsx: 'TSX',
		js: 'JavaScript',
		jsx: 'JSX',
		py: 'Python',
		java: 'Java',
		json: 'JSON',
		sh: 'Shell',
		bash: 'Bash',
		pwsh: 'PowerShell',
		powershell: 'PowerShell',
		xml: 'XML',
		html: 'HTML',
		css: 'CSS',
		sql: 'SQL',
		yaml: 'YAML',
		yml: 'YAML',
		md: 'Markdown',
		diff: 'Diff',
	};
	return aliases[language.toLowerCase()] ?? language;
}

/**
 * Renders a fenced Markdown code block card with a language header, Word Wrap toggle,
 * 1-click Copy button with visual confirmation, and CSP-safe DOM syntax or diff highlighting.
 */
export function renderCodeBlockComponent(
	block: CodeBlockNode,
	icons: Readonly<Record<string, string>>
): HTMLDivElement {
	const wrapper = document.createElement('div');
	wrapper.className = 'hk-md-codeblock';
	if (!block.closed) {
		wrapper.classList.add('is-streaming');
	}

	const header = document.createElement('div');
	header.className = 'hk-md-codeblock-header';

	const langWrap = document.createElement('div');
	langWrap.className = 'hk-md-codeblock-lang-wrap';

	const langEl = document.createElement('span');
	langEl.className = 'hk-md-codeblock-lang';
	langEl.textContent = formatLanguageLabel(block.language);
	langWrap.appendChild(langEl);

	if (!block.closed) {
		const liveBadge = document.createElement('span');
		liveBadge.className = 'hk-md-codeblock-live';
		liveBadge.textContent = 'Streaming…';
		langWrap.appendChild(liveBadge);
	}
	header.appendChild(langWrap);

	const actions = document.createElement('div');
	actions.className = 'hk-md-codeblock-actions';

	const pre = document.createElement('pre');
	pre.className = 'hk-md-codeblock-pre';

	const wrapBtn = document.createElement('button');
	wrapBtn.type = 'button';
	wrapBtn.className = 'hk-md-codeblock-btn';
	wrapBtn.title = 'Toggle word wrap';
	wrapBtn.textContent = 'Wrap';
	wrapBtn.addEventListener('click', () => {
		const isWrapped = pre.classList.toggle('is-wrap');
		wrapBtn.classList.toggle('is-active', isWrapped);
	});
	actions.appendChild(wrapBtn);

	const copyBtn = document.createElement('button');
	copyBtn.type = 'button';
	copyBtn.className = 'hk-md-codeblock-btn';
	copyBtn.title = 'Copy code';
	const copyLabel = document.createElement('span');
	copyLabel.textContent = 'Copy';
	copyBtn.appendChild(copyLabel);

	let resetTimer: number | undefined;
	copyBtn.addEventListener('click', () => {
		void copyTextToClipboard(block.code).then((ok) => {
			if (!ok) {
				return;
			}
			copyBtn.classList.add('is-copied');
			copyBtn.replaceChildren();
			if (icons.check) {
				copyBtn.insertAdjacentHTML('beforeend', icons.check);
			}
			const doneLabel = document.createElement('span');
			doneLabel.textContent = 'Copied';
			copyBtn.appendChild(doneLabel);

			if (resetTimer !== undefined) {
				window.clearTimeout(resetTimer);
			}
			resetTimer = window.setTimeout(() => {
				copyBtn.classList.remove('is-copied');
				copyBtn.replaceChildren();
				const labelAgain = document.createElement('span');
				labelAgain.textContent = 'Copy';
				copyBtn.appendChild(labelAgain);
				resetTimer = undefined;
			}, 1600);
		});
	});
	actions.appendChild(copyBtn);

	header.appendChild(actions);
	wrapper.appendChild(header);

	const codeEl = document.createElement('code');
	codeEl.className = 'hk-md-codeblock-code';

	const isDiff = block.language === 'diff' || block.language === 'patch';
	const lines = block.code.split('\n');
	for (let idx = 0; idx < lines.length; idx += 1) {
		const lineText = lines[idx];
		if (isDiff) {
			const lineSpan = document.createElement('span');
			lineSpan.className = 'hk-md-diff-line';
			if (lineText.startsWith('+') && !lineText.startsWith('+++')) {
				lineSpan.classList.add('hk-md-diff-line--add');
			} else if (lineText.startsWith('-') && !lineText.startsWith('---')) {
				lineSpan.classList.add('hk-md-diff-line--del');
			} else if (lineText.startsWith('@@')) {
				lineSpan.classList.add('hk-md-diff-line--hunk');
			}
			lineSpan.textContent = lineText;
			codeEl.appendChild(lineSpan);
		} else {
			codeEl.appendChild(highlightCodeLine(lineText));
		}
		if (idx < lines.length - 1) {
			codeEl.appendChild(document.createTextNode('\n'));
		}
	}

	pre.appendChild(codeEl);
	wrapper.appendChild(pre);
	return wrapper;
}

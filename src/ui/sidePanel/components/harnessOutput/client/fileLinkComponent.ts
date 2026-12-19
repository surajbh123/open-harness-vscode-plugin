import {
	formatLineRange,
	getFileBaseName,
} from '../../../../../stateStore/context/contextTypes';
import type { VsCodeWebviewApi } from '../../promptInput/client/state/composerState';
import type { MarkdownInlineNode } from './markdownParser';

/** Parsed local file navigation target extracted from a `file:///` URI or workspace-relative link. */
export interface ParsedFileLinkTarget {
	path: string;
	startLine?: number;
	endLine?: number;
}

const LINE_ANCHOR_RE = /^L?(\d+)(?:-L?(\d+))?$/i;
const COLON_LINE_SUFFIX_RE = /^(.+?):(\d+)(?:-(\d+)|:\d+)?$/;
const VSCODE_FILE_URI_RE = /^vscode(?:-insiders)?:\/\/file(\/.*)$/i;
const INLINE_CODE_FILE_REF_RE =
	/^([A-Za-z]:[\\/][^\s"'`<>|]+|(?:[.\w@-]+[\\/])+[\w.-]+\.[A-Za-z0-9_-]{1,12}|[\w.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|java|kt|py|go|rs|rb|php|cs|cpp|cc|c|h|hpp|swift|scala|sql|json|yaml|yml|toml|xml|html|css|scss|md|sh|bash|ps1|gradle|properties))(?::(\d+)(?:-(\d+))?(?::\d+)?|#L?(\d+)(?:-L?(\d+))?)$/i;
const SAFE_EXTERNAL_SCHEME_RE = /^https?:\/\//i;
const DISALLOWED_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

/** Safely decodes percent-encoded URI segments without throwing on malformed sequences. */
function safeDecodeUriComponent(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

/** Returns whether an `href` points to an allowed external HTTP(S) web URL. */
export function isSafeExternalHref(href: string): boolean {
	return SAFE_EXTERNAL_SCHEME_RE.test(href.trim());
}

/**
 * Parses a `file:///` URI (Windows drive letters, POSIX paths, or UNC shares) or a
 * workspace-relative file link (with optional `#Lstart-Lend` or `:start-end` line ranges)
 * into a {@link ParsedFileLinkTarget} suitable for VS Code navigation.
 */
export function parseFileLinkTarget(rawHref: string): ParsedFileLinkTarget | null {
	const trimmed = rawHref.trim();
	if (!trimmed || trimmed.startsWith('#') || isSafeExternalHref(trimmed)) {
		return null;
	}

	let working = trimmed;
	let startLine: number | undefined;
	let endLine: number | undefined;

	// Extract optional `#L23-L35` / `#L23` / `#23-35` hash fragment.
	const hashIdx = working.indexOf('#');
	if (hashIdx !== -1) {
		const fragment = working.slice(hashIdx + 1).trim();
		working = working.slice(0, hashIdx);
		const lineMatch = LINE_ANCHOR_RE.exec(fragment);
		if (lineMatch) {
			startLine = Number.parseInt(lineMatch[1], 10);
			endLine = lineMatch[2] ? Number.parseInt(lineMatch[2], 10) : startLine;
		}
	}

	// Strip optional query string.
	const queryIdx = working.indexOf('?');
	if (queryIdx !== -1) {
		working = working.slice(0, queryIdx);
	}

	let filePath: string;
	const vscodeFileMatch = VSCODE_FILE_URI_RE.exec(working);
	if (vscodeFileMatch) {
		const decoded = safeDecodeUriComponent(vscodeFileMatch[1]);
		filePath = /^\/[a-zA-Z]:[\\/]/.test(decoded) ? decoded.slice(1) : decoded;
	} else if (/^file:\/\//i.test(working)) {
		const withoutScheme = working.slice('file://'.length);
		// Handle `file:///s:/...` (Windows), `file:///Users/...` (POSIX), and `file://host/share/...` (UNC).
		if (withoutScheme.startsWith('/')) {
			const decoded = safeDecodeUriComponent(withoutScheme);
			filePath = /^\/[a-zA-Z]:[\\/]/.test(decoded) ? decoded.slice(1) : decoded;
		} else {
			filePath = `//${safeDecodeUriComponent(withoutScheme)}`;
		}
	} else {
		// Reject other schemes like `mailto:`, `javascript:`, `command:`, or `vscode:`.
		if (DISALLOWED_SCHEME_RE.test(working) && !/^[a-zA-Z]:[\\/]/.test(working)) {
			return null;
		}
		filePath = safeDecodeUriComponent(working);
		// Only treat relative strings as files if they look like a path or have a file extension.
		const looksLikeFile =
			filePath.includes('/') ||
			filePath.includes('\\') ||
			/\.[A-Za-z0-9_-]{1,12}$/.test(filePath);
		if (!looksLikeFile) {
			return null;
		}
	}

	// Support trailing `:line` or `:start-end` suffix when no hash anchor was present.
	if (startLine === undefined) {
		const colonMatch = COLON_LINE_SUFFIX_RE.exec(filePath);
		if (colonMatch && colonMatch[1] && !/^[a-zA-Z]$/.test(colonMatch[1])) {
			filePath = colonMatch[1];
			startLine = Number.parseInt(colonMatch[2], 10);
			endLine = colonMatch[3] ? Number.parseInt(colonMatch[3], 10) : startLine;
		}
	}

	if (!filePath) {
		return null;
	}

	if (startLine !== undefined && (!Number.isFinite(startLine) || startLine < 1)) {
		startLine = undefined;
		endLine = undefined;
	} else if (endLine !== undefined && startLine !== undefined && endLine < startLine) {
		endLine = startLine;
	}

	return {
		path: filePath,
		...(startLine !== undefined ? { startLine } : {}),
		...(endLine !== undefined ? { endLine } : {}),
	};
}

/**
 * Detects inline code spans formatted as file+line citations (e.g., `src/app/Foo.ts:42-50`
 * or `SuccessService.java:23`) commonly emitted by Claude Code, Codex, and Copilot,
 * while ignoring host:port strings and arbitrary code expressions.
 */
export function parseInlineCodeFileRef(codeText: string): ParsedFileLinkTarget | null {
	const trimmed = codeText.trim();
	if (!trimmed || trimmed.length > 260 || /\s/.test(trimmed) || trimmed.includes('://')) {
		return null;
	}
	const match = INLINE_CODE_FILE_REF_RE.exec(trimmed);
	if (!match) {
		return null;
	}
	const filePath = match[1];
	const startRaw = match[2] ?? match[4];
	const endRaw = match[3] ?? match[5];
	const startLine = startRaw ? Number.parseInt(startRaw, 10) : undefined;
	let endLine = endRaw ? Number.parseInt(endRaw, 10) : startLine;
	if (startLine === undefined || !Number.isFinite(startLine) || startLine < 1) {
		return null;
	}
	if (endLine !== undefined && endLine < startLine) {
		endLine = startLine;
	}
	return {
		path: filePath,
		startLine,
		...(endLine !== undefined ? { endLine } : {}),
	};
}

/** Chooses a concise display label for a file link pill without repeating raw paths or line numbers. */
function buildFilePillLabel(target: ParsedFileLinkTarget, rawLabelText: string): string {
	const cleaned = rawLabelText.trim().replace(/^`|`$/g, '');
	if (
		!cleaned ||
		/^file:\/\//i.test(cleaned) ||
		cleaned.includes('/') ||
		cleaned.includes('\\')
	) {
		return getFileBaseName(target.path);
	}
	return cleaned;
}

/**
 * Renders a compact, clickable inline File Link Pill (`[icon] SuccessService.java  L23-35`)
 * that dispatches `openContextItem` to open the target file and highlight its line range in VS Code.
 */
export function renderFileLinkPill(
	target: ParsedFileLinkTarget,
	rawLabelText: string,
	icons: Readonly<Record<string, string>>,
	vscode: VsCodeWebviewApi
): HTMLButtonElement {
	const btn = document.createElement('button');
	btn.type = 'button';
	btn.className = 'hk-md-file-pill';

	const rangeLabel =
		target.startLine !== undefined
			? formatLineRange(target.startLine, target.endLine ?? target.startLine)
			: '';
	btn.title = rangeLabel ? `${target.path} (${rangeLabel})` : target.path;

	if (icons.file) {
		const iconWrap = document.createElement('span');
		iconWrap.className = 'hk-md-file-pill-icon';
		iconWrap.insertAdjacentHTML('beforeend', icons.file);
		btn.appendChild(iconWrap);
	}

	const label = document.createElement('span');
	label.className = 'hk-md-file-pill-name';
	const displayName = buildFilePillLabel(target, rawLabelText);
	label.textContent = displayName;
	btn.appendChild(label);

	// Append line range badge unless the custom label already carries the line numbers.
	const labelAlreadyHasLine =
		target.startLine !== undefined &&
		new RegExp(`(?::|#|\\bL)${target.startLine}\\b`, 'i').test(displayName);
	if (rangeLabel && !labelAlreadyHasLine) {
		const badge = document.createElement('span');
		badge.className = 'hk-md-file-pill-range';
		badge.textContent = rangeLabel;
		btn.appendChild(badge);
	}

	btn.addEventListener('click', (event) => {
		event.preventDefault();
		event.stopPropagation();
		vscode.postMessage({
			type: 'openContextItem',
			kind: target.startLine !== undefined ? 'lines' : 'file',
			path: target.path,
			...(target.startLine !== undefined
				? { startLine: target.startLine, endLine: target.endLine ?? target.startLine }
				: {}),
		});
	});

	return btn;
}

/**
 * Renders a safe external HTTP(S) link anchor that delegates opening to the extension host
 * via `openExternalUrl` instead of navigating the webview frame directly.
 */
export function renderExternalLinkAnchor(
	href: string,
	children: readonly MarkdownInlineNode[],
	renderInlines: (nodes: readonly MarkdownInlineNode[]) => DocumentFragment,
	icons: Readonly<Record<string, string>>,
	vscode: VsCodeWebviewApi
): HTMLAnchorElement {
	const anchor = document.createElement('a');
	anchor.className = 'hk-md-link';
	anchor.href = '#';
	anchor.title = href;
	anchor.appendChild(renderInlines(children));

	if (icons['arrow-up-right']) {
		const arrow = document.createElement('span');
		arrow.className = 'hk-md-link-arrow';
		arrow.insertAdjacentHTML('beforeend', icons['arrow-up-right']);
		anchor.appendChild(arrow);
	}

	anchor.addEventListener('click', (event) => {
		event.preventDefault();
		event.stopPropagation();
		vscode.postMessage({
			type: 'openExternalUrl',
			url: href,
		});
	});

	return anchor;
}

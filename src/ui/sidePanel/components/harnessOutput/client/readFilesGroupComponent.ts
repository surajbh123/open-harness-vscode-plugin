import { getFileBaseName } from '../../../../../stateStore/context/contextTypes';
import type { ToolCallViewModel } from '../../promptInput/config';
import type { ComposerState, VsCodeWebviewApi } from '../../promptInput/client/state/composerState';
import { copyTextToClipboard } from './codeBlockComponent';
import { parseFileLinkTarget } from './fileLinkComponent';
import { stripAnsiCodes } from './outputNormalizer';

/** Controller for a consolidated Read Files card grouping consecutive file-read tool calls. */
export interface ReadFilesGroupController {
	readonly element: HTMLDivElement;
	hasToolCall(toolCallId: string): boolean;
	upsertToolCall(toolCall: ToolCallViewModel): void;
	removeToolCall(toolCallId: string): boolean;
}

interface ExtractedReadTarget {
	key: string;
	path: string;
	normalizedPath: string;
	displayPath: string;
	line?: number;
	navigable: boolean;
	verified?: boolean;
}

interface DeduplicatedReadFile {
	key: string;
	path: string;
	normalizedPath: string;
	displayPath: string;
	line?: number;
	navigable: boolean;
	verified?: boolean;
	calls: ToolCallViewModel[];
	status: ToolCallViewModel['status'];
	hasPreview: boolean;
}

const BOOK_OPEN_ICON_SVG =
	'<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3.5h4.25A1.75 1.75 0 0 1 8 5.25V13a1.5 1.5 0 0 0-1.5-1.5H2v-8Z"/><path d="M14 3.5H9.75A1.75 1.75 0 0 0 8 5.25V13a1.5 1.5 0 0 1 1.5-1.5H14v-8Z"/></svg>';

const IMAGE_EXTENSION_RE = /\.(?:png|jpe?g|gif|webp|svg|bmp|ico|avif|tiff?)$/i;
const READ_TITLE_PREFIX_RE =
	/^(?:reading|viewing|read\s+file|view\s+file|open\s+file|read|view|file|open)\s+/i;
const DRIVE_ONLY_RE = /^[A-Za-z]:$/;

/** Returns whether a tool call should be consolidated into a Read Files group card. */
export function isGroupableReadToolCall(toolCall: ToolCallViewModel): boolean {
	return toolCall.kind === 'read' && !toolCall.hasDiff;
}

/** Normalizes slashes and leading `./` segments for consistent file deduplication and prefix matching. */
function normalizeSlashPath(rawPath: string): string {
	return rawPath.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/');
}

const INPUT_PATH_KEYS = [
	'file_path',
	'filePath',
	'Path',
	'path',
	'target_file',
	'targetFile',
	'uri',
	'filename',
	'file',
] as const;
const INPUT_CONTAINER_KEYS = [
	'args',
	'arguments',
	'readToolCall',
	'editToolCall',
	'params',
	'input',
] as const;

/** Recursively extracts a candidate file path from parsed tool `inputPreview` JSON when `locations` is absent. */
function findPathInParsedInput(node: unknown, depth = 0): string | undefined {
	if (!node || typeof node !== 'object' || depth > 3) {
		return undefined;
	}
	if (Array.isArray(node)) {
		for (const entry of node) {
			const hit = findPathInParsedInput(entry, depth + 1);
			if (hit) {
				return hit;
			}
		}
		return undefined;
	}
	const rec = node as Record<string, unknown>;
	for (const key of INPUT_PATH_KEYS) {
		const val = rec[key];
		if (typeof val === 'string' && val.trim().length > 0) {
			return val.trim();
		}
	}
	for (const key of INPUT_CONTAINER_KEYS) {
		const nested = rec[key];
		if (nested && typeof nested === 'object') {
			const hit = findPathInParsedInput(nested, depth + 1);
			if (hit) {
				return hit;
			}
		}
	}
	return undefined;
}

/** Extracts a fallback path string from JSON-serialized `inputPreview` for hydrated historical tool calls. */
function extractPathFromInputPreview(inputPreview?: string): string | undefined {
	if (!inputPreview) {
		return undefined;
	}
	const trimmed = inputPreview.trim();
	if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
		return undefined;
	}
	try {
		return findPathInParsedInput(JSON.parse(trimmed));
	} catch {
		return undefined;
	}
}

/** Extracts the file target, deduplication key, workspace-relative display path, and navigation metadata from a read tool call. */
function extractReadTarget(toolCall: ToolCallViewModel): ExtractedReadTarget {
	const strippedTitle = toolCall.title
		.trim()
		.replace(READ_TITLE_PREFIX_RE, '')
		.replace(/^["'`]+|["'`]+$/g, '')
		.trim();
	const normalizedTitlePath = strippedTitle ? normalizeSlashPath(strippedTitle) : '';

	const firstLoc = toolCall.locations?.find((loc) => loc.path.trim().length > 0);
	if (firstLoc) {
		const parsedLoc = parseFileLinkTarget(firstLoc.path);
		const rawPath = parsedLoc?.path ?? firstLoc.path.trim();
		const normalizedPath = normalizeSlashPath(rawPath);
		const hostDisplayPath = firstLoc.displayPath?.trim()
			? normalizeSlashPath(firstLoc.displayPath)
			: undefined;
		const titleIsRelativeSuffix =
			!hostDisplayPath &&
			Boolean(normalizedTitlePath) &&
			normalizedTitlePath.length < normalizedPath.length &&
			normalizedPath.toLowerCase().endsWith(`/${normalizedTitlePath.toLowerCase()}`);
		return {
			key: normalizedPath.toLowerCase(),
			path: rawPath,
			normalizedPath,
			displayPath:
				hostDisplayPath ?? (titleIsRelativeSuffix ? normalizedTitlePath : normalizedPath),
			line: firstLoc.line ?? parsedLoc?.startLine,
			navigable: firstLoc.verified !== false,
			verified: firstLoc.verified,
		};
	}

	const inputPath = extractPathFromInputPreview(toolCall.inputPreview);
	const rawCandidate = inputPath ?? (strippedTitle || toolCall.title.trim() || 'File');
	const parsedCandidate = parseFileLinkTarget(rawCandidate);
	const candidate = parsedCandidate?.path ?? rawCandidate;
	const normalizedPath = normalizeSlashPath(candidate);
	const looksLikePath =
		Boolean(parsedCandidate) ||
		normalizedPath.includes('/') ||
		/\.[A-Za-z0-9_-]{1,12}$/.test(normalizedPath);

	return {
		key: normalizedPath.toLowerCase(),
		path: candidate,
		normalizedPath,
		displayPath: normalizedPath,
		line: parsedCandidate?.startLine,
		navigable: looksLikePath,
	};
}

/** Computes the longest shared parent directory across normalized slash paths, omitting drive-only roots. */
function extractCommonDirectory(normalizedPaths: readonly string[]): string {
	if (normalizedPaths.length === 0) {
		return '';
	}

	const dirSegmentsList: string[][] = [];
	for (const fullPath of normalizedPaths) {
		const slashIdx = fullPath.lastIndexOf('/');
		if (slashIdx <= 0) {
			return '';
		}
		dirSegmentsList.push(fullPath.slice(0, slashIdx).split('/'));
	}

	const first = dirSegmentsList[0];
	let prefixLength = first.length;
	for (let i = 1; i < dirSegmentsList.length; i += 1) {
		const current = dirSegmentsList[i];
		const limit = Math.min(prefixLength, current.length);
		let matched = 0;
		while (matched < limit && first[matched] === current[matched]) {
			matched += 1;
		}
		prefixLength = matched;
		if (prefixLength === 0) {
			return '';
		}
	}

	const joined = first.slice(0, prefixLength).join('/');
	if (!joined || DRIVE_ONLY_RE.test(joined)) {
		return '';
	}
	return joined;
}

/** Formats the concise filename-only label for a Read Files row. */
function formatFileRowLabel(displayPath: string): string {
	return getFileBaseName(displayPath) || displayPath;
}

/** Resolves an aggregate status across one or more tool calls (`running` > `pending` > `failed` > `completed`). */
function computeAggregateStatus(
	calls: readonly ToolCallViewModel[]
): ToolCallViewModel['status'] {
	let hasRunning = false;
	let hasPending = false;
	let hasFailed = false;
	for (const call of calls) {
		if (call.status === 'running') {
			hasRunning = true;
		} else if (call.status === 'pending') {
			hasPending = true;
		} else if (call.status === 'failed') {
			hasFailed = true;
		}
	}
	if (hasRunning) {
		return 'running';
	}
	if (hasPending) {
		return 'pending';
	}
	if (hasFailed) {
		return 'failed';
	}
	return 'completed';
}

/** Formats a concise status badge label for Read Files group headers and rows. */
function formatStatusLabel(status: ToolCallViewModel['status']): string {
	switch (status) {
		case 'pending':
			return 'Pending';
		case 'running':
			return 'Running…';
		case 'completed':
			return 'Done';
		case 'failed':
			return 'Failed';
	}
}

/** Formats an elapsed read duration in seconds (e.g. `1.4s`, `<0.1s`, or `1m 12s`). */
function formatElapsedDuration(elapsedMs: number): string {
	if (elapsedMs < 100) {
		return '<0.1s';
	}
	const seconds = elapsedMs / 1000;
	if (seconds < 60) {
		return `${seconds.toFixed(1)}s`;
	}
	const mins = Math.floor(seconds / 60);
	const remSecs = Math.round(seconds % 60);
	return remSecs > 0 ? `${mins}m ${remSecs}s` : `${mins}m`;
}

/** Returns sanitized input/output preview strings for a tool call. */
function getToolPreviewTexts(call: ToolCallViewModel): { inputText: string; outputText: string } {
	return {
		inputText: call.inputPreview ? stripAnsiCodes(call.inputPreview).trim() : '',
		outputText: call.outputPreview ? stripAnsiCodes(call.outputPreview).trim() : '',
	};
}

/** Returns whether a tool call carries non-empty input or output preview content. */
function hasToolPreview(call: ToolCallViewModel): boolean {
	const { inputText, outputText } = getToolPreviewTexts(call);
	return Boolean(inputText || outputText);
}

/**
 * Creates a collapsible **Read Files** group card that deduplicates consecutive `read`
 * tool calls by file path, displays repeat multipliers (`(2×)`), preserves open output
 * drawers and collapse state across streaming updates, and summarizes the shared folder.
 *
 * @example
 * const group = createReadFilesGroup(state, vscode);
 * group.upsertToolCall(readCall);
 * listEl.appendChild(group.element);
 */
export function createReadFilesGroup(
	state: ComposerState,
	vscode: VsCodeWebviewApi
): ReadFilesGroupController {
	const root = document.createElement('div');
	root.className = 'hk-read-group';

	const callsById = new Map<string, ToolCallViewModel>();
	const callOrder: string[] = [];
	const expandedFileKeys = new Set<string>();

	let isCollapsed = false;
	let observedLiveRun = false;
	let startedAtMs: number | undefined;
	let completedAtMs: number | undefined;

	/** Opens a file or specific line location inside VS Code via `openContextItem`. */
	function openFileInEditor(file: DeduplicatedReadFile): void {
		if (!file.navigable) {
			return;
		}
		const line = file.calls.length === 1 ? file.line : undefined;
		vscode.postMessage({
			type: 'openContextItem',
			kind: line ? 'lines' : 'file',
			path: file.path,
			...(line ? { startLine: line, endLine: line } : {}),
		});
	}

	/** Aggregates ordered tool calls into deduplicated file rows preserving first-seen order. */
	function buildDeduplicatedFiles(): DeduplicatedReadFile[] {
		const byKey = new Map<string, DeduplicatedReadFile>();
		const ordered: DeduplicatedReadFile[] = [];

		for (const id of callOrder) {
			const call = callsById.get(id);
			if (!call) {
				continue;
			}
			const target = extractReadTarget(call);
			const existing = byKey.get(target.key);
			if (existing) {
				existing.calls.push(call);
				if (target.verified === true || (target.navigable && !existing.navigable)) {
					existing.path = target.path;
					existing.normalizedPath = target.normalizedPath;
					existing.displayPath = target.displayPath;
					existing.navigable = target.navigable;
					existing.verified = target.verified;
				}
				if (hasToolPreview(call)) {
					existing.hasPreview = true;
				}
			} else {
				const entry: DeduplicatedReadFile = {
					key: target.key,
					path: target.path,
					normalizedPath: target.normalizedPath,
					displayPath: target.displayPath,
					line: target.line,
					navigable: target.navigable,
					verified: target.verified,
					calls: [call],
					status: call.status,
					hasPreview: hasToolPreview(call),
				};
				byKey.set(target.key, entry);
				ordered.push(entry);
			}
		}

		for (const entry of ordered) {
			entry.status = computeAggregateStatus(entry.calls);
		}
		return ordered;
	}

	/** Renders the inline output/input preview drawer beneath an expanded file row. */
	function renderFileDrawer(file: DeduplicatedReadFile): HTMLDivElement {
		const drawer = document.createElement('div');
		drawer.className = 'hk-read-file-drawer';

		const previewCalls = file.calls
			.map((call, index) => ({
				index,
				call,
				...getToolPreviewTexts(call),
			}))
			.filter((entry) => Boolean(entry.inputText || entry.outputText));

		const combinedCopyText = previewCalls
			.map((entry, idx) => {
				const body = entry.outputText || entry.inputText;
				return previewCalls.length > 1 ? `--- Read ${idx + 1} ---\n${body}` : body;
			})
			.join('\n\n');

		const drawerHeader = document.createElement('div');
		drawerHeader.className = 'hk-read-file-drawer-header';

		const drawerTitle = document.createElement('span');
		drawerTitle.className = 'hk-read-file-drawer-title';
		drawerTitle.textContent =
			previewCalls.length > 1 ? `Output (${previewCalls.length} reads)` : 'Output';
		drawerHeader.appendChild(drawerTitle);

		const copyBtn = document.createElement('button');
		copyBtn.type = 'button';
		copyBtn.className = 'hk-read-file-drawer-copy';
		copyBtn.title = 'Copy read output';
		copyBtn.textContent = 'Copy';
		copyBtn.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			void copyTextToClipboard(combinedCopyText).then((ok) => {
				if (!ok) {
					return;
				}
				copyBtn.textContent = 'Copied';
				window.setTimeout(() => {
					copyBtn.textContent = 'Copy';
				}, 1400);
			});
		});
		drawerHeader.appendChild(copyBtn);
		drawer.appendChild(drawerHeader);

		for (let i = 0; i < previewCalls.length; i += 1) {
			const entry = previewCalls[i];
			if (previewCalls.length > 1) {
				const readLabel = document.createElement('div');
				readLabel.className = 'hk-read-file-drawer-section';
				readLabel.textContent = `Read ${i + 1}`;
				drawer.appendChild(readLabel);
			}
			if (entry.inputText && entry.outputText) {
				const inputLabel = document.createElement('div');
				inputLabel.className = 'hk-read-file-drawer-section';
				inputLabel.textContent = 'Input';
				drawer.appendChild(inputLabel);

				const inputPre = document.createElement('pre');
				inputPre.className = 'hk-read-file-drawer-pre';
				inputPre.textContent = entry.inputText;
				drawer.appendChild(inputPre);

				const outputLabel = document.createElement('div');
				outputLabel.className = 'hk-read-file-drawer-section';
				outputLabel.textContent = 'Output';
				drawer.appendChild(outputLabel);
			}

			const pre = document.createElement('pre');
			pre.className = 'hk-read-file-drawer-pre';
			pre.textContent = entry.outputText || entry.inputText;
			drawer.appendChild(pre);
		}

		return drawer;
	}

	/** Rebuilds the Read Files group DOM while preserving collapse and expanded-drawer state. */
	function render(): void {
		const allCalls: ToolCallViewModel[] = [];
		for (const id of callOrder) {
			const call = callsById.get(id);
			if (call) {
				allCalls.push(call);
			}
		}

		const files = buildDeduplicatedFiles();
		const uniqueCount = files.length;
		const totalReads = allCalls.length;
		const groupStatus = computeAggregateStatus(allCalls);
		const commonDir = extractCommonDirectory(files.map((f) => f.displayPath));
		const previewableFiles = files.filter((f) => f.hasPreview);
		const allPreviewsOpen =
			previewableFiles.length > 0 &&
			previewableFiles.every((f) => expandedFileKeys.has(f.key));

		// Prune stale expanded keys if a file was removed.
		const validKeys = new Set(files.map((f) => f.key));
		for (const key of expandedFileKeys) {
			if (!validKeys.has(key)) {
				expandedFileKeys.delete(key);
			}
		}

		root.className = `hk-read-group hk-read-group--${groupStatus}${isCollapsed ? ' is-collapsed' : ''}`;
		root.replaceChildren();

		// Header row
		const header = document.createElement('div');
		header.className = 'hk-read-group-header';
		header.addEventListener('click', () => {
			isCollapsed = !isCollapsed;
			render();
		});

		const headerLeft = document.createElement('div');
		headerLeft.className = 'hk-read-group-header-left';

		const bookIcon = document.createElement('span');
		bookIcon.className = 'hk-read-group-icon';
		bookIcon.insertAdjacentHTML('beforeend', BOOK_OPEN_ICON_SVG);
		headerLeft.appendChild(bookIcon);

		const titleEl = document.createElement('span');
		titleEl.className = 'hk-read-group-title';
		titleEl.textContent = 'Read Files';
		headerLeft.appendChild(titleEl);

		const countBadge = document.createElement('span');
		countBadge.className = 'hk-read-group-count';
		const fileWord = uniqueCount === 1 ? 'file' : 'files';
		countBadge.textContent =
			totalReads > uniqueCount
				? `${uniqueCount} ${fileWord} · ${totalReads} reads`
				: `${uniqueCount} ${fileWord}`;
		headerLeft.appendChild(countBadge);

		header.appendChild(headerLeft);

		const headerRight = document.createElement('div');
		headerRight.className = 'hk-read-group-header-right';

		const statusPill = document.createElement('span');
		statusPill.className = `hk-read-group-status hk-read-group-status--${groupStatus}`;
		const statusDot = document.createElement('span');
		statusDot.className = 'hk-read-group-status-dot';
		statusPill.appendChild(statusDot);
		const statusLabel = document.createElement('span');
		statusLabel.textContent = formatStatusLabel(groupStatus);
		statusPill.appendChild(statusLabel);
		headerRight.appendChild(statusPill);

		if (previewableFiles.length > 0) {
			const viewAllBtn = document.createElement('button');
			viewAllBtn.type = 'button';
			viewAllBtn.className = `hk-read-group-view-btn${allPreviewsOpen ? ' is-active' : ''}`;
			viewAllBtn.textContent = allPreviewsOpen ? 'Hide' : 'View';
			viewAllBtn.title = allPreviewsOpen ? 'Hide all read outputs' : 'View all read outputs';
			viewAllBtn.addEventListener('click', (event) => {
				event.stopPropagation();
				if (allPreviewsOpen) {
					expandedFileKeys.clear();
				} else {
					isCollapsed = false;
					for (const file of previewableFiles) {
						expandedFileKeys.add(file.key);
					}
				}
				render();
			});
			headerRight.appendChild(viewAllBtn);
		}

		const toggleBtn = document.createElement('button');
		toggleBtn.type = 'button';
		toggleBtn.className = 'hk-read-group-toggle';
		toggleBtn.title = isCollapsed ? 'Expand read files' : 'Collapse read files';
		toggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
		if (state.icons.chevron) {
			toggleBtn.insertAdjacentHTML('beforeend', state.icons.chevron);
		}
		toggleBtn.addEventListener('click', (event) => {
			event.stopPropagation();
			isCollapsed = !isCollapsed;
			render();
		});
		headerRight.appendChild(toggleBtn);

		header.appendChild(headerRight);
		root.appendChild(header);

		if (isCollapsed) {
			return;
		}

		// Deduplicated file rows
		const list = document.createElement('div');
		list.className = 'hk-read-group-list';

		for (const file of files) {
			const item = document.createElement('div');
			item.className = 'hk-read-file-item';

			const row = document.createElement('div');
			row.className = 'hk-read-file-row';

			const rowLeft = document.createElement('div');
			rowLeft.className = 'hk-read-file-left';

			const isImage = IMAGE_EXTENSION_RE.test(file.normalizedPath);
			const iconSvg = isImage ? (state.icons.image ?? state.icons.file) : state.icons.file;
			if (iconSvg) {
				const iconWrap = document.createElement('span');
				iconWrap.className = 'hk-read-file-icon';
				iconWrap.insertAdjacentHTML('beforeend', iconSvg);
				rowLeft.appendChild(iconWrap);
			}

			const nameBtn = document.createElement('button');
			nameBtn.type = 'button';
			nameBtn.className = 'hk-read-file-name';
			nameBtn.textContent = formatFileRowLabel(file.displayPath);
			const baseTooltip =
				file.calls.length === 1 && file.line ? `${file.path}:${file.line}` : file.path;
			nameBtn.title =
				file.verified === false ? `${baseTooltip} (not found on disk)` : baseTooltip;
			nameBtn.disabled = !file.navigable;
			nameBtn.addEventListener('click', () => {
				openFileInEditor(file);
			});
			rowLeft.appendChild(nameBtn);

			if (file.calls.length > 1) {
				const repeatEl = document.createElement('span');
				repeatEl.className = 'hk-read-file-repeat';
				repeatEl.textContent = `(${file.calls.length}×)`;
				repeatEl.title = `Read ${file.calls.length} times`;
				rowLeft.appendChild(repeatEl);
			}

			row.appendChild(rowLeft);

			const rowRight = document.createElement('div');
			rowRight.className = 'hk-read-file-right';

			const rowStatus = document.createElement('span');
			rowStatus.className = `hk-read-file-status hk-read-file-status--${file.status}`;
			rowStatus.textContent = formatStatusLabel(file.status);
			rowRight.appendChild(rowStatus);

			const isDrawerOpen = file.hasPreview && expandedFileKeys.has(file.key);
			if (file.navigable) {
				const viewBtn = document.createElement('button');
				viewBtn.type = 'button';
				viewBtn.className = 'hk-read-file-view-btn';
				viewBtn.textContent = 'View';
				viewBtn.title = `Open ${baseTooltip}`;
				viewBtn.addEventListener('click', () => {
					openFileInEditor(file);
				});
				rowRight.appendChild(viewBtn);
			}

			row.appendChild(rowRight);
			item.appendChild(row);

			if (isDrawerOpen) {
				item.appendChild(renderFileDrawer(file));
			}

			list.appendChild(item);
		}

		root.appendChild(list);

		// Footer summary
		const footer = document.createElement('div');
		footer.className = 'hk-read-group-footer';

		if (state.icons.folder) {
			const folderIcon = document.createElement('span');
			folderIcon.className = 'hk-read-group-footer-icon';
			folderIcon.insertAdjacentHTML('beforeend', state.icons.folder);
			footer.appendChild(folderIcon);
		}

		const summaryParts: string[] = [];
		if (commonDir) {
			summaryParts.push(commonDir);
		}
		const uniqueText =
			uniqueCount === 1 && totalReads === 1
				? '1 file read'
				: `${uniqueCount} ${uniqueCount === 1 ? 'unique file' : 'unique files'} read`;
		const durationSuffix =
			observedLiveRun &&
			startedAtMs !== undefined &&
			completedAtMs !== undefined &&
			(groupStatus === 'completed' || groupStatus === 'failed')
				? ` in ${formatElapsedDuration(completedAtMs - startedAtMs)}`
				: '';
		summaryParts.push(`${uniqueText}${durationSuffix}`);

		const footerText = document.createElement('span');
		footerText.className = 'hk-read-group-footer-text';
		const fullSummary = summaryParts.join(' · ');
		footerText.textContent = fullSummary;
		footerText.title = fullSummary;
		footer.appendChild(footerText);

		root.appendChild(footer);
	}

	return {
		element: root,

		hasToolCall(toolCallId: string): boolean {
			return callsById.has(toolCallId);
		},

		upsertToolCall(toolCall: ToolCallViewModel): void {
			if (!callsById.has(toolCall.toolCallId)) {
				callOrder.push(toolCall.toolCallId);
			}
			callsById.set(toolCall.toolCallId, toolCall);

			if (toolCall.status === 'pending' || toolCall.status === 'running') {
				observedLiveRun = true;
				if (startedAtMs === undefined) {
					startedAtMs = Date.now();
				}
				completedAtMs = undefined;
			} else if (observedLiveRun) {
				const aggregate = computeAggregateStatus(Array.from(callsById.values()));
				if (aggregate === 'completed' || aggregate === 'failed') {
					completedAtMs = Date.now();
				}
			}

			render();
		},

		removeToolCall(toolCallId: string): boolean {
			if (!callsById.delete(toolCallId)) {
				return callsById.size === 0;
			}
			const idx = callOrder.indexOf(toolCallId);
			if (idx !== -1) {
				callOrder.splice(idx, 1);
			}
			if (callsById.size > 0) {
				render();
				return false;
			}
			return true;
		},
	};
}

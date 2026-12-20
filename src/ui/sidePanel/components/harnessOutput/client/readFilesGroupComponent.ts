import { getFileBaseName } from '../../../../../stateStore/context/contextTypes';
import type { ToolCallViewModel } from '../../promptInput/config';
import type { ComposerState, VsCodeWebviewApi } from '../../promptInput/client/state/composerState';
import { parseFileLinkTarget } from './fileLinkComponent';

/** Controller for a consolidated minimalistic Read Files section grouping consecutive file-read tool calls. */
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
}

const BOOK_OPEN_ICON_SVG =
	'<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3.5h4.25A1.75 1.75 0 0 1 8 5.25V13a1.5 1.5 0 0 0-1.5-1.5H2v-8Z"/><path d="M14 3.5H9.75A1.75 1.75 0 0 0 8 5.25V13a1.5 1.5 0 0 1 1.5-1.5H14v-8Z"/></svg>';

const EYE_ICON_SVG =
	'<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8s2.5-4 6.5-4 6.5 4 6.5 4-2.5 4-6.5 4-6.5-4-6.5-4Z"/><circle cx="8" cy="8" r="1.75"/></svg>';

const IMAGE_EXTENSION_RE = /\.(?:png|jpe?g|gif|webp|svg|bmp|ico|avif|tiff?)$/i;
const READ_TITLE_PREFIX_RE =
	/^(?:reading|viewing|read\s+file|view\s+file|open\s+file|read|view|file|open)\s+/i;
const DRIVE_ONLY_RE = /^[A-Za-z]:$/;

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

/** Returns whether a tool call should be consolidated into a Read Files group. */
export function isGroupableReadToolCall(toolCall: ToolCallViewModel): boolean {
	return toolCall.kind === 'read' && !toolCall.hasDiff;
}

/** Normalizes slashes and leading `./` segments for consistent file deduplication and prefix matching. */
function normalizeSlashPath(rawPath: string): string {
	return rawPath.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/');
}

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

/** Formats a concise status label for the Read Files header and non-completed rows. */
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

/** Formats the optional muted parenthetical summary (e.g. `(7 operations in database/caccendra)`). */
function formatHeaderMeta(uniqueCount: number, totalReads: number, commonDir: string): string {
	const hasExtraOps = totalReads > uniqueCount;
	if (hasExtraOps && commonDir) {
		return `(${totalReads} operations in ${commonDir})`;
	}
	if (hasExtraOps) {
		return `(${totalReads} operations)`;
	}
	if (commonDir) {
		return `(in ${commonDir})`;
	}
	return '';
}

/**
 * Creates a minimalistic, borderless **Read Files** group consolidating consecutive `read`
 * tool calls into a single compact header line (`Read 5 files (7 operations in dir) · Done`)
 * with bulleted filename-only rows, repeat multipliers (`(2×)`), and eye `View` actions that
 * open files directly in VS Code.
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
	let isCollapsed = false;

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

	/** Rebuilds the minimalistic Read Files group DOM while preserving collapse state. */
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

		root.className = `hk-read-group hk-read-group--${groupStatus}${uniqueCount > 1 ? ' hk-read-group--multi' : ''}${isCollapsed ? ' is-collapsed' : ''}`;
		root.replaceChildren();

		// Compact single-line row when exactly 1 unique file was read: 📖 Read FileName.java   Done
		if (uniqueCount === 1) {
			const file = files[0];
			const row = document.createElement('div');
			row.className = 'hk-read-single-row';

			const left = document.createElement('div');
			left.className = 'hk-read-single-left';

			const bookIcon = document.createElement('span');
			bookIcon.className = 'hk-read-group-icon hk-read-group-icon--accent';
			bookIcon.insertAdjacentHTML('beforeend', BOOK_OPEN_ICON_SVG);
			left.appendChild(bookIcon);

			const verbEl = document.createElement('span');
			verbEl.className = 'hk-read-single-verb';
			verbEl.textContent = 'Read';
			left.appendChild(verbEl);

			const nameBtn = document.createElement('button');
			nameBtn.type = 'button';
			nameBtn.className = 'hk-read-single-name';
			nameBtn.textContent = formatFileRowLabel(file.displayPath);
			const baseTooltip =
				file.calls.length === 1 && file.line ? `${file.path}:${file.line}` : file.path;
			nameBtn.title =
				file.verified === false ? `${baseTooltip} (not found on disk)` : baseTooltip;
			nameBtn.disabled = !file.navigable;
			nameBtn.addEventListener('click', () => {
				openFileInEditor(file);
			});
			left.appendChild(nameBtn);

			if (file.calls.length > 1) {
				const repeatEl = document.createElement('span');
				repeatEl.className = 'hk-read-file-repeat';
				repeatEl.textContent = `(${file.calls.length}×)`;
				repeatEl.title = `Read ${file.calls.length} times`;
				left.appendChild(repeatEl);
			}

			row.appendChild(left);

			const statusEl = document.createElement('span');
			statusEl.className = `hk-read-group-status hk-read-group-status--${groupStatus}`;
			statusEl.textContent = formatStatusLabel(groupStatus);
			row.appendChild(statusEl);

			root.appendChild(row);
			return;
		}

		// Minimalistic single-line header (click to collapse/expand)
		const header = document.createElement('button');
		header.type = 'button';
		header.className = 'hk-read-group-header';
		header.setAttribute('aria-expanded', String(!isCollapsed));
		header.title = isCollapsed ? 'Expand read files' : 'Collapse read files';
		header.addEventListener('click', () => {
			isCollapsed = !isCollapsed;
			render();
		});

		const headerLeft = document.createElement('span');
		headerLeft.className = 'hk-read-group-header-left';

		const bookIcon = document.createElement('span');
		bookIcon.className = 'hk-read-group-icon hk-read-group-icon--accent';
		bookIcon.insertAdjacentHTML('beforeend', BOOK_OPEN_ICON_SVG);
		headerLeft.appendChild(bookIcon);

		const titleEl = document.createElement('span');
		titleEl.className = 'hk-read-group-title';
		titleEl.textContent = `Read ${uniqueCount} ${uniqueCount === 1 ? 'file' : 'files'}`;
		headerLeft.appendChild(titleEl);

		const metaText = formatHeaderMeta(uniqueCount, totalReads, commonDir);
		if (metaText) {
			const metaEl = document.createElement('span');
			metaEl.className = 'hk-read-group-meta';
			metaEl.textContent = metaText;
			metaEl.title = commonDir || metaText;
			headerLeft.appendChild(metaEl);
		}

		header.appendChild(headerLeft);

		const statusEl = document.createElement('span');
		statusEl.className = `hk-read-group-status hk-read-group-status--${groupStatus}`;
		statusEl.textContent = formatStatusLabel(groupStatus);
		header.appendChild(statusEl);

		root.appendChild(header);

		if (isCollapsed) {
			return;
		}

		// Minimalistic bulleted file list
		const list = document.createElement('div');
		list.className = 'hk-read-group-list';

		for (const file of files) {
			const row = document.createElement('div');
			row.className = 'hk-read-file-row';

			const rowLeft = document.createElement('div');
			rowLeft.className = 'hk-read-file-left';

			const bullet = document.createElement('span');
			bullet.className = 'hk-read-file-bullet';
			bullet.setAttribute('aria-hidden', 'true');
			bullet.textContent = '•';
			rowLeft.appendChild(bullet);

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

			if (file.status !== 'completed') {
				const rowStatus = document.createElement('span');
				rowStatus.className = `hk-read-file-status hk-read-file-status--${file.status}`;
				rowStatus.textContent = formatStatusLabel(file.status);
				rowRight.appendChild(rowStatus);
			}

			if (file.navigable) {
				const viewBtn = document.createElement('button');
				viewBtn.type = 'button';
				viewBtn.className = 'hk-read-file-view-btn';
				viewBtn.title = `Open ${baseTooltip}`;

				const eyeIcon = document.createElement('span');
				eyeIcon.className = 'hk-read-file-view-icon';
				eyeIcon.insertAdjacentHTML('beforeend', EYE_ICON_SVG);
				viewBtn.appendChild(eyeIcon);

				const viewLabel = document.createElement('span');
				viewLabel.textContent = 'View';
				viewBtn.appendChild(viewLabel);

				viewBtn.addEventListener('click', () => {
					openFileInEditor(file);
				});
				rowRight.appendChild(viewBtn);
			}

			row.appendChild(rowRight);
			list.appendChild(row);
		}

		root.appendChild(list);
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

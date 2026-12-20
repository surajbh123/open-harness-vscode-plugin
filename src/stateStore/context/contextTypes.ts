/**
 * Browser-safe unified context reference types and formatting helpers shared
 * between the extension host and webview scripts.
 */

/** Discriminator for the four supported context reference kinds. */
export type ContextReferenceKind = 'folder' | 'file' | 'lines' | 'image';

/** Supported MIME types for multimodal image attachments. */
export type ImageContextMimeType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

/** Supported mention trigger prefixes recognized in the prompt composer. */
export type ContextTrigger = '@' | '@F:' | '@@';

/** Role of a message stored in the chat session. */
export type ChatMessageRole = 'user' | 'assistant' | 'system';

/** Shared base fields present on every attached context reference. */
export interface BaseContextReference {
	id: string;
	kind: ContextReferenceKind;
	/** Absolute filesystem path used for IDE navigation and deduplication. */
	path: string;
	/** Workspace-relative POSIX path for compact display (e.g. `src/ui/sidePanel`). */
	relativePath: string;
	/** Short display label (e.g. `sidePanel`, `client.ts`, `build.gradle`). */
	displayName: string;
}

/** Reference to a workspace directory with its recursive file count. */
export interface FolderContextReference extends BaseContextReference {
	kind: 'folder';
	/** Total number of workspace files inside this folder (recursive). */
	fileCount: number;
}

/** Origin of a file context reference (`workspace` file vs auto-staged `pasted` text file). */
export type FileContextSource = 'workspace' | 'pasted';

/** Reference to a whole workspace or pasted file with its line count and language. */
export interface FileContextReference extends BaseContextReference {
	kind: 'file';
	/** Total line count of the file, or -1 when binary/unreadable. */
	lineCount: number;
	languageId?: string;
	/** Distinguishes auto-converted large paste files from regular workspace/dropped files. */
	source?: FileContextSource;
	/** Relative path under `<storageRoot>/attachments/` when staged/promoted (e.g. `_staging/paste-a7f3c912.txt`). */
	attachmentRelPath?: string;
	byteLength?: number;
	sha256?: string;
}

/** Reference to an explicit 1-based inclusive line range inside a file. */
export interface LinesContextReference extends BaseContextReference {
	kind: 'lines';
	startLine: number;
	endLine: number;
	lineCount: number;
	lines: string[];
	/** Trimmed meaningful first line or note for rich card preview (e.g. `camunda-spin`). */
	snippetPreview: string;
	languageId?: string;
	note?: string;
}

/** Reference to a staged binary image attachment (dropped file or clipboard paste). */
export interface ImageContextReference extends BaseContextReference {
	kind: 'image';
	mimeType: ImageContextMimeType;
	byteLength: number;
	sha256: string;
	width?: number;
	height?: number;
	/** Relative path under `<storageRoot>/attachments/` (e.g. `_staging/<sha16>.png` or `<conversationId>/<sha16>.png`). */
	attachmentRelPath?: string;
	/** Ephemeral `webview.asWebviewUri(...)` string computed on sync only; never persisted to disk. */
	webviewUri?: string;
	/** True when the backing attachment file could not be found on disk during hydration. */
	missing?: boolean;
	dataUrlPreview?: string;
}

/** Discriminated union of all context reference items attachable to a prompt. */
export type ContextReference =
	| FolderContextReference
	| FileContextReference
	| LinesContextReference
	| ImageContextReference;

/** Search suggestion returned by the extension host for the floating mention picker. */
export interface ContextSearchCandidate {
	/** Existing `ContextReference.id` when sourced from attached context (`@@`). */
	contextId?: string;
	kind: ContextReferenceKind;
	path: string;
	relativePath: string;
	displayName: string;
	/** Secondary subtitle (relative path, file count, or snippet preview). */
	subtitle?: string;
	/** Badge text rendered on the right side of the picker row. */
	badge: string;
	fileCount?: number;
	lineCount?: number;
	startLine?: number;
	endLine?: number;
	lines?: string[];
	snippetPreview?: string;
	languageId?: string;
	note?: string;
	/** Indicates whether the item is already present in the Attached Context tray. */
	alreadyAttached?: boolean;
}

/** Minimal payload sent from the webview to attach a candidate to `ContextStore`. */
export interface ContextAttachmentCandidate {
	contextId?: string;
	kind: ContextReferenceKind;
	path: string;
	relativePath?: string;
	displayName?: string;
	startLine?: number;
	endLine?: number;
	lines?: string[];
	languageId?: string;
	note?: string;
}

/** Navigation target posted when the user clicks a chip, card, inline pill, or action row. */
export interface ContextNavigationTarget {
	kind: ContextReferenceKind;
	path: string;
	startLine?: number;
	endLine?: number;
}

/** Character span inside a message's `text` that links to an attached context item. */
export interface InlineMentionSpan {
	/** Character start index in `message.text`. */
	start: number;
	/** Character end index (exclusive) in `message.text`. */
	end: number;
	/** References `ContextReference.id` inside `attachedContext` or `references`. */
	contextId: string;
}

/** Extracts the final path segment (file or folder name) from a POSIX or Windows path. */
export function getFileBaseName(filePath: string): string {
	const cleaned = filePath.replace(/[/\\]+$/, '');
	const parts = cleaned.split(/[/\\]/);
	return parts[parts.length - 1] || filePath;
}

/** Formats a 1-based inclusive line range into compact `L46-50` or `L46` notation. */
export function formatLineRange(startLine: number, endLine: number): string {
	return startLine === endLine ? `L${startLine}` : `L${startLine}-${endLine}`;
}

/** Normalizes a filesystem path into a canonical POSIX-like key for cross-platform deduplication. */
export function normalizePathForKey(filePath: string): string {
	const normalized = filePath.replace(/\\/g, '/').replace(/\/+$/, '');
	return /^[a-zA-Z]:\//.test(normalized) ? normalized.toLowerCase() : normalized;
}

/** Computes a deterministic deduplication key for a folder, file, line-range, or image reference. */
export function getContextDedupeKey(
	item: Pick<ContextAttachmentCandidate, 'kind' | 'path' | 'startLine' | 'endLine'> & {
		sha256?: string;
		source?: FileContextSource;
	}
): string {
	if (item.kind === 'image' && item.sha256) {
		return `image:${item.sha256}`;
	}
	if (item.kind === 'file' && item.source === 'pasted' && item.sha256) {
		return `pasted:${item.sha256}`;
	}
	const normalizedPath = normalizePathForKey(item.path);
	if (item.kind === 'lines') {
		return `lines:${normalizedPath}:${item.startLine ?? 1}-${item.endLine ?? item.startLine ?? 1}`;
	}
	return `${item.kind}:${normalizedPath}`;
}

/** Extracts a concise preview subtitle from a bookmark note or the first non-empty code line. */
export function extractSnippetPreview(
	lines: readonly string[],
	note?: string,
	maxLength = 28
): string {
	const trimmedNote = note?.trim();
	const raw =
		trimmedNote ||
		lines.map((line) => line.trim()).find((line) => line.length > 0) ||
		'';
	if (!raw) {
		return '';
	}
	return raw.length > maxLength ? `${raw.slice(0, maxLength - 1).trimEnd()}…` : raw;
}

/** Builds a compact inline mention token label for a context reference (e.g. `@client.ts`). */
export function formatMentionToken(
	item: Pick<ContextReference, 'kind' | 'displayName' | 'relativePath'> & {
		startLine?: number;
		endLine?: number;
	}
): string {
	if (item.kind === 'folder') {
		return `@${item.relativePath || item.displayName}`;
	}
	if (item.kind === 'lines' && item.startLine !== undefined && item.endLine !== undefined) {
		return `@${item.displayName}:${formatLineRange(item.startLine, item.endLine)}`;
	}
	return `@${item.displayName}`;
}

import * as crypto from 'crypto';
import * as path from 'path';
import * as vscode from 'vscode';
import { COMPOSER_LIMITS, LOG_SCOPES, WORKSPACE_STORAGE } from '../../../constants';
import {
	extractSnippetPreview,
	getFileBaseName,
	type ContextReference,
	type ContextStore,
	type ImageContextMimeType,
} from '../../../stateStore/context';
import {
	detectRasterImageMime,
	type TextAttachmentExt,
	type WorkspaceStorageService,
} from '../../../stateStore/storage';
import { logger } from '../../../utils/logger/logger';
import type {
	ExtensionToWebviewMessage,
	WebviewToExtensionMessage,
} from '../components/promptInput/config';
import { resolveDroppedUri } from './metadataResolver';
import { WorkspaceIndex, toWorkspaceRelativePath } from './workspaceIndex';

/** Dependencies required to stage images, pasted text files, and dropped/picked URIs into `ContextStore`. */
export interface AttachmentStagingDeps {
	conversationId?: string;
	contextStore: ContextStore;
	workspaceIndex: WorkspaceIndex;
	workspaceStorageService?: WorkspaceStorageService;
	syncAttachedContext: () => void;
	postToWebview: (message: ExtensionToWebviewMessage) => void;
}

/** Strict allowlist of supported raster MIME types accepted from webview image attachments. */
const ALLOWED_RASTER_MIMES = new Set<ImageContextMimeType>([
	'image/png',
	'image/jpeg',
	'image/webp',
	'image/gif',
]);

/** File extensions treated as candidate raster images when dropped or picked from disk. */
const RASTER_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

/** Maps a verified raster image MIME type to its file extension. */
function mimeToExt(mimeType: ImageContextMimeType): string {
	switch (mimeType) {
		case 'image/jpeg':
			return 'jpg';
		case 'image/webp':
			return 'webp';
		case 'image/gif':
			return 'gif';
		case 'image/png':
		default:
			return 'png';
	}
}

/** Infers a lightweight extension and VS Code `languageId` for an auto-staged large text paste. */
function inferPastedTextFormat(content: string): { ext: TextAttachmentExt; languageId: string } {
	const trimmed = content.trim();
	if (
		trimmed.length <= 512 * 1024 &&
		((trimmed.startsWith('{') && trimmed.endsWith('}')) ||
			(trimmed.startsWith('[') && trimmed.endsWith(']')))
	) {
		try {
			JSON.parse(trimmed);
			return { ext: 'json', languageId: 'json' };
		} catch {
			// Fall through to plain text / markdown detection.
		}
	}
	if (/^#{1,6}\s+\S/m.test(trimmed) && /```/.test(trimmed)) {
		return { ext: 'md', languageId: 'markdown' };
	}
	return { ext: 'txt', languageId: 'plaintext' };
}

/**
 * Validates raster magic bytes and size cap (15 MiB), stages the binary image into
 * workspace-scoped `attachments/_staging/`, and attaches it to `ContextStore`.
 */
export async function stageAndAttachImageBuffer(
	buffer: Buffer,
	displayName: string,
	deps: AttachmentStagingDeps,
	options?: {
		declaredMimeType?: ImageContextMimeType;
		relativePath?: string;
		rawBase64?: string;
		width?: number;
		height?: number;
		emitAttached?: boolean;
	}
): Promise<ContextReference | undefined> {
	if (buffer.length === 0) {
		return undefined;
	}
	if (buffer.length > WORKSPACE_STORAGE.LIMITS.MAX_ATTACHMENT_BYTES) {
		const maxMiB = Math.round(WORKSPACE_STORAGE.LIMITS.MAX_ATTACHMENT_BYTES / (1024 * 1024));
		vscode.window.showWarningMessage(
			`Image attachment "${displayName}" exceeds the ${maxMiB} MiB size limit and was not attached.`
		);
		return undefined;
	}

	const verifiedMime = detectRasterImageMime(buffer);
	if (!verifiedMime) {
		logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Rejected image with invalid raster magic bytes', () => ({
			declaredMimeType: options?.declaredMimeType,
			displayName,
			byteLength: buffer.length,
		}));
		vscode.window.showWarningMessage(
			'Unsupported image format. Only valid PNG, JPEG, WebP, and GIF images can be attached.'
		);
		return undefined;
	}

	const ext = mimeToExt(verifiedMime);
	let stagedPath = '';
	let attachmentRelPath: string | undefined;
	let sha256: string;

	if (deps.workspaceStorageService?.getAttachmentsRootUri()) {
		const staged = await deps.workspaceStorageService.stageImageAttachment(buffer, verifiedMime);
		stagedPath = staged.fileUri.fsPath;
		attachmentRelPath = staged.attachmentRelPath;
		sha256 = staged.sha256;
		logger.debug(LOG_SCOPES.WORKSPACE_CONTEXT, 'Staged image attachment to workspace storage', () => ({
			attachmentRelPath,
			mimeType: verifiedMime,
			byteLength: buffer.length,
		}));
	} else {
		// Never fall back to shared OS tmpdir; in memory-only mode only keep small previews in RAM.
		if (buffer.length > 256 * 1024) {
			vscode.window.showWarningMessage(
				'Disk storage is unavailable in this window; images larger than 256 KiB cannot be staged.'
			);
			return undefined;
		}
		sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
	}

	const base64ForPreview =
		buffer.length <= 256 * 1024 ? (options?.rawBase64 ?? buffer.toString('base64')) : undefined;
	const dataUrlPreview = base64ForPreview
		? `data:${verifiedMime};base64,${base64ForPreview}`
		: undefined;

	const safeName = displayName || `image.${ext}`;
	const attached = deps.contextStore.addItem({
		kind: 'image',
		path: stagedPath,
		relativePath: options?.relativePath || safeName,
		displayName: safeName,
		mimeType: verifiedMime,
		byteLength: buffer.length,
		sha256,
		attachmentRelPath,
		width: options?.width,
		height: options?.height,
		dataUrlPreview,
	});
	deps.syncAttachedContext();
	if (options?.emitAttached !== false) {
		deps.postToWebview({
			type: 'contextItemAttached',
			conversationId: deps.conversationId,
			item: attached,
			insertInline: false,
		});
	}
	return attached;
}

/**
 * Validates raster MIME type (allowing empty MIME to be verified by magic bytes),
 * pre-decode size cap (15 MiB), and magic bytes, then stages a base64 image payload.
 */
export async function attachBase64ImageData(
	message: Extract<WebviewToExtensionMessage, { type: 'attachImageData' }>,
	deps: AttachmentStagingDeps
): Promise<void> {
	const declaredMime = typeof message.mimeType === 'string' ? message.mimeType.trim() : '';
	if (declaredMime && !ALLOWED_RASTER_MIMES.has(declaredMime as ImageContextMimeType)) {
		logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Rejected unsupported image MIME type', () => ({
			mimeType: message.mimeType,
			displayName: message.displayName,
		}));
		return;
	}

	const rawBase64 = message.base64Data
		.replace(/^data:[^;]+;base64,/, '')
		.replace(/\s+/g, '');
	if (rawBase64.length === 0) {
		return;
	}

	// Pre-decode size check to prevent memory spikes from oversized payloads.
	const estimatedBytes = Math.floor((rawBase64.length * 3) / 4);
	if (estimatedBytes > WORKSPACE_STORAGE.LIMITS.MAX_ATTACHMENT_BYTES) {
		const maxMiB = Math.round(WORKSPACE_STORAGE.LIMITS.MAX_ATTACHMENT_BYTES / (1024 * 1024));
		vscode.window.showWarningMessage(
			`Image attachment exceeds the ${maxMiB} MiB size limit and was not attached.`
		);
		return;
	}

	const buffer = Buffer.from(rawBase64, 'base64');
	await stageAndAttachImageBuffer(buffer, message.displayName, deps, {
		declaredMimeType: declaredMime ? (declaredMime as ImageContextMimeType) : undefined,
		rawBase64,
		width: message.width,
		height: message.height,
	});
}

/** Opens a native VS Code file picker filtered to raster images and stages each selected file. */
export async function openImagePickerAndAttach(deps: AttachmentStagingDeps): Promise<void> {
	const uris = await vscode.window.showOpenDialog({
		canSelectMany: true,
		canSelectFiles: true,
		canSelectFolders: false,
		openLabel: 'Attach Image',
		filters: {
			Images: ['png', 'jpg', 'jpeg', 'webp', 'gif'],
		},
	});
	if (!uris || uris.length === 0) {
		return;
	}

	for (const uri of uris) {
		try {
			const bytes = await vscode.workspace.fs.readFile(uri);
			const buffer = Buffer.from(bytes);
			const fsPath = uri.fsPath;
			await stageAndAttachImageBuffer(buffer, getFileBaseName(fsPath), deps, {
				relativePath: toWorkspaceRelativePath(fsPath),
			});
		} catch (error) {
			logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to attach picked image file', () => ({
				uri: uri.toString(),
				error,
			}));
		}
	}
}

/**
 * Stages a large pasted text block (or sandboxed dropped text file) into
 * `attachments/_staging/paste-<8hex>.<ext>` and attaches it to `ContextStore`.
 */
export async function attachPastedTextAsFile(
	text: string,
	deps: AttachmentStagingDeps,
	customDisplayName?: string
): Promise<void> {
	if (!text) {
		return;
	}
	const byteLength = Buffer.byteLength(text, 'utf8');
	if (byteLength > COMPOSER_LIMITS.MAX_PASTED_TEXT_BYTES) {
		const maxMiB = Math.round(COMPOSER_LIMITS.MAX_PASTED_TEXT_BYTES / (1024 * 1024));
		vscode.window.showWarningMessage(
			`Pasted text exceeds the ${maxMiB} MiB size limit and was not attached.`
		);
		return;
	}

	const { ext, languageId } = inferPastedTextFormat(text);
	if (deps.workspaceStorageService?.getAttachmentsRootUri()) {
		const staged = await deps.workspaceStorageService.stageTextAttachment(text, ext);
		const displayName = customDisplayName?.trim() || staged.fileName;
		const attached = deps.contextStore.addItem({
			kind: 'file',
			path: staged.fileUri.fsPath,
			relativePath: displayName,
			displayName,
			lineCount: staged.lineCount,
			languageId,
			source: 'pasted',
			attachmentRelPath: staged.attachmentRelPath,
			byteLength: staged.byteLength,
			sha256: staged.sha256,
		});
		deps.syncAttachedContext();
		deps.postToWebview({
			type: 'contextItemAttached',
			conversationId: deps.conversationId,
			item: attached,
			insertInline: false,
		});
		return;
	}

	// Memory-only fallback when disk storage is unavailable in this window.
	if (byteLength > 256 * 1024) {
		vscode.window.showWarningMessage(
			'Disk storage is unavailable in this window; pasted text larger than 256 KiB cannot be staged.'
		);
		return;
	}
	const lines = text.split(/\r?\n/);
	const randomName =
		customDisplayName?.trim() || `paste-${crypto.randomBytes(4).toString('hex')}.${ext}`;
	const attached = deps.contextStore.addItem({
		kind: 'lines',
		path: randomName,
		relativePath: randomName,
		displayName: randomName,
		startLine: 1,
		endLine: lines.length,
		lineCount: lines.length,
		lines,
		snippetPreview: extractSnippetPreview(lines),
		languageId,
	});
	deps.syncAttachedContext();
	deps.postToWebview({
		type: 'contextItemAttached',
		conversationId: deps.conversationId,
		item: attached,
		insertInline: false,
	});
}

/**
 * Resolves a dropped or Explorer-selected URI list, routing raster images through
 * `stageAndAttachImageBuffer()` and regular files/folders through `resolveDroppedUri()`.
 */
export async function attachResourceUrisToContext(
	uris: readonly string[],
	deps: AttachmentStagingDeps
): Promise<void> {
	let attachedAnyNonImage = false;
	for (const rawUri of uris) {
		const trimmed = rawUri.trim();
		if (!trimmed || trimmed.startsWith('#')) {
			continue;
		}
		try {
			const parsedUri = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
				? vscode.Uri.parse(trimmed, true)
				: vscode.Uri.file(trimmed);
			if (parsedUri.scheme === 'file') {
				const stat = await vscode.workspace.fs.stat(parsedUri);
				const isFile = (stat.type & vscode.FileType.Directory) === 0;
				const ext = path.extname(parsedUri.fsPath).toLowerCase();
				if (isFile && RASTER_IMAGE_EXTENSIONS.has(ext)) {
					const bytes = await vscode.workspace.fs.readFile(parsedUri);
					const buffer = Buffer.from(bytes);
					if (detectRasterImageMime(buffer)) {
						await stageAndAttachImageBuffer(buffer, getFileBaseName(parsedUri.fsPath), deps, {
							relativePath: toWorkspaceRelativePath(parsedUri.fsPath),
							emitAttached: false,
						});
						continue;
					}
				}
			}
		} catch {
			// Fall through to resolveDroppedUri which logs unreadable URIs consistently.
		}

		const resolved = await resolveDroppedUri(trimmed, deps.workspaceIndex);
		if (resolved) {
			deps.contextStore.addItem(resolved);
			attachedAnyNonImage = true;
		}
	}

	if (attachedAnyNonImage) {
		deps.syncAttachedContext();
	}
}

import * as crypto from 'crypto';
import * as vscode from 'vscode';
import { LOG_SCOPES, WORKSPACE_STORAGE } from '../../../constants';
import { extractSelectedLineChunks } from '../../../chunkSelector/storeSelectedLines';
import { detectRasterImageMime, type WorkspaceStorageService } from '../../../stateStore/storage';
import { logger } from '../../../utils/logger/logger';
import type {
	ContextReference,
	ContextStore,
	ImageContextMimeType,
} from '../../../stateStore/context';
import type {
	ExtensionToWebviewMessage,
	WebviewToExtensionMessage,
} from '../components/promptInput/config';
import { openContextItem, openExternalUrl } from './contextNavigator';
import { searchContext } from './contextSearchService';
import { resolveContextAttachment, resolveDroppedUri } from './metadataResolver';
import { WorkspaceIndex, toWorkspaceRelativePath } from './workspaceIndex';

/** Dependencies required to process context-related webview messages on the extension host. */
export interface ContextMessageHandlerDeps {
	conversationId?: string;
	contextStore: ContextStore;
	workspaceIndex: WorkspaceIndex;
	workspaceStorageService?: WorkspaceStorageService;
	storageUri?: vscode.Uri;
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

/**
 * Validates raster MIME type, pre-decode size cap (15 MiB), and magic bytes, then stages
 * a dropped or clipboard-pasted binary image into workspace-scoped `attachments/_staging/`
 * (never into shared `os.tmpdir()`) and adds it to `ContextStore`.
 */
async function handleAttachImageData(
	message: Extract<WebviewToExtensionMessage, { type: 'attachImageData' }>,
	deps: ContextMessageHandlerDeps
): Promise<void> {
	if (!ALLOWED_RASTER_MIMES.has(message.mimeType)) {
		logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Rejected unsupported image MIME type', () => ({
			mimeType: message.mimeType,
			displayName: message.displayName,
		}));
		return;
	}

	const rawBase64 = message.base64Data
		.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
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
	if (buffer.length === 0 || buffer.length > WORKSPACE_STORAGE.LIMITS.MAX_ATTACHMENT_BYTES) {
		return;
	}

	const verifiedMime = detectRasterImageMime(buffer);
	if (!verifiedMime) {
		logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Rejected image with invalid raster magic bytes', () => ({
			declaredMimeType: message.mimeType,
			displayName: message.displayName,
			byteLength: buffer.length,
		}));
		vscode.window.showWarningMessage(
			'Unsupported image format. Only valid PNG, JPEG, WebP, and GIF images can be attached.'
		);
		return;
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
			return;
		}
		sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
	}

	const dataUrlPreview =
		buffer.length <= 256 * 1024
			? `data:${verifiedMime};base64,${rawBase64}`
			: undefined;

	const attached = deps.contextStore.addItem({
		kind: 'image',
		path: stagedPath,
		relativePath: message.displayName || `image.${ext}`,
		displayName: message.displayName || `image.${ext}`,
		mimeType: verifiedMime,
		byteLength: buffer.length,
		sha256,
		attachmentRelPath,
		width: message.width,
		height: message.height,
		dataUrlPreview,
	});
	deps.syncAttachedContext();
	deps.postToWebview({
		type: 'contextItemAttached',
		conversationId: deps.conversationId,
		item: attached,
		insertInline: false,
	});
}

/** Shows a native VS Code QuickPick allowing the user to attach a file, folder, or active selection. */
async function handleOpenAddContextPicker(deps: ContextMessageHandlerDeps): Promise<void> {
	const action = await vscode.window.showQuickPick(
		[
			{
				label: '$(file) Add Workspace File',
				description: 'Attach a file from the workspace',
				action: 'file' as const,
			},
			{
				label: '$(folder) Add Workspace Folder',
				description: 'Attach a folder from the workspace',
				action: 'folder' as const,
			},
			{
				label: '$(selection) Add Active Editor Selection',
				description: 'Attach currently selected lines from the active editor',
				action: 'selection' as const,
			},
		],
		{ placeHolder: 'Attach context to Zolari prompt' }
	);

	if (!action) {
		return;
	}

	if (action.action === 'selection') {
		const editor = vscode.window.activeTextEditor;
		if (!editor) {
			vscode.window.showInformationMessage('No active text editor with a selection.');
			return;
		}
		const chunks = extractSelectedLineChunks(editor);
		if (chunks.length === 0) {
			vscode.window.showInformationMessage('Select lines in an editor to attach them.');
			return;
		}
		const added = deps.contextStore.addLineChunks(chunks, toWorkspaceRelativePath);
		deps.syncAttachedContext();
		if (added[0]) {
			deps.postToWebview({
				type: 'contextItemAttached',
				conversationId: deps.conversationId,
				item: added[0],
				insertInline: false,
			});
		}
		return;
	}

	const snapshot = await deps.workspaceIndex.getSnapshot();
	if (action.action === 'file') {
		const picked = await vscode.window.showQuickPick(
			snapshot.files.map((file) => ({
				label: file.displayName,
				description: file.relativePath,
				file,
			})),
			{ placeHolder: 'Select a workspace file to attach' }
		);
		if (!picked) {
			return;
		}
		const resolved = await resolveContextAttachment(
			{
				kind: 'file',
				path: picked.file.path,
				relativePath: picked.file.relativePath,
				displayName: picked.file.displayName,
			},
			deps.workspaceIndex
		);
		const item = deps.contextStore.addItem(resolved);
		deps.syncAttachedContext();
		deps.postToWebview({
			type: 'contextItemAttached',
			conversationId: deps.conversationId,
			item,
			insertInline: false,
		});
		return;
	}

	const picked = await vscode.window.showQuickPick(
		snapshot.folders.map((folder) => ({
			label: folder.relativePath,
			description: `${folder.fileCount} ${folder.fileCount === 1 ? 'file' : 'files'}`,
			folder,
		})),
		{ placeHolder: 'Select a workspace folder to attach' }
	);
	if (!picked) {
		return;
	}
	const item = deps.contextStore.addItem({
		kind: 'folder',
		path: picked.folder.path,
		relativePath: picked.folder.relativePath,
		displayName: picked.folder.displayName,
		fileCount: picked.folder.fileCount,
	});
	deps.syncAttachedContext();
	deps.postToWebview({
		type: 'contextItemAttached',
		conversationId: deps.conversationId,
		item,
		insertInline: false,
	});
}

/**
 * Routes all context-related webview messages (`searchContext`, `attachContextItem`,
 * `attachDroppedUris`, `openAddContextPicker`, `removeContextItem`, `clearContextItems`,
 * `openContextItem`) to the workspace index, metadata resolver, context store, and navigator.
 * Returns `true` when the message was handled by this module.
 */
export function handleContextWebviewMessage(
	message: WebviewToExtensionMessage,
	deps: ContextMessageHandlerDeps
): boolean {
	switch (message.type) {
		case 'searchContext': {
			void searchContext(message.trigger, message.query, {
				workspaceIndex: deps.workspaceIndex,
				contextStore: deps.contextStore,
			})
				.then((results) => {
					deps.postToWebview({
						type: 'contextSearchResults',
						requestId: message.requestId,
						trigger: message.trigger,
						folders: results.folders,
						files: results.files,
						lines: results.lines,
					});
				})
				.catch((error: unknown) => {
					logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Context search failed', () => ({
						trigger: message.trigger,
						query: message.query,
						error,
					}));
				});
			return true;
		}
		case 'attachContextItem': {
			void resolveContextAttachment(message.item, deps.workspaceIndex)
				.then((resolved) => {
					const attached: ContextReference = deps.contextStore.addItem(
						resolved,
						message.item.contextId
					);
					deps.syncAttachedContext();
					deps.postToWebview({
						type: 'contextItemAttached',
						conversationId: deps.conversationId,
						item: attached,
						insertInline: message.insertInline ?? false,
						pendingMentionId: message.pendingMentionId,
					});
				})
				.catch((error: unknown) => {
					logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to attach context item', () => ({
						kind: message.item.kind,
						path: message.item.path,
						error,
					}));
				});
			return true;
		}
		case 'attachDroppedUris': {
			void Promise.all(
				message.uris.map((uri) => resolveDroppedUri(uri, deps.workspaceIndex))
			)
				.then((resolvedItems) => {
					const valid = resolvedItems.filter(
						(entry): entry is NonNullable<typeof entry> => entry !== undefined
					);
					if (valid.length === 0) {
						return;
					}
					deps.contextStore.addItems(valid);
					deps.syncAttachedContext();
				})
				.catch((error: unknown) => {
					logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to attach dropped URIs', () => ({
						uriCount: message.uris.length,
						error,
					}));
				});
			return true;
		}
		case 'attachImageData': {
			void handleAttachImageData(message, deps).catch((error: unknown) => {
				logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to stage image attachment', () => ({
					displayName: message.displayName,
					mimeType: message.mimeType,
					error,
				}));
			});
			return true;
		}
		case 'openAddContextPicker': {
			void handleOpenAddContextPicker(deps).catch((error: unknown) => {
				logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed in add-context QuickPick', error);
			});
			return true;
		}
		case 'removeContextItem': {
			if (deps.contextStore.removeItem(message.itemId)) {
				deps.syncAttachedContext();
			}
			return true;
		}
		case 'clearContextItems': {
			if (deps.contextStore.clearItems() > 0) {
				deps.syncAttachedContext();
			}
			return true;
		}
		case 'openContextItem': {
			void openContextItem({
				kind: message.kind,
				path: message.path,
				startLine: message.startLine,
				endLine: message.endLine,
			});
			return true;
		}
		case 'openExternalUrl': {
			void openExternalUrl(message.url);
			return true;
		}
		default:
			return false;
	}
}

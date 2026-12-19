import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { LOG_SCOPES } from '../../../constants';
import { extractSelectedLineChunks } from '../../../chunkSelector/storeSelectedLines';
import { logger } from '../../../utils/logger/logger';
import type { BookmarkStore } from '../../../stateStore/bookmarkStore';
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
	contextStore: ContextStore;
	workspaceIndex: WorkspaceIndex;
	bookmarkStore: BookmarkStore;
	storageUri?: vscode.Uri;
	syncAttachedContext: () => void;
	postToWebview: (message: ExtensionToWebviewMessage) => void;
}

/** Maps an image MIME type to its file extension for staged clipboard files. */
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

/** Stages a dropped or clipboard-pasted binary image to disk and adds it to `ContextStore`. */
async function handleAttachImageData(
	message: Extract<WebviewToExtensionMessage, { type: 'attachImageData' }>,
	deps: ContextMessageHandlerDeps
): Promise<void> {
	const rawBase64 = message.base64Data.replace(/^data:image\/[a-zA-Z+.-]+;base64,/, '');
	const buffer = Buffer.from(rawBase64, 'base64');
	if (buffer.length === 0) {
		return;
	}

	const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
	const ext = mimeToExt(message.mimeType);
	const stageDir = deps.storageUri
		? path.join(deps.storageUri.fsPath, 'clipboard-images')
		: path.join(os.tmpdir(), 'zolari-clipboard-images');
	const stagedPath = path.join(stageDir, `${sha256.slice(0, 16)}.${ext}`);

	await fs.mkdir(stageDir, { recursive: true });
	await fs.writeFile(stagedPath, buffer);
	logger.debug(LOG_SCOPES.WORKSPACE_CONTEXT, 'Staged image attachment to disk', () => ({
		stagedPath,
		mimeType: message.mimeType,
		byteLength: buffer.length,
	}));

	const dataUrlPreview =
		buffer.length <= 256 * 1024
			? `data:${message.mimeType};base64,${rawBase64}`
			: undefined;

	const attached = deps.contextStore.addItem({
		kind: 'image',
		path: stagedPath,
		relativePath: message.displayName || `image.${ext}`,
		displayName: message.displayName || `image.${ext}`,
		mimeType: message.mimeType,
		byteLength: buffer.length,
		sha256,
		width: message.width,
		height: message.height,
		dataUrlPreview,
	});
	deps.syncAttachedContext();
	deps.postToWebview({
		type: 'contextItemAttached',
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
			deps.postToWebview({ type: 'contextItemAttached', item: added[0], insertInline: false });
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
		deps.postToWebview({ type: 'contextItemAttached', item, insertInline: false });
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
	deps.postToWebview({ type: 'contextItemAttached', item, insertInline: false });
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
				bookmarkStore: deps.bookmarkStore,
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

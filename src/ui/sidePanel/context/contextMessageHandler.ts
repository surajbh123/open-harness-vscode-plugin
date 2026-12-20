import * as vscode from 'vscode';
import { LOG_SCOPES } from '../../../constants';
import { extractSelectedLineChunks } from '../../../chunkSelector/storeSelectedLines';
import type { WorkspaceStorageService } from '../../../stateStore/storage';
import { logger } from '../../../utils/logger/logger';
import type { ContextReference, ContextStore } from '../../../stateStore/context';
import type {
	ExtensionToWebviewMessage,
	WebviewToExtensionMessage,
} from '../components/promptInput/config';
import {
	attachBase64ImageData,
	attachPastedTextAsFile,
	attachResourceUrisToContext,
	openImagePickerAndAttach,
} from './attachmentStagingService';
import { openContextItem, openExternalUrl } from './contextNavigator';
import { searchContext } from './contextSearchService';
import { resolveContextAttachment } from './metadataResolver';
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

/** Shows a native VS Code QuickPick allowing the user to attach files, folders, selections, or images. */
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
			{
				label: '$(file-media) Add Image',
				description: 'Pick PNG, JPEG, WebP, or GIF image(s) to attach',
				action: 'image' as const,
			},
			{
				label: '$(folder-opened) Add File from Computer...',
				description: 'Pick any file or image from your computer',
				action: 'externalFile' as const,
			},
		],
		{ placeHolder: 'Attach context to Zolari prompt' }
	);

	if (!action) {
		return;
	}

	if (action.action === 'image') {
		await openImagePickerAndAttach(deps);
		return;
	}

	if (action.action === 'externalFile') {
		const pickedUris = await vscode.window.showOpenDialog({
			canSelectMany: true,
			canSelectFiles: true,
			canSelectFolders: false,
			openLabel: 'Attach File',
		});
		if (pickedUris && pickedUris.length > 0) {
			await attachResourceUrisToContext(
				pickedUris.map((u) => u.toString()),
				deps
			);
		}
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
 * `attachDroppedUris`, `attachImageData`, `openImagePicker`, `attachPastedText`,
 * `attachDroppedFileData`, `openAddContextPicker`, `removeContextItem`, `clearContextItems`,
 * `openContextItem`, `openExternalUrl`) to the context engine services.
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
			void attachResourceUrisToContext(message.uris, deps).catch((error: unknown) => {
				logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to attach dropped URIs', () => ({
					uriCount: message.uris.length,
					error,
				}));
			});
			return true;
		}
		case 'attachImageData': {
			void attachBase64ImageData(message, deps).catch((error: unknown) => {
				logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to stage image attachment', () => ({
					displayName: message.displayName,
					mimeType: message.mimeType,
					error,
				}));
			});
			return true;
		}
		case 'openImagePicker': {
			void openImagePickerAndAttach(deps).catch((error: unknown) => {
				logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed in image picker dialog', error);
			});
			return true;
		}
		case 'attachPastedText': {
			void attachPastedTextAsFile(message.text, deps).catch((error: unknown) => {
				logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to stage pasted text attachment', () => ({
					textLength: message.text.length,
					error,
				}));
			});
			return true;
		}
		case 'attachDroppedFileData': {
			void attachPastedTextAsFile(message.content, deps, message.displayName).catch(
				(error: unknown) => {
					logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to stage dropped text file', () => ({
						displayName: message.displayName,
						contentLength: message.content.length,
						error,
					}));
				}
			);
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

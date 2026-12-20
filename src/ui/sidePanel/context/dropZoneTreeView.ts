import * as vscode from 'vscode';
import { LOG_SCOPES, SIDE_PANEL } from '../../../constants';
import { logger } from '../../../utils/logger/logger';

/** Callbacks invoked when files, folders, or images are dropped onto the native Drop to Attach TreeView. */
export interface DropZoneTreeViewDeps {
	/** Attaches resolved `file://` URIs (files, folders, or images) to the active Zolari chat context. */
	onAttachUris: (uris: readonly vscode.Uri[]) => Promise<void>;
	/** Optional fallback when an OS drop supplies raw file bytes without a `file://` URI. */
	onAttachFileBytes?: (fileName: string, bytes: Uint8Array) => Promise<void>;
}

/** Static single-item TreeDataProvider displaying a subtle drop-zone prompt inside the Zolari sidebar. */
class DropZoneTreeDataProvider implements vscode.TreeDataProvider<vscode.TreeItem> {
	/** Returns the single placeholder row inviting users to drag files, folders, or images here. */
	public getChildren(element?: vscode.TreeItem): vscode.TreeItem[] {
		if (element) {
			return [];
		}
		const item = new vscode.TreeItem(
			'Drop files, folders, or images here',
			vscode.TreeItemCollapsibleState.None
		);
		item.description = 'to attach to Chat';
		item.iconPath = new vscode.ThemeIcon('cloud-upload');
		item.tooltip =
			'Drag files, folders, or images from VS Code Explorer (no Shift needed) and drop here to attach them to Zolari Chat.';
		return [item];
	}

	/** Returns the item unchanged for VS Code's TreeView renderer. */
	public getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
		return element;
	}
}

/** Parses a newline-delimited `text/uri-list` payload into valid `file:` `vscode.Uri` objects. */
function parseUriListToFileUris(raw: string): vscode.Uri[] {
	const uris: vscode.Uri[] = [];
	for (const line of raw.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) {
			continue;
		}
		try {
			const parsed = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
				? vscode.Uri.parse(trimmed, true)
				: vscode.Uri.file(trimmed);
			if (parsed.scheme === 'file') {
				uris.push(parsed);
			}
		} catch {
			// Ignore malformed URI lines.
		}
	}
	return uris;
}

/**
 * Registers the native VS Code `TreeView` (`Zolari.dropZoneView`) with a
 * `TreeDragAndDropController` inside the Zolari Secondary Side Bar so users can
 * drag files, folders, or images directly from VS Code Explorer without holding `Shift`.
 */
export function registerDropZoneTreeView(
	context: vscode.ExtensionContext,
	deps: DropZoneTreeViewDeps
): vscode.Disposable {
	const dragAndDropController: vscode.TreeDragAndDropController<vscode.TreeItem> = {
		dragMimeTypes: [],
		dropMimeTypes: ['text/uri-list', 'application/vnd.code.tree.explorer'],
		handleDrop: async (_target, dataTransfer) => {
			const uriMap = new Map<string, vscode.Uri>();
			const rawFiles: vscode.DataTransferFile[] = [];

			const uriListItem = dataTransfer.get('text/uri-list');
			if (uriListItem) {
				try {
					const rawText = await uriListItem.asString();
					for (const uri of parseUriListToFileUris(rawText)) {
						uriMap.set(uri.toString(), uri);
					}
				} catch (error) {
					logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed reading text/uri-list in DropZoneTreeView', error);
				}
			}

			dataTransfer.forEach((item) => {
				const file = item.asFile();
				if (!file) {
					return;
				}
				if (file.uri && file.uri.scheme === 'file') {
					uriMap.set(file.uri.toString(), file.uri);
				} else {
					rawFiles.push(file);
				}
			});

			const uris = Array.from(uriMap.values());
			if (uris.length > 0) {
				logger.debug(LOG_SCOPES.WORKSPACE_CONTEXT, 'Native DropZoneTreeView received URIs', () => ({
					count: uris.length,
				}));
				await deps.onAttachUris(uris);
			}

			if (rawFiles.length > 0 && deps.onAttachFileBytes) {
				for (const file of rawFiles) {
					try {
						const bytes = await file.data();
						await deps.onAttachFileBytes(file.name, bytes);
					} catch (error) {
						logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed reading dropped file bytes in DropZoneTreeView', () => ({
							name: file.name,
							error,
						}));
					}
				}
			}
		},
	};

	const treeView = vscode.window.createTreeView(SIDE_PANEL.DROP_ZONE_VIEW_ID, {
		treeDataProvider: new DropZoneTreeDataProvider(),
		dragAndDropController,
		canSelectMany: false,
	});
	context.subscriptions.push(treeView);
	return treeView;
}

import * as path from 'path';
import * as vscode from 'vscode';
import { LOG_SCOPES } from '../../../constants';
import type { ContextNavigationTarget } from '../../../stateStore/context';
import { logger } from '../../../utils/logger/logger';

/** Resolves a local absolute or workspace-relative file path into a `vscode.Uri`. */
async function resolveLocalFileUri(filePath: string): Promise<vscode.Uri> {
	if (path.isAbsolute(filePath)) {
		return vscode.Uri.file(filePath);
	}
	const folders = vscode.workspace.workspaceFolders ?? [];
	for (const folder of folders) {
		const candidate = vscode.Uri.file(path.resolve(folder.uri.fsPath, filePath));
		try {
			await vscode.workspace.fs.stat(candidate);
			return candidate;
		} catch {
			// Try the next workspace folder.
		}
	}
	if (folders[0]) {
		return vscode.Uri.file(path.resolve(folders[0].uri.fsPath, filePath));
	}
	return vscode.Uri.file(filePath);
}

/** Reveals a workspace folder in VS Code's Explorer view after verifying it exists on disk. */
export async function revealFolderInExplorer(folderPath: string): Promise<void> {
	try {
		const uri = await resolveLocalFileUri(folderPath);
		const stat = await vscode.workspace.fs.stat(uri);
		if ((stat.type & vscode.FileType.Directory) === 0) {
			logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Target path is not a directory', () => ({ folderPath }));
			vscode.window.showWarningMessage(`Folder not found: ${folderPath}`);
			return;
		}
		await vscode.commands.executeCommand('revealInExplorer', uri);
	} catch (error) {
		logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to reveal folder in Explorer', () => ({
			folderPath,
			error,
		}));
		vscode.window.showWarningMessage(`Unable to reveal folder: ${folderPath}`);
	}
}

/** Opens the target file in VS Code and collapses any stale non-empty selection to a single caret, falling back to `vscode.open` for binary/image files. */
export async function openFileInEditor(filePath: string): Promise<void> {
	try {
		const uri = await resolveLocalFileUri(filePath);
		try {
			const document = await vscode.workspace.openTextDocument(uri);
			const editor = await vscode.window.showTextDocument(document, { preview: false });
			if (!editor.selection.isEmpty || editor.selections.length > 1) {
				const cursor = editor.selection.start;
				editor.selection = new vscode.Selection(cursor, cursor);
			}
		} catch {
			await vscode.commands.executeCommand('vscode.open', uri, { preview: false });
		}
	} catch (error) {
		logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to open file in editor', () => ({
			filePath,
			error,
		}));
		vscode.window.showErrorMessage(`Unable to open ${filePath}.`);
	}
}

/** Opens the target file in VS Code and highlights the clamped 1-based inclusive line range. */
export async function openSelectionInEditor(
	filePath: string,
	startLine: number,
	endLine: number
): Promise<void> {
	try {
		const uri = await resolveLocalFileUri(filePath);
		const document = await vscode.workspace.openTextDocument(uri);
		const editor = await vscode.window.showTextDocument(document, { preview: false });
		const startIdx = Math.max(0, Math.min(startLine - 1, document.lineCount - 1));
		const endIdx = Math.max(startIdx, Math.min(endLine - 1, document.lineCount - 1));
		const endChar = document.lineAt(endIdx).text.length;
		const range = new vscode.Range(startIdx, 0, endIdx, endChar);
		editor.selection = new vscode.Selection(range.start, range.end);
		editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
	} catch (error) {
		logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to open selection in editor', () => ({
			filePath,
			startLine,
			endLine,
			error,
		}));
		vscode.window.showErrorMessage(`Unable to open ${filePath}.`);
	}
}

/** Dispatches a unified {@link ContextNavigationTarget} to the matching VS Code navigation action. */
export async function openContextItem(target: ContextNavigationTarget): Promise<void> {
	if (target.kind === 'folder') {
		await revealFolderInExplorer(target.path);
		return;
	}
	if (target.kind === 'lines' && typeof target.startLine === 'number') {
		await openSelectionInEditor(
			target.path,
			target.startLine,
			target.endLine ?? target.startLine
		);
		return;
	}
	await openFileInEditor(target.path);
}

/** Validates an external HTTP(S) URL and opens it in the system browser via VS Code. */
export async function openExternalUrl(rawUrl: string): Promise<void> {
	try {
		const parsed = new URL(rawUrl);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
			logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Blocked non-HTTP(S) external URL', () => ({
				protocol: parsed.protocol,
			}));
			return;
		}
		await vscode.env.openExternal(vscode.Uri.parse(parsed.toString()));
	} catch (error) {
		logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to open external URL', () => ({
			rawUrl,
			error,
		}));
	}
}

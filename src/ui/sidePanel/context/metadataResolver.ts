import * as path from 'path';
import * as vscode from 'vscode';
import { LOG_SCOPES } from '../../../constants';
import {
	ContextAttachmentCandidate,
	NewContextReference,
	extractSnippetPreview,
	getFileBaseName,
} from '../../../stateStore/context';
import { logger } from '../../../utils/logger/logger';
import { WorkspaceIndex, toWorkspaceRelativePath } from './workspaceIndex';

const MAX_TEXT_INSPECT_BYTES = 2 * 1024 * 1024;

/** Detects whether a byte buffer contains NUL bytes indicative of a binary file. */
function looksLikeBinary(bytes: Uint8Array): boolean {
	const inspectLength = Math.min(bytes.length, 4096);
	for (let i = 0; i < inspectLength; i++) {
		if (bytes[i] === 0) {
			return true;
		}
	}
	return false;
}

/** Counts lines in a file on disk, returning `-1` for binary, oversized, or unreadable files. */
async function resolveFileMetadata(
	fsPath: string
): Promise<{ lineCount: number; languageId?: string }> {
	const uri = vscode.Uri.file(fsPath);
	const openDoc = vscode.workspace.textDocuments.find(
		(doc) => path.resolve(doc.fileName) === path.resolve(fsPath)
	);
	if (openDoc) {
		return {
			lineCount: openDoc.lineCount,
			languageId: openDoc.languageId,
		};
	}

	try {
		const stat = await vscode.workspace.fs.stat(uri);
		if (stat.size > MAX_TEXT_INSPECT_BYTES) {
			return { lineCount: -1 };
		}
		const bytes = await vscode.workspace.fs.readFile(uri);
		if (looksLikeBinary(bytes)) {
			return { lineCount: -1 };
		}
		if (bytes.length === 0) {
			return { lineCount: 0 };
		}
		let newlines = 0;
		for (let i = 0; i < bytes.length; i++) {
			if (bytes[i] === 10) {
				newlines += 1;
			}
		}
		const lineCount = bytes[bytes.length - 1] === 10 ? newlines : newlines + 1;
		return { lineCount };
	} catch (error) {
		logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to read file metadata', () => ({ fsPath, error }));
		return { lineCount: -1 };
	}
}

/**
 * Resolves full metadata (`fileCount`, `lineCount`, `languageId`, `snippetPreview`)
 * for a folder, file, or line-range attachment candidate before storing it in `ContextStore`.
 */
export async function resolveContextAttachment(
	candidate: ContextAttachmentCandidate,
	workspaceIndex: WorkspaceIndex
): Promise<NewContextReference> {
	const resolvedPath = path.resolve(candidate.path);
	const relativePath = candidate.relativePath || toWorkspaceRelativePath(resolvedPath);
	const displayName = candidate.displayName || getFileBaseName(resolvedPath);

	if (candidate.kind === 'folder') {
		const fileCount = await workspaceIndex.getFolderFileCount(resolvedPath);
		return {
			kind: 'folder',
			path: resolvedPath,
			relativePath,
			displayName,
			fileCount,
		};
	}

	if (candidate.kind === 'lines') {
		const startLine = Math.max(1, candidate.startLine ?? 1);
		const endLine = Math.max(startLine, candidate.endLine ?? startLine);
		let lines = candidate.lines ? [...candidate.lines] : [];
		let languageId = candidate.languageId;

		if (lines.length === 0) {
			try {
				const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(resolvedPath));
				languageId = languageId || doc.languageId;
				const clampedStart = Math.max(1, Math.min(startLine, doc.lineCount));
				const clampedEnd = Math.max(clampedStart, Math.min(endLine, doc.lineCount));
				lines = [];
				for (let ln = clampedStart; ln <= clampedEnd; ln++) {
					lines.push(doc.lineAt(ln - 1).text);
				}
			} catch (error) {
				logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to load snippet lines', () => ({
					resolvedPath,
					startLine,
					endLine,
					error,
				}));
			}
		}

		return {
			kind: 'lines',
			path: resolvedPath,
			relativePath,
			displayName,
			startLine,
			endLine,
			lineCount: Math.max(1, endLine - startLine + 1),
			lines,
			snippetPreview: extractSnippetPreview(lines, candidate.note),
			...(languageId ? { languageId } : {}),
			...(candidate.note ? { note: candidate.note } : {}),
		};
	}

	const { lineCount, languageId } = await resolveFileMetadata(resolvedPath);
	return {
		kind: 'file',
		path: resolvedPath,
		relativePath,
		displayName,
		lineCount,
		...(languageId ? { languageId } : {}),
	};
}

/**
 * Parses a dropped URI or filesystem path from VS Code Explorer drag-and-drop,
 * checks whether it points to a directory or file, and resolves its metadata.
 */
export async function resolveDroppedUri(
	rawUri: string,
	workspaceIndex: WorkspaceIndex
): Promise<NewContextReference | undefined> {
	const trimmed = rawUri.trim();
	if (!trimmed || trimmed.startsWith('#')) {
		return undefined;
	}

	try {
		const uri = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
			? vscode.Uri.parse(trimmed, true)
			: vscode.Uri.file(trimmed);
		if (uri.scheme !== 'file') {
			return undefined;
		}
		const stat = await vscode.workspace.fs.stat(uri);
		const isDirectory = (stat.type & vscode.FileType.Directory) !== 0;
		return resolveContextAttachment(
			{
				kind: isDirectory ? 'folder' : 'file',
				path: uri.fsPath,
			},
			workspaceIndex
		);
	} catch (error) {
		logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, 'Ignoring unreadable dropped URI', () => ({
			rawUri: trimmed,
			error,
		}));
		return undefined;
	}
}

import * as vscode from 'vscode';
import { extractSelectedLineChunks } from '../../../chunkSelector/storeSelectedLines';
import type { BookmarkStore } from '../../../stateStore/bookmarkStore';
import {
	ContextReference,
	ContextSearchCandidate,
	ContextStore,
	ContextTrigger,
	extractSnippetPreview,
	formatLineRange,
	getContextDedupeKey,
	getFileBaseName,
} from '../../../stateStore/context';
import { WorkspaceIndex, toWorkspaceRelativePath } from './workspaceIndex';

const MAX_RESULTS_PER_SECTION = 12;

/** Grouped search results returned to the floating mention picker. */
export interface ContextSearchResult {
	folders: ContextSearchCandidate[];
	files: ContextSearchCandidate[];
	lines: ContextSearchCandidate[];
}

/** Dependencies required to execute `@`, `@F:`, and `@@` searches. */
export interface ContextSearchDeps {
	workspaceIndex: WorkspaceIndex;
	contextStore: ContextStore;
	bookmarkStore?: BookmarkStore;
}

/** Scores how closely a candidate's display name and relative path match a lowercase query. */
function scoreMatch(query: string, lowerName: string, lowerPath: string): number {
	if (!query) {
		return 1;
	}
	if (lowerName === query) {
		return 100;
	}
	if (lowerName.startsWith(query)) {
		return 80;
	}
	if (lowerName.includes(query)) {
		return 60;
	}
	if (lowerPath.includes(query)) {
		return 40;
	}
	// Simple subsequence match for quick fuzzy typing (e.g. `sp` -> `sidePanel`).
	let qi = 0;
	for (let i = 0; i < lowerPath.length && qi < query.length; i++) {
		if (lowerPath[i] === query[qi]) {
			qi += 1;
		}
	}
	return qi === query.length ? 20 : 0;
}

/** Converts an attached {@link ContextReference} into a mention picker candidate. */
function referenceToCandidate(item: ContextReference): ContextSearchCandidate {
	if (item.kind === 'folder') {
		return {
			contextId: item.id,
			kind: 'folder',
			path: item.path,
			relativePath: item.relativePath,
			displayName: item.relativePath || item.displayName,
			subtitle: `${item.fileCount} ${item.fileCount === 1 ? 'file' : 'files'}`,
			badge: 'Folder',
			fileCount: item.fileCount,
			alreadyAttached: true,
		};
	}

	if (item.kind === 'lines') {
		const rangeLabel = formatLineRange(item.startLine, item.endLine);
		return {
			contextId: item.id,
			kind: 'lines',
			path: item.path,
			relativePath: item.relativePath,
			displayName: `${item.displayName} : ${rangeLabel}`,
			subtitle: item.snippetPreview || item.relativePath,
			badge: `Lines ${item.startLine}-${item.endLine}`,
			startLine: item.startLine,
			endLine: item.endLine,
			lineCount: item.lineCount,
			lines: [...item.lines],
			snippetPreview: item.snippetPreview,
			languageId: item.languageId,
			note: item.note,
			alreadyAttached: true,
		};
	}

	if (item.kind === 'image') {
		return {
			contextId: item.id,
			kind: 'image',
			path: item.path,
			relativePath: item.relativePath,
			displayName: item.displayName,
			subtitle: `${Math.max(1, Math.round(item.byteLength / 1024))} KB`,
			badge: 'Image',
			alreadyAttached: true,
		};
	}

	return {
		contextId: item.id,
		kind: 'file',
		path: item.path,
		relativePath: item.relativePath,
		displayName: item.displayName,
		subtitle: item.relativePath !== item.displayName ? item.relativePath : undefined,
		badge: 'File',
		lineCount: item.lineCount,
		languageId: item.languageId,
		alreadyAttached: true,
	};
}

/**
 * Searches workspace files (`@`), workspace folders (`@F:`), or attached/session
 * context (`@@`) and returns grouped, ranked candidates for the floating mention picker.
 */
export async function searchContext(
	trigger: ContextTrigger,
	rawQuery: string,
	deps: ContextSearchDeps
): Promise<ContextSearchResult> {
	const query = rawQuery.trim().toLowerCase();

	if (trigger === '@') {
		const snapshot = await deps.workspaceIndex.getSnapshot();
		const scored = snapshot.files
			.map((file) => ({
				file,
				score: scoreMatch(query, file.lowerDisplayName, file.lowerRelativePath),
			}))
			.filter((entry) => entry.score > 0)
			.sort(
				(a, b) =>
					b.score - a.score ||
					a.file.relativePath.length - b.file.relativePath.length ||
					a.file.relativePath.localeCompare(b.file.relativePath)
			)
			.slice(0, MAX_RESULTS_PER_SECTION);

		const files: ContextSearchCandidate[] = scored.map(({ file }) => ({
			kind: 'file',
			path: file.path,
			relativePath: file.relativePath,
			displayName: file.displayName,
			subtitle: file.relativePath !== file.displayName ? file.relativePath : undefined,
			badge: 'File',
			alreadyAttached: deps.contextStore.hasKey(
				getContextDedupeKey({ kind: 'file', path: file.path })
			),
		}));

		return { folders: [], files, lines: [] };
	}

	if (trigger === '@F:') {
		const snapshot = await deps.workspaceIndex.getSnapshot();
		const scored = snapshot.folders
			.map((folder) => ({
				folder,
				score: scoreMatch(query, folder.lowerDisplayName, folder.lowerRelativePath),
			}))
			.filter((entry) => entry.score > 0)
			.sort(
				(a, b) =>
					b.score - a.score ||
					a.folder.depth - b.folder.depth ||
					a.folder.relativePath.localeCompare(b.folder.relativePath)
			)
			.slice(0, MAX_RESULTS_PER_SECTION);

		const folders: ContextSearchCandidate[] = scored.map(({ folder }) => ({
			kind: 'folder',
			path: folder.path,
			relativePath: folder.relativePath,
			displayName: folder.relativePath,
			subtitle: `${folder.fileCount} ${folder.fileCount === 1 ? 'file' : 'files'}`,
			badge: 'Folder',
			fileCount: folder.fileCount,
			alreadyAttached: deps.contextStore.hasKey(
				getContextDedupeKey({ kind: 'folder', path: folder.path })
			),
		}));

		return { folders, files: [], lines: [] };
	}

	// `@@`: Attached Context first, followed by active editor selection & bookmarked snippets.
	const folders: ContextSearchCandidate[] = [];
	const files: ContextSearchCandidate[] = [];
	const lines: ContextSearchCandidate[] = [];
	const seenKeys = new Set<string>();

	const matchesQuery = (candidate: ContextSearchCandidate): boolean => {
		if (!query) {
			return true;
		}
		const haystack = [
			candidate.displayName,
			candidate.relativePath,
			candidate.subtitle ?? '',
			candidate.snippetPreview ?? '',
		]
			.join(' ')
			.toLowerCase();
		return haystack.includes(query);
	};

	for (const item of deps.contextStore.getItems()) {
		const key = getContextDedupeKey(item);
		seenKeys.add(key);
		const candidate = referenceToCandidate(item);
		if (!matchesQuery(candidate)) {
			continue;
		}
		if (candidate.kind === 'folder') {
			folders.push(candidate);
		} else if (candidate.kind === 'file') {
			files.push(candidate);
		} else {
			lines.push(candidate);
		}
	}

	// Secondary suggestion: active editor non-empty selection (if not already attached).
	const activeEditor = vscode.window.activeTextEditor;
	if (activeEditor) {
		for (const chunk of extractSelectedLineChunks(activeEditor)) {
			const key = getContextDedupeKey({
				kind: 'lines',
				path: chunk.fileName,
				startLine: chunk.startLine,
				endLine: chunk.endLine,
			});
			if (seenKeys.has(key)) {
				continue;
			}
			const displayName = getFileBaseName(chunk.fileName);
			const relativePath = toWorkspaceRelativePath(chunk.fileName);
			const snippetPreview = extractSnippetPreview(chunk.lines);
			const candidate: ContextSearchCandidate = {
				kind: 'lines',
				path: chunk.fileName,
				relativePath,
				displayName: `${displayName} : ${formatLineRange(chunk.startLine, chunk.endLine)}`,
				subtitle: snippetPreview ? `Active Selection • ${snippetPreview}` : 'Active Selection',
				badge: `Lines ${chunk.startLine}-${chunk.endLine}`,
				startLine: chunk.startLine,
				endLine: chunk.endLine,
				lineCount: Math.max(1, chunk.endLine - chunk.startLine + 1),
				lines: [...chunk.lines],
				snippetPreview,
				languageId: chunk.languageId,
				alreadyAttached: false,
			};
			if (matchesQuery(candidate)) {
				seenKeys.add(key);
				lines.push(candidate);
			}
		}
	}

	// Secondary suggestions: bookmarked snippets (if not already attached).
	if (deps.bookmarkStore) {
		for (const bookmark of deps.bookmarkStore.getBookmarks()) {
			const key = getContextDedupeKey({
				kind: 'lines',
				path: bookmark.fileName,
				startLine: bookmark.startLine,
				endLine: bookmark.endLine,
			});
			if (seenKeys.has(key)) {
				continue;
			}
			const displayName = getFileBaseName(bookmark.fileName);
			const relativePath = toWorkspaceRelativePath(bookmark.fileName);
			const snippetPreview = extractSnippetPreview(bookmark.lines, bookmark.note);
			const candidate: ContextSearchCandidate = {
				kind: 'lines',
				path: bookmark.fileName,
				relativePath,
				displayName: `${displayName} : ${formatLineRange(bookmark.startLine, bookmark.endLine)}`,
				subtitle: snippetPreview ? `Bookmark • ${snippetPreview}` : 'Bookmark',
				badge: `Lines ${bookmark.startLine}-${bookmark.endLine}`,
				startLine: bookmark.startLine,
				endLine: bookmark.endLine,
				lineCount: Math.max(1, bookmark.endLine - bookmark.startLine + 1),
				lines: [...bookmark.lines],
				snippetPreview,
				languageId: bookmark.languageId,
				note: bookmark.note || undefined,
				alreadyAttached: false,
			};
			if (matchesQuery(candidate)) {
				seenKeys.add(key);
				lines.push(candidate);
			}
		}
	}

	return {
		folders: folders.slice(0, MAX_RESULTS_PER_SECTION),
		files: files.slice(0, MAX_RESULTS_PER_SECTION),
		lines: lines.slice(0, MAX_RESULTS_PER_SECTION),
	};
}

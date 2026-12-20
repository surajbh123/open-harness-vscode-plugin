import * as assert from 'assert';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import {
	createAddSelectionToBookmarksHandler,
	createAddSelectionToChatHandler,
} from '../../../chunkSelector/storeSelectedLines';
import type { BookmarkItem } from '../../../stateStore/bookmarkStore';
import type { IntegrationTestContext, SelectedFileRangeRecord } from '../harness/testContext';
import type { AnyHostToWebviewMessage } from '../harness/webviewBridge';

const SYNC_TIMEOUT_MS = 10_000;
const MAX_DISCOVERED_FILES = 250;
const MAX_FILE_SIZE_BYTES = 512 * 1024;

const IGNORED_DIRS = new Set([
	'.git',
	'node_modules',
	'dist',
	'out',
	'build',
	'target',
	'.vscode-test',
	'test-logs',
	'coverage',
	'.idea',
	'.next',
	'__pycache__',
]);

const BINARY_EXTENSIONS = new Set([
	'.png',
	'.jpg',
	'.jpeg',
	'.gif',
	'.webp',
	'.ico',
	'.svg',
	'.pdf',
	'.zip',
	'.tar',
	'.gz',
	'.jar',
	'.class',
	'.exe',
	'.dll',
	'.so',
	'.dylib',
	'.woff',
	'.woff2',
	'.ttf',
	'.eot',
	'.mp3',
	'.mp4',
	'.vsix',
	'.lock',
]);

/** Options controlling random file discovery and selection behavior. */
export interface SelectRandomFilesOptions {
	/** Number of random file/line selection iterations (defaults to `properties.randomFileCount`). */
	iterations?: number;
	/** Predicate deciding whether iteration `index` (0-based) should also be added to Chat. */
	shouldAddToChat?: (iterationIndex: number) => boolean;
}

/** Recursively collects readable non-binary source files under `rootDir`. */
async function discoverCandidateFiles(rootDir: string): Promise<string[]> {
	const results: string[] = [];

	const walk = async (dir: string): Promise<void> => {
		if (results.length >= MAX_DISCOVERED_FILES) {
			return;
		}
		let entries;
		try {
			entries = await fs.readdir(dir, { withFileTypes: true });
		} catch {
			return;
		}

		for (const entry of entries) {
			if (results.length >= MAX_DISCOVERED_FILES) {
				return;
			}
			const fullPath = path.join(dir, entry.name);
			if (entry.isDirectory()) {
				if (!IGNORED_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
					await walk(fullPath);
				}
				continue;
			}
			if (!entry.isFile()) {
				continue;
			}
			const ext = path.extname(entry.name).toLowerCase();
			if (BINARY_EXTENSIONS.has(ext)) {
				continue;
			}
			try {
				const stat = await fs.stat(fullPath);
				if (stat.size > 0 && stat.size <= MAX_FILE_SIZE_BYTES) {
					results.push(fullPath);
				}
			} catch {
				// Ignore unreadable files.
			}
		}
	};

	await walk(rootDir);
	return results;
}

/** Returns a Fisher-Yates shuffled copy of `items`. */
function shuffleArray<T>(items: readonly T[]): T[] {
	const copy = [...items];
	for (let i = copy.length - 1; i > 0; i -= 1) {
		const j = Math.floor(Math.random() * (i + 1));
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}

/** Picks a random non-empty 0-based `[startLine, endLine]` range within a VS Code document. */
function pickRandomLineRange(document: vscode.TextDocument): {
	startLineIndex: number;
	endLineIndex: number;
} {
	const totalLines = document.lineCount;
	const maxStart = Math.max(0, totalLines - 1);
	const startLineIndex = Math.floor(Math.random() * (maxStart + 1));
	const maxSpan = Math.min(6, totalLines - startLineIndex);
	const span = Math.max(1, Math.floor(Math.random() * maxSpan) + 1);
	const endLineIndex = Math.min(totalLines - 1, startLineIndex + span - 1);
	return { startLineIndex, endLineIndex };
}

/** Normalizes file paths for cross-platform comparison (case-insensitive on Windows). */
function normalizeFsPath(filePath: string): string {
	const resolved = path.resolve(filePath);
	return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * Steps 3 & 4: Opens `iterations` (default 4) random files from the configured
 * `workspacePath`, selects random non-empty lines in each editor, adds every
 * selection to Bookmarks, and also adds a subset directly to Chat.
 */
export async function runSelectRandomFilesAndAddStep(
	ctx: IntegrationTestContext,
	options: SelectRandomFilesOptions = {}
): Promise<SelectedFileRangeRecord[]> {
	const startedAt = Date.now();
	const iterations = options.iterations ?? ctx.properties.randomFileCount;
	const shouldAddToChat = options.shouldAddToChat ?? ((idx: number) => idx % 2 === 0);

	ctx.logger.stepStart(3, `Open ${iterations} random files, select random lines, and add to Bookmarks / Chat`, {
		workspacePath: ctx.properties.workspacePath,
		iterations,
	});

	const candidates = await discoverCandidateFiles(ctx.properties.workspacePath);
	assert.ok(
		candidates.length > 0,
		`No readable text files found under workspacePath '${ctx.properties.workspacePath}'. ` +
		`Set a valid project directory in '${ctx.properties.propertiesFilePath}'.`
	);

	const shuffled = shuffleArray(candidates);
	ctx.logger.info('Step 3', 'Discovered candidate workspace files', {
		totalCandidates: candidates.length,
		sampleFiles: shuffled.slice(0, Math.min(iterations, shuffled.length)),
	});

	const addToBookmarksHandler = createAddSelectionToBookmarksHandler(
		ctx.bookmarkStore,
		async () => {
			ctx.sidePanelProvider.syncBookmarks(true);
		}
	);
	const addToChatHandler = createAddSelectionToChatHandler(
		() => ctx.sidePanelProvider.getChatSelectionStore(),
		async (chunks) => {
			ctx.sidePanelProvider.addLineChunksToContext(chunks, true);
		}
	);

	const records: SelectedFileRangeRecord[] = [];
	const addedBookmarks: BookmarkItem[] = [];

	for (let i = 0; i < iterations; i += 1) {
		const filePath = shuffled[i % shuffled.length];
		const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(filePath));
		const editor = await vscode.window.showTextDocument(doc, { preview: false });

		const { startLineIndex: rawStart, endLineIndex } = pickRandomLineRange(doc);
		let startLineIndex = rawStart;
		let selectionEndLine = endLineIndex;
		let selectionEndChar = doc.lineAt(selectionEndLine).text.length;
		// Ensure the selection is non-empty even when random range lands on blank line(s).
		if (startLineIndex === selectionEndLine && selectionEndChar === 0 && doc.lineCount > 1) {
			if (selectionEndLine + 1 < doc.lineCount) {
				selectionEndLine += 1;
				selectionEndChar = doc.lineAt(selectionEndLine).text.length;
			} else if (startLineIndex > 0) {
				startLineIndex -= 1;
			}
		}
		if (startLineIndex === selectionEndLine && selectionEndChar === 0) {
			// Single empty line file fallback: skip to next candidate if possible.
			ctx.logger.warn('Step 3', 'Encountered empty-only line selection, adjusting range', {
				filePath,
				lineCount: doc.lineCount,
			});
		}

		const startPos = new vscode.Position(startLineIndex, 0);
		const endPos = new vscode.Position(selectionEndLine, selectionEndChar);
		editor.selection = new vscode.Selection(startPos, endPos);
		editor.revealRange(new vscode.Range(startPos, endPos));

		const expectedStartLine = startLineIndex + 1;
		const expectedEndLine =
			selectionEndLine > startLineIndex && selectionEndChar === 0
				? selectionEndLine
				: selectionEndLine + 1;

		ctx.logger.info('Step 3', `Iteration ${i + 1}/${iterations}: Opened file and selected lines`, {
			filePath: doc.fileName,
			startLine: expectedStartLine,
			endLine: expectedEndLine,
			totalFileLines: doc.lineCount,
		});

		// Step 4a: Add selected lines to Bookmarks.
		const beforeBookmarkCount = ctx.bookmarkStore.getBookmarks().length;
		const bookmarkCursor = ctx.bridge.mark();
		await addToBookmarksHandler();

		const syncBookmarksMsg = await ctx.bridge.waitForMessage(
			(msg): msg is Extract<AnyHostToWebviewMessage, { type: 'syncBookmarks' }> =>
				msg.type === 'syncBookmarks' && msg.bookmarks.length > beforeBookmarkCount,
			SYNC_TIMEOUT_MS,
			bookmarkCursor,
			`syncBookmarks after adding iteration ${i + 1}`
		);

		const matchedBookmark = syncBookmarksMsg.bookmarks.find(
			(bm) =>
				normalizeFsPath(bm.fileName) === normalizeFsPath(doc.fileName) &&
				bm.startLine === expectedStartLine &&
				bm.endLine === expectedEndLine &&
				!addedBookmarks.some((prev) => prev.id === bm.id)
		);
		assert.ok(
			matchedBookmark,
			`Expected newly added bookmark for ${doc.fileName}:${expectedStartLine}-${expectedEndLine} in syncBookmarks.`
		);
		addedBookmarks.push(matchedBookmark);

		ctx.logger.info('Step 4', `Iteration ${i + 1}/${iterations}: Added selection to Bookmarks`, {
			bookmarkId: matchedBookmark.id,
			categoryId: matchedBookmark.categoryId,
			fileName: matchedBookmark.fileName,
			startLine: matchedBookmark.startLine,
			endLine: matchedBookmark.endLine,
		});

		// Step 4b: Also add selected lines directly to Chat for selected iterations.
		const addToChat = shouldAddToChat(i);
		if (addToChat) {
			const chatCursor = ctx.bridge.mark();
			await addToChatHandler();

			await ctx.bridge.waitForMessage(
				(msg): msg is Extract<AnyHostToWebviewMessage, { type: 'syncAttachedContext' }> =>
					msg.type === 'syncAttachedContext' &&
					msg.items.some(
						(item) =>
							item.kind === 'lines' &&
							item.startLine === expectedStartLine &&
							item.endLine === expectedEndLine &&
							normalizeFsPath(item.path) === normalizeFsPath(doc.fileName)
					),
				SYNC_TIMEOUT_MS,
				chatCursor,
				`syncAttachedContext after adding iteration ${i + 1} to Chat`
			);

			ctx.logger.info('Step 4', `Iteration ${i + 1}/${iterations}: Added selection to Chat`, {
				fileName: doc.fileName,
				startLine: expectedStartLine,
				endLine: expectedEndLine,
			});
		}

		records.push({
			iteration: i + 1,
			filePath: doc.fileName,
			startLine: expectedStartLine,
			endLine: expectedEndLine,
			selectedLineCount: expectedEndLine - expectedStartLine + 1,
			addedToBookmark: true,
			addedToChat: addToChat,
			bookmarkId: matchedBookmark.id,
		});
	}

	ctx.state.selectedFileRanges = records;
	ctx.state.addedBookmarks = addedBookmarks;

	ctx.logger.stepDone(
		4,
		`Completed ${iterations} random file/line selections and Bookmarks/Chat additions`,
		startedAt,
		{
			totalBookmarked: addedBookmarks.length,
			totalAddedDirectlyToChat: records.filter((r) => r.addedToChat).length,
			records,
		}
	);

	return records;
}

/**
 * Step 5: Verifies that all selected random lines exist in `BookmarkStore` (under the
 * newly created category) and that the subset added to Chat exists in both `LineStore`
 * and `ContextStore`.
 */
export async function runVerifyBookmarksAndChatStep(
	ctx: IntegrationTestContext
): Promise<void> {
	const startedAt = Date.now();
	ctx.logger.stepStart(5, 'Verify selections were added to Bookmarks and Chat');

	const expectedCategoryId = ctx.state.createdCategory?.id;
	const storeBookmarks = ctx.bookmarkStore.getBookmarks();
	const chatChunks = ctx.sidePanelProvider.getChatSelectionStore().getChunks();
	const contextItems = ctx.sidePanelProvider.getContextStore().getItems();

	assert.ok(
		ctx.state.selectedFileRanges.length > 0,
		'Expected selectedFileRanges from Steps 3-4 before running Step 5 verification.'
	);

	for (const record of ctx.state.selectedFileRanges) {
		// Verify bookmark presence and category assignment.
		const foundBookmark = storeBookmarks.find(
			(bm) =>
				bm.id === record.bookmarkId &&
				normalizeFsPath(bm.fileName) === normalizeFsPath(record.filePath) &&
				bm.startLine === record.startLine &&
				bm.endLine === record.endLine
		);
		assert.ok(
			foundBookmark,
			`Expected BookmarkStore to contain ${record.filePath}:${record.startLine}-${record.endLine}.`
		);
		if (expectedCategoryId) {
			assert.strictEqual(
				foundBookmark.categoryId,
				expectedCategoryId,
				`Expected bookmark '${foundBookmark.id}' to belong to category '${expectedCategoryId}'.`
			);
		}
		assert.ok(
			foundBookmark.lines.length > 0,
			`Expected bookmark '${foundBookmark.id}' to have non-empty lines.`
		);

		// Verify chat selection & unified context presence for items added to Chat.
		if (record.addedToChat) {
			const foundChatChunk = chatChunks.find(
				(chunk) =>
					normalizeFsPath(chunk.fileName) === normalizeFsPath(record.filePath) &&
					chunk.startLine === record.startLine &&
					chunk.endLine === record.endLine
			);
			assert.ok(
				foundChatChunk,
				`Expected LineStore (chat selections) to contain ${record.filePath}:${record.startLine}-${record.endLine}.`
			);

			const foundContextItem = contextItems.find(
				(item) =>
					item.kind === 'lines' &&
					normalizeFsPath(item.path) === normalizeFsPath(record.filePath) &&
					item.startLine === record.startLine &&
					item.endLine === record.endLine
			);
			assert.ok(
				foundContextItem,
				`Expected ContextStore to contain line reference ${record.filePath}:${record.startLine}-${record.endLine}.`
			);
		}
	}

	ctx.logger.stepDone(5, 'Verify selections were added to Bookmarks and Chat', startedAt, {
		verifiedBookmarkCount: ctx.state.selectedFileRanges.length,
		verifiedChatSelectionCount: ctx.state.selectedFileRanges.filter((r) => r.addedToChat).length,
		storeBookmarkCount: storeBookmarks.length,
		chatSelectionCount: chatChunks.length,
		attachedContextCount: contextItems.length,
	});
}

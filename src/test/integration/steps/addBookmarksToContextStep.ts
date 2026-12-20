import * as assert from 'assert';
import * as path from 'path';
import { TOP_BAR_ITEM_IDS } from '../../../constants';
import type { ContextReference } from '../../../stateStore/context';
import type { IntegrationTestContext } from '../harness/testContext';
import type { AnyHostToWebviewMessage } from '../harness/webviewBridge';

const SYNC_TIMEOUT_MS = 10_000;

/** Normalizes file paths for cross-platform comparison (case-insensitive on Windows). */
function normalizeFsPath(filePath: string): string {
	const resolved = path.resolve(filePath);
	return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * Step 7: Navigates to the Bookmarks pane and attaches every bookmarked line
 * range from the workflow to Chat context via `addBookmarkToChat` IPC, then
 * verifies all bookmarked items are present in `ContextStore` and `syncAttachedContext`.
 */
export async function runAddBookmarksToContextStep(
	ctx: IntegrationTestContext
): Promise<readonly ContextReference[]> {
	const startedAt = Date.now();
	ctx.logger.stepStart(7, 'Go to Bookmarks and add bookmarked lines to chat context');

	// Navigate to Bookmarks tab via topBarAction.
	ctx.bridge.sendToHost({
		type: 'topBarAction',
		actionId: TOP_BAR_ITEM_IDS.BOOKMARKS,
		active: true,
		bookmarksMode: 'split',
	});

	const categoryId = ctx.state.createdCategory?.id;
	const bookmarksToAdd =
		ctx.state.addedBookmarks.length > 0
			? ctx.state.addedBookmarks
			: ctx.bookmarkStore
				.getBookmarks()
				.filter((bm) => !categoryId || bm.categoryId === categoryId);

	assert.ok(
		bookmarksToAdd.length > 0,
		'Expected at least one bookmarked item to add to chat context in Step 7.'
	);

	ctx.logger.info('Step 7', `Attaching ${bookmarksToAdd.length} bookmarked item(s) to chat context`, {
		bookmarkIds: bookmarksToAdd.map((bm) => bm.id),
	});

	// Click "+ Chat" (`addBookmarkToChat`) for each bookmarked item.
	for (const bookmark of bookmarksToAdd) {
		const cursor = ctx.bridge.mark();
		ctx.bridge.sendToHost({
			type: 'addBookmarkToChat',
			bookmarkId: bookmark.id,
		});

		await ctx.bridge.waitForMessage(
			(msg): msg is Extract<AnyHostToWebviewMessage, { type: 'syncAttachedContext' }> =>
				msg.type === 'syncAttachedContext' &&
				msg.items.some(
					(item) =>
						item.kind === 'lines' &&
						normalizeFsPath(item.path) === normalizeFsPath(bookmark.fileName) &&
						item.startLine === bookmark.startLine &&
						item.endLine === bookmark.endLine
				),
			SYNC_TIMEOUT_MS,
			cursor,
			`syncAttachedContext containing bookmark ${bookmark.id}`
		);

		ctx.logger.info('Step 7', 'Added bookmarked lines to chat context', {
			bookmarkId: bookmark.id,
			fileName: bookmark.fileName,
			startLine: bookmark.startLine,
			endLine: bookmark.endLine,
		});
	}

	// Verify all bookmarked ranges are present in ContextStore.
	const attachedItems = ctx.sidePanelProvider.getContextStore().getItems();
	for (const bookmark of bookmarksToAdd) {
		const matched = attachedItems.find(
			(item) =>
				item.kind === 'lines' &&
				normalizeFsPath(item.path) === normalizeFsPath(bookmark.fileName) &&
				item.startLine === bookmark.startLine &&
				item.endLine === bookmark.endLine
		);
		assert.ok(
			matched,
			`Expected ContextStore to contain bookmarked range ${bookmark.fileName}:${bookmark.startLine}-${bookmark.endLine}.`
		);
	}

	ctx.logger.stepDone(7, 'Go to Bookmarks and add bookmarked lines to chat context', startedAt, {
		bookmarksAdded: bookmarksToAdd.length,
		totalAttachedContextItems: attachedItems.length,
		attachedContextSummary: attachedItems.map((item) =>
			item.kind === 'lines'
				? `${item.relativePath}:${item.startLine}-${item.endLine}`
				: item.kind
		),
	});

	return attachedItems;
}

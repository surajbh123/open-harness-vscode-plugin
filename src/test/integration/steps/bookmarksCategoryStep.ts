import * as assert from 'assert';
import { TOP_BAR_ITEM_IDS } from '../../../constants';
import type { BookmarkCategory } from '../../../stateStore/bookmarkStore';
import type { IntegrationTestContext } from '../harness/testContext';
import type { AnyHostToWebviewMessage } from '../harness/webviewBridge';

const SYNC_TIMEOUT_MS = 10_000;

/**
 * Step 2: Opens the Bookmarks pane via the TopBar action and creates a new
 * active bookmark category, verifying both webview IPC sync and `BookmarkStore` state.
 */
export async function runOpenBookmarksAndAddCategoryStep(
	ctx: IntegrationTestContext,
	categoryName: string = ctx.properties.categoryName
): Promise<BookmarkCategory> {
	const startedAt = Date.now();
	ctx.logger.stepStart(2, 'Open Bookmarks tab and add new category', { categoryName });

	// Switch top bar to Bookmarks in Split Mode.
	ctx.bridge.sendToHost({
		type: 'topBarAction',
		actionId: TOP_BAR_ITEM_IDS.BOOKMARKS,
		active: true,
		bookmarksMode: 'split',
	});

	const bookmarksTab = ctx.sidePanelProvider
		.getTopBarConfig()
		.items.find((item) => item.id === TOP_BAR_ITEM_IDS.BOOKMARKS);
	assert.strictEqual(
		bookmarksTab?.active,
		true,
		'Expected Bookmarks top-bar tab to be active after topBarAction.'
	);
	ctx.logger.info('Step 2', 'Opened Bookmarks tab in split mode');

	// Create the new category and activate it as the target for new bookmarks.
	const createCursor = ctx.bridge.mark();
	ctx.bridge.sendToHost({
		type: 'createCategory',
		name: categoryName,
		setActive: true,
	});

	const syncPayload = await ctx.bridge.waitForMessage(
		(msg): msg is Extract<AnyHostToWebviewMessage, { type: 'syncBookmarks' }> =>
			msg.type === 'syncBookmarks' &&
			msg.categories.some((cat) => cat.name.toLowerCase() === categoryName.trim().toLowerCase()),
		SYNC_TIMEOUT_MS,
		createCursor,
		`syncBookmarks containing category '${categoryName}'`
	);

	const createdCategory = syncPayload.categories.find(
		(cat) => cat.name.toLowerCase() === categoryName.trim().toLowerCase()
	);
	assert.ok(
		createdCategory,
		`Expected category '${categoryName}' to appear in syncBookmarks payload.`
	);
	assert.strictEqual(
		syncPayload.activeCategoryId,
		createdCategory.id,
		`Expected newly created category '${categoryName}' to become activeCategoryId.`
	);

	// Cross-check directly against BookmarkStore.
	const storeCategories = ctx.bookmarkStore.getCategories();
	assert.ok(
		storeCategories.some((cat) => cat.id === createdCategory.id),
		`Expected BookmarkStore to contain category '${createdCategory.id}'.`
	);
	assert.strictEqual(
		ctx.bookmarkStore.getActiveCategoryId(),
		createdCategory.id,
		`Expected BookmarkStore activeCategoryId to equal '${createdCategory.id}'.`
	);

	ctx.state.createdCategory = createdCategory;

	ctx.logger.stepDone(2, 'Open Bookmarks tab and add new category', startedAt, {
		categoryId: createdCategory.id,
		categoryName: createdCategory.name,
		totalCategories: storeCategories.length,
	});

	return createdCategory;
}

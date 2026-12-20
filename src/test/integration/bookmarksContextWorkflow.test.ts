import * as assert from 'assert';
import {
	createIntegrationTestContext,
	disposeIntegrationTestContext,
	type IntegrationTestContext,
} from './harness/testContext';
import {
	runAddBookmarksToContextStep,
	runOpenBookmarksAndAddCategoryStep,
	runOpenPluginStep,
	runSelectRandomFilesAndAddStep,
	runSelectWorkingHarnessStep,
	runSendMessageStep,
	runVerifyBookmarksAndChatStep,
} from './steps';

suite('Bookmarks Context Workflow Integration', function () {
	this.timeout(420_000);

	let ctx: IntegrationTestContext | undefined;

	setup(async () => {
		ctx = await createIntegrationTestContext('bookmarks-context-workflow');
		process.stdout.write(`[BookmarksWorkflowTest] Log file: ${ctx.logger.filePath}\n`);
	});

	teardown(async () => {
		await disposeIntegrationTestContext(ctx);
		ctx = undefined;
	});

	test('runs full bookmark, random file/line selection, harness fallback, context attachment, and analyse context workflow', async () => {
		assert.ok(ctx, 'Expected IntegrationTestContext to be initialized in setup.');

		// Step 1: Open plugin and complete webview handshake.
		await runOpenPluginStep(ctx);

		// Step 2: Open Bookmarks and add a new active category.
		const createdCategory = await runOpenBookmarksAndAddCategoryStep(ctx);

		// Steps 3 & 4: Iterate 4 random files & lines; add all to Bookmarks and subset to Chat.
		const selectedRanges = await runSelectRandomFilesAndAddStep(ctx, {
			iterations: ctx.properties.randomFileCount,
			shouldAddToChat: (idx) => idx % 2 === 0,
		});

		// Step 5: Verify selections were added to Bookmarks and Chat.
		await runVerifyBookmarksAndChatStep(ctx);

		// Step 6: Choose harness & select model; verify working or fall back to another harness.
		const workingHarness = await runSelectWorkingHarnessStep(ctx, {
			verifyWithProbePrompt: true,
		});

		// Step 7: Go to Bookmarks and add bookmarked lines to Chat context.
		const attachedContext = await runAddBookmarksToContextStep(ctx);

		// Step 8: Send "analyse context" message and verify assistant response.
		const sendResult = await runSendMessageStep(ctx, ctx.properties.promptMessage);

		ctx.logger.info('Summary', 'Bookmarks Context Workflow Integration completed successfully', {
			workspacePath: ctx.properties.workspacePath,
			category: { id: createdCategory.id, name: createdCategory.name },
			randomSelectionsCount: selectedRanges.length,
			workingHarness,
			attachedContextCount: attachedContext.length,
			promptText: sendResult.promptText,
			responseLength: sendResult.responseText.length,
			durationMs: sendResult.durationMs,
			logFile: ctx.logger.filePath,
		});
	});
});

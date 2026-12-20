import * as assert from 'assert';
import type { PromptOptionValue } from '../../../stateStore/messageStore';
import type { IntegrationTestContext } from '../harness/testContext';
import type { AnyHostToWebviewMessage } from '../harness/webviewBridge';

const TURN_START_TIMEOUT_MS = 45_000;
const TURN_COMPLETE_TIMEOUT_MS = 180_000;

/** Result returned by Step 8 after sending a prompt and receiving the assistant turn. */
export interface SendMessageStepResult {
	promptText: string;
	harnessId: string;
	modelId?: string;
	attachedContextCount: number;
	turnId: string;
	messageId: string;
	responseText: string;
	durationMs: number;
}

/**
 * Step 8: Sends the configured prompt message (default `"analyse context"`) along
 * with all attached bookmarked context, waits for `turnStarted` and `turnCompleted`,
 * and asserts that the harness returned a non-empty assistant response.
 */
export async function runSendMessageStep(
	ctx: IntegrationTestContext,
	promptText: string = ctx.properties.promptMessage
): Promise<SendMessageStepResult> {
	const startedAt = Date.now();
	const workingHarness = ctx.state.workingHarness;
	assert.ok(
		workingHarness,
		'Expected workingHarness from Step 6 before running Step 8.'
	);

	const attachedBeforeSend = ctx.sidePanelProvider.getContextStore().getItems();
	assert.ok(
		attachedBeforeSend.length > 0,
		'Expected non-empty attached context in ContextStore before sending "analyse context".'
	);

	ctx.logger.stepStart(8, `Send message '${promptText}' with attached context`, {
		harnessId: workingHarness.harnessId,
		modelId: workingHarness.modelId ?? null,
		attachedContextCount: attachedBeforeSend.length,
	});

	const selectedOptions: Record<string, PromptOptionValue> = {
		agent: workingHarness.harnessId,
		...(workingHarness.modeId ? { default: workingHarness.modeId } : {}),
		...(workingHarness.modelId ? { efficiency: workingHarness.modelId } : {}),
		...(workingHarness.effortId ? { effort: workingHarness.effortId } : {}),
	};

	const sendCursor = ctx.bridge.mark();
	ctx.bridge.sendToHost({
		type: 'sendMessage',
		text: promptText,
		selectedOptions,
	});

	// Wait for the user message echo confirming the attached context references were bound to the message.
	const userMessageEvent = await ctx.bridge.waitForMessage(
		(msg): msg is Extract<AnyHostToWebviewMessage, { type: 'messageAdded' }> =>
			msg.type === 'messageAdded' &&
			msg.message.role === 'user' &&
			msg.message.text === promptText,
		15_000,
		sendCursor,
		`user messageAdded('${promptText}')`
	);

	assert.ok(
		(userMessageEvent.message.attachedContext?.length ?? 0) > 0,
		'Expected user message to include attachedContext.'
	);
	ctx.logger.info('Step 8', 'User message persisted with attached context', {
		messageId: userMessageEvent.message.id,
		attachedContextCount: userMessageEvent.message.attachedContext?.length ?? 0,
	});

	// Wait for assistant turn start (or immediate error).
	const turnStartOrError = await ctx.bridge.waitForMessage(
		(
			msg
		): msg is Extract<
			AnyHostToWebviewMessage,
			{ type: 'turnStarted' } | { type: 'messageAdded' }
		> =>
			(msg.type === 'turnStarted' && msg.harnessId === workingHarness.harnessId) ||
			(msg.type === 'messageAdded' &&
				msg.message.role === 'assistant' &&
				msg.message.status === 'error'),
		TURN_START_TIMEOUT_MS,
		sendCursor,
		`turnStarted on ${workingHarness.harnessId}`
	);

	assert.strictEqual(
		turnStartOrError.type,
		'turnStarted',
		`Prompt dispatch failed on '${workingHarness.harnessId}': ${
			turnStartOrError.type === 'messageAdded'
				? (turnStartOrError.message.errorMessage ?? turnStartOrError.message.text)
				: 'unknown error'
		}`
	);

	const turnCompleted = await ctx.bridge.waitForMessage(
		(msg): msg is Extract<AnyHostToWebviewMessage, { type: 'turnCompleted' }> =>
			msg.type === 'turnCompleted' && msg.turnId === turnStartOrError.turnId,
		TURN_COMPLETE_TIMEOUT_MS,
		sendCursor,
		`turnCompleted on ${workingHarness.harnessId}`
	);

	assert.strictEqual(
		turnCompleted.status,
		'completed',
		`Expected turn to complete cleanly on '${workingHarness.harnessId}' (status=${turnCompleted.status}): ${
			turnCompleted.errorMessage ?? 'no error message'
		}`
	);

	const streamedText = ctx.bridge.received
		.slice(sendCursor)
		.filter(
			(msg): msg is Extract<AnyHostToWebviewMessage, { type: 'assistantTextDelta' }> =>
				msg.type === 'assistantTextDelta' && msg.messageId === turnStartOrError.messageId
		)
		.map((msg) => msg.delta)
		.join('');

	const responseText = (turnCompleted.finalMessage?.text ?? streamedText).trim();
	assert.ok(
		responseText.length > 0,
		`Expected non-empty assistant response for '${promptText}' on '${workingHarness.harnessId}'.`
	);

	const storedAssistant = ctx.sidePanelProvider
		.getMessageStore()
		.getMessageById(turnStartOrError.messageId);
	assert.ok(
		storedAssistant && storedAssistant.role === 'assistant',
		`Expected assistant message '${turnStartOrError.messageId}' in MessageStore.`
	);
	assert.strictEqual(storedAssistant.status, 'completed');

	ctx.state.lastAssistantResponse = responseText;
	const durationMs = Date.now() - startedAt;

	ctx.logger.stepDone(8, `Send message '${promptText}' with attached context`, startedAt, {
		harnessId: workingHarness.harnessId,
		modelId: workingHarness.modelId ?? null,
		turnId: turnStartOrError.turnId,
		messageId: turnStartOrError.messageId,
		attachedContextCount: attachedBeforeSend.length,
		responseLength: responseText.length,
		responsePreview: responseText.replace(/\s+/g, ' ').slice(0, 240),
		responseText,
	});

	return {
		promptText,
		harnessId: workingHarness.harnessId,
		modelId: workingHarness.modelId,
		attachedContextCount: attachedBeforeSend.length,
		turnId: turnStartOrError.turnId,
		messageId: turnStartOrError.messageId,
		responseText,
		durationMs,
	};
}

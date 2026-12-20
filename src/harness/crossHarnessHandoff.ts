import type { ChatMessage } from '../stateStore/messageStore';
import {
	buildConversationHistoryPayload,
	extractSubstantiveMessages,
} from './conversationHistoryTransfer';
import type { HarnessId } from './harnessTypes';

/** Legacy byte-budget constant retained for backward-compatible callers. */
export const MAX_HANDOFF_DIGEST_BYTES = 16 * 1024;

/** Inputs required to synthesize a cross-harness thread handoff envelope. */
export interface HandoffSynthesisInput {
	fromHarnessId: HarnessId | string;
	toHarnessId: HarnessId | string;
	messages: readonly ChatMessage[];
	maxBytes?: number;
}

/**
 * Backward-compatible wrapper delegating to {@link buildConversationHistoryPayload}.
 * New callers should use {@link buildConversationHistoryPayload} directly with target
 * model context-window token budgets instead of byte caps.
 */
export function buildCrossHarnessHandoffDigest(input: HandoffSynthesisInput): string {
	const substantive = extractSubstantiveMessages(input.messages);
	if (substantive.length === 0) {
		return '';
	}
	const targetBudgetTokens =
		input.maxBytes !== undefined
			? Math.max(4_096, Math.floor(input.maxBytes / 3.5))
			: undefined;
	return buildConversationHistoryPayload({
		mode: 'full',
		messages: substantive,
		allPriorMessages: substantive,
		fromHarnessId: String(input.fromHarnessId),
		toHarnessId: String(input.toHarnessId),
		...(targetBudgetTokens !== undefined ? { targetBudgetTokens } : {}),
	}).xmlEnvelope;
}

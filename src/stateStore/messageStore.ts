import * as crypto from 'crypto';
import type { ContextReference, InlineMentionSpan } from './context';
import type { SelectedLineChunk } from './lineStore';
import { LOG_SCOPES } from '../constants';
import { logger } from '../utils/logger/logger';
import type {
	AddMessageContextOptions,
	ArenaMessageMeta,
	AssistantPlaceholderMeta,
	ChatMessage,
	ChatMessageInterruptedReason,
	ChatMessageStatus,
	ChatSystemEvent,
	FinalizeMessageTiming,
	MessageTurnStatePatch,
	MessageUsageRecord,
	PlanStepRecord,
	PromptOptionValue,
	ToolCallDiff,
	ToolCallKind,
	ToolCallLocation,
	ToolCallRecord,
	ToolCallStatus,
	UserMessage,
} from './messageTypes';

export type {
	AddMessageContextOptions,
	ArenaMessageMeta,
	AssistantPlaceholderMeta,
	ChatMessage,
	ChatMessageInterruptedReason,
	ChatMessageStatus,
	ChatSystemEvent,
	FinalizeMessageTiming,
	MessageTurnStatePatch,
	MessageUsageRecord,
	PlanStepRecord,
	PromptOptionValue,
	ToolCallDiff,
	ToolCallKind,
	ToolCallLocation,
	ToolCallRecord,
	ToolCallStatus,
	UserMessage,
};

/** Optional persistence and telemetry observer hooks fired by {@link MessageStore}. */
export interface MessageStoreMutationHooks {
	/** Fired immediately when a user message, assistant placeholder, or system divider is appended or replaced. */
	onMessageAdded?: (message: ChatMessage) => void;
	/** Zero-allocation dirty notification fired when streamed text/thought deltas append in place. */
	onDeltaDirty?: (messageId: string) => void;
	/** Fired when structured turn state (tool calls, plans, diffs) or post-turn enrichments (usage, locations) mutate. */
	onMessageMutated?: (message: ChatMessage, reason: 'turn_state' | 'enrichment') => void;
	/** Fired immediately when a streaming assistant turn reaches a terminal status. */
	onMessageFinalized?: (message: ChatMessage) => void;
}

/** Clones a context reference list defensively so stored messages stay immutable. */
function cloneContextList(items: readonly ContextReference[]): ContextReference[] {
	return items.map((item) =>
		item.kind === 'lines' ? { ...item, lines: [...item.lines] } : { ...item }
	);
}

/** Clones a tool call record array defensively so external mutations cannot corrupt store state. */
function cloneToolCalls(toolCalls: readonly ToolCallRecord[]): ToolCallRecord[] {
	return toolCalls.map((call) => ({
		...call,
		...(call.locations ? { locations: call.locations.map((loc) => ({ ...loc })) } : {}),
		...(call.diff ? { diff: { ...call.diff } } : {}),
	}));
}

/** Deep-clones a {@link ChatMessage} across all nested arrays and metadata records. */
export function cloneChatMessage(message: ChatMessage): ChatMessage {
	return {
		...message,
		...(message.selectedOptions ? { selectedOptions: { ...message.selectedOptions } } : {}),
		...(message.attachedSelections
			? {
					attachedSelections: message.attachedSelections.map((chunk) => ({
						...chunk,
						lines: [...chunk.lines],
					})),
				}
			: {}),
		...(message.attachedContext
			? { attachedContext: cloneContextList(message.attachedContext) }
			: {}),
		...(message.inlineMentions
			? { inlineMentions: message.inlineMentions.map((span) => ({ ...span })) }
			: {}),
		...(message.references ? { references: cloneContextList(message.references) } : {}),
		...(message.systemEvent ? { systemEvent: { ...message.systemEvent } } : {}),
		...(message.arenaMeta ? { arenaMeta: { ...message.arenaMeta } } : {}),
		...(message.toolCalls ? { toolCalls: cloneToolCalls(message.toolCalls) } : {}),
		...(message.planSteps
			? { planSteps: message.planSteps.map((step) => ({ ...step })) }
			: {}),
		...(message.usage ? { usage: { ...message.usage } } : {}),
	};
}

/** Adjusts inline mention offsets after leading/trailing whitespace trimming and filters invalid spans. */
function normalizeInlineMentions(
	rawText: string,
	trimmedText: string,
	spans?: readonly InlineMentionSpan[]
): InlineMentionSpan[] | undefined {
	if (!spans || spans.length === 0) {
		return undefined;
	}
	const leadingWhitespace = rawText.length - rawText.trimStart().length;
	const maxEnd = trimmedText.length;
	const valid = spans
		.map((span) => ({
			start: span.start - leadingWhitespace,
			end: span.end - leadingWhitespace,
			contextId: span.contextId,
		}))
		.filter(
			(span) =>
				Number.isInteger(span.start) &&
				Number.isInteger(span.end) &&
				span.start >= 0 &&
				span.end > span.start &&
				span.end <= maxEnd &&
				typeof span.contextId === 'string' &&
				span.contextId.length > 0
		)
		.sort((a, b) => a.start - b.start);

	const nonOverlapping: InlineMentionSpan[] = [];
	let lastEnd = 0;
	for (const span of valid) {
		if (span.start < lastEnd) {
			continue;
		}
		nonOverlapping.push(span);
		lastEnd = span.end;
	}
	return nonOverlapping.length > 0 ? nonOverlapping : undefined;
}

/**
 * In-memory message store holding user and streaming assistant messages for the
 * active conversation thread, with streaming-safe mutation helpers that avoid
 * high-frequency full-array logging during token deltas.
 */
export class MessageStore {
	/** Holds messages for the active conversation in insertion order. */
	private readonly storedMessages: ChatMessage[] = [];

	/** Optional lifecycle hooks invoked when messages are added, streamed, enriched, or finalized. */
	private mutationHooks?: MessageStoreMutationHooks;

	/** Optional callback invoked when a streaming assistant message finishes. */
	private onMessageFinalized?: (message: ChatMessage) => void;

	/** Registers unified persistence/lifecycle observer hooks on this message store. */
	public setMutationHooks(hooks?: MessageStoreMutationHooks): void {
		this.mutationHooks = hooks;
	}

	/** Registers a callback fired whenever {@link finalizeMessage} completes a turn. */
	public setOnMessageFinalized(listener?: (message: ChatMessage) => void): void {
		this.onMessageFinalized = listener;
	}

	/**
	 * Trims and stores a newly submitted message with a unique ID and timestamp,
	 * optionally capturing a snapshot of active composer options, legacy line
	 * selections, unified context references, and inline mention spans. Throws an
	 * error if the trimmed text is empty so callers cannot persist blank entries.
	 *
	 * @example
	 * const message = messageStore.addMessage('Explain @client.ts', { agent: true }, undefined, {
	 * 	attachedContext: contextStore.getItems(),
	 * 	inlineMentions: [{ start: 8, end: 18, contextId: 'id-1' }],
	 * });
	 */
	public addMessage(
		text: string,
		selectedOptions?: Record<string, PromptOptionValue>,
		attachedSelections?: readonly SelectedLineChunk[],
		contextOptions?: AddMessageContextOptions
	): ChatMessage {
		const trimmedText = text.trim();
		if (!trimmedText) {
			throw new Error('Cannot store an empty message.');
		}

		const normalizedMentions = normalizeInlineMentions(
			text,
			trimmedText,
			contextOptions?.inlineMentions
		);

		const message: ChatMessage = {
			id: crypto.randomUUID(),
			role: contextOptions?.role ?? 'user',
			text: trimmedText,
			timestamp: Date.now(),
			status: 'completed',
			...(selectedOptions && Object.keys(selectedOptions).length > 0
				? { selectedOptions: { ...selectedOptions } }
				: {}),
			...(attachedSelections && attachedSelections.length > 0
				? {
						attachedSelections: attachedSelections.map((chunk) => ({
							...chunk,
							lines: [...chunk.lines],
						})),
					}
				: {}),
			...(contextOptions?.attachedContext && contextOptions.attachedContext.length > 0
				? { attachedContext: cloneContextList(contextOptions.attachedContext) }
				: {}),
			...(normalizedMentions ? { inlineMentions: normalizedMentions } : {}),
			...(contextOptions?.references && contextOptions.references.length > 0
				? { references: cloneContextList(contextOptions.references) }
				: {}),
		};

		this.storedMessages.push(message);
		logger.info(LOG_SCOPES.MESSAGE_STORE, 'Stored user message', () => ({
			id: message.id,
			role: message.role,
			textLength: message.text.length,
			totalMessages: this.storedMessages.length,
		}));
		this.mutationHooks?.onMessageAdded?.(cloneChatMessage(message));
		return message;
	}

	/**
	 * Appends a non-substantive inline system event divider (e.g. harness/model switch)
	 * without failing on empty text.
	 */
	public addSystemMessage(text: string, systemEvent: ChatSystemEvent): ChatMessage {
		const message: ChatMessage = {
			id: crypto.randomUUID(),
			role: 'system',
			text: text.trim(),
			timestamp: Date.now(),
			status: 'completed',
			systemEvent: { ...systemEvent },
		};
		this.storedMessages.push(message);
		logger.debug(LOG_SCOPES.MESSAGE_STORE, 'Stored system event message', () => ({
			id: message.id,
			kind: systemEvent.kind,
		}));
		this.mutationHooks?.onMessageAdded?.(cloneChatMessage(message));
		return message;
	}

	/**
	 * Replaces the trailing message in place if it is a `role: 'system'` divider of the
	 * same `systemEvent.kind` (or another switch divider); otherwise appends a new system divider.
	 */
	public replaceTrailingSystemEvent(text: string, systemEvent: ChatSystemEvent): {
		message: ChatMessage;
		replaced: boolean;
	} {
		const last = this.storedMessages[this.storedMessages.length - 1];
		const isSwitchDivider = (kind?: ChatSystemEvent['kind']): boolean =>
			kind === 'harness_switch' || kind === 'model_switch';
		if (
			last &&
			last.role === 'system' &&
			(last.systemEvent?.kind === systemEvent.kind ||
				(isSwitchDivider(last.systemEvent?.kind) && isSwitchDivider(systemEvent.kind)))
		) {
			last.text = text.trim();
			last.timestamp = Date.now();
			last.systemEvent = {
				...systemEvent,
				...(last.systemEvent?.fromHarnessId && !systemEvent.fromHarnessId
					? {
							fromHarnessId: last.systemEvent.fromHarnessId,
							fromHarnessLabel: last.systemEvent.fromHarnessLabel,
						}
					: {}),
				...(last.systemEvent?.fromModelId && !systemEvent.fromModelId
					? {
							fromModelId: last.systemEvent.fromModelId,
							fromModelLabel: last.systemEvent.fromModelLabel,
						}
					: {}),
			};
			this.mutationHooks?.onMessageAdded?.(cloneChatMessage(last));
			return { message: last, replaced: true };
		}
		return { message: this.addSystemMessage(text, systemEvent), replaced: false };
	}

	/**
	 * Removes the trailing message if it is a `role: 'system'` switch divider (e.g. when the user
	 * switches `A -> B -> A` back to the last turn's exact harness/model before sending).
	 */
	public removeTrailingSystemEvent(): ChatMessage | undefined {
		const last = this.storedMessages[this.storedMessages.length - 1];
		if (
			last &&
			last.role === 'system' &&
			(last.systemEvent?.kind === 'harness_switch' ||
				last.systemEvent?.kind === 'model_switch')
		) {
			this.storedMessages.pop();
			return cloneChatMessage(last);
		}
		return undefined;
	}

	/**
	 * Creates and appends an empty streaming assistant placeholder message for a
	 * newly started harness turn without failing on empty initial text.
	 */
	public createAssistantPlaceholder(meta: AssistantPlaceholderMeta): ChatMessage {
		const message: ChatMessage = {
			id: crypto.randomUUID(),
			role: 'assistant',
			text: '',
			timestamp: Date.now(),
			harnessId: meta.harnessId,
			...(meta.harnessDisplayName ? { harnessDisplayName: meta.harnessDisplayName } : {}),
			externalSessionId: meta.externalSessionId,
			turnId: meta.turnId,
			modelId: meta.modelId,
			...(meta.modelLabel ? { modelLabel: meta.modelLabel } : {}),
			...(meta.arenaMeta ? { arenaMeta: { ...meta.arenaMeta } } : {}),
			status: 'streaming',
		};

		this.storedMessages.push(message);
		logger.debug(LOG_SCOPES.MESSAGE_STORE, 'Created assistant placeholder', () => ({
			id: message.id,
			harnessId: meta.harnessId,
			turnId: meta.turnId,
		}));
		this.mutationHooks?.onMessageAdded?.(cloneChatMessage(message));
		return message;
	}

	/**
	 * Appends a streamed text or thought delta to an existing message in place
	 * without emitting per-delta log entries.
	 */
	public appendMessageDelta(
		messageId: string,
		kind: 'text' | 'thought',
		delta: string
	): void {
		if (!delta) {
			return;
		}
		const message = this.storedMessages.find((item) => item.id === messageId);
		if (!message) {
			return;
		}
		if (kind === 'thought') {
			message.thoughts = `${message.thoughts ?? ''}${delta}`;
		} else {
			message.text += delta;
		}
		this.mutationHooks?.onDeltaDirty?.(messageId);
	}

	/**
	 * Updates structured turn metadata (tool calls, plan steps, usage, references)
	 * on an existing message while cloning mutable collections defensively.
	 */
	public updateMessageTurnState(messageId: string, patch: MessageTurnStatePatch): void {
		const message = this.storedMessages.find((item) => item.id === messageId);
		if (!message) {
			return;
		}
		if (patch.toolCalls !== undefined) {
			message.toolCalls = cloneToolCalls(patch.toolCalls);
		}
		if (patch.planSteps !== undefined) {
			message.planSteps = patch.planSteps.map((step) => ({ ...step }));
		}
		if (patch.usage !== undefined) {
			message.usage = { ...patch.usage };
		}
		if (patch.references !== undefined) {
			message.references = cloneContextList(patch.references);
		}
		if (patch.completedAt !== undefined) {
			message.completedAt = patch.completedAt;
		}
		if (patch.durationMs !== undefined) {
			message.durationMs = patch.durationMs;
		}
		if (patch.firstTokenMs !== undefined) {
			message.firstTokenMs = patch.firstTokenMs;
		}
		if (patch.thinkingDurationMs !== undefined) {
			message.thinkingDurationMs = Math.max(0, patch.thinkingDurationMs);
		}
		if (patch.harnessDisplayName !== undefined) {
			message.harnessDisplayName = patch.harnessDisplayName;
		}
		if (patch.modelId !== undefined) {
			message.modelId = patch.modelId;
		}
		if (patch.modelLabel !== undefined) {
			message.modelLabel = patch.modelLabel;
		}
		if (patch.arenaMeta !== undefined) {
			message.arenaMeta = { ...patch.arenaMeta };
		}
		this.mutationHooks?.onMessageMutated?.(message, 'turn_state');
	}

	/**
	 * Patches host-verified file locations onto an existing tool call record inside a message
	 * and emits an `'enrichment'` mutation event when updated.
	 */
	public patchToolCallLocations(
		messageId: string,
		toolCallId: string,
		locations: readonly ToolCallLocation[]
	): boolean {
		const message = this.storedMessages.find((item) => item.id === messageId);
		if (!message?.toolCalls) {
			return false;
		}
		const target = message.toolCalls.find((call) => call.toolCallId === toolCallId);
		if (!target) {
			return false;
		}
		target.locations = locations.map((loc) => ({ ...loc }));
		this.mutationHooks?.onMessageMutated?.(message, 'enrichment');
		return true;
	}

	/**
	 * Records the exact prompt payload dispatched to the harness for a stored user message
	 * and emits an `'enrichment'` mutation event so it persists to disk.
	 */
	public setMessageSentPrompt(
		messageId: string,
		sentPrompt: string,
		harnessId?: string
	): boolean {
		const message = this.storedMessages.find((item) => item.id === messageId);
		if (!message) {
			return false;
		}
		message.sentPrompt = sentPrompt;
		if (harnessId && !message.harnessId) {
			message.harnessId = harnessId;
		}
		this.mutationHooks?.onMessageMutated?.(message, 'enrichment');
		return true;
	}

	/**
	 * Merges late-arriving token/cost usage metrics onto an existing message (even after
	 * `turn.completed`) and emits an `'enrichment'` mutation event.
	 */
	public mergeMessageUsage(messageId: string, usage: Partial<MessageUsageRecord>): boolean {
		const message = this.storedMessages.find((item) => item.id === messageId);
		if (!message) {
			return false;
		}
		const prev = message.usage ?? {
			inputTokens: 0,
			cachedInputTokens: 0,
			outputTokens: 0,
		};
		message.usage = {
			inputTokens: usage.inputTokens ?? prev.inputTokens,
			cachedInputTokens: usage.cachedInputTokens ?? prev.cachedInputTokens,
			outputTokens: usage.outputTokens ?? prev.outputTokens,
			...(usage.reasoningTokens !== undefined
				? { reasoningTokens: usage.reasoningTokens }
				: prev.reasoningTokens !== undefined
					? { reasoningTokens: prev.reasoningTokens }
					: {}),
			...(usage.costUsd !== undefined
				? { costUsd: usage.costUsd }
				: prev.costUsd !== undefined
					? { costUsd: prev.costUsd }
					: {}),
		};
		this.mutationHooks?.onMessageMutated?.(message, 'enrichment');
		return true;
	}

	/**
	 * Marks a streaming message as completed, cancelled, interrupted, or errored, records any
	 * error text and completion timing metrics, logs a single summary entry, and
	 * notifies the finalization hook.
	 */
	public finalizeMessage(
		messageId: string,
		status: Exclude<ChatMessageStatus, 'streaming'>,
		errorMessage?: string,
		timing?: FinalizeMessageTiming
	): ChatMessage {
		const message = this.storedMessages.find((item) => item.id === messageId);
		if (!message) {
			throw new Error(`Message "${messageId}" not found in MessageStore.`);
		}

		message.status = status;
		if (errorMessage !== undefined) {
			message.errorMessage = errorMessage;
		}

		const completedAt = timing?.completedAt ?? Date.now();
		message.completedAt = completedAt;
		message.durationMs =
			timing?.durationMs ?? Math.max(0, completedAt - message.timestamp);
		if (timing?.firstTokenMs !== undefined) {
			message.firstTokenMs = Math.max(0, timing.firstTokenMs);
		}
		if (timing?.thinkingDurationMs !== undefined) {
			message.thinkingDurationMs = Math.max(0, timing.thinkingDurationMs);
		}
		if (timing?.interruptedReason !== undefined) {
			message.interruptedReason = timing.interruptedReason;
		}

		logger.info(LOG_SCOPES.MESSAGE_STORE, 'Finalized assistant message', () => ({
			id: message.id,
			harnessId: message.harnessId,
			turnId: message.turnId,
			status,
			textLength: message.text.length,
			toolCallCount: message.toolCalls?.length ?? 0,
			durationMs: message.durationMs,
			firstTokenMs: message.firstTokenMs,
			thinkingDurationMs: message.thinkingDurationMs,
		}));

		const snapshot = cloneChatMessage(message);
		this.mutationHooks?.onMessageFinalized?.(snapshot);
		this.onMessageFinalized?.(snapshot);
		return message;
	}

	/** Finds a single stored message by ID, or returns `undefined` if absent. */
	public getMessageById(messageId: string): ChatMessage | undefined {
		return this.storedMessages.find((item) => item.id === messageId);
	}

	/** Replaces the active in-memory message list when hydrating a persisted thread. */
	public replaceMessages(messages: readonly ChatMessage[]): void {
		this.storedMessages.length = 0;
		for (const msg of messages) {
			this.storedMessages.push(cloneChatMessage(msg));
		}
	}

	/** Returns a shallow copy of all stored messages to prevent external mutation. */
	public getMessages(): readonly ChatMessage[] {
		return [...this.storedMessages];
	}

	/** Removes all stored messages from the current session. */
	public clearMessages(): void {
		this.storedMessages.length = 0;
	}
}

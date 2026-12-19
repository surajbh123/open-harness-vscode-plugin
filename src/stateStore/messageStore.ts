import * as crypto from 'crypto';
import type {
	ChatMessageRole,
	ContextReference,
	InlineMentionSpan,
} from './context';
import { SelectedLineChunk } from './lineStore';
import { LOG_SCOPES } from '../constants';
import { logger } from '../utils/logger/logger';

/** Value type for prompt composer options (dropdown IDs or legacy boolean toggles). */
export type PromptOptionValue = string | boolean;

/** Lifecycle status of an assistant or user chat message. */
export type ChatMessageStatus = 'streaming' | 'completed' | 'cancelled' | 'error';

/** Normalized tool call category stored on an assistant message turn. */
export type ToolCallKind = 'read' | 'edit' | 'command' | 'search' | 'mcp' | 'subagent' | 'other';

/** Execution status of a recorded tool call. */
export type ToolCallStatus = 'pending' | 'running' | 'completed' | 'failed';

/** File location associated with a tool call for quick navigation. */
export interface ToolCallLocation {
	path: string;
	line?: number;
}

/** Proposed or applied file diff attached to a tool call record. */
export interface ToolCallDiff {
	filePath: string;
	oldText?: string;
	newText?: string;
	patch?: string;
}

/** Persisted summary of a tool call executed during an assistant turn. */
export interface ToolCallRecord {
	toolCallId: string;
	kind: ToolCallKind;
	title: string;
	status: ToolCallStatus;
	input?: unknown;
	output?: unknown;
	locations?: ToolCallLocation[];
	diff?: ToolCallDiff;
}

/** Single step in an agent's structured execution plan. */
export interface PlanStepRecord {
	title: string;
	status: string;
}

/** Token and optional USD cost accounting for a message turn. */
export interface MessageUsageRecord {
	inputTokens: number;
	cachedInputTokens: number;
	outputTokens: number;
	reasoningTokens?: number;
	costUsd?: number;
}

/** Unified chat message stored for both user prompts and streamed assistant turns. */
export interface ChatMessage {
	id: string;
	role?: ChatMessageRole;
	text: string;
	timestamp: number;
	selectedOptions?: Record<string, PromptOptionValue>;
	attachedSelections?: SelectedLineChunk[];
	attachedContext?: ContextReference[];
	inlineMentions?: InlineMentionSpan[];
	references?: ContextReference[];
	harnessId?: string;
	externalSessionId?: string;
	turnId?: string;
	modelId?: string;
	status?: ChatMessageStatus;
	errorMessage?: string;
	thoughts?: string;
	toolCalls?: ToolCallRecord[];
	planSteps?: PlanStepRecord[];
	usage?: MessageUsageRecord;
	/** Epoch ms when this assistant turn reached a terminal status. */
	completedAt?: number;
	/** Total wall-clock turn duration in milliseconds from start to completion. */
	durationMs?: number;
	/** Elapsed milliseconds from turn start until the first streamed text or thought chunk. */
	firstTokenMs?: number;
}

/** Backward-compatible alias used across existing side-panel modules. */
export type UserMessage = ChatMessage;

/** Optional context payload captured alongside a newly submitted user message. */
export interface AddMessageContextOptions {
	role?: ChatMessageRole;
	attachedContext?: readonly ContextReference[];
	inlineMentions?: readonly InlineMentionSpan[];
	references?: readonly ContextReference[];
}

/** Metadata attached when creating a streaming assistant placeholder message. */
export interface AssistantPlaceholderMeta {
	harnessId: string;
	externalSessionId?: string;
	turnId: string;
	modelId?: string;
}

/** Optional timing metrics captured when finalizing a streaming assistant turn. */
export interface FinalizeMessageTiming {
	completedAt?: number;
	durationMs?: number;
	firstTokenMs?: number;
}

/** Patchable turn fields updated incrementally while an assistant turn streams. */
export type MessageTurnStatePatch = Partial<
	Pick<
		ChatMessage,
		'toolCalls' | 'planSteps' | 'usage' | 'references' | 'completedAt' | 'durationMs' | 'firstTokenMs'
	>
>;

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

	/** Optional callback invoked when a streaming assistant message finishes. */
	private onMessageFinalized?: (message: ChatMessage) => void;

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
		return message;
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
			externalSessionId: meta.externalSessionId,
			turnId: meta.turnId,
			modelId: meta.modelId,
			status: 'streaming',
		};

		this.storedMessages.push(message);
		logger.debug(LOG_SCOPES.MESSAGE_STORE, 'Created assistant placeholder', () => ({
			id: message.id,
			harnessId: meta.harnessId,
			turnId: meta.turnId,
		}));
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
	}

	/**
	 * Marks a streaming message as completed, cancelled, or errored, records any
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

		logger.info(LOG_SCOPES.MESSAGE_STORE, 'Finalized assistant message', () => ({
			id: message.id,
			harnessId: message.harnessId,
			turnId: message.turnId,
			status,
			textLength: message.text.length,
			toolCallCount: message.toolCalls?.length ?? 0,
			durationMs: message.durationMs,
			firstTokenMs: message.firstTokenMs,
		}));

		this.onMessageFinalized?.(message);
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
			this.storedMessages.push({ ...msg });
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

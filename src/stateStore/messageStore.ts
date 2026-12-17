import * as crypto from 'crypto';
import type {
	ChatMessageRole,
	ContextReference,
	InlineMentionSpan,
} from './context';
import { SelectedLineChunk } from './lineStore';
import { logger } from '../utils/logger/logger';

export type PromptOptionValue = string | boolean;

export interface UserMessage {
	id: string;
	role?: ChatMessageRole;
	text: string;
	timestamp: number;
	selectedOptions?: Record<string, PromptOptionValue>;
	attachedSelections?: SelectedLineChunk[];
	attachedContext?: ContextReference[];
	inlineMentions?: InlineMentionSpan[];
	references?: ContextReference[];
}

export interface AddMessageContextOptions {
	role?: ChatMessageRole;
	attachedContext?: readonly ContextReference[];
	inlineMentions?: readonly InlineMentionSpan[];
	references?: readonly ContextReference[];
}

/** Clones a context reference list defensively so stored messages stay immutable. */
function cloneContextList(items: readonly ContextReference[]): ContextReference[] {
	return items.map((item) =>
		item.kind === 'lines' ? { ...item, lines: [...item.lines] } : { ...item }
	);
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

export class MessageStore {
	/** Holds user messages submitted during the current session in insertion order. */
	private readonly storedMessages: UserMessage[] = [];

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
	): UserMessage {
		const trimmedText = text.trim();
		if (!trimmedText) {
			throw new Error('Cannot store an empty message.');
		}

		const normalizedMentions = normalizeInlineMentions(
			text,
			trimmedText,
			contextOptions?.inlineMentions
		);

		const message: UserMessage = {
			id: crypto.randomUUID(),
			role: contextOptions?.role ?? 'user',
			text: trimmedText,
			timestamp: Date.now(),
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
		logger.info('stateStore:messageStore', 'Stored user message', {
			message,
			messages: this.getMessages(),
		});
		return message;
	}

	/** Returns a shallow copy of all stored messages to prevent external mutation. */
	public getMessages(): readonly UserMessage[] {
		return [...this.storedMessages];
	}

	/** Removes all stored messages from the current session. */
	public clearMessages(): void {
		this.storedMessages.length = 0;
	}
}

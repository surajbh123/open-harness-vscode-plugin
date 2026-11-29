import * as crypto from 'crypto';
import { logger } from '../utils/logger/logger';

export type PromptOptionValue = string | boolean;

export interface UserMessage {
	id: string;
	text: string;
	timestamp: number;
	selectedOptions?: Record<string, PromptOptionValue>;
}

export class MessageStore {
	/** Holds user messages submitted during the current session in insertion order. */
	private readonly storedMessages: UserMessage[] = [];

	/**
	 * Trims and stores a newly submitted user message with a unique ID and timestamp,
	 * optionally capturing a snapshot of active composer options. Throws an error if the
	 * trimmed text is empty so callers cannot persist blank entries.
	 *
	 * @example
	 * const message = messageStore.addMessage('Build a navbar', { agent: true, efficiency: 'Efficiency' });
	 */
	public addMessage(
		text: string,
		selectedOptions?: Record<string, PromptOptionValue>
	): UserMessage {
		const trimmedText = text.trim();
		if (!trimmedText) {
			throw new Error('Cannot store an empty message.');
		}

		const message: UserMessage = {
			id: crypto.randomUUID(),
			text: trimmedText,
			timestamp: Date.now(),
			...(selectedOptions && Object.keys(selectedOptions).length > 0
				? { selectedOptions: { ...selectedOptions } }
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

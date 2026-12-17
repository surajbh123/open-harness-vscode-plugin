/** Parsed `/` slash command trigger at the start of the prompt textarea. */
export interface ActiveSlashTrigger {
	query: string;
	start: number;
	end: number;
}

/**
 * Detects an active `/command` trigger when the prompt starts with `/` and the
 * caret sits inside the command token before any whitespace.
 */
export function detectSlashTrigger(
	text: string,
	caretPosition: number
): ActiveSlashTrigger | null {
	if (caretPosition <= 0 || !text.startsWith('/')) {
		return null;
	}
	const prefix = text.slice(0, caretPosition);
	if (/\s/.test(prefix)) {
		return null;
	}
	const match = prefix.match(/^\/([a-zA-Z0-9:_-]*)$/);
	if (!match) {
		return null;
	}
	return {
		query: match[1],
		start: 0,
		end: caretPosition,
	};
}

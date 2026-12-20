/**
 * Browser-safe built-in local slash command registry and parser shared by the
 * `#slash-picker` autocomplete, composer submission fast-path, and extension-host
 * defensive guard.
 *
 * Kept strictly free of `vscode` and Node imports.
 */

/** Canonical identifier of a built-in Zolari local slash command. */
export type LocalSlashCommandId = 'rename';

/** Declarative specification of a built-in Zolari local slash command. */
export interface LocalSlashCommandDefinition {
	/** Canonical command name without leading slash (e.g. `'rename'`). */
	readonly name: LocalSlashCommandId;
	/** Optional command aliases without leading slash (e.g. `['title']`). */
	readonly aliases?: readonly string[];
	/** Concise description shown in `#slash-picker`. */
	readonly description: string;
	/** Optional argument usage hint shown beside the command (e.g. `'[new title]'`). */
	readonly argsHint?: string;
	/** Whether selecting the command in `#slash-picker` inserts a trailing space for arguments. */
	readonly acceptsArgs: boolean;
	/** Whether the command can execute while an assistant turn is actively streaming. */
	readonly allowDuringActiveTurn: boolean;
}

/** Parsed local slash command invocation extracted from prompt input. */
export interface ParsedLocalSlashCommand {
	readonly command: LocalSlashCommandDefinition;
	/** Raw command token typed by the user without leading `/` (e.g. `'rename'` or `'title'`). */
	readonly invokedName: string;
	/** Argument payload following the command token and separating whitespace, trimmed. */
	readonly args: string;
}

/** Registry of all built-in Zolari local slash commands. */
export const LOCAL_SLASH_COMMANDS: readonly LocalSlashCommandDefinition[] = [
	{
		name: 'rename',
		aliases: ['title'],
		description: 'Rename the current conversation',
		argsHint: '[new title]',
		acceptsArgs: true,
		allowDuringActiveTurn: true,
	},
];

const LOCAL_COMMAND_LOOKUP = new Map<string, LocalSlashCommandDefinition>();
for (const def of LOCAL_SLASH_COMMANDS) {
	LOCAL_COMMAND_LOOKUP.set(def.name.toLowerCase(), def);
	if (def.aliases) {
		for (const alias of def.aliases) {
			LOCAL_COMMAND_LOOKUP.set(alias.toLowerCase(), def);
		}
	}
}

/**
 * Returns `true` when `commandName` (with or without leading `/`) collides with a
 * built-in Zolari local slash command or alias.
 */
export function isLocalSlashCommandName(commandName: string): boolean {
	const normalized = commandName.replace(/^\/+/, '').trim().toLowerCase();
	return LOCAL_COMMAND_LOOKUP.has(normalized);
}

/**
 * Parses a raw prompt string as a built-in Zolari local slash command.
 *
 * - Matches a single leading `/` followed by a registered local command name or alias,
 *   then either end-of-string or whitespace + optional arguments.
 * - Explicitly ignores double-slash escapes (`//rename ...`) so users can forward
 *   shadowed slash commands directly to the active harness.
 */
export function parseLocalSlashCommand(rawText: string): ParsedLocalSlashCommand | null {
	const trimmedStart = rawText.trimStart();
	if (!trimmedStart.startsWith('/') || trimmedStart.startsWith('//')) {
		return null;
	}
	const match = /^\/([a-zA-Z0-9_-]+)(?:[\t ]+([\s\S]*)|[\r\n]+([\s\S]*))?$/.exec(trimmedStart);
	if (!match) {
		return null;
	}
	const invokedName = match[1];
	const def = LOCAL_COMMAND_LOOKUP.get(invokedName.toLowerCase());
	if (!def) {
		return null;
	}
	const rawArgs = match[2] ?? match[3] ?? '';
	return {
		command: def,
		invokedName,
		args: rawArgs.trim(),
	};
}

/**
 * Strips one leading `/` from a double-slash escaped local command (`//rename foo` -> `/rename foo`)
 * so the host forwards the literal slash command to the active agent harness.
 * Returns `rawText` unchanged if it is not a double-slash escape of a local command.
 */
export function stripEscapedDoubleSlash(rawText: string): string {
	const leadingWsMatch = /^(\s*)\/\/([a-zA-Z0-9_-]+)(?=$|\s)([\s\S]*)$/.exec(rawText);
	if (!leadingWsMatch) {
		return rawText;
	}
	const [, leadingWs, cmdName, rest] = leadingWsMatch;
	if (!LOCAL_COMMAND_LOOKUP.has(cmdName.toLowerCase())) {
		return rawText;
	}
	return `${leadingWs}/${cmdName}${rest}`;
}

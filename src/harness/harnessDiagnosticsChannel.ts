import * as vscode from 'vscode';
import { HARNESS_CONFIG, LOG_SCOPES } from '../constants';
import { logger } from '../utils/logger/logger';

/** Regex patterns used to scrub tokens, API keys, and credentials from diagnostic logs. */
const SECRET_PATTERNS: ReadonlyArray<{ pattern: RegExp; replacement: string }> = [
	{
		pattern: /(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi,
		replacement: '$1[REDACTED]',
	},
	{
		pattern: /\b(sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|gh[pou]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{12,}|AKIA[0-9A-Z]{16})\b/g,
		replacement: '[REDACTED_KEY]',
	},
	{
		pattern: /("(?:api_?key|access_?token|refresh_?token|auth_?token|authorization|password|secret|csrf_?token)"\s*:\s*")([^"]+)(")/gi,
		replacement: '$1[REDACTED]$3',
	},
	{
		pattern: /(\b(?:API_KEY|ACCESS_TOKEN|REFRESH_TOKEN|AUTH_TOKEN|OPENAI_API_KEY|ANTHROPIC_API_KEY|GEMINI_API_KEY|GITHUB_TOKEN|ANTIGRAVITY_CSRF_TOKEN)=)([^\s'"]+)/gi,
		replacement: '$1[REDACTED]',
	},
];

/** Regex pattern matching large inline base64 image data URIs so dev logs stay compact. */
const BASE64_DATA_URI_PATTERN = /(data:[^;,\s"]+;base64,)([A-Za-z0-9+/=]{128,})/g;

/** Redacts known bearer tokens, API keys, and credential assignments from a log string. */
export function redactSecrets(input: string): string {
	let output = input;
	for (const { pattern, replacement } of SECRET_PATTERNS) {
		output = output.replace(pattern, replacement);
	}
	return output;
}

/**
 * Redacts secrets and collapses large base64 data URIs inside an arbitrary JSON-serializable
 * payload for safe dev-only logging. Falls back to a redacted string when serialization fails.
 */
export function redactPayload(payload: unknown): unknown {
	if (payload === undefined || payload === null) {
		return payload;
	}
	if (typeof payload === 'string') {
		return redactSecrets(payload).replace(
			BASE64_DATA_URI_PATTERN,
			(_match, prefix: string, data: string) => `${prefix}[BASE64:${data.length} chars]`
		);
	}
	try {
		const sanitizedJson = redactSecrets(JSON.stringify(payload)).replace(
			BASE64_DATA_URI_PATTERN,
			(_match, prefix: string, data: string) => `${prefix}[BASE64:${data.length} chars]`
		);
		return JSON.parse(sanitizedJson) as unknown;
	} catch {
		return redactSecrets(String(payload));
	}
}

/** Formats an optional structured payload into a compact, secret-redacted string. */
function formatDetails(details?: unknown): string {
	if (details === undefined) {
		return '';
	}
	if (details instanceof Error) {
		return redactSecrets(details.stack ?? details.message);
	}
	try {
		return redactSecrets(JSON.stringify(details));
	} catch {
		return redactSecrets(String(details));
	}
}

/**
 * Always-on VS Code `LogOutputChannel` (`"Zolari: Agent Harness"`) that captures
 * harness discovery, lifecycle transitions, spawn failures, and child-process
 * `stderr` even in packaged production builds where the dev logger is stripped.
 */
export class HarnessDiagnosticsChannel implements vscode.Disposable {
	private readonly channel: vscode.LogOutputChannel;

	/** Creates the `"Zolari: Agent Harness"` log output channel. */
	public constructor(channelName: string = HARNESS_CONFIG.DIAGNOSTICS_CHANNEL_NAME) {
		this.channel = vscode.window.createOutputChannel(channelName, { log: true });
	}

	/** Logs a verbose trace line (also mirrored to dev `logger.debug` in `__DEV__` builds). */
	public trace(scope: string, message: string, details?: unknown): void {
		const line = this.buildLine(scope, message, details);
		this.channel.trace(line);
		logger.debug(LOG_SCOPES.HARNESS, `[${scope}] ${redactSecrets(message)}`);
	}

	/** Logs a debug message to the diagnostics channel and dev logger. */
	public debug(scope: string, message: string, details?: unknown): void {
		const line = this.buildLine(scope, message, details);
		this.channel.debug(line);
		logger.debug(LOG_SCOPES.HARNESS, `[${scope}] ${redactSecrets(message)}`);
	}

	/** Logs an informational message to the diagnostics channel and dev logger. */
	public info(scope: string, message: string, details?: unknown): void {
		const line = this.buildLine(scope, message, details);
		this.channel.info(line);
		logger.info(LOG_SCOPES.HARNESS, `[${scope}] ${redactSecrets(message)}`);
	}

	/** Logs a warning message to the diagnostics channel and dev logger. */
	public warn(scope: string, message: string, details?: unknown): void {
		const line = this.buildLine(scope, message, details);
		this.channel.warn(line);
		logger.warn(LOG_SCOPES.HARNESS, `[${scope}] ${redactSecrets(message)}`);
	}

	/** Logs an error message to the diagnostics channel and dev logger. */
	public error(scope: string, message: string, details?: unknown): void {
		const line = this.buildLine(scope, message, details);
		this.channel.error(line);
		logger.error(LOG_SCOPES.HARNESS, `[${scope}] ${redactSecrets(message)}`);
	}

	/** Logs redacted child-process `stderr` output under the originating harness ID. */
	public logStderr(harnessId: string, text: string): void {
		const trimmed = text.trim();
		if (!trimmed) {
			return;
		}
		this.channel.warn(`[${harnessId}:stderr] ${redactSecrets(trimmed)}`);
	}

	/** Reveals the `"Zolari: Agent Harness"` output channel in VS Code. */
	public show(preserveFocus = true): void {
		this.channel.show(preserveFocus);
	}

	/** Disposes the underlying VS Code output channel. */
	public dispose(): void {
		this.channel.dispose();
	}

	/** Builds a single secret-redacted log line with scope and optional serialized details. */
	private buildLine(scope: string, message: string, details?: unknown): string {
		const safeMessage = redactSecrets(message);
		const safeDetails = formatDetails(details);
		return safeDetails ? `[${scope}] ${safeMessage} ${safeDetails}` : `[${scope}] ${safeMessage}`;
	}
}

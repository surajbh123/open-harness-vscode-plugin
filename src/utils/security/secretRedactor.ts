/**
 * Centralized secret redaction utility for logs, diagnostics, persisted transcripts,
 * and cross-harness handoff payloads.
 */

/** Regex patterns used to scrub tokens, API keys, private keys, JWTs, and credentials. */
const SECRET_PATTERNS: ReadonlyArray<{ pattern: RegExp; replacement: string }> = [
	{
		// PEM private key blocks (RSA, EC, OPENSSH, PGP, generic PRIVATE KEY)
		pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
		replacement: '[REDACTED_PRIVATE_KEY]',
	},
	{
		// HTTP Authorization Bearer tokens
		pattern: /(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi,
		replacement: '$1[REDACTED]',
	},
	{
		// URL basic-auth credentials: https://user:pass@host
		pattern: /(https?:\/\/)([^:\s/@]+):([^@\s/]+)@/gi,
		replacement: '$1[REDACTED]:[REDACTED]@',
	},
	{
		// JSON Web Tokens (three base64url segments starting with eyJ)
		pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
		replacement: '[REDACTED_JWT]',
	},
	{
		// Known vendor API keys and access tokens (OpenAI/Anthropic, Google, GitHub, Slack, AWS, Stripe, npm, PyPI, SendGrid)
		pattern:
			/\b(?:sk-[A-Za-z0-9_-]{12,}|(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,}|gh[pou]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{12,}|AKIA[0-9A-Z]{16}|npm_[A-Za-z0-9]{20,}|pypi-[A-Za-z0-9_-]{20,}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{20,})\b/g,
		replacement: '[REDACTED_KEY]',
	},
	{
		// JSON credential fields
		pattern:
			/("(?:api_?key|access_?token|refresh_?token|auth_?token|authorization|password|secret|csrf_?token|private_?key|client_?secret)"\s*:\s*")([^"]+)(")/gi,
		replacement: '$1[REDACTED]$3',
	},
	{
		// .env / shell KEY=value assignments for secrets, passwords, tokens, and keys
		pattern:
			/(\b[A-Z0-9_]*(?:SECRET|PASSWORD|PASSWD|TOKEN|API_KEY|ACCESS_KEY|PRIVATE_KEY|AUTH_KEY)\s*=\s*)(['"]?)([^\s'"\r\n]+)\2/gi,
		replacement: '$1$2[REDACTED]$2',
	},
];

/** Regex pattern matching large inline base64 data URIs so logs stay compact. */
const BASE64_DATA_URI_PATTERN = /(data:[^;,\s"]+;base64,)([A-Za-z0-9+/=]{128,})/g;

/** Redacts known bearer tokens, API keys, private keys, JWTs, URL credentials, and `.env` secrets from a string. */
export function redactSecrets(input: string): string {
	let output = input;
	for (const { pattern, replacement } of SECRET_PATTERNS) {
		output = output.replace(pattern, replacement);
	}
	return output;
}

/**
 * Redacts secrets and collapses large base64 data URIs inside an arbitrary JSON-serializable
 * payload for safe structured logging. Falls back to a redacted string when serialization fails.
 */
export function redactPayload(payload: unknown): unknown {
	if (payload === undefined || payload === null) {
		return payload;
	}
	if (payload instanceof Error) {
		return redactSecrets(payload.stack ?? payload.message);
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

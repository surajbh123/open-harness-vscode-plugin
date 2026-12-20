import * as crypto from 'crypto';
import { WORKSPACE_STORAGE } from '../constants';
import { redactSecrets } from '../utils/security/secretRedactor';
import type {
	ChatMessageRole,
	ContextReference,
	ImageContextMimeType,
	ImageContextReference,
	InlineMentionSpan,
} from './context/contextTypes';
import type { SelectedLineChunk } from './lineStore';
import type {
	ArenaMessageMeta,
	ChatMessage,
	ChatMessageStatus,
	ChatSystemEvent,
	MessageUsageRecord,
	PlanStepRecord,
	PromptOptionValue,
	ToolCallDiff,
	ToolCallKind,
	ToolCallLocation,
	ToolCallRecord,
	ToolCallStatus,
} from './messageTypes';
import { isValidConversationId } from './storage/pathSecurity';
import type {
	ConversationThreadMetadataV2,
	ConversationTitleSource,
	PersistedConversationIndexV2,
	PersistedConversationTranscriptV2,
	PersistedHarnessSession,
} from './storage/storageTypes';

/** Result of parsing and migrating a conversation index payload. */
export type ParsedConversationIndex =
	| {
			ok: true;
			index: PersistedConversationIndexV2;
			migrated: boolean;
			readOnlyNewerSchema?: boolean;
			legacyInlineMessagesByThreadId?: Map<string, ChatMessage[]>;
	  }
	| {
			ok: false;
			reason: string;
	  };

/** Result of parsing and migrating a per-thread conversation transcript payload. */
export type ParsedConversationTranscript =
	| {
			ok: true;
			transcript: PersistedConversationTranscriptV2;
			migrated: boolean;
			readOnlyNewerSchema?: boolean;
	  }
	| {
			ok: false;
			reason: string;
	  };

/** Result of normalizing crash-recovered streaming messages on load. */
export interface CrashRecoveryResult {
	messages: ChatMessage[];
	recoveredCount: number;
}

const DEFAULT_THREAD_TITLE = 'New chat';
const MAX_LEGACY_DATA_URL_BYTES = 256 * 1024;
const ANSI_ESCAPE_PATTERN = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;

const VALID_ROLES = new Set<ChatMessageRole>(['user', 'assistant', 'system']);
const VALID_STATUSES = new Set<ChatMessageStatus>([
	'streaming',
	'completed',
	'cancelled',
	'interrupted',
	'error',
]);
const VALID_TOOL_KINDS = new Set<ToolCallKind>([
	'read',
	'edit',
	'command',
	'search',
	'mcp',
	'subagent',
	'other',
]);
const VALID_TOOL_STATUSES = new Set<ToolCallStatus>(['pending', 'running', 'completed', 'failed']);
const VALID_IMAGE_MIMES = new Set<ImageContextMimeType>([
	'image/png',
	'image/jpeg',
	'image/webp',
	'image/gif',
]);
const VALID_SYSTEM_EVENT_KINDS = new Set<ChatSystemEvent['kind']>([
	'harness_switch',
	'model_switch',
	'history_compacted',
]);

/** Type guard checking whether a value is a non-null plain record. */
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Returns true when `value` is a finite number. */
function isFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

/** Normalizes CRLF/CR line endings to LF for deterministic hashing. */
function normalizeLf(value: string): string {
	return value.replace(/\r\n?/g, '\n');
}

/** Returns true for substantive (`'user' | 'assistant'`) messages, excluding `'system'` dividers. */
export function isSubstantiveMessage(message: Pick<ChatMessage, 'role'>): boolean {
	return (message.role ?? 'user') !== 'system';
}

/** Strips ANSI terminal escape codes from a string. */
export function stripAnsi(input: string): string {
	return input.replace(ANSI_ESCAPE_PATTERN, '');
}

/** Truncates a UTF-8 string cleanly to at most `maxBytes` bytes, appending `suffix` when trimmed. */
export function truncateUtf8(
	input: string,
	maxBytes: number,
	suffix = '\n…[truncated]'
): string {
	if (maxBytes <= 0) {
		return '';
	}
	if (Buffer.byteLength(input, 'utf8') <= maxBytes) {
		return input;
	}
	const suffixBytes = Buffer.byteLength(suffix, 'utf8');
	const targetBytes = Math.max(0, maxBytes - suffixBytes);
	const buf = Buffer.from(input, 'utf8').subarray(0, targetBytes);
	let decoded = buf.toString('utf8');
	// Avoid trailing Unicode replacement char from split multi-byte UTF-8 sequence.
	while (decoded.endsWith('\uFFFD') && decoded.length > 0) {
		decoded = decoded.slice(0, -1);
	}
	return `${decoded}${suffix}`;
}

/**
 * Formats an arbitrary tool input/output payload into an ANSI-stripped, secret-redacted,
 * UTF-8 byte-bounded preview string suitable for persistence and hydration.
 */
export function formatToolPayloadPreview(
	payload: unknown,
	maxBytes: number = WORKSPACE_STORAGE.LIMITS.MAX_TOOL_PREVIEW_PERSIST_BYTES
): string | undefined {
	if (payload === undefined || payload === null) {
		return undefined;
	}
	let raw: string;
	if (typeof payload === 'string') {
		raw = payload;
	} else {
		try {
			raw = JSON.stringify(payload, null, 2);
		} catch {
			raw = String(payload);
		}
	}
	const cleaned = redactSecrets(stripAnsi(raw)).trim();
	if (!cleaned) {
		return undefined;
	}
	return truncateUtf8(cleaned, maxBytes);
}

/** Hydrates a single `ContextReference` defensively, dropping malformed entries. */
function hydrateContextReference(raw: unknown): ContextReference | undefined {
	if (!isRecord(raw)) {
		return undefined;
	}
	const kind = raw.kind;
	if (
		typeof raw.id !== 'string' ||
		!raw.id ||
		typeof raw.path !== 'string' ||
		typeof raw.relativePath !== 'string' ||
		typeof raw.displayName !== 'string'
	) {
		return undefined;
	}

	if (kind === 'folder') {
		return {
			id: raw.id,
			kind: 'folder',
			path: raw.path,
			relativePath: raw.relativePath,
			displayName: raw.displayName,
			fileCount: isFiniteNumber(raw.fileCount) ? raw.fileCount : 0,
		};
	}

	if (kind === 'file') {
		return {
			id: raw.id,
			kind: 'file',
			path: raw.path,
			relativePath: raw.relativePath,
			displayName: raw.displayName,
			lineCount: isFiniteNumber(raw.lineCount) ? raw.lineCount : -1,
			...(typeof raw.languageId === 'string' ? { languageId: raw.languageId } : {}),
			...(raw.source === 'workspace' || raw.source === 'pasted' ? { source: raw.source } : {}),
			...(typeof raw.attachmentRelPath === 'string'
				? { attachmentRelPath: raw.attachmentRelPath }
				: {}),
			...(isFiniteNumber(raw.byteLength) ? { byteLength: raw.byteLength } : {}),
			...(typeof raw.sha256 === 'string' && raw.sha256 ? { sha256: raw.sha256 } : {}),
		};
	}

	if (kind === 'lines') {
		const lines = Array.isArray(raw.lines)
			? raw.lines.filter((line): line is string => typeof line === 'string')
			: [];
		const startLine = isFiniteNumber(raw.startLine) ? raw.startLine : 1;
		const endLine = isFiniteNumber(raw.endLine) ? raw.endLine : startLine;
		return {
			id: raw.id,
			kind: 'lines',
			path: raw.path,
			relativePath: raw.relativePath,
			displayName: raw.displayName,
			startLine,
			endLine,
			lineCount: isFiniteNumber(raw.lineCount) ? raw.lineCount : lines.length,
			lines,
			snippetPreview: typeof raw.snippetPreview === 'string' ? raw.snippetPreview : '',
			...(typeof raw.languageId === 'string' ? { languageId: raw.languageId } : {}),
			...(typeof raw.note === 'string' ? { note: raw.note } : {}),
		};
	}

	if (kind === 'image') {
		const mimeType =
			typeof raw.mimeType === 'string' &&
			VALID_IMAGE_MIMES.has(raw.mimeType as ImageContextMimeType)
				? (raw.mimeType as ImageContextMimeType)
				: undefined;
		if (!mimeType || typeof raw.sha256 !== 'string' || !raw.sha256) {
			return undefined;
		}
		const legacyDataUrl =
			typeof raw.dataUrlPreview === 'string' &&
			raw.dataUrlPreview.length <= MAX_LEGACY_DATA_URL_BYTES
				? raw.dataUrlPreview
				: undefined;
		const ref: ImageContextReference = {
			id: raw.id,
			kind: 'image',
			path: raw.path,
			relativePath: raw.relativePath,
			displayName: raw.displayName,
			mimeType,
			byteLength: isFiniteNumber(raw.byteLength) ? raw.byteLength : 0,
			sha256: raw.sha256,
			...(isFiniteNumber(raw.width) ? { width: raw.width } : {}),
			...(isFiniteNumber(raw.height) ? { height: raw.height } : {}),
			...(typeof raw.attachmentRelPath === 'string'
				? { attachmentRelPath: raw.attachmentRelPath }
				: {}),
			...(typeof raw.missing === 'boolean' ? { missing: raw.missing } : {}),
			...(legacyDataUrl ? { dataUrlPreview: legacyDataUrl } : {}),
		};
		return ref;
	}

	return undefined;
}

/** Hydrates an array of `ContextReference` entries, dropping invalid elements. */
function hydrateContextList(raw: unknown): ContextReference[] | undefined {
	if (!Array.isArray(raw)) {
		return undefined;
	}
	const result: ContextReference[] = [];
	for (const entry of raw) {
		const hydrated = hydrateContextReference(entry);
		if (hydrated) {
			result.push(hydrated);
		}
	}
	return result.length > 0 ? result : undefined;
}

/** Hydrates legacy `SelectedLineChunk[]` entries defensively. */
function hydrateSelectedLineChunks(raw: unknown): SelectedLineChunk[] | undefined {
	if (!Array.isArray(raw)) {
		return undefined;
	}
	const result: SelectedLineChunk[] = [];
	for (const entry of raw) {
		if (
			!isRecord(entry) ||
			typeof entry.id !== 'string' ||
			typeof entry.fileName !== 'string' ||
			!isFiniteNumber(entry.startLine) ||
			!isFiniteNumber(entry.endLine)
		) {
			continue;
		}
		const lines = Array.isArray(entry.lines)
			? entry.lines.filter((line): line is string => typeof line === 'string')
			: [];
		result.push({
			id: entry.id,
			fileName: entry.fileName,
			startLine: entry.startLine,
			endLine: entry.endLine,
			lines,
			...(typeof entry.languageId === 'string' ? { languageId: entry.languageId } : {}),
			...(typeof entry.note === 'string' ? { note: entry.note } : {}),
		});
	}
	return result.length > 0 ? result : undefined;
}

/** Hydrates `InlineMentionSpan[]` entries defensively. */
function hydrateInlineMentions(raw: unknown): InlineMentionSpan[] | undefined {
	if (!Array.isArray(raw)) {
		return undefined;
	}
	const result: InlineMentionSpan[] = [];
	for (const entry of raw) {
		if (
			isRecord(entry) &&
			isFiniteNumber(entry.start) &&
			isFiniteNumber(entry.end) &&
			typeof entry.contextId === 'string' &&
			entry.contextId.length > 0
		) {
			result.push({
				start: entry.start,
				end: entry.end,
				contextId: entry.contextId,
			});
		}
	}
	return result.length > 0 ? result : undefined;
}

/** Hydrates `ToolCallLocation[]` entries defensively. */
function hydrateToolLocations(raw: unknown): ToolCallLocation[] | undefined {
	if (!Array.isArray(raw)) {
		return undefined;
	}
	const result: ToolCallLocation[] = [];
	for (const entry of raw) {
		if (isRecord(entry) && typeof entry.path === 'string' && entry.path.length > 0) {
			result.push({
				path: entry.path,
				...(isFiniteNumber(entry.line) ? { line: entry.line } : {}),
				...(typeof entry.displayPath === 'string' ? { displayPath: entry.displayPath } : {}),
				...(typeof entry.verified === 'boolean' ? { verified: entry.verified } : {}),
			});
		}
	}
	return result.length > 0 ? result : undefined;
}

/** Hydrates a `ToolCallDiff` defensively. */
function hydrateToolDiff(raw: unknown): ToolCallDiff | undefined {
	if (!isRecord(raw) || typeof raw.filePath !== 'string' || !raw.filePath) {
		return undefined;
	}
	return {
		filePath: raw.filePath,
		...(typeof raw.oldText === 'string' ? { oldText: raw.oldText } : {}),
		...(typeof raw.newText === 'string' ? { newText: raw.newText } : {}),
		...(typeof raw.patch === 'string' ? { patch: raw.patch } : {}),
	};
}

/** Hydrates `ToolCallRecord[]`, migrating legacy raw `input`/`output` into bounded previews if absent. */
function hydrateToolCalls(raw: unknown): ToolCallRecord[] | undefined {
	if (!Array.isArray(raw)) {
		return undefined;
	}
	const result: ToolCallRecord[] = [];
	for (const entry of raw) {
		if (!isRecord(entry) || typeof entry.toolCallId !== 'string' || !entry.toolCallId) {
			continue;
		}
		const kind =
			typeof entry.kind === 'string' && VALID_TOOL_KINDS.has(entry.kind as ToolCallKind)
				? (entry.kind as ToolCallKind)
				: 'other';
		const status =
			typeof entry.status === 'string' && VALID_TOOL_STATUSES.has(entry.status as ToolCallStatus)
				? (entry.status as ToolCallStatus)
				: 'completed';
		const title = typeof entry.title === 'string' && entry.title ? entry.title : 'Tool call';
		const inputPreview =
			typeof entry.inputPreview === 'string'
				? truncateUtf8(stripAnsi(entry.inputPreview), WORKSPACE_STORAGE.LIMITS.MAX_TOOL_PREVIEW_PERSIST_BYTES)
				: formatToolPayloadPreview(entry.input);
		const outputPreview =
			typeof entry.outputPreview === 'string'
				? truncateUtf8(stripAnsi(entry.outputPreview), WORKSPACE_STORAGE.LIMITS.MAX_TOOL_PREVIEW_PERSIST_BYTES)
				: formatToolPayloadPreview(entry.output);
		const locations = hydrateToolLocations(entry.locations);
		const diff = hydrateToolDiff(entry.diff);
		result.push({
			toolCallId: entry.toolCallId,
			kind,
			title,
			status,
			...(inputPreview !== undefined ? { inputPreview } : {}),
			...(outputPreview !== undefined ? { outputPreview } : {}),
			...(locations ? { locations } : {}),
			...(diff ? { diff } : {}),
		});
	}
	return result.length > 0 ? result : undefined;
}

/** Hydrates `PlanStepRecord[]` defensively. */
function hydratePlanSteps(raw: unknown): PlanStepRecord[] | undefined {
	if (!Array.isArray(raw)) {
		return undefined;
	}
	const result: PlanStepRecord[] = [];
	for (const entry of raw) {
		if (isRecord(entry) && typeof entry.title === 'string') {
			result.push({
				title: entry.title,
				status: typeof entry.status === 'string' ? entry.status : 'pending',
			});
		}
	}
	return result.length > 0 ? result : undefined;
}

/** Hydrates `MessageUsageRecord` defensively. */
function hydrateUsage(raw: unknown): MessageUsageRecord | undefined {
	if (!isRecord(raw)) {
		return undefined;
	}
	return {
		inputTokens: isFiniteNumber(raw.inputTokens) ? raw.inputTokens : 0,
		cachedInputTokens: isFiniteNumber(raw.cachedInputTokens) ? raw.cachedInputTokens : 0,
		outputTokens: isFiniteNumber(raw.outputTokens) ? raw.outputTokens : 0,
		...(isFiniteNumber(raw.reasoningTokens) ? { reasoningTokens: raw.reasoningTokens } : {}),
		...(isFiniteNumber(raw.costUsd) ? { costUsd: raw.costUsd } : {}),
	};
}

/** Hydrates `ChatSystemEvent` defensively so `'system'` dividers round-trip faithfully. */
function hydrateSystemEvent(raw: unknown): ChatSystemEvent | undefined {
	if (
		!isRecord(raw) ||
		typeof raw.kind !== 'string' ||
		!VALID_SYSTEM_EVENT_KINDS.has(raw.kind as ChatSystemEvent['kind'])
	) {
		return undefined;
	}
	const tier =
		raw.compactionTier === 0 ||
		raw.compactionTier === 1 ||
		raw.compactionTier === 2 ||
		raw.compactionTier === 3
			? raw.compactionTier
			: undefined;
	return {
		kind: raw.kind as ChatSystemEvent['kind'],
		...(typeof raw.fromHarnessId === 'string' ? { fromHarnessId: raw.fromHarnessId } : {}),
		...(typeof raw.fromHarnessLabel === 'string'
			? { fromHarnessLabel: raw.fromHarnessLabel }
			: {}),
		...(typeof raw.fromModelId === 'string' ? { fromModelId: raw.fromModelId } : {}),
		...(typeof raw.fromModelLabel === 'string' ? { fromModelLabel: raw.fromModelLabel } : {}),
		...(typeof raw.toHarnessId === 'string' ? { toHarnessId: raw.toHarnessId } : {}),
		...(typeof raw.toHarnessLabel === 'string' ? { toHarnessLabel: raw.toHarnessLabel } : {}),
		...(typeof raw.toModelId === 'string' ? { toModelId: raw.toModelId } : {}),
		...(typeof raw.toModelLabel === 'string' ? { toModelLabel: raw.toModelLabel } : {}),
		...(isFiniteNumber(raw.syncedTurnCount) ? { syncedTurnCount: raw.syncedTurnCount } : {}),
		...(tier !== undefined ? { compactionTier: tier } : {}),
	};
}

/** Hydrates `ArenaMessageMeta` defensively. */
function hydrateArenaMeta(raw: unknown): ArenaMessageMeta | undefined {
	if (
		!isRecord(raw) ||
		typeof raw.arenaId !== 'string' ||
		(raw.side !== 'left' && raw.side !== 'right') ||
		typeof raw.displayName !== 'string'
	) {
		return undefined;
	}
	return {
		arenaId: raw.arenaId,
		side: raw.side,
		displayName: raw.displayName,
		durationMs: isFiniteNumber(raw.durationMs) ? Math.max(0, raw.durationMs) : 0,
	};
}

/**
 * Defensively hydrates an untrusted JSON object into a valid {@link ChatMessage},
 * preserving `role: 'system'`, `systemEvent`, and `status: 'interrupted'`.
 */
export function hydrateChatMessage(raw: unknown): ChatMessage | undefined {
	if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id.trim()) {
		return undefined;
	}
	const role: ChatMessageRole =
		typeof raw.role === 'string' && VALID_ROLES.has(raw.role as ChatMessageRole)
			? (raw.role as ChatMessageRole)
			: 'user';
	const status: ChatMessageStatus =
		typeof raw.status === 'string' && VALID_STATUSES.has(raw.status as ChatMessageStatus)
			? (raw.status as ChatMessageStatus)
			: 'completed';
	const text = typeof raw.text === 'string' ? raw.text : '';
	const timestamp = isFiniteNumber(raw.timestamp) ? raw.timestamp : Date.now();

	let selectedOptions: Record<string, PromptOptionValue> | undefined;
	if (isRecord(raw.selectedOptions)) {
		const entries: Record<string, PromptOptionValue> = {};
		for (const [key, val] of Object.entries(raw.selectedOptions)) {
			if (typeof val === 'string' || typeof val === 'boolean') {
				entries[key] = val;
			}
		}
		if (Object.keys(entries).length > 0) {
			selectedOptions = entries;
		}
	}

	const attachedSelections = hydrateSelectedLineChunks(raw.attachedSelections);
	const attachedContext = hydrateContextList(raw.attachedContext);
	const inlineMentions = hydrateInlineMentions(raw.inlineMentions);
	const references = hydrateContextList(raw.references);
	const systemEvent = hydrateSystemEvent(raw.systemEvent);
	const arenaMeta = hydrateArenaMeta(raw.arenaMeta);
	const toolCalls = hydrateToolCalls(raw.toolCalls);
	const planSteps = hydratePlanSteps(raw.planSteps);
	const usage = hydrateUsage(raw.usage);

	return {
		id: raw.id,
		role,
		text,
		timestamp,
		status,
		...(selectedOptions ? { selectedOptions } : {}),
		...(attachedSelections ? { attachedSelections } : {}),
		...(attachedContext ? { attachedContext } : {}),
		...(inlineMentions ? { inlineMentions } : {}),
		...(references ? { references } : {}),
		...(typeof raw.sentPrompt === 'string' ? { sentPrompt: raw.sentPrompt } : {}),
		...(typeof raw.harnessId === 'string' ? { harnessId: raw.harnessId } : {}),
		...(typeof raw.harnessDisplayName === 'string'
			? { harnessDisplayName: raw.harnessDisplayName }
			: {}),
		...(typeof raw.externalSessionId === 'string'
			? { externalSessionId: raw.externalSessionId }
			: {}),
		...(typeof raw.turnId === 'string' ? { turnId: raw.turnId } : {}),
		...(typeof raw.modelId === 'string' ? { modelId: raw.modelId } : {}),
		...(typeof raw.modelLabel === 'string' ? { modelLabel: raw.modelLabel } : {}),
		...(typeof raw.errorMessage === 'string' ? { errorMessage: raw.errorMessage } : {}),
		...(typeof raw.interruptedReason === 'string'
			? { interruptedReason: raw.interruptedReason }
			: {}),
		...(systemEvent ? { systemEvent } : {}),
		...(arenaMeta ? { arenaMeta } : {}),
		...(typeof raw.thoughts === 'string' ? { thoughts: raw.thoughts } : {}),
		...(isFiniteNumber(raw.thinkingDurationMs)
			? { thinkingDurationMs: Math.max(0, raw.thinkingDurationMs) }
			: {}),
		...(toolCalls ? { toolCalls } : {}),
		...(planSteps ? { planSteps } : {}),
		...(usage ? { usage } : {}),
		...(isFiniteNumber(raw.completedAt) ? { completedAt: raw.completedAt } : {}),
		...(isFiniteNumber(raw.durationMs) ? { durationMs: Math.max(0, raw.durationMs) } : {}),
		...(isFiniteNumber(raw.firstTokenMs) ? { firstTokenMs: Math.max(0, raw.firstTokenMs) } : {}),
	};
}

/**
 * Transitions any crash-orphaned `status: 'streaming'` messages loaded from disk to
 * `status: 'interrupted'` (`interruptedReason: 'extension_host_restarted'`) and marks
 * in-progress tool calls as `'failed'`.
 */
export function normalizeRecoveredMessages(
	messages: readonly ChatMessage[],
	fallbackTimestamp: number = Date.now()
): CrashRecoveryResult {
	let recoveredCount = 0;
	const normalized = messages.map((msg) => {
		if (msg.status !== 'streaming') {
			return msg;
		}
		recoveredCount += 1;
		const completedAt = msg.completedAt ?? fallbackTimestamp;
		const toolCalls = msg.toolCalls?.map((call) =>
			call.status === 'pending' || call.status === 'running'
				? { ...call, status: 'failed' as const }
				: { ...call }
		);
		return {
			...msg,
			status: 'interrupted' as const,
			interruptedReason: msg.interruptedReason ?? 'extension_host_restarted',
			completedAt,
			durationMs: Math.max(0, completedAt - msg.timestamp),
			errorMessage:
				msg.errorMessage ?? 'Response interrupted because VS Code closed before completion.',
			...(toolCalls ? { toolCalls } : {}),
		};
	});
	return { messages: normalized, recoveredCount };
}

/** Sanitizes a `ContextReference` before disk write (redacting line snippets and stripping ephemeral image URIs). */
function sanitizeContextReferenceForDisk(ref: ContextReference): ContextReference {
	if (ref.kind === 'image') {
		const copy: ImageContextReference = {
			id: ref.id,
			kind: 'image',
			path: ref.path,
			relativePath: ref.relativePath,
			displayName: ref.displayName,
			mimeType: ref.mimeType,
			byteLength: ref.byteLength,
			sha256: ref.sha256,
			...(ref.width !== undefined ? { width: ref.width } : {}),
			...(ref.height !== undefined ? { height: ref.height } : {}),
			...(ref.attachmentRelPath ? { attachmentRelPath: ref.attachmentRelPath } : {}),
			...(ref.missing !== undefined ? { missing: ref.missing } : {}),
		};
		return copy;
	}
	if (ref.kind === 'lines') {
		return {
			...ref,
			lines: ref.lines.map((line) => redactSecrets(line)),
			snippetPreview: redactSecrets(ref.snippetPreview),
			...(ref.note !== undefined ? { note: redactSecrets(ref.note) } : {}),
		};
	}
	return { ...ref };
}

/** Sanitizes a `ToolCallDiff` before disk write (redacting secrets and enforcing 512 KiB cap). */
function sanitizeToolDiffForDisk(diff: ToolCallDiff): ToolCallDiff {
	const maxBytes = WORKSPACE_STORAGE.LIMITS.MAX_DIFF_PERSIST_BYTES;
	return {
		filePath: diff.filePath,
		...(diff.oldText !== undefined
			? { oldText: truncateUtf8(redactSecrets(diff.oldText), maxBytes) }
			: {}),
		...(diff.newText !== undefined
			? { newText: truncateUtf8(redactSecrets(diff.newText), maxBytes) }
			: {}),
		...(diff.patch !== undefined
			? { patch: truncateUtf8(redactSecrets(diff.patch), maxBytes) }
			: {}),
	};
}

/** Sanitizes a `ToolCallRecord` before disk write (omitting raw input/output, capping previews at 16 KiB). */
function sanitizeToolCallForDisk(call: ToolCallRecord): ToolCallRecord {
	const maxPreview = WORKSPACE_STORAGE.LIMITS.MAX_TOOL_PREVIEW_PERSIST_BYTES;
	const inputPreview =
		call.inputPreview !== undefined
			? truncateUtf8(redactSecrets(stripAnsi(call.inputPreview)), maxPreview)
			: formatToolPayloadPreview(call.input, maxPreview);
	const outputPreview =
		call.outputPreview !== undefined
			? truncateUtf8(redactSecrets(stripAnsi(call.outputPreview)), maxPreview)
			: formatToolPayloadPreview(call.output, maxPreview);
	return {
		toolCallId: call.toolCallId,
		kind: call.kind,
		title: redactSecrets(call.title),
		status: call.status,
		...(inputPreview !== undefined ? { inputPreview } : {}),
		...(outputPreview !== undefined ? { outputPreview } : {}),
		...(call.locations ? { locations: call.locations.map((loc) => ({ ...loc })) } : {}),
		...(call.diff ? { diff: sanitizeToolDiffForDisk(call.diff) } : {}),
	};
}

/**
 * Deep-clones and sanitizes a {@link ChatMessage} for durable disk persistence:
 * - Redacts secrets in prose, thoughts, errors, diffs, tool previews, and line selections.
 * - Strips ephemeral `dataUrlPreview` and `webviewUri` from `ImageContextReference`.
 * - Omits raw unbounded `ToolCallRecord.input`/`output`, capping previews at 16 KiB and diffs at 512 KiB.
 */
export function sanitizeMessageForDisk(message: ChatMessage): ChatMessage {
	return {
		...message,
		text: redactSecrets(message.text),
		...(message.sentPrompt !== undefined
			? {
					sentPrompt: truncateUtf8(
						redactSecrets(message.sentPrompt),
						WORKSPACE_STORAGE.LIMITS.MAX_DIFF_PERSIST_BYTES
					),
				}
			: {}),
		...(message.thoughts !== undefined ? { thoughts: redactSecrets(message.thoughts) } : {}),
		...(message.errorMessage !== undefined
			? { errorMessage: redactSecrets(message.errorMessage) }
			: {}),
		...(message.selectedOptions ? { selectedOptions: { ...message.selectedOptions } } : {}),
		...(message.attachedSelections
			? {
					attachedSelections: message.attachedSelections.map((chunk) => ({
						...chunk,
						lines: chunk.lines.map((line) => redactSecrets(line)),
						...(chunk.note !== undefined ? { note: redactSecrets(chunk.note) } : {}),
					})),
				}
			: {}),
		...(message.attachedContext
			? { attachedContext: message.attachedContext.map(sanitizeContextReferenceForDisk) }
			: {}),
		...(message.inlineMentions
			? { inlineMentions: message.inlineMentions.map((span) => ({ ...span })) }
			: {}),
		...(message.references
			? { references: message.references.map(sanitizeContextReferenceForDisk) }
			: {}),
		...(message.systemEvent ? { systemEvent: { ...message.systemEvent } } : {}),
		...(message.arenaMeta ? { arenaMeta: { ...message.arenaMeta } } : {}),
		...(message.toolCalls ? { toolCalls: message.toolCalls.map(sanitizeToolCallForDisk) } : {}),
		...(message.planSteps
			? { planSteps: message.planSteps.map((step) => ({ ...step })) }
			: {}),
		...(message.usage ? { usage: { ...message.usage } } : {}),
	};
}

/**
 * Computes a deterministic 16-hex SHA-256 fingerprint over canonical post-sanitization
 * `(id, role, normalizeLf(text), status)` tuples up to `upToMessageId` (inclusive).
 */
export function computePrefixHash(
	messages: readonly ChatMessage[],
	upToMessageId?: string
): string {
	const hash = crypto.createHash('sha256');
	for (const message of messages) {
		const canonical = JSON.stringify([
			message.id,
			message.role ?? 'user',
			normalizeLf(redactSecrets(message.text)),
			message.status ?? 'completed',
		]);
		hash.update(canonical);
		hash.update('\n');
		if (upToMessageId && message.id === upToMessageId) {
			break;
		}
	}
	return hash.digest('hex').slice(0, 16);
}

/** Builds a collapsed single-line preview of the latest substantive message in a thread. */
export function buildLastMessagePreview(
	messages: readonly ChatMessage[],
	maxChars = 120
): string | undefined {
	for (let i = messages.length - 1; i >= 0; i--) {
		const msg = messages[i];
		if (!isSubstantiveMessage(msg)) {
			continue;
		}
		const collapsed = redactSecrets(msg.text).replace(/\s+/g, ' ').trim();
		if (!collapsed) {
			continue;
		}
		return collapsed.length > maxChars
			? `${collapsed.slice(0, maxChars - 1).trimEnd()}…`
			: collapsed;
	}
	return undefined;
}

/** Normalizes a `ConversationTitleSource`, mapping legacy `'user'` to canonical `'manual'`. */
function normalizeTitleSource(raw: unknown, title: string): ConversationTitleSource {
	if (raw === 'default' || raw === 'auto' || raw === 'manual') {
		return raw;
	}
	if (raw === 'user') {
		return 'manual';
	}
	return title === DEFAULT_THREAD_TITLE ? 'default' : 'auto';
}

/** Hydrates a `PersistedHarnessSession` map defensively. */
function hydrateHarnessSessions(raw: unknown): Record<string, PersistedHarnessSession> | undefined {
	if (!isRecord(raw)) {
		return undefined;
	}
	const result: Record<string, PersistedHarnessSession> = {};
	for (const [key, entry] of Object.entries(raw)) {
		if (!isRecord(entry) || typeof entry.harnessId !== 'string' || !entry.harnessId) {
			continue;
		}
		if (typeof entry.externalSessionId !== 'string' || !entry.externalSessionId) {
			continue;
		}
		const now = Date.now();
		result[key] = {
			harnessId: entry.harnessId,
			externalSessionId: entry.externalSessionId,
			sessionIdConfirmed: Boolean(entry.sessionIdConfirmed),
			workspaceRootsHash:
				typeof entry.workspaceRootsHash === 'string' ? entry.workspaceRootsHash : '',
			cwd: typeof entry.cwd === 'string' ? entry.cwd : '',
			...(typeof entry.syncedUpToMessageId === 'string'
				? { syncedUpToMessageId: entry.syncedUpToMessageId }
				: {}),
			syncedMessageCount: isFiniteNumber(entry.syncedMessageCount)
				? Math.max(0, entry.syncedMessageCount)
				: 0,
			...(typeof entry.prefixHash === 'string' ? { prefixHash: entry.prefixHash } : {}),
			...(typeof entry.lastModelId === 'string' ? { lastModelId: entry.lastModelId } : {}),
			...(typeof entry.lastModeId === 'string' ? { lastModeId: entry.lastModeId } : {}),
			...(typeof entry.lastEffortId === 'string' ? { lastEffortId: entry.lastEffortId } : {}),
			boundAt: isFiniteNumber(entry.boundAt) ? entry.boundAt : now,
			updatedAt: isFiniteNumber(entry.updatedAt) ? entry.updatedAt : now,
		};
	}
	return Object.keys(result).length > 0 ? result : undefined;
}

/** Hydrates a single thread metadata entry (supporting both v1 and v2 shapes). */
function hydrateThreadMetadata(
	raw: unknown,
	legacyInlineOut?: Map<string, ChatMessage[]>
): ConversationThreadMetadataV2 | undefined {
	if (!isRecord(raw) || typeof raw.id !== 'string' || !isValidConversationId(raw.id)) {
		return undefined;
	}
	const now = Date.now();
	const title =
		typeof raw.title === 'string' && raw.title.trim().length > 0
			? raw.title.trim()
			: DEFAULT_THREAD_TITLE;
	const createdAt = isFiniteNumber(raw.createdAt) ? raw.createdAt : now;
	const updatedAt = isFiniteNumber(raw.updatedAt) ? raw.updatedAt : createdAt;

	let inlineMessages: ChatMessage[] | undefined;
	if (Array.isArray(raw.inlineMessages) && legacyInlineOut) {
		inlineMessages = raw.inlineMessages
			.map((entry) => hydrateChatMessage(entry))
			.filter((entry): entry is ChatMessage => entry !== undefined);
		if (inlineMessages.length > 0) {
			legacyInlineOut.set(raw.id, inlineMessages);
		}
	}

	const messageCount = isFiniteNumber(raw.messageCount)
		? Math.max(0, raw.messageCount)
		: inlineMessages
			? inlineMessages.filter(isSubstantiveMessage).length
			: 0;
	const lastMessagePreview =
		typeof raw.lastMessagePreview === 'string'
			? raw.lastMessagePreview
			: inlineMessages
				? buildLastMessagePreview(inlineMessages)
				: undefined;

	const harnessSessions = hydrateHarnessSessions(raw.harnessSessions);
	const distinctHarnessIds = Array.isArray(raw.distinctHarnessIds)
		? raw.distinctHarnessIds.filter((v): v is string => typeof v === 'string' && v.length > 0)
		: undefined;
	const distinctModelIds = Array.isArray(raw.distinctModelIds)
		? raw.distinctModelIds.filter((v): v is string => typeof v === 'string' && v.length > 0)
		: undefined;
	const tags = Array.isArray(raw.tags)
		? raw.tags.filter((v): v is string => typeof v === 'string' && v.length > 0)
		: undefined;

	return {
		id: raw.id,
		title,
		titleSource: normalizeTitleSource(raw.titleSource, title),
		...(isFiniteNumber(raw.titleUpdatedAt) ? { titleUpdatedAt: raw.titleUpdatedAt } : {}),
		createdAt,
		updatedAt,
		messageCount,
		...(lastMessagePreview !== undefined ? { lastMessagePreview } : {}),
		pinned: Boolean(raw.pinned),
		archived: Boolean(raw.archived),
		...(typeof raw.sentPrompt === 'string' ? { sentPrompt: raw.sentPrompt } : {}),
		...(typeof raw.harnessId === 'string' ? { harnessId: raw.harnessId } : {}),
		...(typeof raw.externalSessionId === 'string'
			? { externalSessionId: raw.externalSessionId }
			: {}),
		...(typeof raw.lastModelId === 'string' ? { lastModelId: raw.lastModelId } : {}),
		...(typeof raw.lastModeId === 'string' ? { lastModeId: raw.lastModeId } : {}),
		...(typeof raw.lastEffortId === 'string' ? { lastEffortId: raw.lastEffortId } : {}),
		...(harnessSessions ? { harnessSessions } : {}),
		...(distinctHarnessIds && distinctHarnessIds.length > 0 ? { distinctHarnessIds } : {}),
		...(distinctModelIds && distinctModelIds.length > 0 ? { distinctModelIds } : {}),
		...(tags && tags.length > 0 ? { tags } : {}),
		...(isFiniteNumber(raw.approxBytes) ? { approxBytes: Math.max(0, raw.approxBytes) } : {}),
	};
}

/**
 * Parses and migrates a persisted conversation index (`conversations/index.json` or legacy
 * `workspaceState` array) into a canonical {@link PersistedConversationIndexV2}.
 */
export function parseConversationIndex(
	raw: unknown,
	fallbackActiveId?: string
): ParsedConversationIndex {
	const legacyInlineMessagesByThreadId = new Map<string, ChatMessage[]>();

	// Legacy v1 format: bare array of thread metadata objects from workspaceState.
	if (Array.isArray(raw)) {
		const threads = raw
			.map((entry) => hydrateThreadMetadata(entry, legacyInlineMessagesByThreadId))
			.filter((entry): entry is ConversationThreadMetadataV2 => entry !== undefined);
		return {
			ok: true,
			migrated: true,
			index: {
				schemaVersion: 2,
				revision: 1,
				updatedAt: Date.now(),
				...(fallbackActiveId && isValidConversationId(fallbackActiveId)
					? { activeConversationId: fallbackActiveId }
					: {}),
				threads,
			},
			...(legacyInlineMessagesByThreadId.size > 0 ? { legacyInlineMessagesByThreadId } : {}),
		};
	}

	if (!isRecord(raw) || !isFiniteNumber(raw.schemaVersion) || !Array.isArray(raw.threads)) {
		return { ok: false, reason: 'invalid_index_schema' };
	}

	const threads = raw.threads
		.map((entry) => hydrateThreadMetadata(entry, legacyInlineMessagesByThreadId))
		.filter((entry): entry is ConversationThreadMetadataV2 => entry !== undefined);

	const rawActive =
		typeof raw.activeConversationId === 'string'
			? raw.activeConversationId
			: typeof raw.activeThreadId === 'string'
				? raw.activeThreadId
				: fallbackActiveId;
	const activeConversationId =
		rawActive && isValidConversationId(rawActive) ? rawActive : undefined;

	const readOnlyNewerSchema = raw.schemaVersion > WORKSPACE_STORAGE.SCHEMA_VERSION;
	const migrated = raw.schemaVersion < WORKSPACE_STORAGE.SCHEMA_VERSION;

	return {
		ok: true,
		migrated,
		...(readOnlyNewerSchema ? { readOnlyNewerSchema: true } : {}),
		index: {
			schemaVersion: 2,
			revision: isFiniteNumber(raw.revision) ? Math.max(0, Math.floor(raw.revision)) : 1,
			updatedAt: isFiniteNumber(raw.updatedAt) ? raw.updatedAt : Date.now(),
			...(activeConversationId ? { activeConversationId } : {}),
			threads,
		},
		...(legacyInlineMessagesByThreadId.size > 0 ? { legacyInlineMessagesByThreadId } : {}),
	};
}

/**
 * Parses and migrates a per-thread transcript JSON payload (`conversations/<id>.json`)
 * from legacy v1 arrays or v2 envelopes into a canonical {@link PersistedConversationTranscriptV2}.
 */
export function parseConversationTranscript(
	raw: unknown,
	conversationId: string,
	workspaceRootsHash = ''
): ParsedConversationTranscript {
	const now = Date.now();

	// Legacy v1 format: raw ChatMessage[] array on disk.
	if (Array.isArray(raw)) {
		const messages = raw
			.map((entry) => hydrateChatMessage(entry))
			.filter((entry): entry is ChatMessage => entry !== undefined);
		const createdAt = messages[0]?.timestamp ?? now;
		const updatedAt = messages[messages.length - 1]?.timestamp ?? createdAt;
		return {
			ok: true,
			migrated: true,
			transcript: {
				schemaVersion: 2,
				conversationId,
				workspaceRootsHash,
				createdAt,
				updatedAt,
				savedAt: now,
				messages,
			},
		};
	}

	if (!isRecord(raw) || !isFiniteNumber(raw.schemaVersion) || !Array.isArray(raw.messages)) {
		return { ok: false, reason: 'invalid_transcript_schema' };
	}

	const messages = raw.messages
		.map((entry) => hydrateChatMessage(entry))
		.filter((entry): entry is ChatMessage => entry !== undefined);

	const lastContextWindow =
		isRecord(raw.lastContextWindow) &&
		isFiniteNumber(raw.lastContextWindow.used) &&
		isFiniteNumber(raw.lastContextWindow.size)
			? { used: raw.lastContextWindow.used, size: raw.lastContextWindow.size }
			: undefined;

	const createdAt = isFiniteNumber(raw.createdAt)
		? raw.createdAt
		: (messages[0]?.timestamp ?? now);
	const updatedAt = isFiniteNumber(raw.updatedAt)
		? raw.updatedAt
		: (messages[messages.length - 1]?.timestamp ?? createdAt);
	const savedAt = isFiniteNumber(raw.savedAt) ? raw.savedAt : now;

	const readOnlyNewerSchema = raw.schemaVersion > WORKSPACE_STORAGE.SCHEMA_VERSION;
	const migrated = raw.schemaVersion < WORKSPACE_STORAGE.SCHEMA_VERSION;

	return {
		ok: true,
		migrated,
		...(readOnlyNewerSchema ? { readOnlyNewerSchema: true } : {}),
		transcript: {
			schemaVersion: 2,
			conversationId,
			workspaceRootsHash:
				typeof raw.workspaceRootsHash === 'string' && raw.workspaceRootsHash
					? raw.workspaceRootsHash
					: workspaceRootsHash,
			createdAt,
			updatedAt,
			savedAt,
			...(lastContextWindow ? { lastContextWindow } : {}),
			messages,
		},
	};
}

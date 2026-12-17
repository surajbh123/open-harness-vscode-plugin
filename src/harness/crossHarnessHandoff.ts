import type { ChatMessage, PlanStepRecord } from '../stateStore/messageStore';
import type { HarnessId } from './harnessTypes';

/** Maximum UTF-8 byte budget for a synthesized `<handoff_context>` digest (~16 KB). */
export const MAX_HANDOFF_DIGEST_BYTES = 16 * 1024;

/** Inputs required to synthesize a cross-harness thread handoff digest. */
export interface HandoffSynthesisInput {
	fromHarnessId: HarnessId | string;
	toHarnessId: HarnessId | string;
	messages: readonly ChatMessage[];
	maxBytes?: number;
}

/** Escapes XML attribute special characters for safe deterministic markup. */
function escapeXmlAttr(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/"/g, '&quot;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

/** Truncates a string to a maximum character budget while appending an ellipsis. */
function truncateText(text: string, maxChars: number): string {
	const cleaned = text.trim();
	if (cleaned.length <= maxChars) {
		return cleaned;
	}
	return `${cleaned.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

/** Extracts the latest non-empty plan checklist from the conversation history. */
function extractLatestPlan(messages: readonly ChatMessage[]): readonly PlanStepRecord[] {
	for (let i = messages.length - 1; i >= 0; i -= 1) {
		const steps = messages[i].planSteps;
		if (steps && steps.length > 0) {
			return steps;
		}
	}
	return [];
}

/** Collects deduplicated file/folder/line/bookmark references mentioned across prior turns. */
function collectReferencedArtifacts(messages: readonly ChatMessage[]): string[] {
	const seen = new Set<string>();
	const results: string[] = [];

	for (const msg of messages) {
		const allRefs = [...(msg.attachedContext ?? []), ...(msg.references ?? [])];
		for (const ref of allRefs) {
			const descriptor =
				ref.kind === 'lines'
					? `${ref.relativePath}:L${ref.startLine}-${ref.endLine}${ref.note ? ` (${ref.note})` : ''}`
					: ref.relativePath || ref.displayName;
			if (descriptor && !seen.has(descriptor)) {
				seen.add(descriptor);
				results.push(descriptor);
			}
		}
	}

	return results;
}

/**
 * Synthesizes a deterministic, bounded (~16 KB) `<handoff_context>` XML digest
 * when switching agent harnesses mid-conversation (e.g. Claude → Codex → Antigravity).
 * Always preserves the active plan steps, referenced workspace artifacts, and most
 * recent conversation turns while trimming oldest turns first to stay within budget.
 */
export function buildCrossHarnessHandoffDigest(input: HandoffSynthesisInput): string {
	const maxBytes = input.maxBytes ?? MAX_HANDOFF_DIGEST_BYTES;
	const nonEmptyMessages = input.messages.filter((msg) => msg.text.trim().length > 0);
	if (nonEmptyMessages.length === 0) {
		return '';
	}

	const latestPlan = extractLatestPlan(nonEmptyMessages);
	const artifacts = collectReferencedArtifacts(nonEmptyMessages);

	const headerLines: string[] = [
		`<handoff_context from="${escapeXmlAttr(String(input.fromHarnessId))}" to="${escapeXmlAttr(String(input.toHarnessId))}">`,
		'  <summary>Continuing an active Zolari IDE conversation handed off from another agent harness.</summary>',
	];

	if (latestPlan.length > 0) {
		headerLines.push('  <active_plan>');
		for (const step of latestPlan) {
			headerLines.push(
				`    <step status="${escapeXmlAttr(step.status)}">${escapeXmlAttr(step.title)}</step>`
			);
		}
		headerLines.push('  </active_plan>');
	}

	if (artifacts.length > 0) {
		headerLines.push('  <referenced_files>');
		for (const artifact of artifacts.slice(0, 40)) {
			headerLines.push(`    <item>${escapeXmlAttr(artifact)}</item>`);
		}
		headerLines.push('  </referenced_files>');
	}

	const footerLines = ['  </recent_turns>', '</handoff_context>'];
	const turnsHeader = '  <recent_turns>';

	const staticPrefix = `${headerLines.join('\n')}\n${turnsHeader}\n`;
	const staticSuffix = `\n${footerLines.join('\n')}`;
	const staticBytes = Buffer.byteLength(staticPrefix, 'utf8') + Buffer.byteLength(staticSuffix, 'utf8');
	const remainingBudget = Math.max(512, maxBytes - staticBytes);

	// Walk backward from the most recent turn so the freshest context is always preserved.
	const selectedTurnBlocks: string[] = [];
	let usedBytes = 0;

	for (let i = nonEmptyMessages.length - 1; i >= 0; i -= 1) {
		const msg = nonEmptyMessages[i];
		const role = msg.role ?? 'user';
		const perTurnCap = role === 'assistant' ? 1800 : 1200;
		const body = truncateText(msg.text, perTurnCap);
		const block = `    <turn role="${escapeXmlAttr(role)}">${escapeXmlAttr(body)}</turn>`;
		const blockBytes = Buffer.byteLength(block, 'utf8') + 1;

		if (usedBytes + blockBytes > remainingBudget && selectedTurnBlocks.length > 0) {
			break;
		}
		selectedTurnBlocks.unshift(block);
		usedBytes += blockBytes;
	}

	return `${staticPrefix}${selectedTurnBlocks.join('\n')}${staticSuffix}`;
}

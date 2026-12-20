import type {
	ChatMessageStatus,
	MessageUsageRecord,
	UserMessage,
} from '../../../../../../stateStore/messageTypes';
import {
	createReasoningBlock,
	createStreamingMarkdownController,
	createStreamingOutputNormalizer,
	renderResponseFooter,
	splitEmbeddedThoughts,
	type ReasoningBlockController,
	type StreamingMarkdownController,
	type StreamingOutputNormalizer,
} from '../../../harnessOutput/client';
import type { HarnessStateSnapshot, TurnUsageSnapshot } from '../../config';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';
import { renderQuickActionRows } from './referenceRowsRenderer';
import { upsertToolCallCard } from './toolCallCardRenderer';

interface BubbleTurnMeta {
	messageId: string;
	harnessId?: string;
	harnessName?: string;
	modelId?: string;
	status?: ChatMessageStatus;
	startedAt: number;
	firstTokenAt?: number;
	completedAt?: number;
	durationMs?: number;
	firstTokenMs?: number;
	usage?: MessageUsageRecord;
	rawText?: string;
	hasThoughts?: boolean;
	errorMessage?: string;
	toolCallCount?: number;
}

const bodyControllers = new WeakMap<HTMLElement, StreamingMarkdownController>();
const reasoningControllers = new WeakMap<HTMLElement, ReasoningBlockController>();
const streamNormalizers = new WeakMap<HTMLElement, StreamingOutputNormalizer>();
const turnMetaByBubble = new WeakMap<HTMLElement, BubbleTurnMeta>();

/** Serializes a persisted tool call input/output payload into a bounded string preview. */
function serializePersistedToolPayload(payload: unknown): string | undefined {
	if (payload === undefined || payload === null) {
		return undefined;
	}
	const raw =
		typeof payload === 'string'
			? payload
			: (() => {
					try {
						return JSON.stringify(payload, null, 2);
					} catch {
						return String(payload);
					}
				})();
	const trimmed = raw.trim();
	if (!trimmed) {
		return undefined;
	}
	return trimmed.length > 4000 ? `${trimmed.slice(0, 4000)}\n… [truncated]` : trimmed;
}

/** Returns or creates the per-bubble streaming output normalizer extracting embedded `<think>` tags. */
function getOrCreateStreamNormalizer(bubbleEl: HTMLElement): StreamingOutputNormalizer {
	const existing = streamNormalizers.get(bubbleEl);
	if (existing) {
		return existing;
	}
	const created = createStreamingOutputNormalizer();
	streamNormalizers.set(bubbleEl, created);
	return created;
}

/** Resolves a human-friendly display name for a harness ID from synced client state. */
function resolveHarnessName(state: ComposerState, harnessId?: string): string {
	if (!harnessId) {
		return 'Assistant';
	}
	const found = state.harness.availableHarnesses.find((h) => h.id === harnessId);
	return found?.displayName ?? harnessId;
}

/** Resolves a human-friendly model label from synced client state or persisted message metadata. */
function resolveModelLabel(
	state: ComposerState,
	modelId?: string,
	persistedLabel?: string
): string | undefined {
	if (persistedLabel) {
		return persistedLabel;
	}
	if (!modelId) {
		return undefined;
	}
	return state.harness.models.find((m) => m.id === modelId)?.label ?? modelId;
}

/** Updates the status indicator node inside an assistant turn bubble. */
function renderStatusIndicator(
	statusEl: HTMLElement,
	status: ChatMessageStatus | undefined,
	isThinking = false
): void {
	statusEl.replaceChildren();
	statusEl.className = 'hk-assistant-status';

	if (status === 'streaming') {
		statusEl.classList.add('hk-assistant-status--streaming');
		const pulse = document.createElement('span');
		pulse.className = 'hk-streaming-pulse';
		statusEl.appendChild(pulse);
		const label = document.createElement('span');
		label.textContent = isThinking ? 'Thinking…' : 'Streaming…';
		statusEl.appendChild(label);
		return;
	}

	if (status === 'cancelled') {
		statusEl.classList.add('hk-assistant-status--cancelled');
		statusEl.textContent = 'Stopped';
		return;
	}

	if (status === 'interrupted') {
		statusEl.classList.add('hk-assistant-status--cancelled');
		statusEl.textContent = 'Interrupted';
		return;
	}

	if (status === 'error') {
		statusEl.classList.add('hk-assistant-status--error');
		statusEl.textContent = 'Error';
	}
}

/** Returns or initializes the incremental Markdown renderer bound to an assistant turn body. */
function getOrCreateBodyController(
	bubbleEl: HTMLElement,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): StreamingMarkdownController | null {
	const existing = bodyControllers.get(bubbleEl);
	if (existing) {
		return existing;
	}
	const body = bubbleEl.querySelector<HTMLElement>('.hk-assistant-body');
	if (!body) {
		return null;
	}
	const controller = createStreamingMarkdownController(body, {
		icons: state.icons,
		vscode,
	});
	bodyControllers.set(bubbleEl, controller);
	return controller;
}

/** Returns or inserts the collapsible Reasoning component above the assistant response body. */
function getOrCreateReasoningController(
	bubbleEl: HTMLElement,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): ReasoningBlockController {
	const existing = reasoningControllers.get(bubbleEl);
	if (existing) {
		return existing;
	}
	const controller = createReasoningBlock({
		icons: state.icons,
		vscode,
	});
	const anchor =
		bubbleEl.querySelector('.hk-plan-checklist') ??
		bubbleEl.querySelector('.hk-tool-list') ??
		bubbleEl.querySelector('.hk-assistant-body');
	if (anchor) {
		bubbleEl.insertBefore(controller.element, anchor);
	} else {
		bubbleEl.appendChild(controller.element);
	}
	reasoningControllers.set(bubbleEl, controller);
	return controller;
}

/** Appends or replaces the completed assistant response action/telemetry footer. */
function upsertResponseFooter(
	bubbleEl: HTMLElement,
	meta: BubbleTurnMeta,
	getRawText: () => string,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): void {
	const existing = bubbleEl.querySelector('.hk-response-footer');
	const raw = getRawText();
	const hasExportableContent =
		raw.trim().length > 0 || Boolean(meta.hasThoughts) || Boolean(meta.errorMessage);
	const domToolCount = bubbleEl.querySelectorAll(
		'.hk-tool-card, .hk-read-file-row, .hk-read-single-row, .hk-cmd-row'
	).length;
	const resolvedToolCount =
		meta.toolCallCount !== undefined && meta.toolCallCount > 0
			? meta.toolCallCount
			: domToolCount > 0
				? domToolCount
				: undefined;

	const footer = renderResponseFooter({
		messageId: meta.messageId,
		harnessId: meta.harnessId,
		harnessName: meta.harnessName,
		modelId: meta.modelId,
		status: meta.status,
		getRawText,
		hasExportableContent,
		usage: meta.usage,
		timestamp: meta.startedAt,
		completedAt: meta.completedAt,
		durationMs: meta.durationMs,
		firstTokenMs: meta.firstTokenMs,
		toolCallCount: resolvedToolCount,
		icons: state.icons,
		vscode,
	});
	if (existing) {
		existing.replaceWith(footer);
	} else {
		bubbleEl.appendChild(footer);
	}
}

/**
 * Renders an assistant chat turn bubble (`role === 'assistant'`) with a harness badge,
 * optional model label, live streaming status pill, rich Markdown body, collapsible
 * reasoning block, plan checklist, tool cards, error box, quick references, and action footer.
 */
export function renderAssistantTurnElement(
	message: UserMessage,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): HTMLDivElement {
	const item = document.createElement('div');
	item.className = 'hk-message-item hk-message-item--assistant';
	item.dataset.messageId = message.id;

	const harnessName =
		message.harnessDisplayName || resolveHarnessName(state, message.harnessId);
	const bubbleMeta: BubbleTurnMeta = {
		messageId: message.id,
		harnessId: message.harnessId,
		harnessName,
		modelId: message.modelId,
		status: message.status,
		startedAt: message.timestamp || Date.now(),
		completedAt: message.completedAt,
		durationMs: message.durationMs,
		firstTokenMs: message.firstTokenMs,
		usage: message.usage,
		rawText: message.text,
		hasThoughts: Boolean(message.thoughts?.trim()),
		errorMessage: message.errorMessage,
		toolCallCount: message.toolCalls?.length,
	};
	turnMetaByBubble.set(item, bubbleMeta);

	const modelDisplay = resolveModelLabel(state, message.modelId, message.modelLabel);

	const header = document.createElement('div');
	header.className = 'hk-assistant-header';

	const headerLeft = document.createElement('div');
	headerLeft.className = 'hk-assistant-header-left';
	headerLeft.title = message.modelId
		? `Generated by ${harnessName} (${message.modelId})`
		: `Generated by ${harnessName}`;

	const badge = document.createElement('span');
	badge.className = 'hk-assistant-badge';
	badge.textContent = harnessName;
	headerLeft.appendChild(badge);

	if (modelDisplay) {
		const modelEl = document.createElement('span');
		modelEl.className = 'hk-assistant-model';
		modelEl.textContent = modelDisplay;
		headerLeft.appendChild(modelEl);
	}

	header.appendChild(headerLeft);

	const statusEl = document.createElement('span');
	renderStatusIndicator(statusEl, message.status);
	header.appendChild(statusEl);
	item.appendChild(header);

	const body = document.createElement('div');
	body.className = 'hk-assistant-body hk-md-root';
	item.appendChild(body);

	const bodyController = getOrCreateBodyController(item, state, vscode);
	const split = message.text.length > 0 ? splitEmbeddedThoughts(message.text) : undefined;
	const combinedThoughts = [message.thoughts ?? '', split?.embeddedThoughts ?? '']
		.filter((part) => part.trim().length > 0)
		.join('\n\n');
	const displayBodyText = split ? split.visibleText : '';

	if (displayBodyText.length > 0) {
		bodyController?.setText(displayBodyText);
	} else if (message.status === 'streaming') {
		const placeholder = document.createElement('span');
		placeholder.className = 'hk-assistant-placeholder';
		placeholder.textContent = 'Waiting for response…';
		body.appendChild(placeholder);
	}

	if (combinedThoughts.length > 0) {
		const reasoning = getOrCreateReasoningController(item, state, vscode);
		if (message.status === 'streaming' && displayBodyText.length === 0) {
			reasoning.appendDelta(combinedThoughts);
			renderStatusIndicator(statusEl, 'streaming', true);
		} else {
			reasoning.setHydratedText(combinedThoughts, message.thinkingDurationMs);
		}
	}

	if (message.planSteps && message.planSteps.length > 0) {
		updateAssistantTurnPlan(item, message.planSteps);
	}

	if (message.toolCalls && message.toolCalls.length > 0) {
		for (const call of message.toolCalls) {
			upsertToolCallCard(
				item,
				{
					toolCallId: call.toolCallId,
					kind: call.kind,
					title: call.title,
					status: call.status,
					locations: call.locations,
					hasDiff: Boolean(call.diff),
					diffFilePath: call.diff?.filePath,
					inputPreview: call.inputPreview ?? serializePersistedToolPayload(call.input),
					outputPreview: call.outputPreview ?? serializePersistedToolPayload(call.output),
				},
				state,
				vscode
			);
		}
	}

	if (message.errorMessage) {
		const errorBox = document.createElement('div');
		errorBox.className = 'hk-assistant-error';
		errorBox.textContent = message.errorMessage;
		item.appendChild(errorBox);
	}

	if (message.references && message.references.length > 0) {
		item.appendChild(renderQuickActionRows(message.references, state.icons, vscode));
	}

	if (message.status !== 'streaming') {
		bubbleMeta.hasThoughts = combinedThoughts.length > 0;
		upsertResponseFooter(
			item,
			bubbleMeta,
			() => bubbleMeta.rawText || bodyController?.getText() || displayBodyText,
			state,
			vscode
		);
	}

	return item;
}

/** Appends a coalesced Markdown text delta incrementally into an existing streaming assistant bubble. */
export function appendAssistantTurnTextDelta(
	bubbleEl: HTMLElement,
	delta: string,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): void {
	const body = bubbleEl.querySelector<HTMLElement>('.hk-assistant-body');
	if (!body) {
		return;
	}

	const meta = turnMetaByBubble.get(bubbleEl);
	if (meta && delta) {
		if (meta.firstTokenAt === undefined) {
			meta.firstTokenAt = Date.now();
		}
		meta.rawText = `${meta.rawText ?? ''}${delta}`;
	}

	const normalized = getOrCreateStreamNormalizer(bubbleEl).push(delta);
	if (normalized.thoughtDelta) {
		appendAssistantTurnThoughtDelta(bubbleEl, normalized.thoughtDelta, state, vscode);
	}
	if (!normalized.textDelta) {
		return;
	}

	const placeholder = body.querySelector('.hk-assistant-placeholder');
	if (placeholder) {
		placeholder.remove();
	}

	// Settle any active thinking indicator once answer text begins streaming.
	reasoningControllers.get(bubbleEl)?.setComplete(true);

	const bodyController = getOrCreateBodyController(bubbleEl, state, vscode);
	bodyController?.appendDelta(normalized.textDelta);

	const statusEl = bubbleEl.querySelector<HTMLElement>('.hk-assistant-status');
	if (statusEl) {
		renderStatusIndicator(statusEl, 'streaming', false);
	}
}

/** Appends reasoning Markdown deltas into a collapsible thinking accordion and marks the turn as thinking. */
export function appendAssistantTurnThoughtDelta(
	bubbleEl: HTMLElement,
	delta: string,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): void {
	const meta = turnMetaByBubble.get(bubbleEl);
	if (meta && delta) {
		if (meta.firstTokenAt === undefined) {
			meta.firstTokenAt = Date.now();
		}
		meta.hasThoughts = true;
	}

	const reasoning = getOrCreateReasoningController(bubbleEl, state, vscode);
	reasoning.appendDelta(delta);

	const statusEl = bubbleEl.querySelector<HTMLElement>('.hk-assistant-status');
	if (statusEl && statusEl.classList.contains('hk-assistant-status--streaming')) {
		renderStatusIndicator(statusEl, 'streaming', true);
	}
}

/** Records live or late-arriving token/cost usage on an assistant bubble and refreshes its footer once finalized. */
export function updateAssistantTurnUsage(
	bubbleEl: HTMLElement,
	usage: TurnUsageSnapshot,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): void {
	const meta = turnMetaByBubble.get(bubbleEl);
	if (!meta) {
		return;
	}
	const prev = meta.usage;
	const merged: MessageUsageRecord = {
		inputTokens: usage.inputTokens > 0 ? usage.inputTokens : (prev?.inputTokens ?? 0),
		cachedInputTokens:
			usage.cachedInputTokens > 0 ? usage.cachedInputTokens : (prev?.cachedInputTokens ?? 0),
		outputTokens: usage.outputTokens > 0 ? usage.outputTokens : (prev?.outputTokens ?? 0),
		...(usage.reasoningTokens !== undefined
			? { reasoningTokens: usage.reasoningTokens }
			: prev?.reasoningTokens !== undefined
				? { reasoningTokens: prev.reasoningTokens }
				: {}),
		...(usage.costUsd !== undefined
			? { costUsd: usage.costUsd }
			: prev?.costUsd !== undefined
				? { costUsd: prev.costUsd }
				: {}),
	};
	meta.usage = merged;

	if (meta.status && meta.status !== 'streaming') {
		const bodyController = bodyControllers.get(bubbleEl);
		upsertResponseFooter(
			bubbleEl,
			meta,
			() => meta.rawText || bodyController?.getText() || '',
			state,
			vscode
		);
	}
}

/** Renders or replaces the structured plan step checklist inside an assistant turn bubble. */
export function updateAssistantTurnPlan(
	bubbleEl: HTMLElement,
	steps: ReadonlyArray<{ title: string; status: string }>
): void {
	const existing = bubbleEl.querySelector('.hk-plan-checklist');
	if (steps.length === 0) {
		existing?.remove();
		return;
	}

	const checklist = document.createElement('div');
	checklist.className = 'hk-plan-checklist';

	const title = document.createElement('div');
	title.className = 'hk-plan-title';
	title.textContent = 'Plan';
	checklist.appendChild(title);

	for (const step of steps) {
		const row = document.createElement('div');
		const normalizedStatus = step.status.toLowerCase();
		row.className = `hk-plan-step hk-plan-step--${normalizedStatus}`;

		const marker = document.createElement('span');
		marker.className = 'hk-plan-step-marker';
		marker.textContent =
			normalizedStatus === 'completed' || normalizedStatus === 'done'
				? '✓'
				: normalizedStatus === 'in_progress'
					? '▸'
					: '○';
		row.appendChild(marker);

		const label = document.createElement('span');
		label.textContent = step.title;
		row.appendChild(label);
		checklist.appendChild(row);
	}

	if (existing) {
		existing.replaceWith(checklist);
	} else {
		const body = bubbleEl.querySelector('.hk-assistant-body');
		if (body) {
			bubbleEl.insertBefore(checklist, body);
		} else {
			bubbleEl.appendChild(checklist);
		}
	}
}

/** Updates a streaming assistant bubble's status label when thought deltas arrive. */
export function markAssistantTurnThinking(bubbleEl: HTMLElement): void {
	const statusEl = bubbleEl.querySelector<HTMLElement>('.hk-assistant-status');
	if (statusEl) {
		renderStatusIndicator(statusEl, 'streaming', true);
	}
}

/** Finalizes an assistant bubble in place with terminal status, settled Markdown, error box, and action footer. */
export function finalizeAssistantTurnElement(
	bubbleEl: HTMLElement,
	status: ChatMessageStatus,
	finalMessage: UserMessage | undefined,
	errorMessage: string | undefined,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): void {
	const statusEl = bubbleEl.querySelector<HTMLElement>('.hk-assistant-status');
	if (statusEl) {
		renderStatusIndicator(statusEl, status);
	}

	const pendingNormalizer = streamNormalizers.get(bubbleEl);
	if (pendingNormalizer) {
		const flushed = pendingNormalizer.flush();
		if (flushed.thoughtDelta) {
			getOrCreateReasoningController(bubbleEl, state, vscode).appendDelta(flushed.thoughtDelta);
		}
		if (flushed.textDelta) {
			getOrCreateBodyController(bubbleEl, state, vscode)?.appendDelta(flushed.textDelta);
		}
	}

	const splitFinal = finalMessage?.text ? splitEmbeddedThoughts(finalMessage.text) : undefined;
	if (splitFinal?.embeddedThoughts && !reasoningControllers.has(bubbleEl)) {
		getOrCreateReasoningController(bubbleEl, state, vscode).setHydratedText(
			splitFinal.embeddedThoughts
		);
	}
	reasoningControllers.get(bubbleEl)?.setComplete(true);

	const body = bubbleEl.querySelector<HTMLElement>('.hk-assistant-body');
	const bodyController = getOrCreateBodyController(bubbleEl, state, vscode);
	if (body) {
		const placeholder = body.querySelector('.hk-assistant-placeholder');
		if (placeholder) {
			placeholder.remove();
		}
		bodyController?.finalize(splitFinal?.visibleText);
	}

	const resolvedError = errorMessage ?? finalMessage?.errorMessage;
	const existingErrorBox = bubbleEl.querySelector('.hk-assistant-error');
	if (resolvedError) {
		if (existingErrorBox) {
			existingErrorBox.textContent = resolvedError;
		} else {
			const errorBox = document.createElement('div');
			errorBox.className = 'hk-assistant-error';
			errorBox.textContent = resolvedError;
			bubbleEl.appendChild(errorBox);
		}
	}

	if (finalMessage?.references && finalMessage.references.length > 0) {
		const existingQuick = bubbleEl.querySelector('.hk-message-ref-rows--action');
		if (!existingQuick) {
			bubbleEl.appendChild(renderQuickActionRows(finalMessage.references, state.icons, vscode));
		}
	}

	const existingMeta = turnMetaByBubble.get(bubbleEl);
	const completedAt = finalMessage?.completedAt ?? Date.now();
	const startedAt = finalMessage?.timestamp ?? existingMeta?.startedAt ?? completedAt;
	const durationMs =
		finalMessage?.durationMs ??
		existingMeta?.durationMs ??
		Math.max(0, completedAt - startedAt);
	const firstTokenMs =
		finalMessage?.firstTokenMs ??
		existingMeta?.firstTokenMs ??
		(existingMeta?.firstTokenAt !== undefined
			? Math.max(0, existingMeta.firstTokenAt - startedAt)
			: undefined);
	const mergedHarnessId = finalMessage?.harnessId ?? existingMeta?.harnessId;
	const mergedMeta: BubbleTurnMeta = {
		messageId: finalMessage?.id ?? existingMeta?.messageId ?? bubbleEl.dataset.messageId ?? '',
		harnessId: mergedHarnessId,
		harnessName: resolveHarnessName(state, mergedHarnessId),
		modelId: finalMessage?.modelId ?? existingMeta?.modelId,
		status,
		startedAt,
		firstTokenAt: existingMeta?.firstTokenAt,
		completedAt,
		durationMs,
		firstTokenMs,
		usage: finalMessage?.usage ?? existingMeta?.usage,
		rawText: finalMessage?.text || existingMeta?.rawText || bodyController?.getText() || '',
		hasThoughts:
			Boolean(finalMessage?.thoughts?.trim()) ||
			Boolean(splitFinal?.embeddedThoughts) ||
			Boolean(existingMeta?.hasThoughts),
		errorMessage: resolvedError,
		toolCallCount: finalMessage?.toolCalls?.length ?? existingMeta?.toolCallCount,
	};
	turnMetaByBubble.set(bubbleEl, mergedMeta);

	upsertResponseFooter(
		bubbleEl,
		mergedMeta,
		() => mergedMeta.rawText || bodyController?.getText() || '',
		state,
		vscode
	);
}

/**
 * Updates an assistant turn bubble's header attribution badges in place (e.g. when
 * `session.ready` resolves a model alias like `sonnet` to a canonical model ID/label).
 */
export function updateAssistantTurnHeader(
	bubbleEl: HTMLElement,
	message: UserMessage,
	state: ComposerState
): void {
	const headerLeft = bubbleEl.querySelector<HTMLElement>('.hk-assistant-header-left');
	if (!headerLeft) {
		return;
	}
	const harnessName =
		message.harnessDisplayName ?? resolveHarnessName(state, message.harnessId);
	const modelDisplay = resolveModelLabel(state, message.modelId, message.modelLabel);

	headerLeft.title = message.modelId
		? `Generated by ${harnessName} (${message.modelId})`
		: `Generated by ${harnessName}`;

	const badge = headerLeft.querySelector<HTMLElement>('.hk-assistant-badge');
	if (badge) {
		badge.textContent = harnessName;
	}

	let modelEl = headerLeft.querySelector<HTMLElement>('.hk-assistant-model');
	if (modelDisplay) {
		if (!modelEl) {
			modelEl = document.createElement('span');
			modelEl.className = 'hk-assistant-model';
			headerLeft.appendChild(modelEl);
		}
		modelEl.textContent = modelDisplay;
	} else if (modelEl) {
		modelEl.remove();
	}

	const meta = turnMetaByBubble.get(bubbleEl);
	if (meta) {
		meta.harnessId = message.harnessId ?? meta.harnessId;
		meta.harnessName = harnessName;
		meta.modelId = message.modelId ?? meta.modelId;
	}
}

/**
 * Renders a 1-click `terminal-auth` login banner inside `#message-list` when the
 * active harness reports `connectionState === 'auth_required'`.
 */
export function renderHarnessAuthBanner(
	snapshot: HarnessStateSnapshot,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): HTMLDivElement | null {
	if (snapshot.connectionState !== 'auth_required' || !snapshot.activeHarnessId) {
		return null;
	}

	const harnessId = snapshot.activeHarnessId;
	const harnessName = resolveHarnessName(state, harnessId);

	const banner = document.createElement('div');
	banner.className = 'hk-auth-banner';
	banner.dataset.authBanner = 'true';

	const header = document.createElement('div');
	header.className = 'hk-auth-banner-header';
	if (state.icons.alert) {
		header.insertAdjacentHTML('beforeend', state.icons.alert);
	}
	const title = document.createElement('span');
	title.textContent = `${harnessName} requires sign-in`;
	header.appendChild(title);
	banner.appendChild(header);

	const desc = document.createElement('div');
	desc.className = 'hk-auth-banner-desc';
	desc.textContent =
		snapshot.errorMessage ||
		`Authenticate ${harnessName} in an integrated VS Code terminal to start chatting.`;
	banner.appendChild(desc);

	const actions = document.createElement('div');
	actions.className = 'hk-auth-banner-actions';

	const methods =
		snapshot.authMethods && snapshot.authMethods.length > 0
			? snapshot.authMethods
			: [{ id: 'terminal-login', name: `Sign in to ${harnessName}` }];

	for (const method of methods) {
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'hk-auth-login-btn';
		if (state.icons.terminal) {
			btn.insertAdjacentHTML('beforeend', state.icons.terminal);
		}
		const btnLabel = document.createElement('span');
		btnLabel.textContent = method.name;
		btn.appendChild(btnLabel);
		btn.addEventListener('click', () => {
			vscode.postMessage({
				type: 'triggerHarnessLogin',
				harnessId,
				authMethodId: method.id,
			});
		});
		actions.appendChild(btn);
	}

	if (snapshot.previousHarnessId) {
		const prevName =
			snapshot.previousHarnessDisplayName ??
			resolveHarnessName(state, snapshot.previousHarnessId);
		const revertBtn = document.createElement('button');
		revertBtn.type = 'button';
		revertBtn.className = 'hk-auth-revert-btn';
		revertBtn.textContent = `Back to ${prevName}`;
		revertBtn.addEventListener('click', () => {
			vscode.postMessage({
				type: 'revertFailedHarnessSwitch',
				conversationId: state.activeConversationId ?? undefined,
			});
		});
		actions.appendChild(revertBtn);
	}

	banner.appendChild(actions);
	return banner;
}

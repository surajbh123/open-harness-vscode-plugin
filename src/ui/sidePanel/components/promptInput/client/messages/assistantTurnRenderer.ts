import type { ChatMessageStatus, UserMessage } from '../../../../../../stateStore/messageStore';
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
import type { HarnessStateSnapshot } from '../../config';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';
import { renderQuickActionRows } from './referenceRowsRenderer';
import { upsertToolCallCard } from './toolCallCardRenderer';

const bodyControllers = new WeakMap<HTMLElement, StreamingMarkdownController>();
const reasoningControllers = new WeakMap<HTMLElement, ReasoningBlockController>();
const streamNormalizers = new WeakMap<HTMLElement, StreamingOutputNormalizer>();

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
	getRawText: () => string,
	usage: UserMessage['usage'],
	state: ComposerState
): void {
	const existing = bubbleEl.querySelector('.hk-response-footer');
	if (!getRawText().trim()) {
		existing?.remove();
		return;
	}
	const footer = renderResponseFooter({
		getRawText,
		usage,
		icons: state.icons,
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

	const header = document.createElement('div');
	header.className = 'hk-assistant-header';

	const headerLeft = document.createElement('div');
	headerLeft.className = 'hk-assistant-header-left';

	const badge = document.createElement('span');
	badge.className = 'hk-assistant-badge';
	badge.textContent = resolveHarnessName(state, message.harnessId);
	headerLeft.appendChild(badge);

	if (message.modelId) {
		const modelEl = document.createElement('span');
		modelEl.className = 'hk-assistant-model';
		modelEl.textContent = message.modelId;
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
			reasoning.setHydratedText(combinedThoughts);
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
					inputPreview: serializePersistedToolPayload(call.input),
					outputPreview: serializePersistedToolPayload(call.output),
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

	if (message.status !== 'streaming' && displayBodyText.length > 0) {
		upsertResponseFooter(
			item,
			() => bodyController?.getText() ?? displayBodyText,
			message.usage,
			state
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
	const reasoning = getOrCreateReasoningController(bubbleEl, state, vscode);
	reasoning.appendDelta(delta);

	const statusEl = bubbleEl.querySelector<HTMLElement>('.hk-assistant-status');
	if (statusEl && statusEl.classList.contains('hk-assistant-status--streaming')) {
		renderStatusIndicator(statusEl, 'streaming', true);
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

	upsertResponseFooter(
		bubbleEl,
		() => bodyController?.getText() ?? finalMessage?.text ?? '',
		finalMessage?.usage,
		state
	);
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

	banner.appendChild(actions);
	return banner;
}

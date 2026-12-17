import type { ChatMessageStatus, UserMessage } from '../../../../../../stateStore/messageStore';
import type { HarnessStateSnapshot } from '../../config';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';
import { renderQuickActionRows } from './referenceRowsRenderer';
import { upsertToolCallCard } from './toolCallCardRenderer';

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

/**
 * Renders an assistant chat turn bubble (`role === 'assistant'`) with a harness badge,
 * optional model label, live streaming status pill, text body, error box, and quick-action references.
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
	body.className = 'hk-assistant-body';
	if (message.text.length > 0) {
		body.textContent = message.text;
	} else if (message.status === 'streaming') {
		const placeholder = document.createElement('span');
		placeholder.className = 'hk-assistant-placeholder';
		placeholder.textContent = 'Waiting for response…';
		body.appendChild(placeholder);
	}
	item.appendChild(body);

	if (message.thoughts && message.thoughts.length > 0) {
		appendAssistantTurnThoughtDelta(item, message.thoughts);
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

	return item;
}

/** Appends a coalesced text delta directly into an existing streaming assistant bubble. */
export function appendAssistantTurnTextDelta(bubbleEl: HTMLElement, delta: string): void {
	const body = bubbleEl.querySelector<HTMLElement>('.hk-assistant-body');
	if (!body) {
		return;
	}
	const placeholder = body.querySelector('.hk-assistant-placeholder');
	if (placeholder) {
		placeholder.remove();
	}
	body.textContent = (body.textContent ?? '') + delta;

	const statusEl = bubbleEl.querySelector<HTMLElement>('.hk-assistant-status');
	if (statusEl) {
		renderStatusIndicator(statusEl, 'streaming', false);
	}
}

/** Appends reasoning text into a collapsible thinking accordion and marks the turn as thinking. */
export function appendAssistantTurnThoughtDelta(bubbleEl: HTMLElement, delta: string): void {
	let details = bubbleEl.querySelector<HTMLDetailsElement>('.hk-thought-accordion');
	if (!details) {
		details = document.createElement('details');
		details.className = 'hk-thought-accordion';

		const summary = document.createElement('summary');
		summary.className = 'hk-thought-summary';
		summary.textContent = 'Reasoning';
		details.appendChild(summary);

		const thoughtBody = document.createElement('div');
		thoughtBody.className = 'hk-thought-body';
		details.appendChild(thoughtBody);

		const body = bubbleEl.querySelector('.hk-assistant-body');
		if (body) {
			bubbleEl.insertBefore(details, body);
		} else {
			bubbleEl.appendChild(details);
		}
	}

	const thoughtBody = details.querySelector<HTMLElement>('.hk-thought-body');
	if (thoughtBody) {
		thoughtBody.textContent = (thoughtBody.textContent ?? '') + delta;
	}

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

/** Finalizes an assistant bubble in place with its terminal status, final text, and optional error box. */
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

	const body = bubbleEl.querySelector<HTMLElement>('.hk-assistant-body');
	if (body) {
		const placeholder = body.querySelector('.hk-assistant-placeholder');
		if (placeholder) {
			placeholder.remove();
		}
		if (finalMessage && finalMessage.text.length > 0) {
			body.textContent = finalMessage.text;
		}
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
		const existingQuick = bubbleEl.querySelector('.hk-message-quick-refs');
		if (!existingQuick) {
			bubbleEl.appendChild(renderQuickActionRows(finalMessage.references, state.icons, vscode));
		}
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

	banner.appendChild(actions);
	return banner;
}

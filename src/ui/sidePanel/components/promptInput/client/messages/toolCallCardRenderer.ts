import { getFileBaseName } from '../../../../../../stateStore/context/contextTypes';
import {
	copyTextToClipboard,
	createCommandGroup,
	createReadFilesGroup,
	isGroupableCommandToolCall,
	isGroupableReadToolCall,
	stripAnsiCodes,
	type CommandGroupController,
	type ReadFilesGroupController,
} from '../../../harnessOutput/client';
import type { ToolCallViewModel } from '../../config';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';

const readGroupControllers = new WeakMap<HTMLElement, ReadFilesGroupController>();
const commandGroupControllers = new WeakMap<HTMLElement, CommandGroupController>();

/** Finds the Read Files group controller inside `.hk-tool-list` that owns a given `toolCallId`. */
function findReadGroupForToolCall(
	listEl: HTMLElement,
	toolCallId: string
): ReadFilesGroupController | undefined {
	const groups = listEl.querySelectorAll<HTMLElement>('.hk-read-group');
	for (const groupEl of groups) {
		const controller = readGroupControllers.get(groupEl);
		if (controller?.hasToolCall(toolCallId)) {
			return controller;
		}
	}
	return undefined;
}

/** Creates and registers a new Read Files group controller tracked via WeakMap. */
function createTrackedReadGroup(
	state: ComposerState,
	vscode: VsCodeWebviewApi
): ReadFilesGroupController {
	const controller = createReadFilesGroup(state, vscode);
	readGroupControllers.set(controller.element, controller);
	return controller;
}

/** Finds the Commands group controller inside `.hk-tool-list` that owns a given `toolCallId`. */
function findCommandGroupForToolCall(
	listEl: HTMLElement,
	toolCallId: string
): CommandGroupController | undefined {
	const groups = listEl.querySelectorAll<HTMLElement>('.hk-cmd-group');
	for (const groupEl of groups) {
		const controller = commandGroupControllers.get(groupEl);
		if (controller?.hasToolCall(toolCallId)) {
			return controller;
		}
	}
	return undefined;
}

/** Creates and registers a new Commands group controller tracked via WeakMap. */
function createTrackedCommandGroup(): CommandGroupController {
	const controller = createCommandGroup();
	commandGroupControllers.set(controller.element, controller);
	return controller;
}

/** Formats a concise status label for a tool call badge. */
function formatToolStatus(status: ToolCallViewModel['status']): string {
	switch (status) {
		case 'pending':
			return 'Pending';
		case 'running':
			return 'Running…';
		case 'completed':
			return 'Done';
		case 'failed':
			return 'Failed';
	}
}

/**
 * Renders or updates a single tool call execution card inside an assistant turn bubble,
 * displaying kind badge, title, live status, clickable file locations, and a 1-click
 * native VS Code diff preview trigger when `hasDiff === true`.
 */
export function renderToolCallCard(
	toolCall: ToolCallViewModel,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): HTMLDivElement {
	const card = document.createElement('div');
	card.className = `hk-tool-card hk-tool-card--${toolCall.status}`;
	card.dataset.toolCallId = toolCall.toolCallId;

	const header = document.createElement('div');
	header.className = 'hk-tool-card-header';

	const left = document.createElement('div');
	left.className = 'hk-tool-card-left';

	const kindBadge = document.createElement('span');
	kindBadge.className = 'hk-tool-kind-badge';
	kindBadge.textContent = toolCall.kind;
	left.appendChild(kindBadge);

	const titleEl = document.createElement('span');
	titleEl.className = 'hk-tool-title';
	titleEl.textContent = toolCall.title;
	titleEl.title = toolCall.title;
	left.appendChild(titleEl);

	header.appendChild(left);

	const right = document.createElement('div');
	right.className = 'hk-tool-card-right';

	if (toolCall.hasDiff) {
		const diffBtn = document.createElement('button');
		diffBtn.type = 'button';
		diffBtn.className = 'hk-tool-diff-btn';
		diffBtn.title = toolCall.diffFilePath
			? `Open native diff for ${toolCall.diffFilePath}`
			: 'Open native diff';
		if (state.icons.diff) {
			diffBtn.insertAdjacentHTML('beforeend', state.icons.diff);
		}
		const diffLabel = document.createElement('span');
		diffLabel.textContent = 'View Diff';
		diffBtn.appendChild(diffLabel);
		diffBtn.addEventListener('click', () => {
			vscode.postMessage({
				type: 'openDiffPreview',
				conversationId: state.activeConversationId ?? undefined,
				toolCallId: toolCall.toolCallId,
			});
		});
		right.appendChild(diffBtn);
	}

	const statusEl = document.createElement('span');
	statusEl.className = `hk-tool-status hk-tool-status--${toolCall.status}`;
	statusEl.textContent = formatToolStatus(toolCall.status);
	right.appendChild(statusEl);

	header.appendChild(right);
	card.appendChild(header);

	if (toolCall.locations && toolCall.locations.length > 0) {
		const locRow = document.createElement('div');
		locRow.className = 'hk-tool-locations';
		for (const loc of toolCall.locations) {
			const locBtn = document.createElement('button');
			locBtn.type = 'button';
			locBtn.className = 'hk-tool-loc-pill';
			locBtn.title = loc.line ? `${loc.path}:${loc.line}` : loc.path;
			locBtn.textContent = loc.line
				? `${getFileBaseName(loc.path)}:${loc.line}`
				: getFileBaseName(loc.path);
			locBtn.addEventListener('click', () => {
				vscode.postMessage({
					type: 'openContextItem',
					kind: loc.line ? 'lines' : 'file',
					path: loc.path,
					...(loc.line ? { startLine: loc.line, endLine: loc.line } : {}),
				});
			});
			locRow.appendChild(locBtn);
		}
		card.appendChild(locRow);
	}

	const inputText = toolCall.inputPreview ? stripAnsiCodes(toolCall.inputPreview) : '';
	const outputText = toolCall.outputPreview ? stripAnsiCodes(toolCall.outputPreview) : '';
	if (inputText || outputText) {
		const drawer = document.createElement('details');
		drawer.className = 'hk-tool-output';

		const summary = document.createElement('summary');
		summary.className = 'hk-tool-output-summary';

		const label = document.createElement('span');
		label.textContent = outputText ? 'Output' : 'Input';
		summary.appendChild(label);

		const copyBtn = document.createElement('button');
		copyBtn.type = 'button';
		copyBtn.className = 'hk-tool-output-copy';
		copyBtn.title = 'Copy tool output';
		copyBtn.textContent = 'Copy';
		copyBtn.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			void copyTextToClipboard(outputText || inputText).then((ok) => {
				if (!ok) {
					return;
				}
				copyBtn.textContent = 'Copied';
				window.setTimeout(() => {
					copyBtn.textContent = 'Copy';
				}, 1400);
			});
		});
		summary.appendChild(copyBtn);
		drawer.appendChild(summary);

		if (inputText && outputText) {
			const inputLabel = document.createElement('div');
			inputLabel.className = 'hk-tool-output-section';
			inputLabel.textContent = 'Input';
			drawer.appendChild(inputLabel);

			const inputPre = document.createElement('pre');
			inputPre.className = 'hk-tool-output-pre';
			inputPre.textContent = inputText;
			drawer.appendChild(inputPre);

			const outputLabel = document.createElement('div');
			outputLabel.className = 'hk-tool-output-section';
			outputLabel.textContent = 'Output';
			drawer.appendChild(outputLabel);
		}

		const pre = document.createElement('pre');
		pre.className = 'hk-tool-output-pre';
		pre.textContent = outputText || inputText;
		drawer.appendChild(pre);

		card.appendChild(drawer);
	}

	return card;
}

/**
 * Upserts a tool call inside an assistant turn's `.hk-tool-list` container, grouping
 * consecutive file-read calls into a consolidated Read Files card while preserving
 * drawer state on standalone tool cards.
 */
export function upsertToolCallCard(
	bubbleEl: HTMLElement,
	toolCall: ToolCallViewModel,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): void {
	let listEl = bubbleEl.querySelector<HTMLElement>('.hk-tool-list');
	if (!listEl) {
		listEl = document.createElement('div');
		listEl.className = 'hk-tool-list';
		const body = bubbleEl.querySelector('.hk-assistant-body');
		if (body) {
			bubbleEl.insertBefore(listEl, body);
		} else {
			bubbleEl.appendChild(listEl);
		}
	}

	const existingReadGroup = findReadGroupForToolCall(listEl, toolCall.toolCallId);
	const existingCommandGroup = findCommandGroupForToolCall(listEl, toolCall.toolCallId);

	if (isGroupableReadToolCall(toolCall)) {
		if (existingCommandGroup) {
			const isEmpty = existingCommandGroup.removeToolCall(toolCall.toolCallId);
			if (isEmpty) {
				existingCommandGroup.element.remove();
			}
		}
		if (existingReadGroup) {
			existingReadGroup.upsertToolCall(toolCall);
			return;
		}

		const existingCard = listEl.querySelector<HTMLElement>(
			`[data-tool-call-id="${CSS.escape(toolCall.toolCallId)}"]`
		);
		if (existingCard) {
			const prevGroup =
				existingCard.previousElementSibling instanceof HTMLElement
					? readGroupControllers.get(existingCard.previousElementSibling)
					: undefined;
			const nextGroup =
				existingCard.nextElementSibling instanceof HTMLElement
					? readGroupControllers.get(existingCard.nextElementSibling)
					: undefined;
			const adjacentGroup = prevGroup ?? nextGroup;
			if (adjacentGroup) {
				existingCard.remove();
				adjacentGroup.upsertToolCall(toolCall);
				return;
			}
			const replacementGroup = createTrackedReadGroup(state, vscode);
			replacementGroup.upsertToolCall(toolCall);
			existingCard.replaceWith(replacementGroup.element);
			return;
		}

		const lastChild = listEl.lastElementChild;
		const trailingGroup =
			lastChild instanceof HTMLElement ? readGroupControllers.get(lastChild) : undefined;
		if (trailingGroup) {
			trailingGroup.upsertToolCall(toolCall);
			return;
		}

		const group = createTrackedReadGroup(state, vscode);
		group.upsertToolCall(toolCall);
		listEl.appendChild(group.element);
		return;
	}

	if (isGroupableCommandToolCall(toolCall)) {
		if (existingReadGroup) {
			const isEmpty = existingReadGroup.removeToolCall(toolCall.toolCallId);
			if (isEmpty) {
				existingReadGroup.element.remove();
			}
		}
		if (existingCommandGroup) {
			existingCommandGroup.upsertToolCall(toolCall);
			return;
		}

		const existingCard = listEl.querySelector<HTMLElement>(
			`.hk-tool-card[data-tool-call-id="${CSS.escape(toolCall.toolCallId)}"]`
		);
		if (existingCard) {
			const prevGroup =
				existingCard.previousElementSibling instanceof HTMLElement
					? commandGroupControllers.get(existingCard.previousElementSibling)
					: undefined;
			const nextGroup =
				existingCard.nextElementSibling instanceof HTMLElement
					? commandGroupControllers.get(existingCard.nextElementSibling)
					: undefined;
			const adjacentGroup = prevGroup ?? nextGroup;
			if (adjacentGroup) {
				existingCard.remove();
				adjacentGroup.upsertToolCall(toolCall);
				return;
			}
			const replacementGroup = createTrackedCommandGroup();
			replacementGroup.upsertToolCall(toolCall);
			existingCard.replaceWith(replacementGroup.element);
			return;
		}

		const lastChild = listEl.lastElementChild;
		const trailingGroup =
			lastChild instanceof HTMLElement ? commandGroupControllers.get(lastChild) : undefined;
		if (trailingGroup) {
			trailingGroup.upsertToolCall(toolCall);
			return;
		}

		const group = createTrackedCommandGroup();
		group.upsertToolCall(toolCall);
		listEl.appendChild(group.element);
		return;
	}

	if (existingReadGroup) {
		const isEmpty = existingReadGroup.removeToolCall(toolCall.toolCallId);
		if (isEmpty) {
			existingReadGroup.element.remove();
		}
	}
	if (existingCommandGroup) {
		const isEmpty = existingCommandGroup.removeToolCall(toolCall.toolCallId);
		if (isEmpty) {
			existingCommandGroup.element.remove();
		}
	}

	const newCard = renderToolCallCard(toolCall, state, vscode);
	const existing = listEl.querySelector<HTMLElement>(
		`.hk-tool-card[data-tool-call-id="${CSS.escape(toolCall.toolCallId)}"]`
	);
	if (existing) {
		const wasOpen = existing.querySelector<HTMLDetailsElement>('.hk-tool-output')?.open ?? false;
		if (wasOpen) {
			const nextDrawer = newCard.querySelector<HTMLDetailsElement>('.hk-tool-output');
			if (nextDrawer) {
				nextDrawer.open = true;
			}
		}
		existing.replaceWith(newCard);
	} else {
		listEl.appendChild(newCard);
	}
}

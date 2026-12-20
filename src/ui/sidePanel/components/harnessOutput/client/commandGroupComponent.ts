import type { ToolCallViewModel } from '../../promptInput/config';
import { copyTextToClipboard } from './codeBlockComponent';
import { stripAnsiCodes } from './outputNormalizer';

/** Controller returned by {@link createCommandGroup} for incremental streaming updates. */
export interface CommandGroupController {
	readonly element: HTMLDivElement;
	/** Returns true when this group currently owns the given `toolCallId`. */
	hasToolCall(toolCallId: string): boolean;
	/** Inserts or updates a command tool call in this group and re-renders rows cleanly. */
	upsertToolCall(toolCall: ToolCallViewModel): void;
	/** Removes a tool call from this group; returns true if the group is now empty. */
	removeToolCall(toolCallId: string): boolean;
}

const TERMINAL_ICON_SVG =
	'<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 5 6.5 8 3 11"/><line x1="8" y1="11" x2="13" y2="11"/></svg>';

const CHEVRON_UP_ICON_SVG =
	'<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 10 8 6 12 10"/></svg>';

const COPY_ICON_SVG =
	'<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="5" width="8.5" height="8.5" rx="1.5"/><path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5"/></svg>';

const CHECK_ICON_SVG =
	'<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3.5 8.5 6.5 11.5 12.5 4.5"/></svg>';

/** Returns true when a tool call should be consolidated into a grouped Commands accordion. */
export function isGroupableCommandToolCall(toolCall: ToolCallViewModel): boolean {
	return toolCall.kind === 'command' && !toolCall.hasDiff;
}

/** Computes the aggregate status for a group of command tool calls. */
function computeAggregateStatus(calls: ToolCallViewModel[]): ToolCallViewModel['status'] {
	let hasRunning = false;
	let hasPending = false;
	let hasFailed = false;
	for (const call of calls) {
		if (call.status === 'running') {
			hasRunning = true;
		} else if (call.status === 'pending') {
			hasPending = true;
		} else if (call.status === 'failed') {
			hasFailed = true;
		}
	}
	if (hasRunning) {
		return 'running';
	}
	if (hasPending) {
		return 'pending';
	}
	if (hasFailed) {
		return 'failed';
	}
	return 'completed';
}

/** Formats a concise status label for the command group header and active/failed rows. */
function formatStatusLabel(status: ToolCallViewModel['status']): string {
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

/** Formats the header title summarizing the grouped command count and lifecycle state. */
function formatGroupTitle(count: number, status: ToolCallViewModel['status']): string {
	const noun = count === 1 ? 'command' : 'commands';
	if (status === 'running') {
		return `Running ${count} ${noun}…`;
	}
	if (status === 'pending') {
		return `Pending ${count} ${noun}`;
	}
	return `Ran ${count} ${noun}`;
}

/**
 * Creates a collapsible **Commands** group consolidating consecutive `command` tool calls
 * into a single rounded accordion (`>_ Ran N commands ... Done ^`) with monospace `$` rows,
 * per-command expandable `Output` drawers, and 1-click copy icons.
 *
 * @example
 * const group = createCommandGroup();
 * group.upsertToolCall(commandCall);
 * listEl.appendChild(group.element);
 */
export function createCommandGroup(): CommandGroupController {
	const root = document.createElement('div');
	root.className = 'hk-cmd-group';

	const callsById = new Map<string, ToolCallViewModel>();
	const callOrder: string[] = [];
	const openOutputIds = new Set<string>();
	let isCollapsed = false;

	/** Rebuilds the grouped Commands accordion DOM while preserving collapse and open-output state. */
	function render(): void {
		const allCalls: ToolCallViewModel[] = [];
		for (const id of callOrder) {
			const call = callsById.get(id);
			if (call) {
				allCalls.push(call);
			}
		}

		const count = allCalls.length;
		const groupStatus = computeAggregateStatus(allCalls);

		root.className = `hk-cmd-group hk-cmd-group--${groupStatus}${isCollapsed ? ' is-collapsed' : ''}`;
		root.replaceChildren();

		// Collapsible header: >_ Ran N commands ... Done ^
		const header = document.createElement('button');
		header.type = 'button';
		header.className = 'hk-cmd-group-header';
		header.setAttribute('aria-expanded', String(!isCollapsed));
		header.title = isCollapsed ? 'Expand commands' : 'Collapse commands';
		header.addEventListener('click', () => {
			isCollapsed = !isCollapsed;
			render();
		});

		const headerLeft = document.createElement('span');
		headerLeft.className = 'hk-cmd-group-left';

		const termIcon = document.createElement('span');
		termIcon.className = 'hk-cmd-group-icon';
		termIcon.insertAdjacentHTML('beforeend', TERMINAL_ICON_SVG);
		headerLeft.appendChild(termIcon);

		const titleEl = document.createElement('span');
		titleEl.className = 'hk-cmd-group-title';
		titleEl.textContent = formatGroupTitle(count, groupStatus);
		headerLeft.appendChild(titleEl);

		header.appendChild(headerLeft);

		const headerRight = document.createElement('span');
		headerRight.className = 'hk-cmd-group-right';

		const statusEl = document.createElement('span');
		statusEl.className = `hk-cmd-group-status hk-cmd-group-status--${groupStatus}`;
		statusEl.textContent = formatStatusLabel(groupStatus);
		headerRight.appendChild(statusEl);

		const chevronEl = document.createElement('span');
		chevronEl.className = 'hk-cmd-group-chevron';
		chevronEl.insertAdjacentHTML('beforeend', CHEVRON_UP_ICON_SVG);
		headerRight.appendChild(chevronEl);

		header.appendChild(headerRight);
		root.appendChild(header);

		if (isCollapsed) {
			return;
		}

		const list = document.createElement('div');
		list.className = 'hk-cmd-group-list';

		for (const call of allCalls) {
			const row = document.createElement('div');
			row.className = `hk-cmd-row hk-cmd-row--${call.status}`;
			row.dataset.toolCallId = call.toolCallId;

			const inputText = call.inputPreview ? stripAnsiCodes(call.inputPreview) : '';
			const outputText = call.outputPreview ? stripAnsiCodes(call.outputPreview) : '';
			const hasDrawerContent = Boolean(inputText || outputText);
			const isOutputOpen = hasDrawerContent && openOutputIds.has(call.toolCallId);

			const mainLine = document.createElement('div');
			mainLine.className = 'hk-cmd-row-main';

			const rowLeft = document.createElement('div');
			rowLeft.className = 'hk-cmd-row-left';

			const promptEl = document.createElement('span');
			promptEl.className = 'hk-cmd-row-prompt';
			promptEl.setAttribute('aria-hidden', 'true');
			promptEl.textContent = '$';
			rowLeft.appendChild(promptEl);

			const cmdEl = document.createElement('span');
			cmdEl.className = 'hk-cmd-row-command';
			cmdEl.textContent = call.title;
			cmdEl.title = call.title;
			rowLeft.appendChild(cmdEl);

			mainLine.appendChild(rowLeft);

			const rowActions = document.createElement('div');
			rowActions.className = 'hk-cmd-row-actions';

			if (call.status !== 'completed') {
				const rowStatus = document.createElement('span');
				rowStatus.className = `hk-cmd-row-status hk-cmd-row-status--${call.status}`;
				rowStatus.textContent = formatStatusLabel(call.status);
				rowActions.appendChild(rowStatus);
			}

			if (hasDrawerContent) {
				const outputBtn = document.createElement('button');
				outputBtn.type = 'button';
				outputBtn.className = `hk-cmd-row-output-btn${isOutputOpen ? ' is-open' : ''}`;
				outputBtn.textContent = outputText ? 'Output' : 'Input';
				outputBtn.setAttribute('aria-expanded', String(isOutputOpen));
				outputBtn.title = isOutputOpen ? 'Hide command output' : 'Show command output';
				outputBtn.addEventListener('click', () => {
					if (openOutputIds.has(call.toolCallId)) {
						openOutputIds.delete(call.toolCallId);
					} else {
						openOutputIds.add(call.toolCallId);
					}
					render();
				});
				rowActions.appendChild(outputBtn);
			}

			const copyBtn = document.createElement('button');
			copyBtn.type = 'button';
			copyBtn.className = 'hk-cmd-row-copy-btn';
			copyBtn.title = hasDrawerContent ? 'Copy command output' : 'Copy command';
			copyBtn.setAttribute('aria-label', copyBtn.title);
			copyBtn.insertAdjacentHTML('beforeend', COPY_ICON_SVG);
			copyBtn.addEventListener('click', () => {
				const textToCopy = outputText || inputText || call.title;
				void copyTextToClipboard(textToCopy).then((ok) => {
					if (!ok) {
						return;
					}
					copyBtn.classList.add('is-copied');
					copyBtn.replaceChildren();
					copyBtn.insertAdjacentHTML('beforeend', CHECK_ICON_SVG);
					window.setTimeout(() => {
						copyBtn.classList.remove('is-copied');
						copyBtn.replaceChildren();
						copyBtn.insertAdjacentHTML('beforeend', COPY_ICON_SVG);
					}, 1400);
				});
			});
			rowActions.appendChild(copyBtn);

			mainLine.appendChild(rowActions);
			row.appendChild(mainLine);

			if (isOutputOpen) {
				const drawer = document.createElement('div');
				drawer.className = 'hk-cmd-row-drawer';

				if (inputText && outputText) {
					const inputLabel = document.createElement('div');
					inputLabel.className = 'hk-cmd-row-drawer-label';
					inputLabel.textContent = 'Input';
					drawer.appendChild(inputLabel);

					const inputPre = document.createElement('pre');
					inputPre.className = 'hk-cmd-row-drawer-pre';
					inputPre.textContent = inputText;
					drawer.appendChild(inputPre);

					const outputLabel = document.createElement('div');
					outputLabel.className = 'hk-cmd-row-drawer-label';
					outputLabel.textContent = 'Output';
					drawer.appendChild(outputLabel);
				}

				const pre = document.createElement('pre');
				pre.className = 'hk-cmd-row-drawer-pre';
				pre.textContent = outputText || inputText;
				drawer.appendChild(pre);

				row.appendChild(drawer);
			}

			list.appendChild(row);
		}

		root.appendChild(list);
	}

	return {
		element: root,

		hasToolCall(toolCallId: string): boolean {
			return callsById.has(toolCallId);
		},

		upsertToolCall(toolCall: ToolCallViewModel): void {
			if (!callsById.has(toolCall.toolCallId)) {
				callOrder.push(toolCall.toolCallId);
			}
			callsById.set(toolCall.toolCallId, toolCall);
			render();
		},

		removeToolCall(toolCallId: string): boolean {
			if (!callsById.delete(toolCallId)) {
				return callsById.size === 0;
			}
			openOutputIds.delete(toolCallId);
			const idx = callOrder.indexOf(toolCallId);
			if (idx !== -1) {
				callOrder.splice(idx, 1);
			}
			if (callsById.size > 0) {
				render();
				return false;
			}
			return true;
		},
	};
}

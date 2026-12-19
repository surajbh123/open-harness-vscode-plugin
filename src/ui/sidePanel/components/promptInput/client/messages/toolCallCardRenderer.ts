import { getFileBaseName } from '../../../../../../stateStore/context/contextTypes';
import { copyTextToClipboard, stripAnsiCodes } from '../../../harnessOutput/client';
import type { ToolCallViewModel } from '../../config';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';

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

/** Upserts a tool call card inside an assistant turn's `.hk-tool-list` container, preserving drawer state. */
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

	const newCard = renderToolCallCard(toolCall, state, vscode);
	const existing = listEl.querySelector<HTMLElement>(
		`[data-tool-call-id="${CSS.escape(toolCall.toolCallId)}"]`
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

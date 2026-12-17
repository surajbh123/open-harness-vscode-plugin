import { UI_TEXT } from '../../../../../../constants';
import {
	ContextReference,
	formatLineRange,
} from '../../../../../../stateStore/context/contextTypes';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';

/** Formats the compact chip label for a folder, file, or line-range reference. */
function formatChipLabel(item: ContextReference): string {
	if (item.kind === 'lines') {
		return `${item.displayName} : ${formatLineRange(item.startLine, item.endLine)}`;
	}
	return item.displayName;
}

/**
 * Renders lightweight removable context chips inside the prompt composer card
 * whenever the active display mode includes chips (`chips` or `both`).
 */
export function renderCompactContextChips(
	chipsEl: HTMLElement | null,
	state: ComposerState,
	vscode: VsCodeWebviewApi,
	onExpandCards: () => void
): void {
	if (!chipsEl) {
		return;
	}

	chipsEl.replaceChildren();
	const shouldShow =
		state.attachedContext.length > 0 &&
		(state.contextDisplayMode === 'chips' || state.contextDisplayMode === 'both');

	if (!shouldShow) {
		return;
	}

	for (const item of state.attachedContext) {
		const chip = document.createElement('span');
		chip.className = `hk-context-chip hk-context-chip--${item.kind}`;
		chip.dataset.contextId = item.id;
		chip.title =
			item.kind === 'lines'
				? `${item.path} (${formatLineRange(item.startLine, item.endLine)})`
				: item.path;

		const openBtn = document.createElement('button');
		openBtn.type = 'button';
		openBtn.className = 'hk-context-chip-open';
		openBtn.addEventListener('click', () => {
			vscode.postMessage({
				type: 'openContextItem',
				kind: item.kind,
				path: item.path,
				...(item.kind === 'lines'
					? { startLine: item.startLine, endLine: item.endLine }
					: {}),
			});
		});

		if (item.kind === 'image' && item.dataUrlPreview) {
			const thumb = document.createElement('img');
			thumb.className = 'hk-image-thumb';
			thumb.src = item.dataUrlPreview;
			thumb.alt = item.displayName;
			openBtn.appendChild(thumb);
		} else {
			const iconSpan = document.createElement('span');
			iconSpan.className = 'hk-context-chip-icon';
			iconSpan.innerHTML = state.icons[item.kind] ?? '';
			openBtn.appendChild(iconSpan);
		}

		const labelSpan = document.createElement('span');
		labelSpan.className = 'hk-context-chip-label';
		labelSpan.textContent = formatChipLabel(item);
		openBtn.appendChild(labelSpan);

		const removeBtn = document.createElement('button');
		removeBtn.type = 'button';
		removeBtn.className = 'hk-context-chip-remove';
		removeBtn.title = UI_TEXT.CONTEXT_REMOVE_TOOLTIP;
		removeBtn.setAttribute('aria-label', UI_TEXT.CONTEXT_REMOVE_TOOLTIP);
		removeBtn.textContent = '×';
		removeBtn.addEventListener('click', () => {
			vscode.postMessage({
				type: 'removeContextItem',
				itemId: item.id,
			});
		});

		chip.appendChild(openBtn);
		chip.appendChild(removeBtn);
		chipsEl.appendChild(chip);
	}

	if (state.contextDisplayMode === 'chips') {
		const expandBtn = document.createElement('button');
		expandBtn.type = 'button';
		expandBtn.className = 'hk-context-chip-action';
		expandBtn.title = UI_TEXT.CONTEXT_TOGGLE_VIEW_TOOLTIP;
		expandBtn.textContent = UI_TEXT.CONTEXT_EXPAND_LABEL;
		expandBtn.addEventListener('click', onExpandCards);
		chipsEl.appendChild(expandBtn);

		const clearBtn = document.createElement('button');
		clearBtn.type = 'button';
		clearBtn.className = 'hk-context-chip-action hk-context-chip-clear';
		clearBtn.title = UI_TEXT.CONTEXT_CLEAR_ALL_TOOLTIP;
		clearBtn.textContent = UI_TEXT.CONTEXT_CLEAR_ALL;
		clearBtn.addEventListener('click', () => {
			vscode.postMessage({ type: 'clearContextItems' });
		});
		chipsEl.appendChild(clearBtn);
	}
}

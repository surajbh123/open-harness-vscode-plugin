import { UI_TEXT } from '../../../../../../constants';
import {
	ContextReference,
	formatLineRange,
} from '../../../../../../stateStore/context/contextTypes';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';

const MAX_WRAPPED_TWO_ROW_HEIGHT_PX = 52;
const observedContainers = new WeakSet<HTMLElement>();

/** Toggles 2-row horizontal scrolling when wrapped chips would exceed two rows. */
function syncChipsOverflowLayout(chipsEl: HTMLElement): void {
	if (chipsEl.childElementCount === 0) {
		chipsEl.classList.remove('is-overflow-x');
		return;
	}
	chipsEl.classList.remove('is-overflow-x');
	const needsHorizontalScroll = chipsEl.scrollHeight > MAX_WRAPPED_TWO_ROW_HEIGHT_PX;
	chipsEl.classList.toggle('is-overflow-x', needsHorizontalScroll);
}

/** Attaches one-time wheel-to-horizontal-scroll and resize listeners to the chips container. */
function ensureOverflowListeners(chipsEl: HTMLElement): void {
	if (observedContainers.has(chipsEl)) {
		return;
	}
	observedContainers.add(chipsEl);

	chipsEl.addEventListener(
		'wheel',
		(event: WheelEvent) => {
			if (!chipsEl.classList.contains('is-overflow-x')) {
				return;
			}
			if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && chipsEl.scrollWidth > chipsEl.clientWidth) {
				event.preventDefault();
				chipsEl.scrollLeft += event.deltaY;
			}
		},
		{ passive: false }
	);

	if (typeof ResizeObserver !== 'undefined') {
		const observer = new ResizeObserver(() => {
			syncChipsOverflowLayout(chipsEl);
		});
		observer.observe(chipsEl);
	}
}

/** Formats the compact chip label for a folder, file, line-range, or image reference. */
function formatChipLabel(item: ContextReference): string {
	if (item.kind === 'lines') {
		return `${item.displayName} : ${formatLineRange(item.startLine, item.endLine)}`;
	}
	return item.displayName;
}

/** Formats the hover tooltip showing both relative and absolute paths when they differ. */
function formatChipTitle(item: ContextReference): string {
	if (item.kind === 'lines') {
		const range = formatLineRange(item.startLine, item.endLine);
		if (item.relativePath && item.relativePath !== item.path) {
			return `${item.relativePath} (${range})\n${item.path}`;
		}
		return `${item.path} (${range})`;
	}
	if (item.kind === 'file' && item.source === 'pasted') {
		const linesNote = item.lineCount > 0 ? ` (${item.lineCount} lines)` : '';
		return `${item.displayName}${linesNote}\n${item.path}`;
	}
	if (item.relativePath && item.path && item.relativePath !== item.path) {
		return `${item.relativePath}\n${item.path}`;
	}
	return item.path || item.relativePath || item.displayName;
}

/**
 * Renders borderless, removable compact context items inside the prompt composer card.
 * Clicking a name navigates to the referenced file, line range, or folder in VS Code.
 */
export function renderCompactContextChips(
	chipsEl: HTMLElement | null,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): void {
	if (!chipsEl) {
		return;
	}

	chipsEl.replaceChildren();
	if (state.attachedContext.length === 0) {
		chipsEl.classList.remove('is-overflow-x');
		return;
	}

	ensureOverflowListeners(chipsEl);

	for (const item of state.attachedContext) {
		const chip = document.createElement('span');
		chip.className = `hk-context-chip hk-context-chip--${item.kind}`;
		chip.dataset.contextId = item.id;
		chip.title = formatChipTitle(item);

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

		const thumbSrc =
			item.kind === 'image' ? (item.webviewUri ?? item.dataUrlPreview) : undefined;
		if (thumbSrc) {
			const thumb = document.createElement('img');
			thumb.className = 'hk-image-thumb';
			thumb.src = thumbSrc;
			thumb.alt = item.displayName;
			openBtn.appendChild(thumb);
		} else {
			const iconSpan = document.createElement('span');
			iconSpan.className = 'hk-context-chip-icon';
			const iconKey =
				item.kind === 'file' && item.source === 'pasted' ? 'file-text' : item.kind;
			iconSpan.innerHTML = state.icons[iconKey] ?? state.icons[item.kind] ?? '';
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
				conversationId: state.activeConversationId ?? undefined,
				itemId: item.id,
			});
		});

		chip.appendChild(openBtn);
		chip.appendChild(removeBtn);
		chipsEl.appendChild(chip);
	}

	if (state.attachedContext.length > 1) {
		const clearBtn = document.createElement('button');
		clearBtn.type = 'button';
		clearBtn.className = 'hk-context-chip-action hk-context-chip-clear';
		clearBtn.title = UI_TEXT.CONTEXT_CLEAR_ALL_TOOLTIP;
		clearBtn.textContent = UI_TEXT.CONTEXT_CLEAR_ALL;
		clearBtn.addEventListener('click', () => {
			vscode.postMessage({
				type: 'clearContextItems',
				conversationId: state.activeConversationId ?? undefined,
			});
		});
		chipsEl.appendChild(clearBtn);
	}

	syncChipsOverflowLayout(chipsEl);
}

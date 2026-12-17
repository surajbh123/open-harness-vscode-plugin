import { UI_TEXT } from '../../../../../../constants';
import {
	ContextReference,
	formatLineRange,
} from '../../../../../../stateStore/context/contextTypes';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';

/** Formats a smart summary count for the tray header (e.g. `2 files, 1 folder, 1 image`). */
function formatContextSummary(items: readonly ContextReference[]): string {
	let folders = 0;
	let files = 0;
	let lines = 0;
	let images = 0;
	for (const item of items) {
		if (item.kind === 'folder') {
			folders += 1;
		} else if (item.kind === 'lines') {
			lines += 1;
		} else if (item.kind === 'image') {
			images += 1;
		} else {
			files += 1;
		}
	}

	const parts: string[] = [];
	const fileLike = files + lines;
	if (fileLike > 0) {
		parts.push(`${fileLike} ${fileLike === 1 ? 'file' : 'files'}`);
	}
	if (folders > 0) {
		parts.push(`${folders} ${folders === 1 ? 'folder' : 'folders'}`);
	}
	if (images > 0) {
		parts.push(`${images} ${images === 1 ? 'image' : 'images'}`);
	}
	return parts.join(', ');
}

/** Formats the metadata subtitle displayed on a rich context card. */
function formatCardSubtitle(item: ContextReference): string {
	if (item.kind === 'folder') {
		const countText = `${item.fileCount} ${item.fileCount === 1 ? 'file' : 'files'}`;
		return `Folder • ${countText}`;
	}
	if (item.kind === 'lines') {
		const countText = `${item.lineCount} ${item.lineCount === 1 ? 'line' : 'lines'}`;
		return item.snippetPreview
			? `Lines • ${countText} • ${item.snippetPreview}`
			: `Lines • ${countText}`;
	}
	if (item.kind === 'image') {
		const kb = Math.max(1, Math.round(item.byteLength / 1024));
		return `Image • ${kb} KB`;
	}
	if (item.lineCount < 0) {
		return 'File • Binary';
	}
	return `File • ${item.lineCount} ${item.lineCount === 1 ? 'line' : 'lines'}`;
}

/** Builds a single metadata-rich context card with direct IDE navigation and remove action. */
function buildRichCard(
	item: ContextReference,
	icons: Readonly<Record<string, string>>,
	vscode: VsCodeWebviewApi
): HTMLElement {
	const card = document.createElement('div');
	card.className = `hk-context-card hk-context-card--${item.kind}`;
	card.dataset.contextId = item.id;
	card.title =
		item.kind === 'lines'
			? `${item.path} (${formatLineRange(item.startLine, item.endLine)})`
			: item.path;

	const openBtn = document.createElement('button');
	openBtn.type = 'button';
	openBtn.className = 'hk-context-card-main';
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
		thumb.className = 'hk-image-card-thumb';
		thumb.src = item.dataUrlPreview;
		thumb.alt = item.displayName;
		openBtn.appendChild(thumb);
	} else {
		const iconWrap = document.createElement('span');
		iconWrap.className = 'hk-context-card-icon';
		iconWrap.innerHTML = icons[item.kind] ?? '';
		openBtn.appendChild(iconWrap);
	}

	const body = document.createElement('span');
	body.className = 'hk-context-card-body';

	const title = document.createElement('span');
	title.className = 'hk-context-card-title';
	title.textContent =
		item.kind === 'folder'
			? item.relativePath || item.displayName
			: item.kind === 'lines'
				? `${item.displayName} : ${formatLineRange(item.startLine, item.endLine)}`
				: item.displayName;
	body.appendChild(title);

	const subtitle = document.createElement('span');
	subtitle.className = 'hk-context-card-subtitle';
	subtitle.textContent = formatCardSubtitle(item);
	body.appendChild(subtitle);

	openBtn.appendChild(body);

	const removeBtn = document.createElement('button');
	removeBtn.type = 'button';
	removeBtn.className = 'hk-context-card-remove';
	removeBtn.title = UI_TEXT.CONTEXT_REMOVE_TOOLTIP;
	removeBtn.setAttribute('aria-label', UI_TEXT.CONTEXT_REMOVE_TOOLTIP);
	removeBtn.innerHTML = icons.close || '×';
	removeBtn.addEventListener('click', (event) => {
		event.stopPropagation();
		vscode.postMessage({
			type: 'removeContextItem',
			itemId: item.id,
		});
	});

	card.appendChild(openBtn);
	card.appendChild(removeBtn);
	return card;
}

/**
 * Renders the dedicated Attached Context tray above the composer whenever context
 * items are present and the active display mode includes rich cards (`tray` or `both`).
 */
export function renderRichContextTray(
	trayEl: HTMLElement | null,
	state: ComposerState,
	vscode: VsCodeWebviewApi,
	onToggleCompact: () => void
): void {
	if (!trayEl) {
		return;
	}

	const shouldShow =
		state.attachedContext.length > 0 &&
		(state.contextDisplayMode === 'tray' || state.contextDisplayMode === 'both');

	if (!shouldShow) {
		trayEl.classList.add('is-hidden');
		trayEl.replaceChildren();
		return;
	}

	trayEl.classList.remove('is-hidden');
	trayEl.replaceChildren();

	const header = document.createElement('div');
	header.className = 'hk-context-tray-header';

	const titleGroup = document.createElement('div');
	titleGroup.className = 'hk-context-tray-title';

	const clipIcon = document.createElement('span');
	clipIcon.className = 'hk-context-tray-icon';
	clipIcon.innerHTML = state.icons.paperclip ?? '';
	titleGroup.appendChild(clipIcon);

	const label = document.createElement('span');
	label.className = 'hk-context-tray-label';
	label.textContent = `${UI_TEXT.CONTEXT_TRAY_TITLE} (${formatContextSummary(state.attachedContext)})`;
	titleGroup.appendChild(label);

	const actions = document.createElement('div');
	actions.className = 'hk-context-tray-actions';

	const compactBtn = document.createElement('button');
	compactBtn.type = 'button';
	compactBtn.className = 'hk-context-tray-btn';
	compactBtn.title = UI_TEXT.CONTEXT_TOGGLE_VIEW_TOOLTIP;
	compactBtn.textContent = UI_TEXT.CONTEXT_COMPACT_LABEL;
	compactBtn.addEventListener('click', onToggleCompact);
	actions.appendChild(compactBtn);

	const clearBtn = document.createElement('button');
	clearBtn.type = 'button';
	clearBtn.className = 'hk-context-tray-btn hk-context-tray-clear';
	clearBtn.title = UI_TEXT.CONTEXT_CLEAR_ALL_TOOLTIP;
	clearBtn.textContent = UI_TEXT.CONTEXT_CLEAR_ALL;
	clearBtn.addEventListener('click', () => {
		vscode.postMessage({ type: 'clearContextItems' });
	});
	actions.appendChild(clearBtn);

	header.appendChild(titleGroup);
	header.appendChild(actions);

	const cardsStrip = document.createElement('div');
	cardsStrip.className = 'hk-context-cards';
	for (const item of state.attachedContext) {
		cardsStrip.appendChild(buildRichCard(item, state.icons, vscode));
	}

	trayEl.appendChild(header);
	trayEl.appendChild(cardsStrip);
}

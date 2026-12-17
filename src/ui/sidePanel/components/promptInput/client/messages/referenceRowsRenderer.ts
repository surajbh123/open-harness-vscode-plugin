import { UI_TEXT } from '../../../../../../constants';
import {
	ContextReference,
	LinesContextReference,
	formatLineRange,
} from '../../../../../../stateStore/context/contextTypes';
import type { VsCodeWebviewApi } from '../state/composerState';

/** Posts an IDE navigation request for the given context reference. */
function navigateToReference(ref: ContextReference, vscode: VsCodeWebviewApi): void {
	vscode.postMessage({
		type: 'openContextItem',
		kind: ref.kind,
		path: ref.path,
		...(ref.kind === 'lines'
			? { startLine: ref.startLine, endLine: ref.endLine }
			: {}),
	});
}

/** Builds a collapsible inline code preview block for a `lines` reference. */
function buildLinePreviewDrawer(ref: LinesContextReference): HTMLElement {
	const drawer = document.createElement('pre');
	drawer.className = 'hk-ref-preview-drawer is-hidden';

	const code = document.createElement('code');
	code.textContent = ref.lines
		.map((line, index) => `${ref.startLine + index} | ${line}`)
		.join('\n');
	drawer.appendChild(code);

	return drawer;
}

/** Builds a single stacked reference row used either in user summary blocks or quick-action blocks. */
function buildReferenceRow(
	ref: ContextReference,
	variant: 'user' | 'action',
	icons: Readonly<Record<string, string>>,
	vscode: VsCodeWebviewApi
): HTMLElement {
	const wrapper = document.createElement('div');
	wrapper.className = `hk-ref-row-wrap hk-ref-row-wrap--${variant}`;

	const row = document.createElement('div');
	row.className = `hk-ref-row hk-ref-row--${variant} hk-ref-row--${ref.kind}`;
	row.title =
		ref.kind === 'lines'
			? `${ref.path} (${formatLineRange(ref.startLine, ref.endLine)})`
			: ref.path;

	const leftBtn = document.createElement('button');
	leftBtn.type = 'button';
	leftBtn.className = 'hk-ref-row-main';
	leftBtn.addEventListener('click', () => navigateToReference(ref, vscode));

	const iconSpan = document.createElement('span');
	iconSpan.className = `hk-ref-row-icon hk-ref-row-icon--${ref.kind}`;
	iconSpan.innerHTML = icons[ref.kind] ?? '';
	leftBtn.appendChild(iconSpan);

	const labelSpan = document.createElement('span');
	labelSpan.className = 'hk-ref-row-label';
	labelSpan.textContent =
		ref.kind === 'folder'
			? ref.relativePath || ref.displayName
			: ref.kind === 'lines'
				? `${ref.displayName} • ${formatLineRange(ref.startLine, ref.endLine)}`
				: ref.displayName;
	leftBtn.appendChild(labelSpan);

	if (variant === 'user') {
		const badge = document.createElement('span');
		badge.className = `hk-ref-row-badge hk-ref-row-badge--${ref.kind}`;
		badge.textContent =
			ref.kind === 'folder' ? 'Folder' : ref.kind === 'lines' ? 'Lines' : 'File';
		leftBtn.appendChild(badge);
	}

	const actionBtn = document.createElement('button');
	actionBtn.type = 'button';
	actionBtn.className = 'hk-ref-row-action';

	const actionText = document.createElement('span');
	if (ref.kind === 'folder') {
		actionText.textContent =
			variant === 'action' ? UI_TEXT.ACTION_JUMP_TO_FOLDER : UI_TEXT.ACTION_JUMP_SHORT;
	} else if (ref.kind === 'lines') {
		actionText.textContent =
			variant === 'action' ? UI_TEXT.ACTION_PREVIEW_LINES : UI_TEXT.ACTION_PREVIEW_SHORT;
	} else {
		actionText.textContent = UI_TEXT.ACTION_OPEN;
	}
	actionBtn.appendChild(actionText);

	const arrowSpan = document.createElement('span');
	arrowSpan.className = 'hk-ref-row-arrow';
	arrowSpan.innerHTML = icons['arrow-up-right'] ?? '↗';
	actionBtn.appendChild(arrowSpan);

	let drawerEl: HTMLElement | undefined;
	if (ref.kind === 'lines' && ref.lines.length > 0) {
		drawerEl = buildLinePreviewDrawer(ref);
		actionBtn.addEventListener('click', () => {
			if (drawerEl) {
				const wasHidden = drawerEl.classList.contains('is-hidden');
				drawerEl.classList.toggle('is-hidden', !wasHidden);
			}
		});
	} else {
		actionBtn.addEventListener('click', () => navigateToReference(ref, vscode));
	}

	row.appendChild(leftBtn);
	row.appendChild(actionBtn);
	wrapper.appendChild(row);
	if (drawerEl) {
		wrapper.appendChild(drawerEl);
	}
	return wrapper;
}

/** Renders compact stacked reference summary rows below a submitted user prompt. */
export function renderUserContextRows(
	items: readonly ContextReference[],
	icons: Readonly<Record<string, string>>,
	vscode: VsCodeWebviewApi
): HTMLElement {
	const container = document.createElement('div');
	container.className = 'hk-message-ref-rows hk-message-ref-rows--user';
	for (const item of items) {
		container.appendChild(buildReferenceRow(item, 'user', icons, vscode));
	}
	return container;
}

/** Renders full-width quick-action reference rows (`Jump to folder ↗`, `Open ↗`, `Preview lines ↗`). */
export function renderQuickActionRows(
	items: readonly ContextReference[],
	icons: Readonly<Record<string, string>>,
	vscode: VsCodeWebviewApi
): HTMLElement {
	const container = document.createElement('div');
	container.className = 'hk-message-ref-rows hk-message-ref-rows--action';
	for (const item of items) {
		container.appendChild(buildReferenceRow(item, 'action', icons, vscode));
	}
	return container;
}

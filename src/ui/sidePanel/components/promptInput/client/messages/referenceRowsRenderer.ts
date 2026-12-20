import { UI_TEXT } from '../../../../../../constants';
import {
	ContextReference,
	ImageContextReference,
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

/** Formats the compact display label for a context reference. */
function formatReferenceLabel(ref: ContextReference): string {
	if (ref.kind === 'folder') {
		return ref.relativePath || ref.displayName;
	}
	if (ref.kind === 'lines') {
		return `${ref.displayName} • ${formatLineRange(ref.startLine, ref.endLine)}`;
	}
	return ref.displayName;
}

/** Formats the hover tooltip showing both relative and absolute paths when they differ. */
function formatReferenceTitle(ref: ContextReference): string {
	if (ref.kind === 'lines') {
		const range = formatLineRange(ref.startLine, ref.endLine);
		if (ref.relativePath && ref.relativePath !== ref.path) {
			return `${ref.relativePath} (${range})\n${ref.path}`;
		}
		return `${ref.path} (${range})`;
	}
	if (ref.relativePath && ref.path && ref.relativePath !== ref.path) {
		return `${ref.relativePath}\n${ref.path}`;
	}
	return ref.path || ref.relativePath || ref.displayName;
}

/** Resolves the trusted SVG icon markup for a compact user context pill. */
function getUserPillIconMarkup(
	ref: ContextReference,
	icons: Readonly<Record<string, string>>
): string {
	if (ref.kind === 'lines') {
		return icons['file-text'] ?? icons.lines ?? '';
	}
	if (ref.kind === 'file') {
		if (ref.source === 'pasted') {
			return icons['file-text'] ?? icons.file ?? '';
		}
		return icons.file ?? icons['file-text'] ?? '';
	}
	return icons[ref.kind] ?? '';
}

/** Builds a compact clickable context pill that navigates to the item in VS Code. */
function buildUserContextPill(
	ref: ContextReference,
	icons: Readonly<Record<string, string>>,
	vscode: VsCodeWebviewApi
): HTMLButtonElement {
	const pill = document.createElement('button');
	pill.type = 'button';
	pill.className = `hk-user-context-pill hk-user-context-pill--${ref.kind}`;
	pill.title = formatReferenceTitle(ref);
	pill.addEventListener('click', () => navigateToReference(ref, vscode));

	const thumbSrc = ref.kind === 'image' ? (ref.webviewUri ?? ref.dataUrlPreview) : undefined;
	if (thumbSrc) {
		const thumb = document.createElement('img');
		thumb.className = 'hk-user-context-pill-thumb';
		thumb.src = thumbSrc;
		thumb.alt = ref.displayName;
		pill.appendChild(thumb);
	} else {
		const iconSpan = document.createElement('span');
		iconSpan.className = `hk-user-context-pill-icon hk-user-context-pill-icon--${ref.kind}`;
		iconSpan.setAttribute('aria-hidden', 'true');
		iconSpan.innerHTML = getUserPillIconMarkup(ref, icons);
		pill.appendChild(iconSpan);
	}

	const labelSpan = document.createElement('span');
	labelSpan.className = 'hk-user-context-pill-label';
	labelSpan.textContent = formatReferenceLabel(ref);
	pill.appendChild(labelSpan);

	const arrowSpan = document.createElement('span');
	arrowSpan.className = 'hk-user-context-pill-arrow';
	arrowSpan.setAttribute('aria-hidden', 'true');
	arrowSpan.innerHTML = icons['arrow-up-right'] ?? '↗';
	pill.appendChild(arrowSpan);

	return pill;
}

/** Builds a compact thumbnail strip for image attachments rendered inside a submitted user bubble. */
function buildUserImageStrip(
	images: readonly ImageContextReference[],
	icons: Readonly<Record<string, string>>,
	vscode: VsCodeWebviewApi
): HTMLElement {
	const strip = document.createElement('div');
	strip.className = 'hk-user-image-strip';

	for (const img of images) {
		const card = document.createElement('button');
		card.type = 'button';
		card.className = img.missing
			? 'hk-user-image-card hk-user-image-card--missing'
			: 'hk-user-image-card';
		card.title = img.missing
			? `${img.displayName} (image file missing)`
			: formatReferenceTitle(img);
		if (!img.missing && img.path) {
			card.addEventListener('click', () => navigateToReference(img, vscode));
		} else {
			card.disabled = true;
		}

		const thumbSrc = img.webviewUri ?? img.dataUrlPreview;
		if (!img.missing && thumbSrc) {
			const el = document.createElement('img');
			el.className = 'hk-user-image-card-img';
			el.src = thumbSrc;
			el.alt = img.displayName;
			card.appendChild(el);
		} else {
			const fallback = document.createElement('span');
			fallback.className = 'hk-user-image-card-fallback';
			fallback.innerHTML = icons.image ?? '';
			card.appendChild(fallback);
		}
		strip.appendChild(card);
	}

	return strip;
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

/** Builds a full-width quick-action reference row with navigation and optional line preview drawer. */
function buildQuickActionRow(
	ref: ContextReference,
	icons: Readonly<Record<string, string>>,
	vscode: VsCodeWebviewApi
): HTMLElement {
	const wrapper = document.createElement('div');
	wrapper.className = 'hk-ref-row-wrap hk-ref-row-wrap--action';

	const row = document.createElement('div');
	row.className = `hk-ref-row hk-ref-row--action hk-ref-row--${ref.kind}`;
	row.title = formatReferenceTitle(ref);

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
	labelSpan.textContent = formatReferenceLabel(ref);
	leftBtn.appendChild(labelSpan);

	const actionBtn = document.createElement('button');
	actionBtn.type = 'button';
	actionBtn.className = 'hk-ref-row-action';

	const actionText = document.createElement('span');
	if (ref.kind === 'folder') {
		actionText.textContent = UI_TEXT.ACTION_JUMP_TO_FOLDER;
	} else if (ref.kind === 'lines') {
		actionText.textContent = UI_TEXT.ACTION_PREVIEW_LINES;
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

/**
 * Renders a compact `Context (N)` header and wrapping pill grid below a submitted
 * user prompt so attached files, line ranges, folders, and images stay scannable.
 */
export function renderUserContextRows(
	items: readonly ContextReference[],
	icons: Readonly<Record<string, string>>,
	vscode: VsCodeWebviewApi
): HTMLElement {
	const container = document.createElement('div');
	container.className = 'hk-message-ref-rows hk-message-ref-rows--user';

	const header = document.createElement('div');
	header.className = 'hk-user-context-header';

	const headerIcon = document.createElement('span');
	headerIcon.className = 'hk-user-context-header-icon';
	headerIcon.setAttribute('aria-hidden', 'true');
	headerIcon.innerHTML = icons.paperclip ?? '';
	header.appendChild(headerIcon);

	const headerLabel = document.createElement('span');
	headerLabel.className = 'hk-user-context-header-label';
	headerLabel.textContent = `${UI_TEXT.MESSAGE_CONTEXT_LABEL} (${items.length})`;
	header.appendChild(headerLabel);

	const images = items.filter((item): item is ImageContextReference => item.kind === 'image');
	if (images.length > 0) {
		container.appendChild(buildUserImageStrip(images, icons, vscode));
	}

	const pillsGrid = document.createElement('div');
	pillsGrid.className = 'hk-user-context-pills';
	for (const item of items) {
		pillsGrid.appendChild(buildUserContextPill(item, icons, vscode));
	}

	container.appendChild(header);
	container.appendChild(pillsGrid);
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
		container.appendChild(buildQuickActionRow(item, icons, vscode));
	}
	return container;
}

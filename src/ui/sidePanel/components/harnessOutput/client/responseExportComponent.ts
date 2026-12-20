import type { VsCodeWebviewApi } from '../../promptInput/client/state/composerState';
import { copyTextToClipboard } from './codeBlockComponent';

/** Input options for rendering per-message export and quick-action buttons. */
export interface ResponseExportOptions {
	messageId: string;
	harnessId?: string;
	getRawText: () => string;
	hasExportableContent?: boolean;
	icons: Readonly<Record<string, string>>;
	vscode: VsCodeWebviewApi;
	/** Controls tooltips and host export labels/filenames (`'response'` by default). */
	contentKind?: 'prompt' | 'response';
}

/** Sets button icon + label content safely without interpolating dynamic strings into HTML. */
function setActionButtonContent(
	button: HTMLButtonElement,
	iconSvg: string | undefined,
	label: string
): void {
	button.replaceChildren();
	if (iconSvg) {
		button.insertAdjacentHTML('beforeend', iconSvg);
	}
	const span = document.createElement('span');
	span.textContent = label;
	button.appendChild(span);
}

/**
 * Renders the action buttons bar for a completed assistant response or dispatched
 * user prompt: 1-click Copy, Download as a `.txt` file, and Open Raw in a VS Code
 * editor tab.
 */
export function renderResponseExportActions(options: ResponseExportOptions): HTMLDivElement {
	const actions = document.createElement('div');
	actions.className = 'hk-response-footer-actions';

	const isPrompt = options.contentKind === 'prompt';
	const hasText = options.hasExportableContent ?? options.getRawText().trim().length > 0;

	// 1. Copy text
	const copyBtn = document.createElement('button');
	copyBtn.type = 'button';
	copyBtn.className = 'hk-response-action-btn';
	copyBtn.title = isPrompt ? 'Copy prompt sent to harness' : 'Copy response to clipboard';
	copyBtn.disabled = !hasText;
	setActionButtonContent(copyBtn, options.icons.copy, 'Copy');

	let copyResetTimer: number | undefined;
	copyBtn.addEventListener('click', () => {
		const raw = options.getRawText();
		if (!raw) {
			return;
		}
		void copyTextToClipboard(raw).then((ok) => {
			if (!ok) {
				return;
			}
			copyBtn.classList.add('is-copied');
			setActionButtonContent(copyBtn, options.icons.check, 'Copied');

			if (copyResetTimer !== undefined) {
				window.clearTimeout(copyResetTimer);
			}
			copyResetTimer = window.setTimeout(() => {
				copyBtn.classList.remove('is-copied');
				setActionButtonContent(copyBtn, options.icons.copy, 'Copy');
				copyResetTimer = undefined;
			}, 1600);
		});
	});
	actions.appendChild(copyBtn);

	// 2. Download raw harness prompt/response as .txt via extension host Save dialog
	const downloadBtn = document.createElement('button');
	downloadBtn.type = 'button';
	downloadBtn.className = 'hk-response-action-btn';
	downloadBtn.title = isPrompt
		? 'Download prompt sent to harness as .txt file'
		: 'Download raw harness response as .txt file';
	downloadBtn.disabled = !hasText;
	const downloadLabel = isPrompt ? '.txt' : 'Download .txt';
	const downloadIcon = isPrompt ? undefined : options.icons.download;
	setActionButtonContent(downloadBtn, downloadIcon, downloadLabel);

	let downloadResetTimer: number | undefined;
	downloadBtn.addEventListener('click', () => {
		const raw = options.getRawText();
		options.vscode.postMessage({
			type: 'downloadHarnessResponse',
			messageId: options.messageId,
			...(raw ? { fallbackText: raw } : {}),
			...(options.harnessId ? { harnessId: options.harnessId } : {}),
			...(isPrompt ? { contentKind: 'prompt' as const } : {}),
		});
		downloadBtn.classList.add('is-triggered');
		setActionButtonContent(downloadBtn, options.icons.check, 'Save…');
		if (downloadResetTimer !== undefined) {
			window.clearTimeout(downloadResetTimer);
		}
		downloadResetTimer = window.setTimeout(() => {
			downloadBtn.classList.remove('is-triggered');
			setActionButtonContent(downloadBtn, downloadIcon, downloadLabel);
			downloadResetTimer = undefined;
		}, 1200);
	});
	actions.appendChild(downloadBtn);

	// 3. Open raw harness prompt/response in an untitled VS Code editor tab
	const openRawBtn = document.createElement('button');
	openRawBtn.type = 'button';
	openRawBtn.className = 'hk-response-action-btn hk-response-action-btn--icon-label';
	openRawBtn.title = isPrompt
		? 'Open raw prompt sent to harness in editor'
		: 'Open raw harness response in editor';
	openRawBtn.disabled = !hasText;
	setActionButtonContent(
		openRawBtn,
		isPrompt ? undefined : (options.icons['file-text'] ?? options.icons.file),
		'Raw'
	);
	openRawBtn.addEventListener('click', () => {
		const raw = options.getRawText();
		options.vscode.postMessage({
			type: 'openHarnessResponseInEditor',
			messageId: options.messageId,
			...(raw ? { fallbackText: raw } : {}),
			...(options.harnessId ? { harnessId: options.harnessId } : {}),
			...(isPrompt ? { contentKind: 'prompt' as const } : {}),
		});
	});
	actions.appendChild(openRawBtn);

	return actions;
}

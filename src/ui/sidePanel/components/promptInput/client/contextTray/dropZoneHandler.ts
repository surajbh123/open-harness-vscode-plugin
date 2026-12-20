import type { VsCodeWebviewApi } from '../state/composerState';
import {
	resolveSupportedImageMime,
	stageImageFile,
	stageTextFile,
	type ElectronFile,
} from './attachmentIngestor';

const RASTER_IMAGE_EXT_PATTERN = /\.(?:png|jpe?g|webp|gif)$/i;

/** Parses newline-delimited URI list payloads while skipping `#` comment lines. */
function collectUriLines(raw: string, target: Set<string>): void {
	if (!raw) {
		return;
	}
	for (const line of raw.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (trimmed && !trimmed.startsWith('#')) {
			target.add(trimmed);
		}
	}
}

/** Extracts unique file/folder URI strings from a drag-and-drop `DataTransfer` payload. */
function extractDroppedUris(dataTransfer: DataTransfer | null): string[] {
	if (!dataTransfer) {
		return [];
	}

	const uris = new Set<string>();
	collectUriLines(dataTransfer.getData('application/vnd.code.uri-list'), uris);
	collectUriLines(dataTransfer.getData('text/uri-list'), uris);

	if (uris.size === 0) {
		const resourceUrls = dataTransfer.getData('ResourceURLs');
		if (resourceUrls) {
			try {
				const parsed = JSON.parse(resourceUrls) as unknown;
				if (Array.isArray(parsed)) {
					for (const entry of parsed) {
						if (typeof entry === 'string' && entry.trim()) {
							uris.add(entry.trim());
						}
					}
				}
			} catch {
				// Ignore malformed ResourceURLs payloads.
			}
		}
	}

	if (uris.size === 0) {
		const codeFiles = dataTransfer.getData('codefiles');
		if (codeFiles) {
			try {
				const parsed = JSON.parse(codeFiles) as unknown;
				if (Array.isArray(parsed)) {
					for (const entry of parsed) {
						if (typeof entry === 'string' && entry.trim()) {
							uris.add(entry.trim());
						}
					}
				}
			} catch {
				// Ignore malformed codefiles payloads.
			}
		}
	}

	if (uris.size === 0) {
		const codeEditors = dataTransfer.getData('codeeditors');
		if (codeEditors) {
			try {
				const parsed = JSON.parse(codeEditors) as Array<{ resource?: string }>;
				for (const entry of parsed) {
					if (typeof entry?.resource === 'string' && entry.resource.trim()) {
						uris.add(entry.resource.trim());
					}
				}
			} catch {
				// Ignore malformed payloads from unrelated drags.
			}
		}
	}

	if (uris.size === 0) {
		const plain = dataTransfer.getData('text/plain').trim();
		if (plain && (plain.startsWith('file://') || /^[a-zA-Z]:[\\/]/.test(plain) || plain.startsWith('/'))) {
			for (const line of plain.split(/\r?\n/)) {
				const trimmed = line.trim();
				if (trimmed) {
					uris.add(trimmed);
				}
			}
		}
	}

	return Array.from(uris);
}

/** Collects deduplicated `File` objects from both `dataTransfer.files` and `dataTransfer.items`. */
function collectDroppedFiles(dataTransfer: DataTransfer | null): ElectronFile[] {
	if (!dataTransfer) {
		return [];
	}
	const result: ElectronFile[] = [];
	const seen = new Set<string>();
	const pushFile = (file: ElectronFile | null): void => {
		if (!file) {
			return;
		}
		const key = `${file.path ?? ''}|${file.name}|${file.size}|${file.lastModified}`;
		if (seen.has(key)) {
			return;
		}
		seen.add(key);
		result.push(file);
	};

	if (dataTransfer.files) {
		for (let i = 0; i < dataTransfer.files.length; i += 1) {
			pushFile(dataTransfer.files[i] as ElectronFile);
		}
	}
	if (dataTransfer.items) {
		for (let i = 0; i < dataTransfer.items.length; i += 1) {
			const item = dataTransfer.items[i];
			if (item.kind === 'file') {
				pushFile(item.getAsFile() as ElectronFile | null);
			}
		}
	}
	return result;
}

/**
 * Attaches drag-and-drop listeners to `window` (scoped to when `dropTargetEl` is visible)
 * and highlights `highlightEl` (defaulting to `dropTargetEl`) so users can drag files,
 * folders, or images anywhere onto the chat panel to attach them to Zolari's Attached Context.
 */
export function attachContextDropZone(
	dropTargetEl: HTMLElement | null,
	vscode: VsCodeWebviewApi,
	getConversationId?: () => string | undefined,
	highlightEl?: HTMLElement | null
): void {
	if (!dropTargetEl) {
		return;
	}
	const visualTarget = highlightEl ?? dropTargetEl;

	let dragDepth = 0;
	const isDropActive = (): boolean => !dropTargetEl.classList.contains('is-hidden');

	window.addEventListener('dragenter', (event: DragEvent) => {
		if (!isDropActive()) {
			return;
		}
		event.preventDefault();
		dragDepth += 1;
		visualTarget.classList.add('is-drag-over');
	});

	window.addEventListener('dragover', (event: DragEvent) => {
		if (!isDropActive()) {
			return;
		}
		event.preventDefault();
		if (event.dataTransfer) {
			event.dataTransfer.dropEffect = 'copy';
		}
		visualTarget.classList.add('is-drag-over');
	});

	window.addEventListener('dragleave', () => {
		dragDepth = Math.max(0, dragDepth - 1);
		if (dragDepth === 0) {
			visualTarget.classList.remove('is-drag-over');
		}
	});

	window.addEventListener('drop', (event: DragEvent) => {
		if (!isDropActive()) {
			return;
		}
		event.preventDefault();
		dragDepth = 0;
		visualTarget.classList.remove('is-drag-over');

		const conversationId = getConversationId?.();
		const extractedUris = extractDroppedUris(event.dataTransfer);
		const uriSet = new Set<string>(extractedUris);
		const stagedImageNames = new Set<string>();
		const files = collectDroppedFiles(event.dataTransfer);

		for (const file of files) {
			const imageMime = resolveSupportedImageMime(file.name, file.type);
			if (imageMime) {
				stageImageFile(file, imageMime, vscode, conversationId, 'dropped-image.png');
				if (file.name) {
					stagedImageNames.add(file.name.toLowerCase());
				}
				continue;
			}
			if (typeof file.path === 'string' && file.path.trim().length > 0) {
				uriSet.add(file.path.trim());
			} else if (extractedUris.length === 0) {
				stageTextFile(file, vscode, conversationId, 'dropped');
			}
		}

		const remainingUris = Array.from(uriSet).filter((uri) => {
			if (stagedImageNames.size === 0) {
				return true;
			}
			const clean = uri.split(/[?#]/)[0];
			const base = clean.split(/[/\\]/).pop()?.toLowerCase() ?? '';
			return !(RASTER_IMAGE_EXT_PATTERN.test(base) && stagedImageNames.has(base));
		});

		if (remainingUris.length > 0) {
			vscode.postMessage({
				type: 'attachDroppedUris',
				conversationId,
				uris: remainingUris,
			});
		}
	});
}

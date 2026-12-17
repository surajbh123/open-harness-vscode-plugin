import type { VsCodeWebviewApi } from '../state/composerState';

/** Extracts unique file/folder URI strings from a drag-and-drop `DataTransfer` payload. */
function extractDroppedUris(dataTransfer: DataTransfer | null): string[] {
	if (!dataTransfer) {
		return [];
	}

	const uris = new Set<string>();
	const uriList = dataTransfer.getData('text/uri-list');
	if (uriList) {
		for (const line of uriList.split(/\r?\n/)) {
			const trimmed = line.trim();
			if (trimmed && !trimmed.startsWith('#')) {
				uris.add(trimmed);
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

/**
 * Attaches drag-and-drop listeners to the composer container so users can drag
 * files or folders directly from VS Code Explorer into Zolari's Attached Context.
 */
export function attachContextDropZone(
	dropZoneEl: HTMLElement | null,
	vscode: VsCodeWebviewApi
): void {
	if (!dropZoneEl) {
		return;
	}

	let dragDepth = 0;

	dropZoneEl.addEventListener('dragenter', (event: DragEvent) => {
		event.preventDefault();
		dragDepth += 1;
		dropZoneEl.classList.add('is-drag-over');
	});

	dropZoneEl.addEventListener('dragover', (event: DragEvent) => {
		event.preventDefault();
		if (event.dataTransfer) {
			event.dataTransfer.dropEffect = 'copy';
		}
		dropZoneEl.classList.add('is-drag-over');
	});

	dropZoneEl.addEventListener('dragleave', () => {
		dragDepth = Math.max(0, dragDepth - 1);
		if (dragDepth === 0) {
			dropZoneEl.classList.remove('is-drag-over');
		}
	});

	dropZoneEl.addEventListener('drop', (event: DragEvent) => {
		event.preventDefault();
		dragDepth = 0;
		dropZoneEl.classList.remove('is-drag-over');

		const uris = extractDroppedUris(event.dataTransfer);
		if (uris.length > 0) {
			vscode.postMessage({
				type: 'attachDroppedUris',
				uris,
			});
		}
	});
}

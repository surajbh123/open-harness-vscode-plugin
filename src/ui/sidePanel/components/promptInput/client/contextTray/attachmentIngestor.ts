import { COMPOSER_LIMITS } from '../../../../../../constants';
import type { ImageContextMimeType } from '../../../../../../stateStore/context/contextTypes';
import type { VsCodeWebviewApi } from '../state/composerState';

/** Supported raster image MIME types accepted by clipboard paste and drag-and-drop. */
export const SUPPORTED_IMAGE_MIME_TYPES = new Set<ImageContextMimeType>([
	'image/png',
	'image/jpeg',
	'image/webp',
	'image/gif',
]);

/** Optional Electron-exposed filesystem path property on pasted or dropped `File` objects. */
export interface ElectronFile extends File {
	readonly path?: string;
}

/** Maps a supported raster image MIME type to its canonical lowercase filename extension. */
export function imageMimeToExt(mimeType: ImageContextMimeType): string {
	switch (mimeType) {
		case 'image/jpeg':
			return 'jpg';
		case 'image/webp':
			return 'webp';
		case 'image/gif':
			return 'gif';
		case 'image/png':
		default:
			return 'png';
	}
}

/** Infers a supported raster image MIME type from a filename extension, if recognized. */
export function inferImageMimeFromName(fileName?: string): ImageContextMimeType | undefined {
	if (!fileName) {
		return undefined;
	}
	const lower = fileName.toLowerCase();
	if (lower.endsWith('.png')) {
		return 'image/png';
	}
	if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
		return 'image/jpeg';
	}
	if (lower.endsWith('.webp')) {
		return 'image/webp';
	}
	if (lower.endsWith('.gif')) {
		return 'image/gif';
	}
	return undefined;
}

/** Resolves a supported raster image MIME type synchronously from MIME candidates or filename. */
export function resolveSupportedImageMime(
	fileName?: string,
	...mimeCandidates: Array<string | undefined>
): ImageContextMimeType | undefined {
	for (const candidate of mimeCandidates) {
		if (candidate && SUPPORTED_IMAGE_MIME_TYPES.has(candidate as ImageContextMimeType)) {
			return candidate as ImageContextMimeType;
		}
	}
	return inferImageMimeFromName(fileName);
}

/** Counts lines in a text payload without allocating an array of substrings. */
function countTextLines(text: string): number {
	if (!text) {
		return 0;
	}
	let lines = 1;
	for (let i = 0; i < text.length; i += 1) {
		if (text.charCodeAt(i) === 10) {
			lines += 1;
		}
	}
	return lines;
}

/** Reads a binary image `File` as a base64 data URL and posts `attachImageData` to the host. */
export function stageImageFile(
	file: File,
	mimeType: ImageContextMimeType,
	vscode: VsCodeWebviewApi,
	conversationId?: string,
	fallbackName?: string
): void {
	const displayName = file.name || fallbackName || `image-${Date.now()}.${imageMimeToExt(mimeType)}`;
	const reader = new FileReader();
	reader.onload = () => {
		if (typeof reader.result !== 'string') {
			return;
		}
		vscode.postMessage({
			type: 'attachImageData',
			conversationId,
			displayName,
			mimeType,
			base64Data: reader.result,
		});
	};
	reader.readAsDataURL(file);
}

/** Reads a sandboxed non-image text `File` (lacking a local disk path) and posts `attachDroppedFileData`. */
export function stageTextFile(
	file: File,
	vscode: VsCodeWebviewApi,
	conversationId?: string,
	fallbackPrefix = 'dropped'
): void {
	if (file.size === 0 || file.size > COMPOSER_LIMITS.MAX_PASTED_TEXT_BYTES) {
		return;
	}
	const displayName = file.name || `${fallbackPrefix}-${Date.now()}.txt`;
	const reader = new FileReader();
	reader.onload = () => {
		if (
			typeof reader.result !== 'string' ||
			reader.result.length === 0 ||
			reader.result.includes('\u0000')
		) {
			return;
		}
		vscode.postMessage({
			type: 'attachDroppedFileData',
			conversationId,
			displayName,
			content: reader.result,
		});
	};
	reader.readAsText(file);
}

/**
 * Handles `paste` events on the prompt composer textarea:
 * 1. Clipboard images (`clipboardData.items` / `clipboardData.files`) -> `attachImageData`.
 * 2. Copied files/URIs from Explorer (`Ctrl+C` -> `Ctrl+V`) -> `attachDroppedUris` / `attachDroppedFileData`.
 * 3. Large plain-text pastes exceeding `COMPOSER_LIMITS` -> `attachPastedText` (auto-file).
 *
 * Returns `true` when the paste was intercepted and handled as an attachment.
 */
export function handleComposerPaste(
	event: ClipboardEvent,
	vscode: VsCodeWebviewApi,
	conversationId?: string
): boolean {
	const clipboard = event.clipboardData;
	if (!clipboard) {
		return false;
	}

	// Capture DataTransferItem/File metadata synchronously — Chromium clears DataTransferItem.type after paste returns.
	const imageEntries: Array<{
		file: File;
		mimeType: ImageContextMimeType;
		fallbackName: string;
	}> = [];

	const items = clipboard.items;
	if (items) {
		for (let i = 0; i < items.length; i += 1) {
			const item = items[i];
			if (item.kind !== 'file') {
				continue;
			}
			const file = item.getAsFile();
			if (!file) {
				continue;
			}
			const mimeType = resolveSupportedImageMime(file.name, item.type, file.type);
			if (!mimeType) {
				continue;
			}
			imageEntries.push({
				file,
				mimeType,
				fallbackName: `screenshot-${Date.now()}.${imageMimeToExt(mimeType)}`,
			});
		}
	}

	if (imageEntries.length === 0 && clipboard.files && clipboard.files.length > 0) {
		for (let i = 0; i < clipboard.files.length; i += 1) {
			const file = clipboard.files[i];
			const mimeType = resolveSupportedImageMime(file.name, file.type);
			if (!mimeType) {
				continue;
			}
			imageEntries.push({
				file,
				mimeType,
				fallbackName: `screenshot-${Date.now()}.${imageMimeToExt(mimeType)}`,
			});
		}
	}

	if (imageEntries.length > 0) {
		event.preventDefault();
		for (const entry of imageEntries) {
			stageImageFile(entry.file, entry.mimeType, vscode, conversationId, entry.fallbackName);
		}
		return true;
	}

	// Handle copied non-image files from Explorer (`Ctrl+C` -> `Ctrl+V`).
	const clipboardUriList =
		clipboard.getData('application/vnd.code.uri-list') || clipboard.getData('text/uri-list');
	if (clipboardUriList) {
		const uris = clipboardUriList
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter((line) => line.length > 0 && !line.startsWith('#'));
		if (uris.length > 0) {
			event.preventDefault();
			vscode.postMessage({
				type: 'attachDroppedUris',
				conversationId,
				uris,
			});
			return true;
		}
	}

	if (clipboard.files && clipboard.files.length > 0) {
		const filePaths: string[] = [];
		const textFiles: File[] = [];
		for (let i = 0; i < clipboard.files.length; i += 1) {
			const file = clipboard.files[i] as ElectronFile;
			if (typeof file.path === 'string' && file.path.trim().length > 0) {
				filePaths.push(file.path.trim());
			} else if (file.size > 0 && file.size <= COMPOSER_LIMITS.MAX_PASTED_TEXT_BYTES) {
				textFiles.push(file);
			}
		}
		if (filePaths.length > 0 || textFiles.length > 0) {
			event.preventDefault();
			if (filePaths.length > 0) {
				vscode.postMessage({
					type: 'attachDroppedUris',
					conversationId,
					uris: filePaths,
				});
			}
			for (const file of textFiles) {
				stageTextFile(file, vscode, conversationId, 'pasted');
			}
			return true;
		}
	}

	const pastedText = clipboard.getData('text/plain');
	if (
		pastedText &&
		(pastedText.length >= COMPOSER_LIMITS.LARGE_PASTE_CHAR_THRESHOLD ||
			countTextLines(pastedText) >= COMPOSER_LIMITS.LARGE_PASTE_LINE_THRESHOLD)
	) {
		event.preventDefault();
		vscode.postMessage({
			type: 'attachPastedText',
			conversationId,
			text: pastedText,
		});
		return true;
	}

	return false;
}

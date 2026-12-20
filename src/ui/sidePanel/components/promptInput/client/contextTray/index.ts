import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';
import { renderCompactContextChips } from './compactChipsRenderer';

export {
	SUPPORTED_IMAGE_MIME_TYPES,
	handleComposerPaste,
	imageMimeToExt,
	inferImageMimeFromName,
	resolveSupportedImageMime,
	stageImageFile,
	stageTextFile,
	type ElectronFile,
} from './attachmentIngestor';
export { renderCompactContextChips } from './compactChipsRenderer';
export { attachContextDropZone } from './dropZoneHandler';

/** Renders attached context items as compact removable chips inside the prompt composer. */
export function renderAttachedContext(
	chipsEl: HTMLElement | null,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): void {
	renderCompactContextChips(chipsEl, state, vscode);
}

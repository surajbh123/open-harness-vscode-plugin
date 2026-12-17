import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';
import { renderCompactContextChips } from './compactChipsRenderer';
import { attachContextDropZone } from './dropZoneHandler';
import { renderRichContextTray } from './richCardsRenderer';

export { renderCompactContextChips } from './compactChipsRenderer';
export { attachContextDropZone } from './dropZoneHandler';
export { renderRichContextTray } from './richCardsRenderer';

/** Renders both the Attached Context tray and compact composer chips according to the active display mode. */
export function renderAttachedContext(
	trayEl: HTMLElement | null,
	chipsEl: HTMLElement | null,
	state: ComposerState,
	vscode: VsCodeWebviewApi
): void {
	const toggleToCompact = () => {
		state.contextDisplayMode = 'chips';
		renderAttachedContext(trayEl, chipsEl, state, vscode);
	};
	const toggleToCards = () => {
		state.contextDisplayMode = 'tray';
		renderAttachedContext(trayEl, chipsEl, state, vscode);
	};

	renderRichContextTray(trayEl, state, vscode, toggleToCompact);
	renderCompactContextChips(chipsEl, state, vscode, toggleToCards);
}

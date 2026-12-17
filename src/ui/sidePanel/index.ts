import * as vscode from 'vscode';
import { LineStore } from '../../stateStore/lineStore';
import { MessageStore } from '../../stateStore/messageStore';
import { logger } from '../../utils/logger/logger';
import { ZolariSidePanelProvider } from './sidePanelProvider';

export const SIDE_PANEL_CONTAINER_ID = 'zolari-side-panel';
export const SIDE_PANEL_VIEW_ID = 'Zolari.sidePanelView';
export const SIDE_PANEL_FOCUS_COMMAND = `${SIDE_PANEL_VIEW_ID}.focus`;
export const SIDE_PANEL_CLOSE_COMMAND = 'workbench.action.closeAuxiliaryBar';

let activeSidePanelProvider: ZolariSidePanelProvider | undefined;

export interface SidePanelOptions {
	chatSelectionStore?: LineStore;
	bookmarkStore?: LineStore;
}

export { LineStore, SelectedLineChunk } from '../../stateStore/lineStore';
export { MessageStore, PromptOptionValue, UserMessage } from '../../stateStore/messageStore';
export {
	DEFAULT_PROMPT_INPUT_CONFIG,
	PromptHeaderHint,
	PromptInputConfig,
	PromptOptionItem,
	PromptOptionVariant,
} from './components/promptInput';
export {
	DEFAULT_TOP_BAR_CONFIG,
	TopBarConfig,
	TopBarItem,
	TopBarItemVariant,
} from './components/topBar';
export { ZolariSidePanelProvider } from './sidePanelProvider';

/**
 * Registers the Zolari Secondary Side Bar webview provider with a session-scoped
 * {@link MessageStore} and optional selection {@link LineStore} instances via
 * `vscode.window.registerWebviewViewProvider` with `retainContextWhenHidden` enabled
 * so UI state persists across tab switches. Attaches the registration disposable to
 * `context.subscriptions` for automatic cleanup on unload.
 *
 * @example
 * const provider = registerSidePanel(context);
 */
export function registerSidePanel(
	context: vscode.ExtensionContext,
	options: SidePanelOptions = {}
): ZolariSidePanelProvider {
	const messageStore = new MessageStore();
	const provider = new ZolariSidePanelProvider(
		context.extensionUri,
		messageStore,
		undefined,
		undefined,
		options.chatSelectionStore,
		options.bookmarkStore
	);

	const providerDisposable = vscode.window.registerWebviewViewProvider(
		SIDE_PANEL_VIEW_ID,
		provider,
		{
			webviewOptions: {
				retainContextWhenHidden: true,
			},
		}
	);

	activeSidePanelProvider = provider;

	context.subscriptions.push(providerDisposable, {
		dispose: () => {
			if (activeSidePanelProvider === provider) {
				activeSidePanelProvider = undefined;
			}
		},
	});
	logger.debug('ui:sidePanel', 'Registered Zolari side panel provider', {
		containerId: SIDE_PANEL_CONTAINER_ID,
		viewId: SIDE_PANEL_VIEW_ID,
	});

	return provider;
}

/** Opens VS Code's Secondary Side Bar if collapsed and focuses the Zolari view tab. */
export async function openSidePanel(): Promise<void> {
	logger.debug('ui:sidePanel', 'Opening Zolari side panel', {
		command: SIDE_PANEL_FOCUS_COMMAND,
	});
	await vscode.commands.executeCommand(SIDE_PANEL_FOCUS_COMMAND);
}

/** Closes VS Code's Secondary Side Bar hosting the Zolari view. */
export async function closeSidePanel(): Promise<void> {
	logger.debug('ui:sidePanel', 'Closing Zolari side panel', {
		command: SIDE_PANEL_CLOSE_COMMAND,
	});
	await vscode.commands.executeCommand(SIDE_PANEL_CLOSE_COMMAND);
}

/**
 * Toggles the Zolari Secondary Side Bar view: closes the Secondary Side Bar when
 * Zolari is currently visible, otherwise opens and focuses the Zolari view.
 */
export async function toggleSidePanel(): Promise<void> {
	if (activeSidePanelProvider?.isVisible()) {
		await closeSidePanel();
		return;
	}

	await openSidePanel();
}

import * as vscode from 'vscode';
import { MessageStore } from '../../stateStore/messageStore';
import { logger } from '../../utils/logger/logger';
import { HarnessKitSidePanelProvider } from './sidePanelProvider';

export const SIDE_PANEL_CONTAINER_ID = 'harnesskit-side-panel';
export const SIDE_PANEL_VIEW_ID = 'HarnessKit.sidePanelView';
export const SIDE_PANEL_FOCUS_COMMAND = `${SIDE_PANEL_VIEW_ID}.focus`;
export const SIDE_PANEL_CLOSE_COMMAND = 'workbench.action.closeAuxiliaryBar';

let activeSidePanelProvider: HarnessKitSidePanelProvider | undefined;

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
export { HarnessKitSidePanelProvider } from './sidePanelProvider';

/**
 * Registers the HarnessKit Secondary Side Bar webview provider with a session-scoped
 * {@link MessageStore} via `vscode.window.registerWebviewViewProvider` with
 * `retainContextWhenHidden` enabled so UI state persists across tab switches. Attaches
 * the registration disposable to `context.subscriptions` for automatic cleanup on unload.
 *
 * @example
 * const provider = registerSidePanel(context);
 */
export function registerSidePanel(context: vscode.ExtensionContext): HarnessKitSidePanelProvider {
	const messageStore = new MessageStore();
	const provider = new HarnessKitSidePanelProvider(context.extensionUri, messageStore);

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
	logger.debug('ui:sidePanel', 'Registered HarnessKit side panel provider', {
		containerId: SIDE_PANEL_CONTAINER_ID,
		viewId: SIDE_PANEL_VIEW_ID,
	});

	return provider;
}

/** Opens VS Code's Secondary Side Bar if collapsed and focuses the HarnessKit view tab. */
export async function openSidePanel(): Promise<void> {
	logger.debug('ui:sidePanel', 'Opening HarnessKit side panel', {
		command: SIDE_PANEL_FOCUS_COMMAND,
	});
	await vscode.commands.executeCommand(SIDE_PANEL_FOCUS_COMMAND);
}

/** Closes VS Code's Secondary Side Bar hosting the HarnessKit view. */
export async function closeSidePanel(): Promise<void> {
	logger.debug('ui:sidePanel', 'Closing HarnessKit side panel', {
		command: SIDE_PANEL_CLOSE_COMMAND,
	});
	await vscode.commands.executeCommand(SIDE_PANEL_CLOSE_COMMAND);
}

/**
 * Toggles the HarnessKit Secondary Side Bar view: closes the Secondary Side Bar when
 * HarnessKit is currently visible, otherwise opens and focuses the HarnessKit view.
 */
export async function toggleSidePanel(): Promise<void> {
	if (activeSidePanelProvider?.isVisible()) {
		await closeSidePanel();
		return;
	}

	await openSidePanel();
}

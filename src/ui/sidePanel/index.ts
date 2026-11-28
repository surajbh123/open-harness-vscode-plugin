import * as vscode from 'vscode';
import { logger } from '../../utils/logger/logger';
import { HarnessKitSidePanelProvider } from './sidePanelProvider';

export const SIDE_PANEL_CONTAINER_ID = 'harnesskit-side-panel';
export const SIDE_PANEL_VIEW_ID = 'HarnessKit.sidePanelView';
export const SIDE_PANEL_FOCUS_COMMAND = `${SIDE_PANEL_VIEW_ID}.focus`;

export { HarnessKitSidePanelProvider } from './sidePanelProvider';

/**
 * Registers the HarnessKit Secondary Side Bar webview provider via
 * `vscode.window.registerWebviewViewProvider` with `retainContextWhenHidden` enabled
 * so UI state persists across tab switches. Attaches the registration disposable to
 * `context.subscriptions` for automatic cleanup on unload.
 *
 * @example
 * const provider = registerSidePanel(context);
 */
export function registerSidePanel(context: vscode.ExtensionContext): HarnessKitSidePanelProvider {
	const provider = new HarnessKitSidePanelProvider(context.extensionUri);

	const providerDisposable = vscode.window.registerWebviewViewProvider(
		SIDE_PANEL_VIEW_ID,
		provider,
		{
			webviewOptions: {
				retainContextWhenHidden: true,
			},
		}
	);

	context.subscriptions.push(providerDisposable);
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

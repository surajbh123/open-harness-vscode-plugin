import * as vscode from 'vscode';
import { logger } from '../../utils/logger/logger';
import { createLauncherStatusBarItem } from './statusBar';

export const OPEN_WINDOW_COMMAND = 'HarnessKit.openWindow';

export {
	STATUS_BAR_ITEM_ID,
	STATUS_BAR_PRIORITY,
	createLauncherStatusBarItem,
} from './statusBar';

/**
 * Registers the HarnessKit plugin launcher UI by wiring {@link OPEN_WINDOW_COMMAND}
 * (used by both the editor title bar logo and the bottom status bar item) and displaying
 * the status bar launcher via {@link createLauncherStatusBarItem}. Attaches all disposables
 * to `context.subscriptions` for automatic cleanup on unload.
 *
 * @example
 * const statusBarItem = registerLauncher(context);
 */
export function registerLauncher(context: vscode.ExtensionContext): vscode.StatusBarItem {
	const commandDisposable = vscode.commands.registerCommand(OPEN_WINDOW_COMMAND, () => {
		try {
			logger.info('ui:launcher', 'HarnessKit launcher triggered');
			vscode.window.showInformationMessage('Thank you');
		} catch (error) {
			logger.error('ui:launcher', 'Failed to handle HarnessKit launcher command', error);
			vscode.window.showErrorMessage('Failed to open HarnessKit.');
		}
	});

	const statusBarItem = createLauncherStatusBarItem(OPEN_WINDOW_COMMAND);

	context.subscriptions.push(commandDisposable, statusBarItem);

	return statusBarItem;
}

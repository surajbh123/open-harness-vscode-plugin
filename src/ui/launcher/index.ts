import * as vscode from 'vscode';
import { logger } from '../../utils/logger/logger';
import { toggleSidePanel } from '../sidePanel';
import { createLauncherStatusBarItem } from './statusBar';

export const OPEN_WINDOW_COMMAND = 'Zolari.openWindow';

export {
	STATUS_BAR_ITEM_ID,
	STATUS_BAR_PRIORITY,
	createLauncherStatusBarItem,
} from './statusBar';

/**
 * Registers the Zolari plugin launcher UI by wiring {@link OPEN_WINDOW_COMMAND}
 * (used by both the editor title bar logo and the bottom status bar item) to toggle
 * the Zolari Secondary Side Bar via {@link toggleSidePanel}, and displaying the
 * status bar launcher via {@link createLauncherStatusBarItem}. Attaches all disposables
 * to `context.subscriptions` for automatic cleanup on unload.
 *
 * @example
 * const statusBarItem = registerLauncher(context);
 */
export function registerLauncher(context: vscode.ExtensionContext): vscode.StatusBarItem {
	const commandDisposable = vscode.commands.registerCommand(OPEN_WINDOW_COMMAND, async () => {
		try {
			logger.info('ui:launcher', 'Zolari launcher triggered');
			await toggleSidePanel();
		} catch (error) {
			logger.error('ui:launcher', 'Failed to handle Zolari launcher command', error);
			vscode.window.showErrorMessage('Failed to toggle Zolari.');
		}
	});

	const statusBarItem = createLauncherStatusBarItem(OPEN_WINDOW_COMMAND);

	context.subscriptions.push(commandDisposable, statusBarItem);

	return statusBarItem;
}

import * as vscode from 'vscode';
import { logger } from '../../utils/logger/logger';

export const STATUS_BAR_ITEM_ID = 'HarnessKit.statusBar';
export const STATUS_BAR_PRIORITY = 200;

/**
 * Creates, configures, and displays the bottom-right HarnessKit status bar launcher item
 * positioned immediately to the left of VS Code's `Ln/Col` indicator.
 * Caller is responsible for pushing the returned item onto `context.subscriptions` for disposal.
 *
 * @example
 * const item = createLauncherStatusBarItem('HarnessKit.openWindow');
 * context.subscriptions.push(item);
 */
export function createLauncherStatusBarItem(commandId?: string): vscode.StatusBarItem {
	const statusBarItem = vscode.window.createStatusBarItem(
		STATUS_BAR_ITEM_ID,
		vscode.StatusBarAlignment.Right,
		STATUS_BAR_PRIORITY
	);

	statusBarItem.name = 'HarnessKit';
	statusBarItem.text = 'HarnessKit';
	statusBarItem.tooltip = 'Toggle HarnessKit';

	if (commandId) {
		statusBarItem.command = commandId;
	}

	statusBarItem.show();
	logger.debug('ui:launcher', 'Created HarnessKit status bar launcher item', {
		id: STATUS_BAR_ITEM_ID,
		priority: STATUS_BAR_PRIORITY,
		commandId,
	});

	return statusBarItem;
}

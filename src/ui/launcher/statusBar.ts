import * as vscode from 'vscode';
import { LOG_SCOPES, STATUS_BAR } from '../../constants';
import { logger } from '../../utils/logger/logger';

export const STATUS_BAR_ITEM_ID = STATUS_BAR.ID;
export const STATUS_BAR_PRIORITY = STATUS_BAR.PRIORITY;

/**
 * Creates, configures, and displays the bottom-right Zolari status bar launcher item
 * positioned immediately to the left of VS Code's `Ln/Col` indicator.
 * Caller is responsible for pushing the returned item onto `context.subscriptions` for disposal.
 *
 * @example
 * const item = createLauncherStatusBarItem('Zolari.openWindow');
 * context.subscriptions.push(item);
 */
export function createLauncherStatusBarItem(commandId?: string): vscode.StatusBarItem {
	const statusBarItem = vscode.window.createStatusBarItem(
		STATUS_BAR_ITEM_ID,
		vscode.StatusBarAlignment.Right,
		STATUS_BAR_PRIORITY
	);

	statusBarItem.name = STATUS_BAR.NAME;
	statusBarItem.text = STATUS_BAR.TEXT;
	statusBarItem.tooltip = STATUS_BAR.TOOLTIP;

	if (commandId) {
		statusBarItem.command = commandId;
	}

	statusBarItem.show();
	logger.debug(LOG_SCOPES.LAUNCHER, 'Created Zolari status bar launcher item', () => ({
		id: STATUS_BAR_ITEM_ID,
		priority: STATUS_BAR_PRIORITY,
		commandId,
	}));

	return statusBarItem;
}

import * as assert from 'assert';
import * as vscode from 'vscode';
import { COMMANDS } from '../../../constants';
import type { HarnessStateSnapshot } from '../../../ui/sidePanel/components/promptInput/config';
import type { IntegrationTestContext } from '../harness/testContext';
import type { AnyHostToWebviewMessage } from '../harness/webviewBridge';

const HANDSHAKE_TIMEOUT_MS = 15_000;

/** Type guard matching outbound `syncHarnessState` messages. */
function isSyncHarnessState(
	message: AnyHostToWebviewMessage
): message is Extract<AnyHostToWebviewMessage, { type: 'syncHarnessState' }> {
	return message.type === 'syncHarnessState';
}

/**
 * Step 1: Opens the Zolari plugin side panel, resolves the webview view,
 * performs the `ready` IPC handshake, and verifies initial state synchronization.
 */
export async function runOpenPluginStep(
	ctx: IntegrationTestContext
): Promise<HarnessStateSnapshot> {
	const startedAt = Date.now();
	ctx.logger.stepStart(1, 'Open Zolari plugin and complete webview handshake');

	// Verify the Zolari openWindow command is registered in the running VS Code host.
	const allCommands = await vscode.commands.getCommands(true);
	const hasOpenWindowCommand = allCommands.includes(COMMANDS.OPEN_WINDOW);
	ctx.logger.info('Step 1', 'Checked VS Code command registration', {
		command: COMMANDS.OPEN_WINDOW,
		registered: hasOpenWindowCommand,
	});

	if (hasOpenWindowCommand) {
		try {
			await vscode.commands.executeCommand(COMMANDS.OPEN_WINDOW);
			ctx.logger.info('Step 1', `Executed VS Code command '${COMMANDS.OPEN_WINDOW}'`);
		} catch (error) {
			ctx.logger.warn('Step 1', `Could not execute '${COMMANDS.OPEN_WINDOW}' in headless host`, {
				error: error instanceof Error ? error.message : String(error),
			});
		}
	}

	// Resolve the isolated side panel provider against our test webview bridge.
	ctx.sidePanelProvider.resolveWebviewView(
		ctx.bridge.webviewView,
		{} as vscode.WebviewViewResolveContext,
		new vscode.CancellationTokenSource().token
	);

	assert.ok(
		ctx.bridge.webviewView.webview.html.length > 0,
		'Expected Zolari side panel webview HTML to be populated after resolveWebviewView.'
	);

	const readyCursor = ctx.bridge.mark();
	ctx.bridge.sendToHost({ type: 'ready' });

	const [initialHarness, , initialBookmarks] = await Promise.all([
		ctx.bridge.waitForMessage(
			isSyncHarnessState,
			HANDSHAKE_TIMEOUT_MS,
			readyCursor,
			'initial syncHarnessState'
		),
		ctx.bridge.waitForMessage(
			(msg): msg is Extract<AnyHostToWebviewMessage, { type: 'syncMessages' }> =>
				msg.type === 'syncMessages',
			HANDSHAKE_TIMEOUT_MS,
			readyCursor,
			'initial syncMessages'
		),
		ctx.bridge.waitForMessage(
			(msg): msg is Extract<AnyHostToWebviewMessage, { type: 'syncBookmarks' }> =>
				msg.type === 'syncBookmarks',
			HANDSHAKE_TIMEOUT_MS,
			readyCursor,
			'initial syncBookmarks'
		),
	]);

	ctx.state.initialHarnessSnapshot = initialHarness;

	const availableHarnesses = initialHarness.availableHarnesses.filter(
		(h) => h.status === 'available'
	);

	ctx.logger.stepDone(1, 'Open Zolari plugin and complete webview handshake', startedAt, {
		htmlLength: ctx.bridge.webviewView.webview.html.length,
		initialCategories: initialBookmarks.categories.map((c) => c.name),
		availableHarnesses: availableHarnesses.map((h) => ({
			id: h.id,
			displayName: h.displayName,
			version: h.version,
		})),
	});

	return initialHarness;
}

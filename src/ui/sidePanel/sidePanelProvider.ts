import * as crypto from 'crypto';
import * as vscode from 'vscode';
import { MessageStore } from '../../stateStore/messageStore';
import { logger } from '../../utils/logger/logger';
import {
	DEFAULT_PROMPT_INPUT_CONFIG,
	ExtensionToWebviewMessage,
	PromptInputConfig,
	WebviewToExtensionMessage,
	getPromptInputMarkup,
	getPromptInputScript,
	getPromptInputStyles,
} from './components/promptInput';
import {
	DEFAULT_TOP_BAR_CONFIG,
	TopBarConfig,
	TopBarExtensionToWebviewMessage,
	TopBarWebviewToExtensionMessage,
	getTopBarMarkup,
	getTopBarScript,
	getTopBarStyles,
} from './components/topBar';

type SidePanelWebviewToExtensionMessage =
	| WebviewToExtensionMessage
	| TopBarWebviewToExtensionMessage;

type SidePanelExtensionToWebviewMessage =
	| ExtensionToWebviewMessage
	| TopBarExtensionToWebviewMessage;

export class HarnessKitSidePanelProvider implements vscode.WebviewViewProvider {
	/** Extension root URI used to scope webview local resource access. */
	private readonly extensionUri: vscode.Uri;

	/** Session-scoped store collecting messages submitted from the side panel. */
	private readonly messageStore: MessageStore;

	/** Active declarative configuration for the bottom prompt composer options. */
	private promptInputConfig: PromptInputConfig;

	/** Active declarative configuration for the customizable top bar title and items. */
	private topBarConfig: TopBarConfig;

	/** Active webview view instance while the side panel is alive. */
	private webviewView?: vscode.WebviewView;

	/** Initializes the side panel provider with the extension URI, message store, and optional UI configs. */
	public constructor(
		extensionUri: vscode.Uri,
		messageStore: MessageStore,
		promptInputConfig: PromptInputConfig = DEFAULT_PROMPT_INPUT_CONFIG,
		topBarConfig: TopBarConfig = DEFAULT_TOP_BAR_CONFIG
	) {
		this.extensionUri = extensionUri;
		this.messageStore = messageStore;
		this.promptInputConfig = promptInputConfig;
		this.topBarConfig = topBarConfig;
	}

	/** Returns the session-scoped message store backing this side panel. */
	public getMessageStore(): MessageStore {
		return this.messageStore;
	}

	/** Returns the active declarative configuration for the side panel top bar. */
	public getTopBarConfig(): TopBarConfig {
		return this.topBarConfig;
	}

	/** Returns whether the HarnessKit side panel webview is currently visible. */
	public isVisible(): boolean {
		return Boolean(this.webviewView?.visible);
	}

	/** Updates the customizable prompt input configuration and syncs it to the active webview. */
	public updatePromptInputConfig(config: PromptInputConfig): void {
		this.promptInputConfig = config;
		this.postToWebview({ type: 'updateConfig', config });
	}

	/** Updates the customizable top bar configuration and syncs it to the active webview. */
	public updateTopBarConfig(config: TopBarConfig): void {
		this.topBarConfig = config;
		this.postToWebview({ type: 'updateTopBarConfig', config });
	}

	/** Programmatically selects an active top bar tab and syncs the selection to the active webview. */
	public setTopBarActiveItem(actionId: string): void {
		this.topBarConfig = {
			...this.topBarConfig,
			items: this.topBarConfig.items.map((item) =>
				item.variant === 'tab' ? { ...item, active: item.id === actionId } : item
			),
		};
		this.postToWebview({ type: 'setTopBarActiveItem', actionId });
	}

	/**
	 * Configures and renders the HarnessKit webview inside VS Code's Secondary Side Bar
	 * when the view becomes visible for the first time. Sets webview script permissions,
	 * applies a nonce-based CSP HTML shell embedding the prompt input component, wires
	 * webview message listeners to {@link MessageStore}, and registers disposal cleanup.
	 *
	 * @example
	 * vscode.window.registerWebviewViewProvider('HarnessKit.sidePanelView', provider);
	 *
	 * @see https://code.visualstudio.com/api/references/vscode-api#WebviewViewProvider
	 */
	public resolveWebviewView(
		webviewView: vscode.WebviewView,
		_context: vscode.WebviewViewResolveContext,
		_token: vscode.CancellationToken
	): void {
		this.webviewView = webviewView;

		webviewView.webview.options = {
			enableScripts: true,
			localResourceRoots: [this.extensionUri],
		};

		webviewView.webview.html = this.getHtmlForWebview(webviewView.webview);

		const messageSubscription = webviewView.webview.onDidReceiveMessage(
			(message: SidePanelWebviewToExtensionMessage) => {
				this.handleWebviewMessage(message);
			}
		);

		webviewView.onDidDispose(() => {
			messageSubscription.dispose();
			this.webviewView = undefined;
			logger.debug('ui:sidePanel', 'HarnessKit side panel view disposed');
		});

		logger.info('ui:sidePanel', 'HarnessKit side panel view resolved');
	}

	/**
	 * Routes incoming messages from the side panel webview to the extension host.
	 * Handles initial message synchronization (`ready`), persists non-empty submissions
	 * in {@link MessageStore} and echoes them back (`sendMessage`), logs toolbar
	 * option interactions (`optionAction`), and syncs top bar actions (`topBarAction`).
	 */
	private handleWebviewMessage(message: SidePanelWebviewToExtensionMessage): void {
		if (!message || typeof message.type !== 'string') {
			return;
		}

		switch (message.type) {
			case 'ready': {
				this.postMessagesSync();
				break;
			}
			case 'sendMessage': {
				const trimmedText = typeof message.text === 'string' ? message.text.trim() : '';
				if (!trimmedText) {
					return;
				}
				const storedMessage = this.messageStore.addMessage(
					trimmedText,
					message.selectedOptions
				);
				logger.info('ui:sidePanel', 'Stored side panel message', {
					id: storedMessage.id,
					text: storedMessage.text,
					totalMessages: this.messageStore.getMessages().length,
					selectedOptions: storedMessage.selectedOptions,
				});
				this.postToWebview({ type: 'messageAdded', message: storedMessage });
				break;
			}
			case 'optionAction': {
				logger.debug('ui:sidePanel', 'Side panel option action', {
					optionId: message.optionId,
					value: message.value,
				});
				break;
			}
			case 'topBarAction': {
				this.syncTopBarItemState(message.actionId, message.active);
				logger.debug('ui:sidePanel', 'Side panel top bar action', {
					actionId: message.actionId,
					active: message.active,
				});
				break;
			}
		}
	}

	/** Synchronizes active tab or toggle state into `topBarConfig` after a user click. */
	private syncTopBarItemState(actionId: string, active?: boolean): void {
		const clickedItem = this.topBarConfig.items.find((item) => item.id === actionId);
		if (!clickedItem) {
			return;
		}

		if (clickedItem.variant === 'tab') {
			this.topBarConfig = {
				...this.topBarConfig,
				items: this.topBarConfig.items.map((item) =>
					item.variant === 'tab' ? { ...item, active: item.id === actionId } : item
				),
			};
		} else if (clickedItem.variant === 'toggle' && typeof active === 'boolean') {
			this.topBarConfig = {
				...this.topBarConfig,
				items: this.topBarConfig.items.map((item) =>
					item.id === actionId ? { ...item, active } : item
				),
			};
		}
	}

	/** Sends all messages currently stored in {@link MessageStore} to the active webview. */
	private postMessagesSync(): void {
		this.postToWebview({
			type: 'syncMessages',
			messages: this.messageStore.getMessages(),
		});
	}

	/** Posts a typed extension-to-webview message when the webview view is active. */
	private postToWebview(message: SidePanelExtensionToWebviewMessage): void {
		if (!this.webviewView) {
			return;
		}
		void this.webviewView.webview.postMessage(message);
	}

	/** Builds the themed HTML shell with a strict Content Security Policy, top bar, and prompt composer. */
	private getHtmlForWebview(webview: vscode.Webview): string {
		const nonce = this.createNonce();

		return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1.0" />
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';" />
	<title>HarnessKit</title>
	<style>
		:root {
			color-scheme: light dark;
		}
		html, body {
			height: 100%;
			margin: 0;
			padding: 0;
		}
		body {
			display: flex;
			flex-direction: column;
			overflow: hidden;
			font-family: var(--vscode-font-family);
			font-size: var(--vscode-font-size);
			color: var(--vscode-foreground);
			background-color: var(--vscode-sideBar-background);
		}
	</style>
	${getTopBarStyles(webview, this.extensionUri)}
	${getPromptInputStyles(webview, this.extensionUri)}
</head>
<body>
	${getTopBarMarkup(this.topBarConfig)}
	${getPromptInputMarkup(this.promptInputConfig)}
	${getTopBarScript(webview, this.extensionUri, nonce, this.topBarConfig)}
	${getPromptInputScript(webview, this.extensionUri, nonce, this.promptInputConfig)}
</body>
</html>`;
	}

	/** Generates a cryptographically random hex nonce for the webview Content Security Policy. */
	private createNonce(): string {
		return crypto.randomBytes(16).toString('hex');
	}
}

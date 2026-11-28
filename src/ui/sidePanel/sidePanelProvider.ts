import * as crypto from 'crypto';
import * as vscode from 'vscode';
import { logger } from '../../utils/logger/logger';

export class HarnessKitSidePanelProvider implements vscode.WebviewViewProvider {
	/** Extension root URI used to scope webview local resource access. */
	private readonly extensionUri: vscode.Uri;

	/** Active webview view instance while the side panel is alive. */
	private webviewView?: vscode.WebviewView;

	/** Initializes the side panel provider with the extension root URI. */
	public constructor(extensionUri: vscode.Uri) {
		this.extensionUri = extensionUri;
	}

	/**
	 * Configures and renders the HarnessKit webview inside VS Code's Secondary Side Bar
	 * when the view becomes visible for the first time. Sets webview script permissions,
	 * applies a nonce-based CSP HTML shell, and registers disposal cleanup so stale view
	 * references are cleared when VS Code destroys the webview.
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

		webviewView.onDidDispose(() => {
			this.webviewView = undefined;
			logger.debug('ui:sidePanel', 'HarnessKit side panel view disposed');
		});

		logger.info('ui:sidePanel', 'HarnessKit side panel view resolved');
	}

	/** Builds the themed HTML shell with a strict Content Security Policy for the side panel webview. */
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
		body {
			margin: 0;
			padding: 16px;
			font-family: var(--vscode-font-family);
			font-size: var(--vscode-font-size);
			color: var(--vscode-foreground);
			background-color: var(--vscode-sideBar-background);
		}
		.header {
			display: flex;
			align-items: center;
			justify-content: space-between;
			padding-bottom: 12px;
			border-bottom: 1px solid var(--vscode-panel-border);
		}
		.title {
			margin: 0;
			font-size: 14px;
			font-weight: 600;
		}
		.description {
			margin: 12px 0 0;
			color: var(--vscode-descriptionForeground);
			line-height: 1.5;
		}
	</style>
</head>
<body>
	<header class="header">
		<h1 class="title">HarnessKit</h1>
	</header>
	<p class="description">HarnessKit side panel is ready.</p>
	<script nonce="${nonce}"></script>
</body>
</html>`;
	}

	/** Generates a cryptographically random hex nonce for the webview Content Security Policy. */
	private createNonce(): string {
		return crypto.randomBytes(16).toString('hex');
	}
}

# `src/ui/sidePanel/sidePanelProvider.ts`

## Purpose
Implements `vscode.WebviewViewProvider` to render and manage the HarnessKit UI inside the Secondary Side Bar webview.

## Exports
- `HarnessKitSidePanelProvider` (implements `vscode.WebviewViewProvider`)

## Class Members
- `private readonly extensionUri: vscode.Uri` — extension root URI used to configure `localResourceRoots`.
- `private webviewView?: vscode.WebviewView` — active webview view reference (cleared on `onDidDispose`) so future features can post messages or update UI state.
- `constructor(extensionUri: vscode.Uri)` — stores `extensionUri`.
- `resolveWebviewView(webviewView: vscode.WebviewView, _context: vscode.WebviewViewResolveContext, _token: vscode.CancellationToken): void` — configures webview options, sets initial HTML content, wires disposal cleanup, and logs resolution.
- `private getHtmlForWebview(webview: vscode.Webview): string` — builds the HTML shell with a strict CSP and VS Code theme CSS variables.
- `private createNonce(): string` — generates a cryptographically random 32-character nonce via `crypto.randomBytes(16).toString('hex')` for the Content Security Policy.

## Behavior
1. When VS Code first displays `HarnessKit.sidePanelView`, `resolveWebviewView` runs:
   - Saves `this.webviewView = webviewView`.
   - Sets `webviewView.webview.options = { enableScripts: true, localResourceRoots: [this.extensionUri] }`.
   - Assigns `webviewView.webview.html = this.getHtmlForWebview(webviewView.webview)`.
   - Registers `webviewView.onDidDispose` to clear `this.webviewView` and log disposal via `logger.debug('ui:sidePanel', ...)`.
   - Logs resolution via `logger.info('ui:sidePanel', 'HarnessKit side panel view resolved')`.
2. Initial HTML renders a minimal, VS Code-themed HarnessKit shell (title header + placeholder body) using native `--vscode-*` CSS variables so it matches light, dark, and high-contrast themes automatically.
3. Enforces a strict `<meta http-equiv="Content-Security-Policy">` header (`default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';`).

## Notes & Edge Cases
- `resolveWebviewView` is called lazily by VS Code the first time the view becomes visible (e.g., when the user clicks the editor title bar `HK` button or the bottom status bar `HarnessKit` link).
- With `retainContextWhenHidden: true` set during registration, switching tabs inside the Secondary Side Bar keeps the webview alive instead of tearing it down on every switch.

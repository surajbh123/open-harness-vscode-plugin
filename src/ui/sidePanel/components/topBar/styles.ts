/** Returns scoped CSS for the customizable side panel top bar, actions, and active tab highlight. */
export function getTopBarStyles(): string {
	return `
		.hk-topbar {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
			min-height: 40px;
			padding: 6px 12px;
			border-bottom: 1px solid var(--vscode-panel-border, rgba(255, 255, 255, 0.1));
			background-color: var(--vscode-sideBar-background);
			box-sizing: border-box;
			flex-shrink: 0;
		}
		.hk-topbar-title {
			margin: 0;
			font-size: 13px;
			font-weight: 600;
			color: var(--vscode-foreground);
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
			min-width: 0;
		}
		.hk-topbar-actions {
			display: flex;
			align-items: center;
			gap: 2px;
			flex-shrink: 0;
		}
		.hk-topbar-btn {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 30px;
			height: 28px;
			padding: 0;
			border: 1px solid transparent;
			border-radius: 7px;
			background: transparent;
			color: var(--vscode-descriptionForeground);
			cursor: pointer;
			transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
		}
		.hk-topbar-btn:hover {
			color: var(--vscode-foreground);
			background-color: var(--vscode-list-hoverBackground, rgba(255, 255, 255, 0.08));
		}
		.hk-topbar-btn:focus-visible {
			outline: 1px solid var(--vscode-focusBorder);
			outline-offset: -1px;
		}
		.hk-topbar-btn.is-active {
			color: var(--vscode-foreground);
			background-color: var(--vscode-toolbar-activeBackground, rgba(255, 255, 255, 0.12));
			border-color: var(--vscode-panel-border, rgba(255, 255, 255, 0.14));
		}
		.hk-topbar-divider {
			width: 1px;
			height: 16px;
			margin: 0 4px;
			background-color: var(--vscode-panel-border, rgba(255, 255, 255, 0.16));
			flex-shrink: 0;
		}
		.hk-topbar-icon {
			width: 16px;
			height: 16px;
			flex-shrink: 0;
		}
	`;
}

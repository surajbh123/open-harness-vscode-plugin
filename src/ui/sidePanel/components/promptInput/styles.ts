/** Returns scoped CSS for the message output list and bottom-pinned prompt composer card. */
export function getPromptInputStyles(): string {
	return `
		.hk-messages {
			flex: 1;
			overflow-y: auto;
			padding: 12px 14px;
			display: flex;
			flex-direction: column;
			gap: 10px;
		}
		.hk-empty-state {
			margin: auto 0;
			text-align: center;
			color: var(--vscode-descriptionForeground);
			font-size: 12px;
			line-height: 1.5;
			opacity: 0.85;
		}
		.hk-message-item {
			align-self: flex-end;
			max-width: 92%;
			padding: 9px 12px;
			border-radius: 10px;
			background-color: var(--vscode-editor-inactiveSelectionBackground, rgba(128, 128, 128, 0.16));
			border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.25));
			color: var(--vscode-foreground);
			white-space: pre-wrap;
			word-break: break-word;
			line-height: 1.45;
		}
		.hk-composer-wrapper {
			padding: 0 12px 12px;
			flex-shrink: 0;
		}
		.hk-composer-outer {
			border-radius: 14px;
			border: 1px solid var(--vscode-panel-border, rgba(255, 255, 255, 0.1));
			background-color: var(--vscode-sideBarSectionHeader-background, rgba(255, 255, 255, 0.03));
			padding: 8px;
			display: flex;
			flex-direction: column;
			gap: 8px;
		}
		.hk-hint-bar {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
			padding: 2px 6px 0;
			font-size: 12px;
			color: var(--vscode-descriptionForeground);
		}
		.hk-hint-bar.is-hidden {
			display: none;
		}
		.hk-hint-left {
			display: flex;
			align-items: center;
			gap: 7px;
			min-width: 0;
		}
		.hk-hint-text {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.hk-status-dot {
			width: 6px;
			height: 6px;
			border-radius: 50%;
			background-color: var(--vscode-testing-iconPassed, #3fb998);
			flex-shrink: 0;
		}
		.hk-shortcut {
			font-size: 11px;
			color: var(--vscode-descriptionForeground);
			opacity: 0.85;
			flex-shrink: 0;
		}
		.hk-composer-card {
			border-radius: 10px;
			border: 1px solid var(--vscode-input-border, rgba(255, 255, 255, 0.12));
			background-color: var(--vscode-input-background, rgba(255, 255, 255, 0.04));
			padding: 10px;
			display: flex;
			flex-direction: column;
			gap: 10px;
		}
		.hk-composer-card:focus-within {
			border-color: var(--vscode-focusBorder, rgba(255, 255, 255, 0.28));
		}
		.hk-top-options {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 6px;
		}
		.hk-top-options:empty {
			display: none;
		}
		.hk-pill {
			display: inline-flex;
			align-items: center;
			gap: 5px;
			height: 26px;
			padding: 0 9px;
			border-radius: 7px;
			border: 1px solid var(--vscode-panel-border, rgba(255, 255, 255, 0.12));
			background-color: var(--vscode-editorWidget-background, rgba(255, 255, 255, 0.05));
			color: var(--vscode-foreground);
			font-family: inherit;
			font-size: 12px;
			cursor: pointer;
			transition: background-color 120ms ease, border-color 120ms ease, opacity 120ms ease;
		}
		.hk-pill:hover {
			background-color: var(--vscode-list-hoverBackground, rgba(255, 255, 255, 0.09));
		}
		.hk-pill.is-active {
			border-color: var(--vscode-focusBorder, rgba(255, 255, 255, 0.25));
		}
		.hk-pill:not(.is-active):not(.hk-pill-dashed) {
			opacity: 0.6;
		}
		.hk-pill-dashed {
			border-style: dashed;
			background-color: transparent;
			color: var(--vscode-descriptionForeground);
		}
		.hk-pill-dashed:hover {
			color: var(--vscode-foreground);
		}
		.hk-textarea {
			width: 100%;
			min-height: 44px;
			max-height: 160px;
			padding: 2px 2px;
			border: none;
			outline: none;
			resize: none;
			background: transparent;
			color: var(--vscode-input-foreground, var(--vscode-foreground));
			font-family: inherit;
			font-size: 13px;
			line-height: 1.45;
			box-sizing: border-box;
		}
		.hk-textarea::placeholder {
			color: var(--vscode-input-placeholderForeground, var(--vscode-descriptionForeground));
		}
		.hk-footer-row {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
		}
		.hk-footer-left,
		.hk-footer-right {
			display: flex;
			align-items: center;
			gap: 6px;
		}
		.hk-dropdown-btn {
			display: inline-flex;
			align-items: center;
			gap: 5px;
			height: 26px;
			padding: 0 6px;
			border: none;
			border-radius: 6px;
			background: transparent;
			color: var(--vscode-descriptionForeground);
			font-family: inherit;
			font-size: 12px;
			cursor: pointer;
		}
		.hk-dropdown-btn:hover {
			color: var(--vscode-foreground);
			background-color: var(--vscode-list-hoverBackground, rgba(255, 255, 255, 0.08));
		}
		.hk-icon-btn {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 28px;
			height: 28px;
			padding: 0;
			border: none;
			border-radius: 6px;
			background: transparent;
			color: var(--vscode-descriptionForeground);
			cursor: pointer;
		}
		.hk-icon-btn:hover {
			color: var(--vscode-foreground);
			background-color: var(--vscode-list-hoverBackground, rgba(255, 255, 255, 0.08));
		}
		.hk-icon-btn.is-active {
			color: var(--vscode-textLink-foreground, #3fb998);
			background-color: var(--vscode-list-hoverBackground, rgba(255, 255, 255, 0.1));
		}
		.hk-send-btn {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 30px;
			height: 30px;
			padding: 0;
			border: none;
			border-radius: 50%;
			background-color: var(--vscode-button-secondaryBackground, rgba(255, 255, 255, 0.12));
			color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
			cursor: pointer;
			transition: background-color 120ms ease, opacity 120ms ease;
		}
		.hk-send-btn:hover:not(:disabled) {
			background-color: var(--vscode-button-background);
			color: var(--vscode-button-foreground);
		}
		.hk-send-btn:disabled {
			opacity: 0.45;
			cursor: default;
		}
		.hk-icon {
			width: 14px;
			height: 14px;
			flex-shrink: 0;
		}
		.hk-chevron {
			width: 12px;
			height: 12px;
			opacity: 0.8;
		}
	`;
}

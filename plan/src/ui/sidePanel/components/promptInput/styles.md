# `src/ui/sidePanel/components/promptInput/styles.ts`, `styles.css` & `styles/*`

## Purpose
Provides feature-segregated, VS Code-themed CSS for the `promptInput` component bundled by `esbuild` from `styles.css` to `dist/webview/promptInput/styles.css` and loaded via `<link>` from `styles.ts`.

## Exports (`styles.ts`)
- `getPromptInputStyles(webview: vscode.Webview, extensionUri: vscode.Uri): string`

## Stylesheet Manifest (`styles.css` → `styles/*`)
- `styles/layout.css`: panel view (`overflow: visible` so composer popovers float above split panes like Bookmarks), scrollable `#message-list`, message bubbles (user & assistant), composer wrapper (`z-index: 40`)/outer/card, hint bar, option pills/dropdowns/icons, textarea, send button, and icon sizes.
- `styles/contextTray.css`: Explorer drag-and-drop overlay styling (`.is-drag-over`, `.hk-drop-overlay`).
- `styles/compactChips.css`: `.hk-context-chips` (with `.is-overflow-x` 2-row horizontal-scroll grid + thin scrollbar when chips exceed 2 rows), borderless removable `.hk-context-chip` items (icon/name + close icon with hover highlight and underline-on-hover navigation), and borderless `Clear All` action.
- `styles/mentionPicker.css`: floating `.hk-mention-picker` popover above the composer, mode header & trigger badge, categorised section headers (`FOLDERS`, `FILES`, `LINES`), active/hover rows, type badges, empty state, and keyboard shortcut footer.
- `styles/optionDropdown.css`: floating `.hk-option-dropdown` popover for Agent / Mode / Model / Effort dropdowns (`box-sizing: border-box` and `overflow-x: hidden` to prevent horizontal scrollbars, header `Refresh` button with spin animation, section headers, per-harness connection status dots, inline circular-arrow test icon buttons with spin state, status-tinted badges, selected checkmarks), disabled `.hk-dropdown-btn` state, top-row dropdown pill chrome, `#hint-status-dot` connection-state colors, and `.hk-send-btn.is-stop` styling.
- `styles/messageRefs.css`: inline clickable reference pills (`.hk-inline-ref`), stacked user summary rows & quick-action reference rows (`.hk-message-ref-rows`, `.hk-ref-row`), collapsible code preview drawer (`.hk-ref-preview-drawer`), and legacy `.hk-message-chips`.
- `styles/agentTurn.css`: streaming assistant turn bubbles (`.hk-assistant-header`, `.hk-assistant-badge`, `.hk-assistant-model`, `.hk-assistant-status` with `.hk-streaming-pulse`, `.hk-assistant-body`, `.hk-assistant-placeholder`, `.hk-assistant-error`), 1-click `terminal-auth` login banner (`.hk-auth-banner`), collapsible thinking accordion (`.hk-thought-accordion`), live plan checklist (`.hk-plan-checklist`), tool/diff cards (`.hk-tool-card`, `.hk-tool-diff-btn`), inline approval/question cards (`.hk-approval-card`, `.hk-question-card`), context window meter + `/compact` trigger (`.hk-context-meter`, `.hk-compact-btn`), and image thumbnail previews (`.hk-image-thumb`, `.hk-image-card-thumb`).

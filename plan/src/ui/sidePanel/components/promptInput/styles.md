# `src/ui/sidePanel/components/promptInput/styles.ts`, `styles.css` & `styles/*`

## Purpose
Provides feature-segregated, VS Code-themed CSS for the `promptInput` component bundled by `esbuild` from `styles.css` to `dist/webview/promptInput/styles.css` and loaded via `<link>` from `styles.ts`.

## Exports (`styles.ts`)
- `getPromptInputStyles(webview: vscode.Webview, extensionUri: vscode.Uri): string`

## Stylesheet Manifest (`styles.css` → `styles/*`)
- `styles/layout.css`: panel view, scrollable `#message-list`, message bubbles (user & assistant), composer wrapper/outer/card, hint bar, option pills/dropdowns/icons, textarea, send button, and icon sizes.
- `styles/contextTray.css`: `#attached-context-tray`, header (`Attached Context`, `Compact`, `Clear All`), responsive metadata-rich cards (`.hk-context-card` with folder/file/lines accents and ellipsis truncation), and Explorer drag-and-drop overlay (`.is-drag-over`, `.hk-drop-overlay`).
- `styles/compactChips.css`: `.hk-context-chips`, removable `.hk-context-chip` pills with kind-colored icons, and compact `Cards` / `Clear All` actions.
- `styles/mentionPicker.css`: floating `.hk-mention-picker` popover above the composer, mode header & trigger badge, categorised section headers (`FOLDERS`, `FILES`, `LINES`), active/hover rows, type badges, empty state, and keyboard shortcut footer.
- `styles/optionDropdown.css`: floating `.hk-option-dropdown` popover for Agent / Mode / Model & Effort dropdowns (section headers, availability dots, badges, selected checkmarks), top-row dropdown pill chrome, local-only disabled pill state, `#hint-status-dot` connection-state colors, and `.hk-send-btn.is-stop` styling.
- `styles/messageRefs.css`: inline clickable reference pills (`.hk-inline-ref`), stacked user summary rows & quick-action reference rows (`.hk-message-ref-rows`, `.hk-ref-row`), collapsible code preview drawer (`.hk-ref-preview-drawer`), and legacy `.hk-message-chips`.
- `styles/agentTurn.css`: streaming assistant turn bubbles (`.hk-assistant-header`, `.hk-assistant-badge`, `.hk-assistant-model`, `.hk-assistant-status` with `.hk-streaming-pulse`, `.hk-assistant-body`, `.hk-assistant-placeholder`, `.hk-assistant-error`), 1-click `terminal-auth` login banner (`.hk-auth-banner`), collapsible thinking accordion (`.hk-thought-accordion`), live plan checklist (`.hk-plan-checklist`), tool/diff cards (`.hk-tool-card`, `.hk-tool-diff-btn`), inline approval/question cards (`.hk-approval-card`, `.hk-question-card`), context window meter + `/compact` trigger (`.hk-context-meter`, `.hk-compact-btn`), and image thumbnail previews (`.hk-image-thumb`, `.hk-image-card-thumb`).

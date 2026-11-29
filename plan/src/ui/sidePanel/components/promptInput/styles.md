# `src/ui/sidePanel/components/promptInput/styles.ts`

## Purpose
Provides scoped, VS Code-themed CSS for the `promptInput` message output list and bottom-pinned prompt composer card.

## Exports
- `getPromptInputStyles(): string` — returns CSS rules for:
  - Scrollable message output container (`.hk-messages`), empty state (`.hk-empty-state`), and printed message bubbles (`.hk-message-item`).
  - Outer rounded composer shell (`.hk-composer-outer`), top hint bar (`.hk-hint-bar`, `.hk-status-dot`, `.hk-shortcut`), and inner composer card (`.hk-composer-card`).
  - Customizable option controls (`.hk-pill`, `.hk-pill-dashed`, `.hk-dropdown-btn`, `.hk-icon-btn`), borderless auto-growing `.hk-textarea`, and circular `.hk-send-btn`.

## Notes
- Built exclusively on native `--vscode-*` CSS custom properties so it adapts cleanly to light, dark, and high-contrast VS Code themes.

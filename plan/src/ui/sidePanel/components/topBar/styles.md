# `src/ui/sidePanel/components/topBar/styles.ts`

## Purpose
Provides scoped CSS for the side panel top bar (`hk-topbar`), left title, right-aligned injected action buttons, active tab highlight, and vertical dividers using native VS Code theme variables (`--vscode-*`).

## Exports
- `getTopBarStyles(): string` — returns scoped CSS rules for `.hk-topbar`, `.hk-topbar-title`, `.hk-topbar-actions`, `.hk-topbar-btn` (including `:hover`, `:focus-visible`, and `.is-active`), `.hk-topbar-divider`, and `.hk-topbar-icon`.

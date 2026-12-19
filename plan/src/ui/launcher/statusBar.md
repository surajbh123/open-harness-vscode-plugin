---
source: src/ui/launcher/statusBar.ts
runtime: extension-host
layer: provider
domain: launcher
tier: standard
status: active
stability: public-api
summary: Creates, configures, and shows the bottom-right Zolari status bar launcher item.
keywords: [launcher, status-bar, vscode-ui, toggle, startup]
activation_events:
  - onStartupFinished
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - STATUS_BAR_ITEM_ID
  - STATUS_BAR_PRIORITY
  - createLauncherStatusBarItem
depends_on:
  - src/constants.ts
  - src/utils/logger/logger.ts
used_by_count: 1
used_by:
  - src/ui/launcher/index.ts
doc_hash: 9be125236670
---

# `src/ui/launcher/statusBar.ts`

## Purpose
Creates, configures, and immediately displays the bottom-right **Zolari** VS Code status bar item (positioned immediately to the left of `Ln/Col`) so users can toggle the Zolari side panel with one click.
- **Out of scope:** Registering the `Zolari.openWindow` command and pushing disposables onto `context.subscriptions` (`src/ui/launcher/index.ts`), and toggling the Secondary Side Bar (`src/ui/sidePanel/index.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `createLauncherStatusBarItem(commandId?)`: Calls `vscode.window.createStatusBarItem` with `STATUS_BAR_ITEM_ID`, `vscode.StatusBarAlignment.Right`, and `STATUS_BAR_PRIORITY`, sets `name`, `text`, `tooltip`, and optional `command`, immediately calls `statusBarItem.show()`, logs creation via `logger.debug(LOG_SCOPES.LAUNCHER, ...)`, and returns the `vscode.StatusBarItem`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `STATUS_BAR_ITEM_ID` | const | _local / re-exported_ |
| `STATUS_BAR_PRIORITY` | const | _local / re-exported_ |
| `createLauncherStatusBarItem` | `(commandId?: string) -> vscode.StatusBarItem` | `src/ui/launcher/index.ts` (`registerLauncher()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`, `STATUS_BAR`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.window.createStatusBarItem`, `vscode.StatusBarAlignment.Right`; typically bound to `Zolari.openWindow` by `src/ui/launcher/index.ts`.
- **Lifecycle & Disposables:** Does **not** register the created `vscode.StatusBarItem` in `context.subscriptions`; the caller (`registerLauncher` in `src/ui/launcher/index.ts`) owns disposal.

## Design Decisions (Why)
- **Priority `200` on right alignment:** Higher than VS Code's built-in `Ln/Col` status bar entry (`~100.5`), placing `Zolari` immediately to its left for consistent discoverability.
- **Plain text label (`'Zolari'`):** VS Code status bar items do not render raw `.svg` files directly without a custom icon font, so the launcher displays plain text while the editor title bar button uses `resources/icon.svg`.

## Invariants & Gotchas
- **Startup visibility:** Requires `"onStartupFinished"` in `package.json` `activationEvents` so the status bar launcher appears automatically when VS Code starts instead of waiting for a command invocation.
- **Caller-managed disposal:** Failing to push the returned `vscode.StatusBarItem` onto `context.subscriptions` leaks the item across extension reloads.

## Change Coupling
- **Manifest (`package.json`):** Relies on `activationEvents: ["onStartupFinished"]` and the `Zolari.openWindow` command passed by `src/ui/launcher/index.ts`.
- **Code siblings:** Reads `STATUS_BAR` (`ID`, `PRIORITY`, `NAME`, `TEXT`, `TOOLTIP`) and `LOG_SCOPES.LAUNCHER` from `src/constants.ts`; instantiated and re-exported by `src/ui/launcher/index.ts`.

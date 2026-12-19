---
source: src/ui/launcher/index.ts
runtime: extension-host
layer: command
domain: launcher
tier: standard
status: active
stability: public-api
summary: Registers the Zolari.openWindow toggle command and displays the bottom status bar launcher item.
keywords: [launcher, open-window, status-bar, editor-title, toggle-side-panel]
manifest_refs:
  - contributes.commands: Zolari.openWindow
  - contributes.menus: editor/title
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - OPEN_WINDOW_COMMAND
  - registerLauncher
  - STATUS_BAR_ITEM_ID
  - STATUS_BAR_PRIORITY
  - createLauncherStatusBarItem
depends_on:
  - src/constants.ts
  - src/ui/launcher/statusBar.ts
  - src/ui/sidePanel/index.ts
  - src/utils/logger/logger.ts
used_by_count: 1
used_by:
  - src/extension.ts
doc_hash: bdddefd83f32
---

# `src/ui/launcher/index.ts`

## Purpose
Entry point for the Zolari launcher UI, binding `Zolari.openWindow` (triggered by both the editor title bar SVG logo and the bottom status bar `Zolari` link) to toggle the Secondary Side Bar panel and managing disposable registration.
- **Out of scope:** Status bar item creation details (`src/ui/launcher/statusBar.ts`) and side panel toggle mechanics (`src/ui/sidePanel/index.ts`).

## Data Flow
`Editor Title Logo / Status Bar Click` --(cmd: `Zolari.openWindow`)--> `registerLauncher() handler` --> `toggleSidePanel()` --> `Secondary Side Bar open/close`

## Public Contract & References
### Behaviour & Side Effects
- `registerLauncher(context)`: Registers `OPEN_WINDOW_COMMAND` (`Zolari.openWindow`) calling `await toggleSidePanel()`, instantiates and shows the status bar item via `createLauncherStatusBarItem(OPEN_WINDOW_COMMAND)`, pushes both disposables onto `context.subscriptions`, and returns the `vscode.StatusBarItem`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `OPEN_WINDOW_COMMAND` | const | _local / re-exported_ |
| `registerLauncher` | `(context: vscode.ExtensionContext) -> vscode.StatusBarItem` | `src/extension.ts` (`activate()`) |

**Re-exports:**
- From `src/ui/launcher/statusBar.ts`: `STATUS_BAR_ITEM_ID`, `STATUS_BAR_PRIORITY`, `createLauncherStatusBarItem`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `COMMANDS`, `LOG_SCOPES`, `STATUS_BAR`
  - `src/ui/launcher/statusBar.ts` — `createLauncherStatusBarItem`, `STATUS_BAR_ITEM_ID`, `STATUS_BAR_PRIORITY`
  - `src/ui/sidePanel/index.ts` — `toggleSidePanel`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.commands.registerCommand(OPEN_WINDOW_COMMAND, ...)`, `vscode.window.showErrorMessage`; bound to `editor/title` menu entry in `package.json`.
- **Lifecycle & Disposables:** Pushes both the command disposable and `statusBarItem` onto `context.subscriptions`.

## Error Handling
- **Throws:** Command handler catches all errors internally.
- **Surfaces to user:** Calls `vscode.window.showErrorMessage(STATUS_BAR.TOGGLE_ERROR_MESSAGE)` on failure.
- **Logging:** Dev `logger` under `LOG_SCOPES.LAUNCHER` (`info` on trigger, `error` on failure).

## Change Coupling
- **Manifest (`package.json`):** `Zolari.openWindow` command ID and `editor/title` contribution must match `COMMANDS.OPEN_WINDOW` in `src/constants.ts`.
- **Code siblings:** Calls `toggleSidePanel` from `src/ui/sidePanel/index.ts` and `createLauncherStatusBarItem` from `src/ui/launcher/statusBar.ts`.

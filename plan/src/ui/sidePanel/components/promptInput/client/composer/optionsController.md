# `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`

## Purpose
Manages declarative composer toolbar controls (`+ Add`, `Agent`, `Local`, `Default`, `Model/Effort`, settings, mic), floating `#option-dropdown` menus with keyboard navigation, and live harness telemetry updates in `#hint-bar`.

## Exports
- `OptionsControllerElements` — DOM refs including `promptForm`, `promptInput`, `hintBar`, `hintStatusDotEl`, `hintTextEl`, `hintShortcutEl`, `topOptionsEl`, `footerLeftEl`, `footerRightEl`, `optionDropdownEl`.
- `OptionsController`:
  - `applyConfig(config: PromptInputConfig): void`
  - `applyHarnessState(snapshot: HarnessStateSnapshot): void`
  - `closeDropdown(): void`
  - `handleKeyDown(event: KeyboardEvent): boolean`
- `createOptionsController(state, elements, vscode, onDisplayModeChange): OptionsController`

## Behavior
- Clicking `+ Add` posts `{ type: 'openAddContextPicker' }`.
- Clicking any `variant: 'dropdown'` button toggles `#option-dropdown` anchored above the composer:
  - `agent`: lists discovered harnesses with status dot (`available`, `not_installed`, `error`), version/status description, badge, and checkmark; selecting posts `{ type: 'selectHarness', harnessId }`.
  - `default`: lists dynamically discovered execution modes; selecting posts `{ type: 'setHarnessOption', key: 'mode', value }`.
  - `efficiency`: renders a two-section `Model` + `Reasoning Effort` popover when both are available (or single section), falling back to static `option.choices` for backward compatibility; selecting posts `{ type: 'setHarnessOption', key: 'model' | 'effort', value }`.
- Supports `ArrowDown`, `ArrowUp`, `Enter`, `Escape`, and outside-click dismissal.
- `applyHarnessState` updates dropdown labels, `#hint-status-dot` state class, `#hint-text` connection status, `#hint-shortcut` context window usage (`usedK / sizeK` when available), and disables the `local` pill when the active harness is local-only (`capabilities.remoteExecution === false`).

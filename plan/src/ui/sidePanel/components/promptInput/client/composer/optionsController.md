# `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`

## Purpose
Manages declarative composer toolbar controls (`+ Add`, `Agent`, `Default`, `Model`, `Effort`, settings, mic), floating `#option-dropdown` menus with keyboard navigation, and live harness telemetry updates in `#hint-bar`.

## Exports
- `OptionsControllerElements` — DOM refs including `promptForm`, `promptInput`, `hintBar`, `hintStatusDotEl`, `hintTextEl`, `hintShortcutEl`, `contextMeterEl`, `contextMeterFillEl`, `contextMeterLabelEl`, `compactTriggerBtn`, `topOptionsEl`, `footerLeftEl`, `footerRightEl`, `optionDropdownEl`.
- `OptionsController`:
  - `applyConfig(config: PromptInputConfig): void`
  - `applyHarnessState(snapshot: HarnessStateSnapshot): void`
  - `closeDropdown(): void`
  - `handleKeyDown(event: KeyboardEvent): boolean`
- `createOptionsController(state, elements, vscode, onDisplayModeChange): OptionsController`

## Behavior
- Clicking `+ Add` posts `{ type: 'openAddContextPicker' }`.
- Clicking any `variant: 'dropdown'` button toggles `#option-dropdown` anchored above the composer:
  - `agent`: lists only available (`status === 'available'`) harnesses with per-harness connection status dot (`untested`, `testing`, `ready`, `auth_required`, `error`), version/error description, inline single-circular-arrow (`refresh`) icon button (spinning while testing) posting `{ type: 'testHarnessConnection', harnessId }`, status badge (`Idle`, `Testing…`, `Ready`, `Auth`, `Failed`), checkmark, and a header `Refresh` button posting `{ type: 'refreshHarnesses' }` to re-scan installed CLIs; selecting a row posts `{ type: 'selectHarness', harnessId }`.
  - `default`: lists dynamically discovered execution modes; selecting posts `{ type: 'setHarnessOption', key: 'mode', value }`.
  - `efficiency`: lists dynamically discovered models (falling back to static `option.choices` for backward compatibility); selecting posts `{ type: 'setHarnessOption', key: 'model', value }`. Disabled until a harness is selected and `connectionState === 'ready'`.
  - `effort`: lists reasoning effort levels (`Low`, `Medium`, `High`, `Extra`, etc.) in its own dropdown; selecting posts `{ type: 'setHarnessOption', key: 'effort', value }`. Disabled until a harness is selected and `connectionState === 'ready'` (and hidden once ready if the connected harness exposes no `effortLevels`).
- Syncs `body.hk-harness-dropdown-open` (blurs the Bookmarks bar while the Agent Harness dropdown is open) and `body.hk-harness-not-ready` (disables Bookmarks content while no harness is selected and ready).
- Supports `ArrowDown`, `ArrowUp`, `Enter`, `Escape`, and outside-click dismissal.
- `applyHarnessState` updates dropdown labels, `#hint-status-dot` state class, `#hint-text` connection status, and the `#context-meter` progress bar (`is-warning` ≥ 75%, `is-danger` ≥ 90%) + 1-click `/compact` trigger button (shown ≥ 75%, posting `{ type: 'sendMessage', text: '/compact' }`).

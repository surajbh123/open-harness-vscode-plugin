# `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`

## Purpose
Manages declarative prompt composer options (`+ Add`, `Agent`, `Local`, `Default`, `Efficiency`, settings, mic) and live config updates (`applyConfig`).

## Behavior
- Seeds `state.optionValues` from enabled config items and renders `topOptions`, `footerLeftOptions`, and `footerRightActions`.
- Intercepts clicks on `data-option-id="add"` to post `{ type: 'openAddContextPicker' }` to the extension host.
- Cycles `dropdown` choices, toggles boolean `pill`/`icon` active states, and posts `optionAction` for all other options.
- Updates `state.contextDisplayMode` when `config.contextDisplayMode` changes and invokes `onDisplayModeChange()`.

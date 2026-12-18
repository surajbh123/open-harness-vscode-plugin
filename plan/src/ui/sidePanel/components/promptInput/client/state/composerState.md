# `src/ui/sidePanel/components/promptInput/client/state/composerState.ts`

## Purpose
Shared mutable webview state container accessed across composer options, textarea, context tray, mention picker, and message list controllers.

## Exports
- `VsCodeWebviewApi<TMessage>` — typed handle for `vscode.postMessage`.
- `TrackedMention` — inline mention token span synced across textarea edits.
- `MentionPickerState` — active floating mention picker query/results/cursor state.
- `HarnessClientState` — alias of `HarnessStateSnapshot` tracking discovered harnesses, active harness/model/mode/effort, capabilities, connection state, auth methods, active turn, and context window usage.
- `ComposerState` — root client state including `config`, `icons`, `optionValues`, `attachedContext`, `contextDisplayMode`, `trackedMentions`, `lastTextareaValue`, `picker`, `harness`, and `openOptionDropdownId`.
- `createInitialHarnessClientState(): HarnessClientState`
- `createComposerState(config, icons): ComposerState` — defaults `contextDisplayMode` to `'chips'`.

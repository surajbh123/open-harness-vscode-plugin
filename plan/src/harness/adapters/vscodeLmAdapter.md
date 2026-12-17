# `src/harness/adapters/vscodeLmAdapter.ts`

## Purpose
Zero-CLI fallback harness adapter implementing `IHarnessAdapter` via VS Code's built-in Language Model API (`vscode.lm`), enabling out-of-the-box chat inside Zolari even when no external agent CLI binary is installed.

## Exports
- `VsCodeLmAdapter` (`protocol: 'vscode-lm'`)

## Key Behavior
- `probe()`: queries `vscode.lm.selectChatModels()` and reports `'available'` (with model count), `'unauthenticated'` (when no provider models are signed in), `'missing'` (when `vscode.lm` is absent), or `'error'`.
- `connect()`: discovers all registered `vscode.lm` chat models, selects default or first model, and reports `{ streamingText, midTurnCancel, dynamicModels, contextWindowUsage }`.
- `startSession()` / `setSessionOption('model', id)`: maintains in-memory `vscode.LanguageModelChatMessage[]` conversation history and supports dynamic model switching.
- `sendTurn()`: formats attached workspace context via `translateToXmlEnvelope()`, streams chunks from `model.sendRequest(history, {}, token)`, emits `assistant.text.delta`, `usage.updated`, and `turn.completed`.
- `cancelTurn()` / `dispose()`: cancels the active `CancellationTokenSource` and cleans up emitters.

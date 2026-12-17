# `src/ui/sidePanel/components/promptInput/config.ts`

## Purpose
Defines the declarative configuration types, webview ↔ extension message protocol, and default composer options for the `promptInput` component. Centralizes all customizable toolbar options so items (`+ Add`, `Agent`, `Local`, `Default`, `Efficiency`, settings, `mic`, etc.) can be added, removed, or toggled in one place.

## Exports
- `PromptOptionVariant = 'dashed' | 'pill' | 'dropdown' | 'icon'`
- `PromptOptionItem` — `{ id, label?, icon?, variant, tooltip?, choices?, value?, enabled? }`
- `PromptHeaderHint` — `{ text, shortcut?, showStatusDot? }`
- `PromptInputConfig` — `{ placeholder, headerHint?, topOptions, footerLeftOptions, footerRightActions }`
- `WebviewToExtensionMessage`:
  - `{ type: 'ready' }`
  - `{ type: 'sendMessage'; text: string; selectedOptions?: Record<string, PromptOptionValue> }`
  - `{ type: 'optionAction'; optionId: string; value?: PromptOptionValue }`
  - `{ type: 'removeChatSelection'; chunkId: string }`
  - `{ type: 'removeBookmark'; chunkId: string }`
  - `{ type: 'clearBookmarks' }`
  - `{ type: 'addBookmarkToChat'; chunkId: string }`
  - `{ type: 'openSelection'; fileName: string; startLine: number; endLine: number }`
- `ExtensionToWebviewMessage`:
  - `{ type: 'syncMessages'; messages: readonly UserMessage[] }`
  - `{ type: 'messageAdded'; message: UserMessage }`
  - `{ type: 'updateConfig'; config: PromptInputConfig }`
  - `{ type: 'syncChatSelections'; selections: readonly SelectedLineChunk[] }`
  - `{ type: 'syncBookmarks'; bookmarks: readonly SelectedLineChunk[] }`
- `DEFAULT_PROMPT_INPUT_CONFIG: PromptInputConfig`:
  - `placeholder`: `'Describe what to build'`
  - `headerHint`: green status dot + `'Click "+ Add" to attach sample code chips'` + `'⌘K'`
  - `topOptions`: `+ Add` (`dashed`), `Agent` (`pill`), `Local` (`pill`), `Default` (`pill`)
  - `footerLeftOptions`: `Efficiency` (`dropdown` with `['Efficiency', 'Balanced', 'Quality']`), `settings` (`icon`, sliders)
  - `footerRightActions`: `mic` (`icon`, microphone)

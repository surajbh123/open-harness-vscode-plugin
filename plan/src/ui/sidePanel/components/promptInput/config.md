# `src/ui/sidePanel/components/promptInput/config.ts`

## Purpose
Defines the declarative configuration types, webview ↔ extension message protocol (including `@` / `@F:` / `@@` context search, attachment, drag-and-drop, and direct IDE navigation), and default composer options for `promptInput`.

## Exports
- `PromptOptionVariant = 'dashed' | 'pill' | 'dropdown' | 'icon'`
- `ContextDisplayMode = 'both' | 'tray' | 'chips'`
- `PromptOptionItem`, `PromptHeaderHint`
- `PromptInputConfig`: `{ placeholder, headerHint?, contextDisplayMode?, topOptions, footerLeftOptions, footerRightActions }`
- `WebviewToExtensionMessage`:
  - `ready`
  - `sendMessage` (`text`, optional `inlineMentions`, optional `selectedOptions`)
  - `optionAction` (`optionId`, optional `value`)
  - `removeChatSelection` (`chunkId`), `openSelection` (`fileName`, `startLine`, `endLine`)
  - `searchContext` (`requestId`, `trigger`, `query`)
  - `attachContextItem` (`item`, optional `insertInline`, optional `pendingMentionId`)
  - `attachDroppedUris` (`uris`)
  - `openAddContextPicker`
  - `removeContextItem` (`itemId`), `clearContextItems`
  - `openContextItem` (`kind`, `path`, optional `startLine`, optional `endLine`)
- `ExtensionToWebviewMessage`:
  - `syncMessages`, `messageAdded`, `updateConfig`, `syncChatSelections`
  - `syncAttachedContext` (`items`)
  - `contextSearchResults` (`requestId`, `trigger`, `folders`, `files`, `lines`)
  - `contextItemAttached` (`item`, optional `insertInline`, optional `pendingMentionId`)
- `DEFAULT_PROMPT_INPUT_CONFIG`: defaults `contextDisplayMode: 'tray'`, `placeholder: UI_TEXT.DEFAULT_PLACEHOLDER`, `headerHint`, `topOptions` (`+ Add`, `Agent`, `Local`, `Default`), `footerLeftOptions` (`Efficiency`, `settings`), and `footerRightActions` (`mic`).

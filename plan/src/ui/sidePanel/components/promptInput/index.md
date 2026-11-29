# `src/ui/sidePanel/components/promptInput/index.ts`

## Purpose
Public barrel entry point for the `promptInput` Side Panel UI component. Re-exports the configuration types, default options, icon registry, styles, HTML markup builder, and webview script generator so consumers can import from `./components/promptInput`.

## Exports
- From `./config`: `DEFAULT_PROMPT_INPUT_CONFIG`, `ExtensionToWebviewMessage`, `PromptHeaderHint`, `PromptInputConfig`, `PromptOptionItem`, `PromptOptionVariant`, `WebviewToExtensionMessage`.
- From `./icons`: `PROMPT_INPUT_ICONS`, `getPromptInputIconSvg`.
- From `./markup`: `getPromptInputMarkup`.
- From `./script`: `getPromptInputScript`.
- From `./styles`: `getPromptInputStyles`.

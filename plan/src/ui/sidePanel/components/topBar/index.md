# `src/ui/sidePanel/components/topBar/index.ts`

## Purpose
Public barrel entry point for the `topBar` Side Panel UI component. Re-exports configuration types, default items, icon registry, styles, HTML markup builder, and webview script generator so consumers can import from `./components/topBar`.

## Exports
- From `./config`: `DEFAULT_TOP_BAR_CONFIG`, `TopBarConfig`, `TopBarExtensionToWebviewMessage`, `TopBarItem`, `TopBarItemVariant`, `TopBarWebviewToExtensionMessage`.
- From `./icons`: `TOP_BAR_ICONS`, `getTopBarIconSvg`.
- From `./markup`: `getTopBarMarkup`.
- From `./script`: `getTopBarScript`.
- From `./styles`: `getTopBarStyles`.

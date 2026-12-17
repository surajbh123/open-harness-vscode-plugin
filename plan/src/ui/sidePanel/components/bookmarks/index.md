# `src/ui/sidePanel/components/bookmarks/index.ts`

## Purpose
Public barrel entry point for the `bookmarks` Side Panel UI component. Re-exports the configuration types, default copy configuration, styles loader, HTML markup builder, and webview script generator so consumers can import from `./components/bookmarks`.

## Exports
- From `./config`: `BookmarksConfig`, `BookmarksExtensionToWebviewMessage`, `BookmarksViewMode`, `BookmarksWebviewToExtensionMessage`, `DEFAULT_BOOKMARKS_CONFIG`.
- From `./markup`: `getBookmarksMarkup`.
- From `./script`: `getBookmarksScript`.
- From `./styles`: `getBookmarksStyles`.

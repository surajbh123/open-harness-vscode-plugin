# `src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts`

## Purpose
Renders submitted message text safely via `document.createTextNode` interleaved with clickable inline reference pill buttons wherever `message.inlineMentions` spans resolve to an attached or referenced `ContextReference`.

## Exports
- `renderMessageTextWithInlineRefs(container, message, icons, vscode)` — splits `message.text` around sorted non-overlapping `inlineMentions` spans, inserting `<button class="hk-inline-ref">` pills (`src/ui/sidePanel ↗`, `client.ts ↗`, `build.gradle • L46-50 ↗`) that post `openContextItem` on click.

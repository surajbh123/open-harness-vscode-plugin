---
source: src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Renders user message text with XSS-safe text nodes interleaved with clickable inline context reference pills that post openContextItem.
keywords: [inline-refs, message-renderer, context-pills, xss-safe, webview-ipc]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - renderMessageTextWithInlineRefs
depends_on:
  - src/stateStore/context/contextTypes.ts
type_depends_on:
  - src/stateStore/messageTypes.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client/messages/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts
doc_hash: 01e8004ea71c
---

# `src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts`

## Purpose
Renders submitted `UserMessage.text` into a message bubble container using plain DOM text nodes interleaved with clickable `<button class="hk-inline-ref">` pills wherever `message.inlineMentions` spans resolve to an attached or referenced `ContextReference`.
- **Out of scope:** Message list lifecycle and bubble wrapper creation (`src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`), below-bubble context reference rows (`src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts`), and opening clicked files/folders/lines in VS Code (`src/ui/sidePanel/context/contextMessageHandler.ts`).

## Data Flow
`UserMessage (text + inlineMentions + attachedContext/references)` --> `renderMessageTextWithInlineRefs()` --> `Text nodes + <button.hk-inline-ref>` --(click -> msg: `openContextItem`)--> `ContextMessageHandler`

## Public Contract & References
### Behaviour & Side Effects
- `renderMessageTextWithInlineRefs(container, message, icons, vscode)`:
  - When `message.inlineMentions` is absent or empty, assigns `container.textContent = message.text` directly and returns.
  - Builds a lookup map of `ContextReference` entries by `id` from `message.attachedContext` first, then fills any missing IDs from `message.references` (`attachedContext` takes precedence on collision).
  - Sorts a copy of `inlineMentions` ascending by `start`, skips out-of-bounds, empty, or overlapping spans (`span.start < cursor || span.end > message.text.length || span.end <= span.start`), interleaves `document.createTextNode` segments with clickable inline pill buttons, and falls back to plain text when a span's `contextId` does not resolve in the lookup map.
  - Clicking a pill posts `{ type: 'openContextItem', kind, path, startLine?, endLine? }` (`startLine`/`endLine` included only when `ref.kind === 'lines'`) through `vscode.postMessage`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `renderMessageTextWithInlineRefs` | `(container, message, icons, vscode) -> void` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`buildMessageElement()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ContextReference`, `formatLineRange`
- **Internal type-only dependencies:**
  - `src/stateStore/messageTypes.ts` — `UserMessage`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `openContextItem` | `{ kind, path, startLine?, endLine? }` | `buildInlineRefPill()` click listener |

## Security
- **Untrusted input:** All user prompt text segments, unresolved span slices, pill labels (`displayName`, `relativePath`, line ranges), and `title` tooltips are inserted strictly via `document.createTextNode`, `.textContent`, or DOM property assignment (`.title`), preventing HTML/XSS injection.
- **Webview hardening:** `.innerHTML` is used only for `icons[ref.kind] ?? ''` and `icons['arrow-up-right'] ?? '↗'`, both sourced from trusted static SVG strings bootstrapped from `src/ui/sidePanel/components/promptInput/icons.ts`.

## Invariants & Gotchas
- **Runtime boundary:** Never import `vscode` in webview renderers; emit navigation intents only via the injected `VsCodeWebviewApi`.
- **Assumes empty container when spans exist:** The fast path (no mentions) overwrites `container.textContent`, whereas the span-interleaving path appends children directly without calling `container.replaceChildren()`; callers must pass a fresh or pre-cleared `container`.
- **Span overlap & bounds resilience:** Invalid or overlapping spans (`span.start < cursor`, `span.end > text.length`, `span.end <= span.start`) are silently skipped rather than throwing or duplicating text.
- **Label formatting by kind:** Folders display `ref.relativePath || ref.displayName`, line selections display `${ref.displayName} • ${formatLineRange(startLine, endLine)}`, and files display `ref.displayName`.

## Change Coupling
- **Code siblings:** `UserMessage` shape in `src/stateStore/messageTypes.ts`, `ContextReference` / `formatLineRange` in `src/stateStore/context/contextTypes.ts`, `openContextItem` message contract in `src/ui/sidePanel/components/promptInput/config.ts` and `src/ui/sidePanel/context/contextMessageHandler.ts`, and callers in `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`.
- **Companion assets:** `.hk-inline-ref`, `.hk-inline-ref--folder|--file|--lines`, `.hk-inline-ref-icon`, `.hk-inline-ref-label`, and `.hk-inline-ref-arrow` classes in `src/ui/sidePanel/components/promptInput/styles/messageRefs.css`.

---
source: src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Renders compact Context (N) wrapping context pills for user messages and full-width quick-action reference rows with IDE navigation and collapsible line preview drawers.
keywords: [reference-rows, context-references, message-list, line-preview, webview-ui, open-context]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - renderUserContextRows
  - renderQuickActionRows
depends_on:
  - src/constants.ts
  - src/stateStore/context/contextTypes.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 3
used_by:
  - src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts
doc_hash: 720e9099bf9f
---

# `src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts`

## Purpose
Renders compact `Context (N)` wrapping context pill grids inside submitted user messages (`renderUserContextRows`) and full-width quick-action reference rows (`renderQuickActionRows`) inside `#message-list`, wiring IDE file/folder/line/image navigation and collapsible inline code snippet previews for action rows.
- **Out of scope:** Inline `@` mention pill rendering inside message text (`src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts`), message bubble orchestration (`src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`), and host-side editor navigation (`src/ui/sidePanel/context/contextMessageHandler.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `renderUserContextRows(items, icons, vscode)`: Builds `.hk-message-ref-rows.hk-message-ref-rows--user` separated by a top divider, with an optional `.hk-user-image-strip` thumbnail gallery for attached images (click to open in VS Code, muted fallback when `missing === true`), a paperclip-prefixed `.hk-user-context-header` (`Context (${items.length})`), and a wrapping `.hk-user-context-pills` grid of clickable `<button class="hk-user-context-pill">` items displaying a kind-appropriate icon (`file-text` for `lines` and pasted `file`s, `file` for workspace files, `folder` for folders, `webviewUri ?? dataUrlPreview` thumbnail or `image` icon for images), hover tooltips showing both relative and absolute paths when they differ, compact formatted label, and trailing `↗` arrow; clicking any pill posts `openContextItem`.
- `renderQuickActionRows(items, icons, vscode)`: Builds `.hk-message-ref-rows.hk-message-ref-rows--action` with full-width rows and expanded action labels (`UI_TEXT.ACTION_JUMP_TO_FOLDER`, `UI_TEXT.ACTION_OPEN`, `UI_TEXT.ACTION_PREVIEW_LINES`).
- Quick-action row click interactions: Clicking the main label button always posts `openContextItem` to the extension host; clicking the right action button toggles an inline `<pre class="hk-ref-preview-drawer"><code>` snippet drawer (with 1-based line numbers) when `ref.kind === 'lines'` and `ref.lines.length > 0`, otherwise falls back to posting `openContextItem`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `renderUserContextRows` | `(items, icons, vscode) -> HTMLElement` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`buildMessageElement()`) |
| `renderQuickActionRows` | `(items, icons, vscode) -> HTMLElement` | `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` (`finalizeAssistantTurnElement()`, `renderAssistantTurnElement()`); `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`buildMessageElement()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `UI_TEXT`
  - `src/stateStore/context/contextTypes.ts` — `ContextReference`, `formatLineRange`, `ImageContextReference`, `LinesContextReference`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Stateless DOM builder; drawer open/closed state lives solely in the `.is-hidden` class on each rendered `<pre>` element.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `openContextItem` | `{ kind, path, startLine?, endLine? }` | `navigateToReference()` (emitted on row main click and non-preview action click) |

## Security
- **Untrusted input:** Workspace file paths, relative folder paths, display names, and cached code snippet lines are written exclusively via `textContent` and `.title` attributes (XSS-safe).
- **Webview hardening:** `innerHTML` is restricted to trusted pre-bootstrapped SVG strings from `icons` (`paperclip`, `file-text`, `file`, `folder`, `lines`, `image`, and `arrow-up-right` with `'↗'` text fallback); image thumbnails use host-provided `dataUrlPreview` on `<img class="hk-user-context-pill-thumb">`.

## Invariants & Gotchas
- **Runtime boundary:** Runs inside the browser webview bundle; never import `vscode` or Node modules.
- **Empty `lines` snippet fallback:** A `lines` reference with `ref.lines.length === 0` does not create a `.hk-ref-preview-drawer`; its action button navigates via `openContextItem` instead of toggling an empty drawer.
- **Kind label & icon assumptions:** User pills map `lines` to `file-text` (falling back to `lines`), `file` to `file`, `folder` to `folder`, and `image` to its `dataUrlPreview` thumbnail or `image` icon; quick-action rows branch on `'folder'` and `'lines'` and fall back to `UI_TEXT.ACTION_OPEN` / `ref.displayName` for other kinds. `icons` is expected to contain matching keys plus `'paperclip'` and `'arrow-up-right'`.

## Change Coupling
- **Code siblings:** `ContextReference`, `LinesContextReference`, and `formatLineRange` in `src/stateStore/context/contextTypes.ts`; copy in `src/constants.ts` (`UI_TEXT.MESSAGE_CONTEXT_LABEL`, `UI_TEXT.ACTION_*`); `openContextItem` message schema in `src/ui/sidePanel/components/promptInput/config.ts` and host handler in `src/ui/sidePanel/context/contextMessageHandler.ts`.
- **Companion assets:** `.hk-message-ref-rows*`, `.hk-user-context-*`, `.hk-ref-row*`, `.hk-ref-preview-drawer`, and `.is-hidden` classes in `src/ui/sidePanel/components/promptInput/styles/messageRefs.css`; SVG keys in `src/ui/sidePanel/components/promptInput/icons.ts`.

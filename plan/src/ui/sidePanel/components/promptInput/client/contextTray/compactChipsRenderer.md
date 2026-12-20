---
source: src/ui/sidePanel/components/promptInput/client/contextTray/compactChipsRenderer.ts
runtime: webview
layer: webview-ui
domain: context
tier: standard
status: active
stability: public-api
summary: Renders compact removable context chips inside the prompt composer with image thumbnails, VS Code navigation, and 2-row horizontal overflow.
keywords: [compact-chips, context-chips, image-thumbnail, horizontal-overflow, resize-observer, attached-context]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - renderCompactContextChips
depends_on:
  - src/constants.ts
  - src/stateStore/context/contextTypes.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/components/promptInput/client/contextTray/index.ts
doc_hash: 7b41d044fa26
---

# `src/ui/sidePanel/components/promptInput/client/contextTray/compactChipsRenderer.ts`

## Purpose
Renders borderless, removable compact context chips inside `#chat-context-chips` for attached folders, files, line ranges, and staged images, capping vertical growth at two rows via horizontal overflow scrolling.
- **Out of scope:** Host-side context storage and deduplication (`src/stateStore/context/*`), drag-and-drop attachment (`./dropZoneHandler.ts`), and inline message reference badges (`client/messages/inlineRefsRenderer.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `renderCompactContextChips(chipsEl, state, vscode)`: No-ops if `chipsEl` is null. Clears existing children, removes `.is-overflow-x` and returns early when `state.attachedContext` is empty. Registers one-time wheel and `ResizeObserver` listeners via `ensureOverflowListeners()`, renders one `.hk-context-chip.hk-context-chip--<kind>` per attached item (with `.hk-image-thumb` preview when `item.kind === 'image'` and `item.webviewUri ?? item.dataUrlPreview` is present, `file-text` icon for `source === 'pasted'` files, or SVG icon from `state.icons[item.kind]`, hover tooltip displaying both relative and absolute paths when they differ, formatted label, and `×` remove button), appends a `Clear All` button when `state.attachedContext.length > 1`, and toggles `.is-overflow-x` via `syncChipsOverflowLayout()`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `renderCompactContextChips` | `(chipsEl: HTMLElement \| null, state: ComposerState, vscode: VsCodeWebviewApi) -> void` | `src/ui/sidePanel/components/promptInput/client/contextTray/index.ts` (`renderAttachedContext()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `UI_TEXT`
  - `src/stateStore/context/contextTypes.ts` — `ContextReference`, `formatLineRange`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`, `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->

- **Browser APIs:** Module-scoped `WeakSet<HTMLElement>` (`observedContainers`) to avoid duplicate listeners, non-passive `wheel` listener (`{ passive: false }`), and `ResizeObserver` (feature-checked via `typeof ResizeObserver !== 'undefined'`).

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `openContextItem` | `{ kind, path, startLine?, endLine? }` | Clicking a chip's `.hk-context-chip-open` button |
| `webview -> host` | `removeContextItem` | `{ itemId }` | Clicking a chip's `×` (`.hk-context-chip-remove`) button |
| `webview -> host` | `clearContextItems` | `{}` | Clicking `Clear All` (`.hk-context-chip-clear`, shown when > 1 item) |

## Security
- **Webview hardening:** Chip labels, line-range tooltips, and `alt` attributes are written via `textContent` and DOM properties; `innerHTML` is used only for trusted static SVG icons from `state.icons[item.kind]`, and image thumbnails use host-provided `dataUrlPreview`.

## Invariants & Gotchas
- **Runtime boundary:** Webview-only module; never import `vscode`.
- **Two-row overflow measurement:** `syncChipsOverflowLayout()` removes `.is-overflow-x` before reading `chipsEl.scrollHeight > MAX_WRAPPED_TWO_ROW_HEIGHT_PX` (`52px`) so shrinkage back under two rows is measured accurately rather than staying latched in horizontal scroll mode.
- **One-time container listeners:** Tracking containers in `observedContainers` (`WeakSet`) prevents duplicate `wheel` listeners and `ResizeObserver` leaks across repeated re-renders without preventing garbage collection.
- **Wheel redirection guard:** Vertical wheel events are translated to `scrollLeft` only when `.is-overflow-x` is active, `Math.abs(deltaY) > Math.abs(deltaX)`, and `chipsEl.scrollWidth > chipsEl.clientWidth`.

## Change Coupling
- **Code siblings:** Called via `src/ui/sidePanel/components/promptInput/client/contextTray/index.ts`; depends on `ContextReference` and `formatLineRange` in `src/stateStore/context/contextTypes.ts` and message contracts in `src/ui/sidePanel/components/promptInput/config.ts`.
- **Companion assets:** `.hk-context-chip*`, `.hk-image-thumb`, `.is-overflow-x`, and the 2-row height threshold (`52px`) are coupled with `src/ui/sidePanel/components/promptInput/styles/compactChips.css`.

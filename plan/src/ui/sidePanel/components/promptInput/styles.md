---
source: src/ui/sidePanel/components/promptInput/styles.ts
companion_sources:
  - src/ui/sidePanel/components/promptInput/styles.css
  - src/ui/sidePanel/components/promptInput/styles/agentTurn.css
  - src/ui/sidePanel/components/promptInput/styles/compactChips.css
  - src/ui/sidePanel/components/promptInput/styles/contextTray.css
  - src/ui/sidePanel/components/promptInput/styles/layout.css
  - src/ui/sidePanel/components/promptInput/styles/mentionPicker.css
  - src/ui/sidePanel/components/promptInput/styles/messageRefs.css
  - src/ui/sidePanel/components/promptInput/styles/optionDropdown.css
runtime: extension-host
layer: style
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Emits the webview stylesheet link tag for the esbuild-bundled promptInput CSS entrypoint and its seven feature stylesheets.
keywords: [prompt-input, styles, css, webview-uri, theming, esbuild]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getPromptInputStyles
depends_on: []
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: cdd9299824c2
---

# `src/ui/sidePanel/components/promptInput/styles.ts`

## Purpose
Generates the `<link rel="stylesheet">` HTML tag loading the `esbuild`-bundled `dist/webview/promptInput/styles.css` stylesheet via `webview.asWebviewUri`, covering the modular VS Code-themed CSS partials imported by `styles.css`.
- **Out of scope:** HTML markup generation (`src/ui/sidePanel/components/promptInput/markup.ts`), webview CSP header assembly (`src/ui/sidePanel/sidePanelProvider.ts`), and Bookmarks/TopBar stylesheets.

## Companion Stylesheets (`styles.css` -> `styles/*`)
- `styles.css`: Entry stylesheet importing the seven feature partials below for bundling by `esbuild.js`.
- `styles/layout.css`: Central `--zk-*` Pure Black & Indigo design tokens (with `body.vscode-light` and `body.vscode-high-contrast` overrides), panel container (`.hk-panel-view` with `overflow: visible` so popovers float above split panes), scrollable `#message-list`, borderless assistant turns, `.hk-composer-wrapper` (`z-index: 40`), single-container `.hk-composer-outer` with borderless `.hk-composer-card`, inline borderless top/footer controls separated by subtle vertical hairlines, divider-separated footer row, textarea, rounded-square indigo send button, and `.hk-icon` sizes.
- `styles/contextTray.css`: Explorer drag-and-drop highlight (`.hk-composer-outer.is-drag-over`) and `.hk-drop-overlay`.
- `styles/compactChips.css`: `.hk-context-chips` (plus `.is-overflow-x` 2-row horizontal-scroll grid with thin scrollbar), color-coded removable `.hk-context-chip` items, hover underline navigation, and `Clear All` action.
- `styles/mentionPicker.css`: Floating `.hk-mention-picker` popover above the composer, trigger badge header, section headers, active/hover rows, kind-tinted icons, type badges, empty state, and shortcut footer.
- `styles/optionDropdown.css`: Compact trigger-anchored floating `.hk-option-dropdown` popover (`min-width: 210px`, `border-radius: 12px`, `padding: 6px`, minimal uppercase header, tile-free rounded rows with hover/selected states, open trigger chevron rotation, `box-sizing: border-box`, `overflow-x: hidden`), header refresh button & spin animation (`@keyframes hk-spin`), section headers, status dots/badges (`ready`, `testing`, `auth_required`, `not_installed`, `untested`, `error`), per-item test action buttons, borderless top-row dropdown chrome, `#hint-status-dot` connection colors, and `.hk-send-btn.is-stop`.
- `styles/messageRefs.css`: Right-aligned tinted user message bubble (`.hk-message-item--user` with `.hk-user-msg-header`, `.hk-user-context-drawer`, `.hk-user-context-toggle`, `.hk-message-prompt*`, `.hk-message-text`), borderless monospace inline reference pills (`.hk-inline-ref`), compact `Context (N)` wrapping user context pills (`.hk-user-context-*`), quick-action reference rows (`.hk-message-ref-rows--action`, `.hk-ref-row`), collapsible code preview drawer (`.hk-ref-preview-drawer`), and legacy `.hk-message-chips`.
- `styles/agentTurn.css`: Streaming assistant turns (`.hk-message-item--assistant` with normal white-space flow, `.hk-assistant-header`, badge, model, status with `.hk-streaming-pulse`, `.hk-assistant-body`), auth login banner (`.hk-auth-banner`), legacy thinking accordion styles, live plan checklist (`.hk-plan-checklist`), tool & diff cards (`.hk-tool-card`, `.hk-tool-diff-btn`, collapsible `.hk-tool-output` drawer), inline approval & question cards (`.hk-approval-card`, `.hk-question-card`), context window meter + `/compact` button (`.hk-context-meter`, `.hk-compact-btn`), and image thumbnails (`.hk-image-thumb`, `.hk-image-card-thumb`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getPromptInputStyles` | `(webview: vscode.Webview, extensionUri: vscode.Uri) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

## Change Coupling
- **Companion assets & markup:** `.hk-*` and `.is-*` class names are shared with `src/ui/sidePanel/components/promptInput/markup.ts` and `src/ui/sidePanel/components/promptInput/client/*`.
- **Build bundle:** `esbuild.js` must bundle `src/ui/sidePanel/components/promptInput/styles.css` to `dist/webview/promptInput/styles.css`, and `dist/webview` must remain in the webview's `localResourceRoots`.

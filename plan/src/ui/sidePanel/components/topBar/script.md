---
source: src/ui/sidePanel/components/topBar/script.ts
runtime: extension-host
layer: webview-host
domain: side-panel
tier: standard
status: active
stability: public-api
summary: Generates nonce-protected bootstrap and bundle script tags to hydrate the side panel top bar webview client.
keywords: [top-bar, webview-script, bootstrap, csp-nonce, webview-uri]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getTopBarScript
depends_on:
  - src/ui/sidePanel/components/topBar/config.ts
  - src/ui/sidePanel/components/topBar/icons.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/topBar/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 3ef7b6918a70
---

# `src/ui/sidePanel/components/topBar/script.ts`

## Purpose
Generates the nonce-protected inline bootstrap `<script>` (serializing initial `TopBarConfig` and `TOP_BAR_ICONS` onto `window.__hkTopBarBootstrap`) and external `<script>` tag loading `dist/webview/topBar/client.js` for the side panel webview.
- **Out of scope:** Client-side webview execution (`src/ui/sidePanel/components/topBar/client.ts`), CSP header construction (`src/ui/sidePanel/sidePanelProvider.ts`), and bundle compilation (`esbuild.js`).

## Public Contract & References
### Behaviour & Side Effects
- `getTopBarScript(webview, extensionUri, nonce, initialConfig?)`: Resolves `dist/webview/topBar/client.js` via `webview.asWebviewUri`, serializes `{ config: initialConfig, icons: TOP_BAR_ICONS }` safely onto `window.__hkTopBarBootstrap`, and returns both `<script nonce="...">` tags in execution order.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getTopBarScript` | `(webview: vscode.Webview, extensionUri: vscode.Uri, nonce: string, initialConfig?: TopBarConfig) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/topBar/config.ts` — `DEFAULT_TOP_BAR_CONFIG`, `TopBarConfig`
  - `src/ui/sidePanel/components/topBar/icons.ts` — `TOP_BAR_ICONS`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `webview.asWebviewUri`, `vscode.Uri.joinPath`.

## Security
- **Webview hardening:** Attaches the caller-supplied CSP `nonce` to both the inline bootstrap `<script>` and external bundle `<script>`. Internal `serializeForScript()` escapes `<`, `>`, and `&` to `\u003c`, `\u003e`, and `\u0026` so embedded JSON cannot break out of the `<script>` tag.

## Invariants & Gotchas
- **Script ordering:** The inline `window.__hkTopBarBootstrap` assignment must precede the `client.js` `<script src>` tag so bootstrap data is available when the client IIFE runs.
- **Resource root requirement:** `dist/webview/topBar/client.js` must lie within the webview's `localResourceRoots`.

## Change Coupling
- **Build (`esbuild.js`):** Bundle output path `dist/webview/topBar/client.js`.
- **Code siblings:** `TopBarBootstrapData` shape (`{ config, icons }`) and global name `window.__hkTopBarBootstrap` consumed by `src/ui/sidePanel/components/topBar/client.ts`.

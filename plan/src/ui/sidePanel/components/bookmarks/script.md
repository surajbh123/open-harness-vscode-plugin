---
source: src/ui/sidePanel/components/bookmarks/script.ts
runtime: extension-host
layer: webview-host
domain: bookmarks
tier: standard
status: active
stability: public-api
summary: Generates nonce-protected bootstrap and bundle script tags to hydrate the Bookmarks webview client.
keywords: [bookmarks, webview-script, bootstrap, csp-nonce, webview-uri]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getBookmarksScript
depends_on:
  - src/ui/sidePanel/components/bookmarks/config.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/bookmarks/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 0227fab01e3f
---

# `src/ui/sidePanel/components/bookmarks/script.ts`

## Purpose
Generates the nonce-protected inline bootstrap `<script>` (serializing initial `BookmarksConfig` onto `window.__hkBookmarksBootstrap`) and external `<script>` tag loading `dist/webview/bookmarks/client.js` for the side panel webview.
- **Out of scope:** Client-side webview execution (`src/ui/sidePanel/components/bookmarks/client/`), CSP header construction (`src/ui/sidePanel/sidePanelProvider.ts`), and bundle compilation (`esbuild.js`).

## Public Contract & References
### Behaviour & Side Effects
- `getBookmarksScript(webview, extensionUri, nonce, initialConfig?)`: Resolves `dist/webview/bookmarks/client.js` via `webview.asWebviewUri`, serializes `{ config: initialConfig }` safely onto `window.__hkBookmarksBootstrap`, and returns both `<script nonce="...">` tags in execution order.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getBookmarksScript` | `(webview, extensionUri, nonce, initialConfig?) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/bookmarks/config.ts` — `BookmarksConfig`, `DEFAULT_BOOKMARKS_CONFIG`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `webview.asWebviewUri`, `vscode.Uri.joinPath`.

## Security
- **Webview hardening:** Attaches the caller-supplied CSP `nonce` to both the inline bootstrap `<script>` and external bundle `<script>`. Internal `serializeForScript()` escapes `<`, `>`, and `&` to `\u003c`, `\u003e`, and `\u0026` so embedded JSON cannot break out of the `<script>` tag.

## Invariants & Gotchas
- **Script ordering:** The inline `window.__hkBookmarksBootstrap` assignment must precede the `client.js` `<script src>` tag so initial configuration is present when the client boots.
- **Icons bundled separately:** Unlike `topBar/script.ts`, this script only serializes `{ config }` because `BOOKMARKS_ICONS` is imported directly into the Bookmarks webview client bundle.

## Change Coupling
- **Build (`esbuild.js`):** Bundle output path `dist/webview/bookmarks/client.js`.
- **Code siblings:** `window.__hkBookmarksBootstrap` shape (`{ config: BookmarksConfig }`) consumed by `src/ui/sidePanel/components/bookmarks/client/*`.

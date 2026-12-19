---
source: src/ui/sidePanel/components/promptInput/script.ts
runtime: extension-host
layer: webview-host
domain: side-panel
tier: standard
status: active
stability: public-api
summary: Generates nonce-protected bootstrap and bundle script tags that pass initial promptInput config and icons to the webview client.
keywords: [prompt-input, webview-bootstrap, csp-nonce, script-tag, webview-uri, json-serialization]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getPromptInputScript
depends_on:
  - src/ui/sidePanel/components/promptInput/config.ts
  - src/ui/sidePanel/components/promptInput/icons.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 3cfc06feca23
---

# `src/ui/sidePanel/components/promptInput/script.ts`

## Purpose
Generates the nonce-protected `<script>` tags that serialize initial `PromptInputConfig` and `PROMPT_INPUT_ICONS` onto `window.__hkPromptInputBootstrap` and load the bundled webview client (`dist/webview/promptInput/client.js`).
- **Out of scope:** Webview CSP header assembly (`src/ui/sidePanel/sidePanelProvider.ts`), esbuild bundling (`esbuild.js`), and client-side consumption of `window.__hkPromptInputBootstrap` (`src/ui/sidePanel/components/promptInput/client.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `getPromptInputScript(webview, extensionUri, nonce, initialConfig?)`: Resolves `dist/webview/promptInput/client.js` via `webview.asWebviewUri(vscode.Uri.joinPath(...))`, serializes `{ config: initialConfig, icons: PROMPT_INPUT_ICONS }` through internal `serializeForScript()`, and returns the inline bootstrap `<script nonce="...">` followed by `<script nonce="..." src="..."></script>`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getPromptInputScript` | `(webview, extensionUri, nonce, initialConfig?) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/promptInput/config.ts` — `DEFAULT_PROMPT_INPUT_CONFIG`, `PromptInputConfig`
  - `src/ui/sidePanel/components/promptInput/icons.ts` — `PROMPT_INPUT_ICONS`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.Webview.asWebviewUri`, `vscode.Uri.joinPath`.

## Security
- **Webview hardening:** Both the inline bootstrap `<script>` and external bundle `<script>` include the host-generated CSP `nonce` attribute so they execute cleanly under strict `script-src 'nonce-...'` Content Security Policy.
- **Inline JSON escaping:** `serializeForScript()` escapes `<`, `>`, and `&` as `\u003c`, `\u003e`, and `\u0026` to prevent `</script>` tag breakout or HTML entity parsing hazards inside inline script tags.

## Invariants & Gotchas
- **Script tag ordering:** The inline `window.__hkPromptInputBootstrap = ...` script MUST appear before `<script src="...client.js">` because `client.ts` reads `window.__hkPromptInputBootstrap` synchronously inside its top-level IIFE.
- **Bundle path coupling:** Hardcodes `dist/webview/promptInput/client.js`, which must exist under the webview's `localResourceRoots` and match the output path emitted by `esbuild.js`.

## Change Coupling
- **Code siblings:** Changing the `window.__hkPromptInputBootstrap` property name or payload shape (`{ config, icons }`) requires matching updates in `src/ui/sidePanel/components/promptInput/client.ts` (`PromptInputBootstrapData`).
- **Build config:** Moving or renaming the bundle output path requires updating `esbuild.js` and `src/ui/sidePanel/sidePanelProvider.ts` (`localResourceRoots`).

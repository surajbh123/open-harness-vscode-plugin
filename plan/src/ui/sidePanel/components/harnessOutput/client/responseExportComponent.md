---
source: src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Renders completed response export actions with 1-click Copy Markdown, Download raw response as .txt, and Open Raw in VS Code editor.
keywords: [response-export, download-txt, copy-markdown, open-raw, assistant-turn, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ResponseExportOptions
  - renderResponseExportActions
depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts
doc_hash: 3bbb36f79ec4
---

# `src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts`

## Purpose
Modular sub-component of the completed assistant response footer providing 1-click response export and quick actions: copying raw response text to the clipboard, downloading the raw unmodified harness response as a `.txt` file via the extension host's native Save dialog, and opening the raw response directly in an untitled VS Code editor tab.

## Public Contract & References
### Behaviour & Side Effects
- `renderResponseExportActions(options)`: Builds `.hk-response-footer-actions` containing:
  - **Copy**: Copies `options.getRawText()` via `copyTextToClipboard()` and flashes `Copied` with `.is-copied` for 1.6 s.
  - **Download .txt**: Posts `{ type: 'downloadHarnessResponse', messageId, fallbackText?, harnessId? }` to the extension host and flashes `Save…` with `.is-triggered` for 1.2 s.
  - **Raw**: Posts `{ type: 'openHarnessResponseInEditor', messageId, fallbackText?, harnessId? }` so users can inspect or search the unmodified raw harness output in a VS Code editor tab.
- Buttons are disabled when `hasExportableContent` is false (no response text, thoughts, or error content).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ResponseExportOptions` | interface | _local / re-exported_ |
| `renderResponseExportActions` | `(options: ResponseExportOptions) -> HTMLDivElement` | `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts` (`renderResponseFooter()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts` — `copyTextToClipboard`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `downloadHarnessResponse` | `{ messageId, fallbackText?, harnessId? }` | `Download .txt` button click handler |
| `webview -> host` | `openHarnessResponseInEditor` | `{ messageId, fallbackText?, harnessId? }` | `Raw` button click handler |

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
used_by_count: 3
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts
  - src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts
doc_hash: 1bd8e655ac67
---

# `src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts`

## Purpose
Modular sub-component for both completed assistant response footers and user prompt footers providing 1-click export and quick actions: copying raw prompt/response text to the clipboard, downloading the raw unmodified harness prompt or response as a `.txt` file via the extension host's native Save dialog, and opening the raw text directly in an untitled VS Code editor tab.

## Public Contract & References
### Behaviour & Side Effects
- `renderResponseExportActions(options)`: Builds `.hk-response-footer-actions` containing (adapting tooltips and `contentKind: 'prompt'` payloads when `options.contentKind === 'prompt'`):
  - **Copy**: Copies `options.getRawText()` via `copyTextToClipboard()` and flashes `Copied` with `.is-copied` for 1.6 s.
  - **Download .txt**: Posts `{ type: 'downloadHarnessResponse', messageId, fallbackText?, harnessId?, contentKind? }` to the extension host and flashes `Save…` with `.is-triggered` for 1.2 s.
  - **Raw**: Posts `{ type: 'openHarnessResponseInEditor', messageId, fallbackText?, harnessId?, contentKind? }` so users can inspect or search the unmodified raw harness prompt or output in a VS Code editor tab.
- Buttons are disabled when `hasExportableContent` is false (no exportable text or context).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ResponseExportOptions` | interface | _local / re-exported_ |
| `renderResponseExportActions` | `(options: ResponseExportOptions) -> HTMLDivElement` | `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts` (`renderResponseFooter()`); `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`buildMessageElement()`) |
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

# Zolari — Multi-Harness AI Coding Extension for VS Code

Zolari docks a Secondary Side Bar workspace in VS Code combining a multi-harness AI chat interface, unified workspace context referencing (`@`, `@F:`, `@@`), code bookmarks, and a local IDE MCP server for connected coding agents.

## Capabilities

- **Universal Agent Harness Runtime:** Connects to external coding CLIs via ACP (`agy acp`, `copilot --acp`, `gemini --acp`, `opencode acp`, and custom ACP servers), native first-party adapters (`codex app-server`, `claude` stream-json, `agy` stream-json, `cursor-agent`), and a zero-CLI `vscode.lm` fallback, plus 2-harness read-only **Arena Mode** and cross-harness handoffs.
- **Unified Context Referencing:** Attach workspace files (`@`), folders (`@F:`), active session context (`@@`), editor line selections, clipboard images, and Explorer drag-and-drop items as removable compact chips and clickable inline pills.
- **Rich Streaming Output:** Incremental XSS-safe Markdown, collapsible Reasoning accordions, grouped Read Files cards, verified file/diff links, inline tool-approval and agent-question cards, lazy Mermaid diagram cards, and per-turn telemetry/export actions.
- **Code Bookmarks:** Split Mode (quick category view) and Full Mode (live search, `#tags`, custom categories with active routing, Trash recovery, inline Code Preview Pane, and batch send to chat).
- **Local IDE MCP Server:** Loopback-only (`127.0.0.1`) HTTP JSON-RPC 2.0 server with per-session Bearer auth exposing Zolari bookmarks and live VS Code diagnostics to connected harnesses.

## Requirements & Development

- **VS Code Engine:** `^1.146.0`
- **Bundler:** `esbuild` (Node CJS extension host + Browser IIFE webview clients & CSS)

| Command | Purpose |
|---|---|
| `npm run compile` | Type-check (`tsconfig.json` + `tsconfig.webview.json`), lint, and dev bundle |
| `npm run watch` | Parallel `tsc` + `esbuild --watch` development loop |
| `npm run package` | Production build (`__DEV__ = false`, minified, `console` stripped) |
| `npm run check-types` | Type-check both Node extension-host and browser webview TypeScript programs |
| `npm run lint` | Run ESLint across `src/` |
| `npm run docs:sync` | Sync `plan/` AST specs (`exports`, `depends_on`, `type_depends_on`, `used_by`, `AUTO:REFS`, `AUTO:DEPS`) and regenerate `plan/INDEX.md` |
| `npm run docs:check` | Verify all `plan/` specs, `plan/INDEX.md`, prose `src/` references, and `plan/README.md` links are in sync |
| `npm test` | Compile and run VS Code integration tests |

## Configuration & Commands

- **Settings:**
  - `zolari.harnesses` — machine-scoped per-harness overrides and custom ACP definitions (disabled in untrusted workspaces).
  - `zolari.logging.enabled` — opt-in structured diagnostic logging in production builds (always enabled in development builds).
- **Key Commands:** `Zolari: Toggle Zolari`, `Zolari: Add Selection to Chat`, `Zolari: Add Selection to Bookmarks`, `Zolari: Sign In to Agent Harness`, `Zolari: Restart Active Agent Harness`, `Zolari: Open Logs Folder`.

## Documentation & AI Context Map

- [`AGENTS.md`](./AGENTS.md) — Contributor and AI agent guidelines (plan-first discovery, plan ↔ code sync, JSDoc, logger).
- [`plan/README.md`](./plan/README.md) — System architecture, runtime boundaries, subsystem map, and end-to-end flows.
- [`plan/INDEX.md`](./plan/INDEX.md) — Auto-generated index of all mirrored source specifications.

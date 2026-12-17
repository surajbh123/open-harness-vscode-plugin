# `src/ui/sidePanel/components/promptInput/icons.ts`

## Purpose
Single source of truth for all inline SVG icons used by the `promptInput` component (both server-rendered markup in `markup.ts` and dynamic runtime re-rendering in `client.ts`, bootstrapped via `script.ts`).

## Exports
- `PROMPT_INPUT_ICONS: Readonly<Record<string, string>>` — map of icon keys (`plus`, `code`, `monitor`, `shield`, `bolt`, `sliders`, `mic`, `chevron`, `arrow-up`) to inline `<svg>` strings.
- `getPromptInputIconSvg(icon?: string): string` — returns the inline SVG string for a registered icon key, or `''` if missing/unknown.

## Notes
- Uses inline SVG markup with `currentColor` stroke so icons inherit VS Code theme colors automatically and comply with the strict webview CSP (`default-src 'none'`).

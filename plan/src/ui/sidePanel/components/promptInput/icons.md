# `src/ui/sidePanel/components/promptInput/icons.ts`

## Purpose
Registry of inline SVG icon markup strings used across the `promptInput` toolbar, context chips, mention picker, floating option dropdowns, Send/Stop button, and authentication banner.

## Exports
- `PROMPT_INPUT_ICONS: Readonly<Record<string, string>>` — includes `plus`, `code`, `monitor`, `shield`, `bolt`, `sliders`, `mic`, `chevron`, `arrow-up`, `folder`, `file`, `lines`, `paperclip`, `arrow-up-right`, `close`, `stop`, `check`, `terminal`, `alert`, `image`, `diff`, `slash`, `refresh`, and `gauge`.
- `getPromptInputIconSvg(icon?: string): string` — returns the registered SVG string or `''` if unknown.

# `src/ui/sidePanel/components/promptInput/icons.ts`

## Purpose
Central registry of inline SVG icons used by the prompt composer toolbar, Attached Context tray, compact chips, floating mention picker, and inline/action message references.

## Exports
- `PROMPT_INPUT_ICONS: Readonly<Record<string, string>>` — includes `plus`, `code`, `monitor`, `shield`, `bolt`, `sliders`, `mic`, `chevron`, `arrow-up`, `folder`, `file`, `lines`, `paperclip`, `arrow-up-right`, and `close`.
- `getPromptInputIconSvg(icon?: string): string` — returns the matching inline SVG markup or `''` if unknown.

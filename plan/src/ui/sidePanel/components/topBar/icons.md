# `src/ui/sidePanel/components/topBar/icons.ts`

## Purpose
Provides lightweight inline SVG icons for the `topBar` component with zero external font or asset dependencies. Supports resolving built-in icon keys as well as passing raw inline `<svg>...</svg>` strings for custom injected items.

## Exports
- `TOP_BAR_ICONS: Readonly<Record<string, string>>` — inline SVG registry containing `plus`, `chat`, `history`, `bookmark`, `cloud`, and `more`.
- `getTopBarIconSvg(icon?: string): string` — returns the matching built-in SVG markup for a registered key, returns raw `<svg...>` markup directly when provided for custom icons, or returns an empty string if missing/unknown.

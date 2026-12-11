# Pallattu Next.js App Router + Tailwind Starter

This starter runs `@pallattu/deck`, `@pallattu/table`, `@pallattu/charts`, `@pallattu/ingest`, `@pallattu/export`, and `@pallattu/transport` inside a Next.js App Router application styled with Tailwind CSS.

## Run Locally

```bash
npm install
npm run dev
```

## Notes for Next.js + Tailwind

- **Client boundary:** All `@pallattu/*` core packages are SSR-safe to import in Node, and interactive views mount into a DOM element inside a `'use client'` component (`src/components/AnalyticsWorkspace.tsx`).
- **Ingest, Export, and Transport:** Includes a CSV/XLSX import tab (`@pallattu/react/ingest`), one-click PDF and native editable PowerPoint export (`@pallattu/export`), and a composable HTTP client (`src/lib/transport.ts` using `@pallattu/transport`).
- **Tailwind Preflight compatibility:** `@pallattu/deck/style.css` scopes studio and widget styles to `.pd-*`, `.pt-*`, and `.pc-*` classes, so Tailwind CSS reset rules do not override widget layout.
- **Explicit container height:** Give standalone `PallattuChartView` and `PallattuTableView` wrappers a concrete height (for example `h-72` in Tailwind) so SVG plots and virtualized rows measure their viewport cleanly.

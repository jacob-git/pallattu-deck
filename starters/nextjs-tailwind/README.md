# Pallattu Next.js App Router + Tailwind Starter

This starter runs `@pallattu/deck`, `@pallattu/table`, and `@pallattu/charts` inside a Next.js App Router application styled with Tailwind CSS.

## Run Locally

```bash
npm install
npm run dev
```

## Notes for Next.js + Tailwind

- **Client boundary:** All `@pallattu/*` core packages are SSR-safe to import in Node, and interactive views mount into a DOM element inside a `'use client'` component (`src/components/AnalyticsWorkspace.tsx`).
- **Tailwind Preflight compatibility:** `@pallattu/deck/style.css` scopes studio and widget styles to `.pd-*`, `.pt-*`, and `.pc-*` classes, so Tailwind CSS reset rules do not override widget layout.
- **Explicit container height:** Give standalone `PallattuChartView` and `PallattuTableView` wrappers a concrete height (for example `h-72` in Tailwind) so SVG plots and virtualized rows measure their viewport cleanly.

# `@pallattu/react`

Optional thin React wrappers for `@pallattu/table`, `@pallattu/charts`, and `@pallattu/deck`. Core Pallattu packages remain zero-dependency; React is a peer dependency (`>=18.0.0`) only in this adapter package.

## Installation

```bash
npm install @pallattu/react react react-dom
```

## Usage

```tsx
import '@pallattu/deck/style.css';
import { PallattuTableView, PallattuChartView, PallattuDeckView } from '@pallattu/react';

export function AnalyticsPage({ rows }: { rows: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 420 }}>
      <PallattuTableView rows={rows} searchable editable pinnedTotals density="comfortable" />
    </div>
  );
}
```

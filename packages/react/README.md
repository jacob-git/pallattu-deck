# `@pallattu/react`

Optional thin React wrappers for `@pallattu/table`, `@pallattu/charts`, and `@pallattu/deck`.

All three product packages are **optional peer dependencies**, so a Table-only or Charts-only React app installs only the package it uses with zero studio CSS or unused visualization code. Existing root imports from `@pallattu/react` remain supported when all packages are installed.

## Independent Installation

### Table-only React app
```bash
npm install @pallattu/react @pallattu/table react react-dom
```
```tsx
import { useRef } from 'react';
import { PallattuTableView } from '@pallattu/react/table';
import type { PallattuTable } from '@pallattu/table';

export function OrdersGrid({ rows }: { rows: Record<string, unknown>[] }) {
  const tableRef = useRef<PallattuTable | null>(null);
  return (
    <div style={{ height: 420 }}>
      <PallattuTableView ref={tableRef} rows={rows} searchable editable pinnedTotals />
    </div>
  );
}
```

### Charts-only React app
```bash
npm install @pallattu/react @pallattu/charts react react-dom
```
```tsx
import { useRef } from 'react';
import { PallattuChartView } from '@pallattu/react/charts';
import type { PallattuChart } from '@pallattu/charts';

export function RevenueChart({ data }: { data: Record<string, unknown>[] }) {
  const chartRef = useRef<PallattuChart | null>(null);
  return (
    <div style={{ height: 320 }}>
      <PallattuChartView ref={chartRef} type="bar" xField="quarter" yField="revenue" data={data} />
    </div>
  );
}
```

### Full Dashboard Studio React app
```bash
npm install @pallattu/react @pallattu/deck react react-dom
```
```tsx
import '@pallattu/deck/style.css';
import { useRef } from 'react';
import { PallattuDeckView } from '@pallattu/react/deck';
import type { PallattuDeck } from '@pallattu/deck';

export function AnalyticsStudio({ rows }: { rows: Record<string, unknown>[] }) {
  const deckRef = useRef<PallattuDeck | null>(null);
  return (
    <PallattuDeckView
      ref={deckRef}
      datasets={[{ id: 'sales', rows }]}
      mode="view"
      theme="light"
    />
  );
}
```

## Ref Lifecycle & Strict Mode

All three wrappers forward object refs (`useRef`) and callback refs (including React 19 cleanup functions) to the underlying imperative instance (`PallattuTable`, `PallattuChart`, `PallattuDeck`). Replaced refs are cleanly detached without recreating the mounted widget, and refs reset to `null` on unmount.

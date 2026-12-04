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

## Instance refs

Each wrapper accepts an object or callback ref exposing its underlying Pallattu instance after the mount effect runs. Replacing the ref detaches the previous ref and attaches the same instance to the new ref. Unmounting clears the ref and destroys the instance. Callback refs may return a cleanup function on React versions that support it.

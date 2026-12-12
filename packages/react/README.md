# `@pallattu/react`

Optional wrappers for `@pallattu/table`, `@pallattu/charts`, `@pallattu/ingest`, and `@pallattu/deck` in React 18 and newer.

The examples use TSX. In a JavaScript React app, use the same JSX and omit TypeScript annotations, type imports, and ref type parameters.

All four product packages are **optional peer dependencies**, so a Table-only, Charts-only, or Ingest-only React app installs only the package it uses with zero studio CSS or unused visualization code. Existing root imports from `@pallattu/react` remain supported when all packages are installed.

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
      <PallattuTableView ref={tableRef} rows={rows} rowKey="id" searchable pinnedTotals />
    </div>
  );
}
```

Pass rows with unique `id` values. See the [editable Table example](https://github.com/jacob-git/pallattu-deck/blob/main/packages/table/README.md#react-quick-start) for keeping React state in sync with accepted edits.

### Charts-only React app (Recommended: per-family subpaths)
```bash
npm install @pallattu/react @pallattu/charts react react-dom
```
```tsx
import { useRef } from 'react';
import { BarChartView } from '@pallattu/react/charts/cartesian';
import type { PallattuChartCore } from '@pallattu/charts/core';

export function RevenueChart({ data }: { data: Record<string, unknown>[] }) {
  const chartRef = useRef<PallattuChartCore | null>(null);
  return (
    <div style={{ height: 320 }}>
      <BarChartView ref={chartRef} xField="quarter" yField="revenue" data={data} />
    </div>
  );
}
```

Import `@pallattu/react/charts/core` (`PallattuChartCoreView`) when composing custom renderer lists or interceptors (`facetsChartInterceptor`, `canvasPlotInterceptor`), or `@pallattu/react/charts` (`PallattuChartView`) only when an app renders arbitrary chart families dynamically:

| Import Subpath | Exported Components |
| --- | --- |
| `@pallattu/react/charts/core` | `PallattuChartCoreView`, `createFamilyChartView` |
| `@pallattu/react/charts/cartesian` | `BarChartView`, `LineChartView`, `AreaChartView`, `ComboChartView` |
| `@pallattu/react/charts/horizontal-bar` | `HorizontalBarChartView`, `DivergingBarChartView` |
| `@pallattu/react/charts/pie` | `PieChartView`, `DonutChartView` |
| `@pallattu/react/charts/kpi` | `KpiCardView` |
| `@pallattu/react/charts/scatter` | `ScatterChartView` |
| `@pallattu/react/charts/analytical` | `HistogramChartView`, `BubbleChartView`, `HeatmapChartView`, `WaterfallChartView`, `BoxPlotChartView` |
| `@pallattu/react/charts/funnel` | `FunnelChartView` |
| `@pallattu/react/charts/treemap` | `TreemapChartView` |
| `@pallattu/react/charts/bullet` | `BulletChartView` |
| `@pallattu/react/charts/gantt` | `GanttChartView` |
| `@pallattu/react/charts/sankey` | `SankeyChartView` |
| `@pallattu/react/charts/geo` | `GeoMapChartView` |
| `@pallattu/react/charts/gauge` | `GaugeChartView` |
| `@pallattu/react/charts/radar` | `RadarChartView` |
| `@pallattu/react/charts/dumbbell` | `DumbbellChartView` |
| `@pallattu/react/charts/calendar` | `CalendarHeatmapChartView` |
| `@pallattu/react/charts/candlestick` | `CandlestickChartView` |
| `@pallattu/react/charts/sunburst` | `SunburstChartView` |
| `@pallattu/react/charts` | `PallattuChartView` (preloads all 33 families) |

See the [Charts example](https://github.com/jacob-git/pallattu-deck/blob/main/packages/charts/README.md#react-quick-start) for keyboard selection and a download button.

### Ingest-only React app
```bash
npm install @pallattu/react @pallattu/ingest react react-dom
```
```tsx
import { useRef } from 'react';
import { PallattuIngestView } from '@pallattu/react/ingest';
import type { IngestSchema, PallattuIngest } from '@pallattu/ingest';

const schema: IngestSchema = {
  fields: [
    { key: 'orderId', label: 'Order ID', type: 'string', required: true, unique: true },
    { key: 'amount', label: 'Amount', type: 'number', required: true, min: 0 },
  ],
};

export function OrdersImporter() {
  const ingestRef = useRef<PallattuIngest | null>(null);
  return (
    <PallattuIngestView
      ref={ingestRef}
      schema={schema}
      batchSize={200}
      onComplete={(res) => console.log('Accepted rows:', res.acceptedRowIndexes.length)}
    />
  );
}
```

### Full Dashboard Studio React app
```bash
npm install @pallattu/react @pallattu/deck react react-dom
```
```tsx
import '@pallattu/deck/style.css';
import { PallattuDeckView } from '@pallattu/react/deck';
import { createDefaultConfig } from '@pallattu/deck';

const config = createDefaultConfig({
  title: 'Sales Overview',
  widgets: [{
    id: 'total-revenue',
    type: 'kpi',
    title: 'Total Revenue',
    position: { x: 0, y: 0, w: 4, h: 2 },
    query: {
      datasetId: 'sales',
      aggregations: [{ field: 'revenue', op: 'sum', as: 'total' }],
    },
    options: { yField: 'total', valueFormat: 'currency' },
  }],
});

const datasets = [{
  id: 'sales',
  rows: [{ revenue: 42000 }, { revenue: 51000 }],
}];

export function AnalyticsStudio() {
  return (
    <PallattuDeckView
      config={config}
      datasets={datasets}
      mode="view"
      style={{ minHeight: 480 }}
    />
  );
}
```

See the [Studio example](https://github.com/jacob-git/pallattu-deck/blob/main/packages/deck/README.md#react-quick-start) for saving and reopening a report.

## Props and lifecycle

- **Table and Charts** apply options passed as props after a render. Give each wrapper a height or render it in a container with a height.
- **Studio** updates the supplied `mode`, `theme`, `themeTokens`, `density`, and `showToolbar` when their props change. `onChange`, `onModeChange`, and `onFilterChange` use the latest callbacks. Studio reads `config`, `datasets`, `onSave`, and other setup options on mount. Use the instance's `updateDatasetRows()` and `loadConfig()` methods for later data and report changes.
- The wrappers mount after the component renders in the browser and destroy their instances on unmount, including during React Strict Mode's development checks.

### Instance refs

Each wrapper forwards a ref to its product instance (`PallattuTable`, `PallattuChartCore` / `PallattuChart`, or `PallattuDeck`). Object refs start at `null`, receive the instance after mount, and reset on unmount. Callback refs receive the instance and are detached on replacement or unmount. In React 19, a callback ref can return a cleanup function.

### Server rendering

On the server, each wrapper renders a host `div`. The interactive widget mounts on the client. In frameworks with server and client components, put the wrapper in a client component. Read browser storage in an effect or an event handler, as shown in the [Studio save example](https://github.com/jacob-git/pallattu-deck/blob/main/packages/deck/README.md#react-quick-start).

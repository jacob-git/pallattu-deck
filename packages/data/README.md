# @pallattu/data

Zero-dependency in-memory data engine for schema inference, filtering, grouping, aggregations, sorting, multi-series pivoting, computed fields, CSV parsing, and pluggable async query adapters.

## Install

```bash
npm install @pallattu/data
```

## Quick Start

```ts
import { DataEngine, parseCsv } from '@pallattu/data';

const rows = parseCsv('region,revenue,units\nNorth,42000,14\nSouth,28500,9');

const engine = new DataEngine();
engine.registerDataset({ id: 'orders', rows });

const result = engine.query({
  datasetId: 'orders',
  computedFields: [{ as: 'unitPrice', op: 'div', left: 'revenue', right: 'units' }],
  filters: [{ field: 'revenue', operator: 'gte', value: 10000 }],
  groupBy: ['region'],
  aggregations: [{ field: 'revenue', op: 'sum', as: 'totalRevenue' }],
  sort: [{ field: 'totalRevenue', direction: 'desc' }],
});
```

## Key Exports

- `DataEngine`: `registerDataset`, `updateDatasetRows`, `removeDataset`, `getDataset`, `listDatasets`, `query`, `queryAsync`, `registerAsyncSource`, `getDistinctValues`, `subscribe`.
- `parseCsv`: Parses RFC-style CSV text into typed row objects with automatic number/boolean coercion.
- `pivotRows`: Pivots long grouped rows into multi-series rows for stacked/grouped charts.
- Pure helpers: `inferSchema`, `applyFilters`, `groupAndAggregate`, `sortRows`, `applyComputedFields`.

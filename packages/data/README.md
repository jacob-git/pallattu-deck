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

## Use with React

Run queries in your component and pass the resulting rows to a chart or table. This example recomputes regional totals when `rows` changes.

```bash
npm install @pallattu/data @pallattu/charts @pallattu/react
```

```tsx
import { useMemo } from 'react';
import { DataEngine, type DatasetRow } from '@pallattu/data';
import { PallattuChartView } from '@pallattu/react/charts';

const sampleRows = [
  { region: 'North', revenue: 42000 },
  { region: 'North', revenue: 12000 },
  { region: 'South', revenue: 28500 },
];

export function RevenueByRegion({ rows = sampleRows }: { rows?: DatasetRow[] }) {
  const totals = useMemo(() => {
    const engine = new DataEngine();
    engine.registerDataset({ id: 'orders', rows });
    return engine.query({
      datasetId: 'orders',
      groupBy: ['region'],
      aggregations: [{ field: 'revenue', op: 'sum', as: 'totalRevenue' }],
    }).rows;
  }, [rows]);

  return (
    <PallattuChartView
      style={{ height: 320 }}
      type="bar"
      xField="region"
      yField="totalRevenue"
      valueFormat="currency"
      data={totals}
    />
  );
}
```

Use a new array when replacing rows. For a grid, pass `totals` as the `rows` prop on the [React Table wrapper](https://github.com/jacob-git/pallattu-deck/blob/main/packages/table/README.md#react-quick-start).

## Key Exports

- `DataEngine`: `registerDataset`, `updateDatasetRows`, `removeDataset`, `getDataset`, `listDatasets`, `query`, `queryAsync`, `registerAsyncSource`, `getDistinctValues`, `subscribe`.
- `parseCsv`: Parses RFC-style CSV text into typed row objects with automatic number/boolean coercion.
- `pivotRows`: Pivots long grouped rows into multi-series rows for stacked/grouped charts.
- `explainQueryMetric`, `reopenMetricQuestion`, `encodeQuestionToHash`, `decodeQuestionFromHash`, `serializeMetricQuestion`, `parseMetricQuestion`: Metric lineage, ratio numerator/denominator tracing, duplicate deduplication reporting, split reconciliation, and portable row-free `SavedMetricQuestion` persistence.
- `QUERY_SPEC_JSON_SCHEMA`, `VALID_FILTER_OPERATORS`, `VALID_AGGREGATION_OPS`, `validateQuerySpecAgainstSchemas`: JSON Schema Draft 2020-12 metadata and zero-dependency `QuerySpec` validator against registered dataset schemas for host LLM / tool-calling integrations.
- Pure helpers: `inferSchema`, `applyFilters`, `groupAndAggregate`, `sortRows`, `applyComputedFields`.

# @pallattu/data

Zero-dependency in-memory data engine for schema inference, filtering, grouping, aggregations, multi-series pivoting, and pluggable async query adapters.

## Example

```ts
import { DataEngine } from '@pallattu/data';

const engine = new DataEngine();
engine.registerDataset({ id: 'orders', rows });

const result = engine.query({
  datasetId: 'orders',
  groupBy: ['region'],
  aggregations: [{ field: 'revenue', op: 'sum', as: 'totalRevenue' }],
  sort: [{ field: 'totalRevenue', direction: 'desc' }],
});
```

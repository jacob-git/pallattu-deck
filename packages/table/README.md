# @pallattu/table

Zero-dependency virtualized interactive data table built on native browser APIs, with sticky sortable headers, pointer-based column resizing, collapsible row grouping with numeric subtotals, quick search, and CSV export.

## Example

```ts
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(container, {
  rows,
  groupBy: 'region',
  columns: [
    { key: 'id', label: 'Order ID', width: 110 },
    { key: 'region', label: 'Region', width: 100 },
    { key: 'revenue', label: 'Revenue', width: 120, align: 'right', valueFormat: 'currency' },
  ],
});
```

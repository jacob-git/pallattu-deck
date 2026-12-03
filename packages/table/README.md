# @pallattu/table

Zero-dependency virtualized interactive data table built on native browser APIs. Works standalone with no studio CSS or globals required.

## Install

```bash
npm install @pallattu/table
```

## Quick Start

```ts
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.querySelector('#table')!, {
  rows,
  searchable: true,
  columnFilters: true,
  selectable: true,
  exportable: true,
  groupBy: 'region',
  columns: [
    { key: 'id', label: 'Order ID', width: 110, pinned: 'left' },
    { key: 'region', label: 'Region', width: 100 },
    { key: 'revenue', label: 'Revenue', width: 130, align: 'right', valueFormat: 'currency', dataBar: true },
  ],
  onSelectionChange: (selectedRows) => {
    console.log('Selected:', selectedRows.length);
  },
});

// Update options/rows, read selection, export CSV, and clean up
table.update({ ...options, rows: nextRows });
const selected = table.getSelectedRows();
table.exportCsv('orders.csv');
table.destroy();
```

## Features

- Fixed-height row virtualization for large in-memory datasets
- Single and multi-column sorting (`Shift+click` or `Shift+Enter` on focused headers)
- Pointer-based column resizing, left column pinning, and column visibility toggle
- Quick search, per-column filters, single-field row grouping with numeric subtotals
- Row selection checkboxes, inline data bars, threshold color rules, and CSV export
- Adapts to `--pd-surface`, `--pd-surface-subtle`, `--pd-border`, `--pd-text`, and `--pd-text-muted` tokens with standalone defaults

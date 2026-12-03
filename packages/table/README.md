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

- Fixed-height row virtualization and horizontal column virtualization (`virtualizeColumns`, `columnOverscan`) for tall and wide datasets
- Incremental row transactions (`applyTransaction`) and client-side pagination (`pagination`, `setPage`, `setPageSize`, `getPaginationInfo`)
- Independent remote row-source contract (`remoteRowSource`, `RemoteRowModel`, `refreshRemote`, `retryRemote`, `getRemoteStats`) with block caching, LRU eviction, `AbortController` cancellation, retry banners, and selection across unloaded rows
- Single and multi-column sorting (`Shift+click` or `Shift+Enter` on focused headers)
- Pointer-based column resizing, left and right column pinning, column reordering, grouped headers, and visibility toggles
- Public state API (`getState`, `setState`, `onStateChange`) and stable row-ID selection/focus (`rowKey` or `id`; fallback source-index keys stay stable across sort, filter, grouping, and edits, while explicit `rowKey`/`id` is recommended when rows are added or removed externally)
- Quick search, typed per-column filters (text, numeric range, date range, multi-select), multi-level row grouping (`groupBy: string | string[]`) with configurable `aggFunc` (`sum`, `avg`, `min`, `max`, `count`), tree data (`treeData`), master/detail expandable rows (`detailRenderer`), and pinned totals footers (`pinnedTotals`)
- Context menus (`getContextMenuItems`), print layout HTML (`buildPrintHtml`), and CSV export policies (`scope: 'filtered' | 'selected' | 'all'`, `escapeFormulas` neutralization)
- Editable cells with built-in `text`, `number`, `date`, `boolean`, and `select` editors, custom `cellRenderer`/`editor` lifecycle cleanup, validation, and copy-on-write row updates (`mutateRows` defaults to `false`)
- Host-controlled async commit hooks (`onBeforeEditCommit`), rollback and retry on failed saves (`retryLastFailedEdit`), and separate edit undo/redo (`undoEdit`, `redoEdit`)
- Cell and range selection, TSV clipboard copy/paste (`copySelectionToTsv`, `pasteTsv`), `fillDown`, and selection summaries (`getSelectionSummary`)
- Row selection checkboxes, inline data bars, threshold color rules, and CSV export
- Adapts to `--pd-surface`, `--pd-surface-subtle`, `--pd-border`, `--pd-text`, and `--pd-text-muted` tokens with standalone defaults

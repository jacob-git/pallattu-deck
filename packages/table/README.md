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

## Cross-column filters and named views

Call `table.setFilterExpression(expression)` to combine field comparisons in nested `and` and `or` groups. Pass `null` to clear it. Search and per-column filters still apply. Text comparisons support `equals` and `contains`. Numeric comparisons support `eq`, `lt`, and `gt`. Remote sources receive the same expression on block and group requests. A JavaScript host can reuse `compileTableFilter(expression, columns)` as an array predicate.

```ts
import { mountTableAnalysisControls } from '@pallattu/table';

const cleanup = mountTableAnalysisControls(toolbar, table, {
  load: () => JSON.parse(localStorage.getItem('orders.views') ?? '[]'),
  save: views => localStorage.setItem('orders.views', JSON.stringify(views)),
});
```

The controls let users edit nested filters and create, rename, open, or reset views. Each view snapshots table state, including grouping, column layout, and filters. Reset restores the state at mount. Opening an older view clears any cross-column filter when the saved state omits it. If a field needed by a filter, sort, or group was removed, opening the view reports the missing field and preserves the current view. Call `cleanup()` when unmounting the controls. The Renderers & Validation demo includes a persistent example.

## Column sizing and sort order

Open **Columns** and choose **Fit columns to content** or **Fit columns to viewport**. The same actions are available as `table.fitColumnsToContent()` and `table.fitColumnsToViewport()`. Both update the widths returned by `getState()`.

Content fitting measures column labels and formatted text for visible columns across filtered local rows, including offscreen rows. For remote data it uses the currently loaded rows in the active view. It never requests additional pages to measure them. For custom-rendered cells, use a formatter to supply representative text or set an explicit width for controls and images.

Viewport fitting reserves space for row selection and pinned columns, then shares the remaining space among visible, unpinned columns. Minimum widths can require horizontal scrolling. Maximum widths can leave spare space.

For business ordering, set `comparator(left, right, leftRow, rightRow)` on a column. Return a negative, zero, or positive number for ascending order. The table reverses the result for descending order, breaks ties using later sort keys, and keeps missing values last. Remote sources receive sort keys and directions and implement the corresponding order in the host. The **Renderers & Validation** demo sorts its Priority column as Critical, High, Medium, Low.

## Pin records and reorder a queue

Enable `rowActions: true` on a local grid with unique, stable row keys. Click a row or use the grid’s navigation keys to choose it, then activate **Pin row**, **Move row up**, or **Move row down**. You can also call `setPinnedRowKeys(keys)` and `moveRow(key, direction)` directly.

Pinned records appear in a read-only reference table above the scrolling grid. They stay available when filtered out or on another page. Their original rows still follow the active filters and sorts, and pinning leaves totals and export scope unchanged.

Moves swap adjacent matching rows in the manual order and leave filtered-out rows in their original slots. Move controls are disabled during sorting, grouping, or tree display. Clearing a sort reveals the manual order again. Persist `rowOrder` and `pinnedRowKeys` through table state or named views. Newly added records follow the saved keys in source order. Try the controls in **Renderers & Validation**.

## Nested remote groups

For a region → account → invoice grid, configure `groupBy: ['region', 'account']` and a stable invoice `rowKey`. The root request has an empty `groupPath`. Return the root groups and the overall record count. Give every group a globally unique `groupKey`, its full path, and the count of its immediate children.

For `['North']`, return a page of account descriptors in `groups`, an empty `rows` array, and the total account count under North. For `['North', 'Acme']`, return the requested invoices in `rows` and Acme’s invoice count. Child page offsets are relative to the requested parent. `endRow` is exclusive. Use the request’s abort signal when fetching from the host.

With the grid focused, use the arrow keys to reach a group and Enter or Space to expand or collapse it. Retry reloads failed child pages while retaining loaded siblings.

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

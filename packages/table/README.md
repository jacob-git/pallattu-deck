# @pallattu/table

Zero-dependency virtualized interactive data table built on native browser APIs. Works standalone with no studio CSS or globals required.

## Install

```bash
npm install @pallattu/table
```

## React Quick Start

In an existing React app, install both packages.

```bash
npm install @pallattu/table @pallattu/react
```

Render `OrdersGrid` in your app. This grid has a fixed height and uses order IDs as row keys so an edit keeps targeting the same order when rows are sorted or filtered.

```tsx
import { useState } from 'react';
import { PallattuTableView } from '@pallattu/react/table';
import type { TableCellChange, TableColumn, TableRow } from '@pallattu/table';

const initialRows: TableRow[] = [
  { id: 'O-1', region: 'North', revenue: 120 },
  { id: 'O-2', region: 'South', revenue: 90 },
];

const columns: TableColumn[] = [
  { key: 'id', label: 'Order' },
  { key: 'region', label: 'Region' },
  { key: 'revenue', label: 'Revenue', valueFormat: 'currency', editor: 'number', editable: true },
];

export function OrdersGrid() {
  const [rows, setRows] = useState(initialRows);

  function applyEdits(changes: TableCellChange[]) {
    setRows(current => current.map(row => {
      const updates = changes
        .filter(change => change.rowKey === row.id)
        .map(change => [change.columnKey, change.nextValue]);
      return updates.length ? { ...row, ...Object.fromEntries(updates) } : row;
    }));
  }

  return (
    <PallattuTableView
      rows={rows}
      columns={columns}
      rowKey="id"
      style={{ height: 320 }}
      searchable
      onCellEdit={applyEdits}
    />
  );
}
```

Pass fresh rows as props when the data changes. `onCellEdit` writes accepted edits back to React state so they survive subsequent renders. Add `onBeforeEditCommit` to save via the host and let the grid handle rejected edits. The wrapper handles cleanup and accepts a ref for methods such as `getState()` and `exportCsv()`. See the [React adapter guide](https://github.com/jacob-git/pallattu-deck/blob/main/packages/react/README.md#props-and-lifecycle).

## Quick Start

Add a table container with a height so the grid can calculate its visible rows.

```html
<div id="table" style="height: 320px"></div>
```

```ts
import { PallattuTable } from '@pallattu/table';

const rows = [
  { id: 'O-1', region: 'North', revenue: 120 },
  { id: 'O-2', region: 'South', revenue: 90 },
];

const table = new PallattuTable(document.querySelector('#table')!, {
  rows,
  searchable: true,
  columnFilters: true,
  selectable: true,
  exportable: true,
  exportFilename: 'orders.csv',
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
```

Call `table.setRows(nextRows)` when the host receives new data. Use `update(options)` to replace the full set of options. The toolbar downloads a file with the configured `exportFilename`. Call `exportCsv()` to get the CSV text directly.

```ts
const selected = table.getSelectedRows();
const csv = table.exportCsv({ scope: 'filtered' });
```

Call `table.destroy()` when the host removes the grid.

## Editing and failed saves

Set `editable: true` to enable cell editing, or set `editable: true` on individual columns. Set a stable `rowKey` or provide an `id` on each row. Select an editable cell and press F2 or Enter to edit it. Press Enter to save or Escape to cancel.

Use `onBeforeEditCommit(changes)` to save edits through the host. Return `false` or reject the promise if the save fails. The grid rolls the affected edit back, shows an error, and offers **Retry**. Use `onCellEdit(changes)` to react to accepted edits. The host supplies the latest saved rows when it mounts the grid again.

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

## Calculated columns

On a table with local rows, set `editableCalculatedColumns: true` to show the **Calculated columns** editor. In **Derived Margin & Aggregates**, create a column with key `margin`, formula `profit / revenue`, and Percent format. The zero-revenue row has a blank margin. Sort or filter the column, then save and reopen a named view to restore the formula and query together.

Hosts can supply definitions through `calculatedColumns` or replace them through `setCalculatedColumns(definitions)`. The setter returns a map of validation errors and applies the replacement only when that map is empty. Use `getCalculatedColumnErrors()` to inspect errors from options or restored state. Keys use letters, digits, and underscores and can start with a letter or underscore. Formulas can reference base columns and earlier calculated columns, including values resolved by a base column's `valueGetter`. They support arithmetic, parentheses, and the functions `abs`, `round`, `min`, `max`, and `coalesce`. Missing inputs and division by zero yield blank cells.

Calculation results are read-only. Sorting, filtering, and export use the evaluated values. The formula definitions are JSON-compatible and travel with `TableState`. Older state patches that omit `calculatedColumns` preserve the current definitions. Pass an empty array to clear them.

## Column sizing and sort order

Open **Columns** and choose **Fit columns to content** or **Fit columns to viewport**. The same actions are available as `table.fitColumnsToContent()` and `table.fitColumnsToViewport()`. Both update the widths returned by `getState()`.

Content fitting measures column labels and formatted text for visible columns across filtered local rows, including offscreen rows. For remote data it uses the currently loaded rows in the active view. It never requests additional pages to measure them. For custom-rendered cells, use a formatter to supply representative text or set an explicit width for controls and images.

Viewport fitting reserves space for row selection and pinned columns, then shares the remaining space among visible, unpinned columns. Minimum widths can require horizontal scrolling. Maximum widths can leave spare space.

For business ordering, set `comparator(left, right, leftRow, rightRow)` on a column. Return a negative, zero, or positive number for ascending order. The table reverses the result for descending order, breaks ties using later sort keys, and keeps missing values last. Remote sources receive sort keys and directions and implement the corresponding order in the host. The **Renderers & Validation** demo sorts its Priority column as Critical, High, Medium, Low.

## Localization and right-to-left layouts

Pass `messages` to override built-in labels, announcements, and errors, including those in the formula editor and optional analysis controls. Each omitted entry uses the corresponding English message. Import `defaultTableMessages` for the full list. Messages that include changing values are functions so the translation can place those values in the right order.

```ts
const table = new PallattuTable(host, {
  rows,
  dir: 'rtl',
  locale: 'ar-EG',
  messages: {
    gridLabel: 'جدول الطلبات',
    nextPage: 'التالي',
    previousPage: 'السابق',
    findPosition: (current, total) => `${current} من ${total}`,
    remoteError: error => `تعذّر تحميل الصفوف: ${error}`,
  },
});
```

Set `lang` on the host element to the language of the text. The `locale` option formats counts and formatted numeric cells, with any per-column locale taking precedence. In right-to-left layouts, the horizontal arrow keys follow the visual direction. Supply localized column labels, custom editor and menu text, and messages returned by host validation and data callbacks. Analysis controls read the table's messages when mounted.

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
- Interactive Pivot Mode (`pivotable: true` / `setPivotConfig()`) with row dimensions, column dimensions, value aggregations (`sum`, `avg`, `min`, `max`, `count`, `countDistinct`), multi-level subtotals, swap action, `TableState.pivot` persistence, and grand totals computed directly over filtered source rows (unlike `@pallattu/data`'s `pivotRows()` chart-series helper, Table Pivot Mode shapes interactive grid columns, subtotals, and totals inside the standalone table)
- Adapts to `--pd-surface`, `--pd-surface-subtle`, `--pd-border`, `--pd-text`, and `--pd-text-muted` tokens with standalone defaults

## Standalone Web Component (`<pallattu-table>`)

Register the zero-dependency Custom Element for declarative HTML, server-rendered pages, or framework interoperability:

```html
<pallattu-table theme="light" searchable="true" selectable="true" style="height: 360px">
  <script type="application/json">
    {
      "rows": [{ "id": "R-1", "account": "Northstar", "revenue": 42000 }],
      "columns": [
        { "key": "id", "label": "ID", "width": 90 },
        { "key": "account", "label": "Account", "width": 160 },
        { "key": "revenue", "label": "Revenue", "valueFormat": "currency", "align": "right" }
      ]
    }
  </script>
</pallattu-table>
<script type="module">
  import { registerPallattuTableElement } from '@pallattu/table';
  registerPallattuTableElement();
</script>
```

- **Attributes:** `theme`, `density`, `dir`, `searchable`, `selectable`, `editable`, `exportable`, `column-filters`, `pinned-totals`, `findable`, `group-by`, `row-height`, `options`
- **Properties:** `table` (live `PallattuTable` instance), `rows`, `columns`, `options`, `state`
- **Events:** `pt-state-change`, `pt-sort-change`, `pt-selection-change`, `pt-selection-descriptor-change`, `pt-cell-edit`, `pt-drafts-change`, `pt-row-click`
- **Reconnect state preservation:** Detaching and reattaching `<pallattu-table>` snapshots `table.getState()` and restores search, sorts, filters, and selection on reconnect.

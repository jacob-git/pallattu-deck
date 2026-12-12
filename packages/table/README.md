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

### Export Subpath (`@pallattu/table/xlsx`)

Import single-sheet (`toXlsx`) or multi-sheet (`toMultiSheetXlsx`) OpenXML workbook writers directly without bundling the full grid controller:

```ts
import { toMultiSheetXlsx, toXlsx } from '@pallattu/table/xlsx';

const bytes = toXlsx(rows, columns, {
  sheetName: 'Orders',
  freezeHeader: true,
  autoFilter: true,
  conditionalFormats: rules,
});

const workbook = toMultiSheetXlsx([
  { name: 'Orders', rows, columns, options: { freezeHeader: true, autoFilter: true } },
  { name: 'Summary', rows: summaryRows, columns: summaryCols },
]);
```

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

## Filter popovers, header menus, and column drag

Enable interactive Set Filter popovers (with value search and multi-select checkboxes), active filter chips, per-column header menus (Sort, Pin, Auto-fit, Hide), and drag-and-drop column reordering without custom markup:

```ts
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('filters-table')!, {
  rows,
  rowKey: 'id',
  columnFilters: true,
  filterPopovers: true,
  headerMenus: true,
  columnDragReorder: true,
  columns: [
    { key: 'account', label: 'Account', width: 170, filterType: 'text', headerTooltip: 'Primary contracting entity' },
    { key: 'region', label: 'Region', width: 120, filterType: 'set' },
    { key: 'arr', label: 'ARR', width: 120, align: 'right', filterType: 'number', valueFormat: 'currency' },
    { key: 'renewal', label: 'Renewal', width: 130, filterType: 'date', valueFormat: 'date' },
  ],
});

// Download filtered rows as an OpenXML workbook with frozen header and auto-filter
table.downloadXlsx('accounts.xlsx', { scope: 'filtered', freezeHeader: true, autoFilter: true });
```

## Spreadsheet editing, rich editors, and full-row CRUD

Combine single-click/type-to-edit ergonomics, `autocomplete`/`multiselect`/`textarea` editors, `valueParser`/`valueSetter`, full-row edit mode (`editMode: 'row'`), and built-in Add Row / Delete Selected actions:

```ts
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('crud-table')!, {
  rows,
  rowKey: 'id',
  selectable: true,
  editable: true,
  editMode: 'row',
  singleClickEdit: true,
  typeToEdit: true,
  enterNavigatesVertically: true,
  allowRowAdd: true,
  allowRowDelete: true,
  rowDragReorder: true,
  createEmptyRow: () => ({ id: `T-${Date.now()}`, title: 'New Item', owner: 'Ada', tags: [] }),
  columns: [
    { key: 'title', label: 'Title', width: 180 },
    { key: 'owner', label: 'Owner', width: 150, editor: 'autocomplete', editorOptions: ['Ada', 'Grace', 'Linus'] },
    { key: 'tags', label: 'Tags', width: 170, editor: 'multiselect', editorOptions: ['SaaS', 'Renewal', 'VIP'] },
  ],
});
```

## Workspace panels, sparklines, and live streaming

Compose the drag-to-group bar (`groupPanel`, `groupDisplayType`, `groupIncludeFooter`), dockable `sideBar` (Columns, Filters, Pivot), `statusBar`, inline SVG `sparkline` columns, and frame-coalesced `applyTransactionAsync` updates with directional cell flash:

```ts
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('workspace-table')!, {
  rows,
  rowKey: 'id',
  selectable: true,
  groupPanel: true,
  groupDisplayType: 'singleColumn',
  groupIncludeFooter: true,
  groupDefaultExpanded: 1,
  sideBar: { panels: ['columns', 'filters', 'pivot'], defaultPanel: 'columns' },
  statusBar: true,
  enableCellChangeFlash: true,
  conditionalFormats: [
    { id: 'cf-mrr-scale', kind: 'colorScale', columnKey: 'mrr', colors: ['#eff6ff', '#1d4ed8'] },
    { id: 'cf-mrr-icons', kind: 'iconSet', columnKey: 'mrr', iconSet: 'arrows' },
  ],
  columns: [
    { key: 'account', label: 'Account', width: 160, pinned: 'left' },
    { key: 'region', label: 'Region', width: 110 },
    { key: 'mrr', label: 'MRR', width: 110, align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
    { key: 'trend', label: 'Trend', width: 120, sparkline: { type: 'area' } },
  ],
});

void table.applyTransactionAsync({ update: [{ id: 'W-101', mrr: 15250 }] });
```

## Row selection modes, flex & collapsible column groups, and async Set Filters

Configure single or conditional/cascading row selection (`selectable: 'single'`, `isRowSelectable`, `groupSelectsChildren`, `Shift+Click` checkbox ranges), proportional `flex` columns with position/pin/visibility locks, multi-tier collapsible column header groups (`columnGroups`, `columnGroupShow`), imperative navigation (`scrollToRow`, `scrollToColumn`, `expandAllGroups`, `collapseAllGroups`, `setGroupExpanded`, `toggleColumnGroup`), and async `remoteRowSource.getDistinctValues` Set Filter loading:

```ts
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('ergonomics-table')!, {
  rows,
  rowKey: 'id',
  selectable: 'multiple',
  groupBy: 'region',
  groupSelectsChildren: true,
  isRowSelectable: (row) => row.status !== 'Locked',
  columnGroups: [
    { id: 'Revenue/H1', label: 'H1 Breakdown', collapsible: true, defaultCollapsed: false },
  ],
  columns: [
    { key: 'id', label: 'ID', width: 90, lockPosition: 'left', lockPinned: true, lockVisible: true },
    { key: 'q1', label: 'Q1', group: ['Revenue', 'H1'], width: 100, columnGroupShow: 'open' },
    { key: 'q2', label: 'Q2', group: ['Revenue', 'H1'], width: 100, columnGroupShow: 'open' },
    { key: 'h1Total', label: 'H1 Total', group: ['Revenue', 'H1'], width: 110, columnGroupShow: 'closed' },
    { key: 'notes', label: 'Notes', flex: 1, minWidth: 140 },
  ],
});

table.expandAllGroups();
// In remote grouped mode, expandAllGroups() progressively expands loaded and newly fetched
// child groups; pass { maxDepth: 1 } to cap remote expansion at a specific depth.
table.expandAllGroups({ maxDepth: 1 });
table.toggleColumnGroup('Revenue/H1');
table.scrollToRow('A-42', 'center');
```

## Features

- Fixed-height row virtualization (`rowHeight`), variable-height virtualization (`autoRowHeight`, `getRowHeight`, `detailRowHeight`), and horizontal column virtualization (`virtualizeColumns`, `columnOverscan`)
- Incremental transactions (`applyTransaction`) and frame-coalesced streaming updates (`applyTransactionAsync`, `flushAsyncTransactions`) with directional cell flash (`enableCellChangeFlash`, `flashCells`)
- Client-side pagination (`pagination`, `setPage`, `setPageSize`, `getPaginationInfo`)
- Independent remote row-source contract (`remoteRowSource`, `RemoteRowModel`, `refreshRemote`, `retryRemote`, `getRemoteStats`) with block caching, LRU eviction, `AbortController` cancellation, retry banners, and selection across unloaded rows
- Single and multi-column sorting (`Shift+click` or `Shift+Enter` on focused headers)
- Pointer and menu-driven column resizing (`fitColumnToContent`, proportional `flex` weights), left/right column pinning, column locks (`lockPosition`, `lockPinned`, `lockVisible`), header menus (`headerMenus`), drag-and-drop column reordering (`columnDragReorder`), multi-tier collapsible grouped header bands (`group: string | string[]`, `columnGroups`, `columnGroupShow`), and `wrapHeaderText` / `headerTooltip`
- Imperative viewport and group navigation (`scrollToRow`, `scrollToColumn`, `expandAllGroups`, `collapseAllGroups`, `setGroupExpanded`, `toggleColumnGroup`, `setColumnGroupCollapsed`)
- Public state API (`getState`, `setState`, `subscribeState`, `onStateChange`), multi-view/cross-tab state sync (`createTableStateSync`, `createMemoryTableSyncHub`, `createBroadcastChannelTableTransport`), and stable row-ID selection/focus (`rowKey` or `id`)
- Global quick search (`searchable`), typed column filters (`text`, `number`, `date`, `set`), searchable Set Filter popovers (`filterPopovers` with async `remoteRowSource.getDistinctValues` loading and retry), and dismissible active filter chips
- Row selection modes (`selectable: 'single' | 'multiple' | boolean`, `rowSelectionMode`, `isRowSelectable`, `selectionEligibility` + `TableRemoteBlockResult.selectableTotalRows` for server-side remote eligibility across unloaded rows, `Shift+Click` range selection, and `groupSelectsChildren` cascading group/tree checkboxes)
- Multi-level row grouping (`groupBy`, `groupPanel`, `groupDisplayType`, `groupIncludeFooter`, `groupDefaultExpanded`) with configurable `aggFunc` (`sum`, `avg`, `min`, `max`, `count`, `countDistinct`)
- Hierarchical tree data (`treeData` via `parentField` or `getDataPath`), expandable master/detail panels (`detailRenderer`), declarative nested master/detail sub-grids (`detailTable`), pinned bottom reference rows (`pinnedBottomRows`), and pinned totals footers (`pinnedTotals`)
- Dockable Side Bar (`sideBar`: Columns, Filters, Pivot panels) and bottom Status Bar (`statusBar`) with row/filtered/selected counts and live range aggregations
- Inline SVG sparklines (`sparkline`: line, bar, area), inline data bars, declarative conditional formatting rules (`conditionalFormats`: highlight operators including `topN`/`bottomN` and `applyToRow`/`stopIfTrue`, 2- and 3-stop `colorScale` gradients with automatic WCAG contrast text, and `iconSet` indicators persisted in `TableState` and exported to `.xlsx`), conditional `getRowClass`/`getRowStyle`, `cellClass`/`cellStyle`, and custom empty/loading overlays (`emptyOverlayRenderer`, `loadingOverlayRenderer`)
- Spreadsheet editing (`immediate`, `batch`, and full-row `editMode: 'row'`) with `singleClickEdit`, `typeToEdit`, `enterNavigatesVertically`, inline row add/delete (`allowRowAdd`, `allowRowDelete`), and row drag reorder (`rowDragReorder`)
- Built-in editors (`text`, `number`, `date`, `boolean`, `select`, `textarea`, `autocomplete`, `multiselect`), `valueParser`/`valueSetter`, copy-on-write row updates (`mutateRows: false`), async `onBeforeEditCommit`/`onRowEditCommit` rollback, retry, and undo/redo
- Disjoint and rectangular cell range selection (`Shift+Click`, `Ctrl/Cmd+Click`, pointer click-and-drag with viewport edge auto-scroll, `onCellSelectionChange`, `getSelectionSummary`), TSV clipboard copy/paste (`copySelectionToTsv(includeHeaders?)`, `pasteTsv`, `Ctrl/Cmd+Shift+C`), `Delete`/`Backspace` clear, smart series fill handle (numeric progressions, ISO `YYYY-MM-DD` dates, numbered labels, live drag preview), and `fillDown`/`fillRight`
- Interactive Pivot Mode (`pivotable`, `setPivotConfig()`) with row dimensions, column dimensions, value aggregations, multi-level subtotals, swap action, and `TableState.pivot` persistence
- Context menus (`getContextMenuItems`), print HTML (`buildPrintHtml`), typed `.xlsx` export (`freezeHeader`, `autoFilter`, `columnWidths`), and CSV export (`escapeFormulas`)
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

- **Attributes:** `theme`, `density`, `dir`, `searchable`, `selectable` (`true`, `false`, `single`, `multiple`), `editable`, `exportable`, `column-filters`, `pinned-totals`, `findable`, `group-by`, `group-panel`, `status-bar`, `header-menus`, `row-drag-reorder`, `allow-row-add`, `allow-row-delete`, `row-height`, `options`
- **Properties:** `table` (live `PallattuTable` instance), `rows`, `columns`, `options`, `state`
- **Events:** `pt-state-change`, `pt-sort-change`, `pt-selection-change`, `pt-selection-descriptor-change`, `pt-cell-edit`, `pt-drafts-change`, `pt-row-click`
- **Reconnect state preservation:** Detaching and reattaching `<pallattu-table>` snapshots `table.getState()` and restores search, sorts, filters, and selection on reconnect.

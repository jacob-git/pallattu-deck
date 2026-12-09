import type { DocPage } from './docs-types.js';

export const TABLE_API_PAGES: DocPage[] = [
  {
    id: 'table-api',
    title: 'Table API (@pallattu/table)',
    category: 'API Reference',
    summary:
      'Zero-dependency virtualized data grid with inline editing, multi-level grouping, tree/detail rows, remote block loading, and CSV/print export.',
    keywords: [
      'table',
      'grid',
      'PallattuTable',
      'TableOptions',
      'TableState',
      'virtualization',
      'react',
      'web component',
      'pallattu-table',
      'density',
      'i18n',
      'rtl',
    ],
    sections: [
      {
        id: 'table-row-actions',
        heading: 'Pinned records and manual row order',
        paragraphs: [
          'In Renderers & Validation, choose a row with the pointer or grid navigation keys, then use Pin row or the Move row buttons. Pins remain visible as reference records while scrolling or filtering. Manual moves are available in an unsorted, ungrouped local grid.',
          'Enable rowActions for the toolbar. Save pinnedRowKeys and rowOrder through TableState or a named view. Moves swap adjacent matching rows and keep filtered-out records in their slots.',
        ],
      },
      {
        id: 'table-sizing-and-comparison',
        heading: 'Fit columns and sort by priority',
        paragraphs: [
          'Open Columns in Renderers & Validation to fit visible columns to their text or to the available viewport. Fit-to-content measures formatted values from filtered local rows or loaded remote rows. Fit-to-viewport holds pinned columns fixed and respects width limits. Both actions update saved column widths.',
          'Activate the Priority header to sort Critical, High, Medium, and Low using a column comparator. Remote data sources implement the requested sort order in the host.',
        ],
      },
      {
        id: 'table-analysis-views',
        heading: 'Cross-column filters and named views',
        paragraphs: [
          'Open Renderers & Validation to combine field conditions in All or Any groups, save a named exceptions view, and reopen it after reload. Reset restores the initial layout and filters.',
          'Use setFilterExpression to update the query. Remote block requests carry filterExpression. Mount the optional controls with mountTableAnalysisControls and provide load and save functions for host-owned storage.',
        ],
      },
      {
        id: 'table-pivot-mode',
        heading: 'Interactive pivot mode vs data pivot helper',
        paragraphs: [
          'Enable pivotable: true on a local PallattuTable (or pass an initial pivot config and call setPivotConfig) to open the inline Pivot panel from the toolbar. Users can assign row dimensions, column dimensions, and value measures (sum, avg, min, max, count, countDistinct), swap rows and columns, toggle row/grand totals, sort pivoted columns, and save/reopen pivot configurations inside TableState and named views.',
          'Every pivot cell, parent subtotal, and grand total is aggregated directly from the filtered local source rows (never by averaging already-aggregated cells). By contrast, @pallattu/data exports pivotRows(), a pure series-shaping helper used by Charts and Studio to turn long rows into wide chart series before rendering.',
        ],
      },
      {
        id: 'table-calculated-columns',
        heading: 'Calculated columns',
        paragraphs: [
          'In Derived Margin & Aggregates, open Calculated columns and enter profit / revenue with Percent format. The zero-revenue row shows a blank margin. Save a named view to restore the formula, sort, and filters together.',
          'Set editableCalculatedColumns to show the editor for local rows. Define formulas with calculatedColumns or replace them with setCalculatedColumns, which returns validation errors by column key. Results are read-only and are included in CSV and XLSX exports.',
        ],
      },
      {
        id: 'table-localization',
        heading: 'Localization and right-to-left layouts',
        paragraphs: [
          'Pass messages to override built-in controls, status text, and accessible names. The defaultTableMessages export lists every entry. Use locale for counts and numeric formatting, dir for layout and horizontal keyboard navigation, and lang on the host element for the language of the interface.',
        ],
      },
      {
        id: 'table-quickstart',
        heading: 'Mounting a Table (TypeScript & React)',
        paragraphs: [
          'Install @pallattu/table standalone with zero runtime dependencies, or install @pallattu/react alongside it and import from @pallattu/react/table without pulling in Charts or Studio.',
        ],
        codeTabs: [
          {
            label: 'TypeScript',
            language: 'ts',
            content: `import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('grid')!, {
  rows,
  columns: [
    { key: 'account', label: 'Account', pinned: 'left', width: 200 },
    { key: 'arr', label: 'ARR', valueFormat: 'currency', aggFunc: 'sum', editable: true },
    { key: 'status', label: 'Status', filterType: 'set', editable: true, editor: 'select', editorOptions: ['Active', 'Trial', 'Paused'] },
  ],
  searchable: true,
  columnFilters: true,
  editable: true,
  pinnedTotals: true,
  density: 'comfortable',
});`,
          },
          {
            label: 'React',
            language: 'tsx',
            content: `import { useRef } from 'react';
import { PallattuTableView } from '@pallattu/react/table';
import type { PallattuTable } from '@pallattu/table';

export function AccountsGrid({ rows }: { rows: Record<string, unknown>[] }) {
  const tableRef = useRef<PallattuTable | null>(null);

  return (
    <PallattuTableView
      ref={tableRef}
      rows={rows}
      searchable
      columnFilters
      editable
      pinnedTotals
      density="comfortable"
      style={{ height: 420 }}
    />
  );
}`,
          },
          {
            label: 'Web Component',
            language: 'html',
            content: `<pallattu-table theme="light" searchable="true" selectable="true" style="height: 420px">
  <script type="application/json">
    {
      "rows": [{ "account": "Northstar", "arr": 42000, "status": "Active" }],
      "columns": [
        { "key": "account", "label": "Account", "width": 200 },
        { "key": "arr", "label": "ARR", "valueFormat": "currency" }
      ]
    }
  </script>
</pallattu-table>
<script type="module">
  import { registerPallattuTableElement } from '@pallattu/table';
  registerPallattuTableElement();
</script>`,
          },
        ],
      },
      {
        id: 'table-core-options',
        heading: 'Core TableOptions',
        apiRows: [
          { name: 'rows', type: 'TableRow[]', description: 'Array of row records to render.' },
          { name: 'columns', type: 'TableColumn[]', description: 'Optional column definitions. Auto-inferred from row keys when omitted.' },
          { name: 'rowKey', type: 'string | ((row, index) => string)', description: 'Stable row identity key used for selection, editing, detail rows, and transactions.' },
          { name: 'rowHeight / autoRowHeight / getRowHeight / detailRowHeight / overscan', type: 'number / boolean / callback', description: 'Fixed row height (fast O(1) virtualization) or variable-height virtualization via autoRowHeight / getRowHeight / detailRowHeight (O(log N) prefix-sum binary search for wrapped text and expanded detail panels).' },
          { name: 'virtualizeColumns / columnOverscan', type: 'boolean / number', description: 'Horizontal column virtualization (auto-enabled above 20 unpinned columns; default overscan 3).' },
          { name: 'density', type: "'compact' | 'comfortable' | 'spacious'", description: 'Preset controlling row height (30px / 36px / 44px) and typography scale.' },
          { name: 'theme', type: 'TableThemeTokens', description: 'Programmatic --pd-* CSS custom property overrides scoped to the table root.' },
          { name: 'dir / locale / messages', type: "'ltr' | 'rtl' / string / TableMessages", description: 'RTL layout support, BCP 47 locale default for numbers/currency, and UI string overrides.' },
          { name: 'initialState / state', type: 'Partial<TableState>', description: 'Uncontrolled initial state or controlled TableState patch.' },
          { name: 'onStateChange / onRowClick', type: 'callbacks', description: 'Fired when sort, filter, column, selection, or group state changes, or when a row is clicked.' },
        ],
      },
      {
        id: 'table-lifecycle-methods',
        heading: 'Instance Lifecycle & State Methods',
        apiRows: [
          { name: 'update(nextOptions)', type: 'void', description: 'Updates rows, columns, theme, density, or feature flags in place.' },
          { name: 'getState() / setState(patch)', type: 'TableState / void', description: 'Reads or restores sorts, filters, column order, widths, pins, visibility, selection, and groups.' },
          { name: 'resize()', type: 'void', description: 'Recomputes viewport dimensions and virtual row/column windows after manual container resize.' },
          { name: 'destroy()', type: 'void', description: 'Disconnects observers, cleans up custom cell/detail renderers, and removes DOM listeners.' },
        ],
      },
    ],
  },
  {
    id: 'table-columns-api',
    title: 'Columns API',
    parentTitle: 'Table API',
    category: 'API Reference',
    summary:
      'Configure column sizing, pinning, formatting, conditional thresholds, data bars, custom cell renderers, and aggregations via TableColumn.',
    keywords: [
      'TableColumn',
      'columns',
      'pinned',
      'cellRenderer',
      'dataBar',
      'thresholds',
      'valueFormat',
      'aggFunc',
      'setColumnWidth',
      'setColumnOrder',
      'setColumnPin',
    ],
    sections: [
      {
        id: 'column-example',
        heading: 'Custom Formatting, Thresholds & Cell Renderers',
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import type { TableColumn } from '@pallattu/table';

const columns: TableColumn[] = [
  { key: 'account', label: 'Account', pinned: 'left', width: 200, minWidth: 140 },
  {
    key: 'margin',
    label: 'Margin',
    group: 'Financials',
    align: 'right',
    valueFormat: { type: 'percent', decimals: 1 },
    dataBar: { color: '#2563eb', max: 1 },
    thresholds: [
      { lte: 0.2, color: '#dc2626' },
      { gte: 0.5, color: '#16a34a' },
    ],
    aggFunc: 'avg',
  },
  {
    key: 'status',
    label: 'Status',
    cellRenderer: ({ value }) => {
      const badge = document.createElement('span');
      badge.className = 'status-pill';
      badge.textContent = String(value ?? '');
      return badge;
    },
  },
];`,
        },
      },
      {
        id: 'table-column-properties',
        heading: 'TableColumn Properties',
        apiRows: [
          { name: 'key / label / group', type: 'string', description: 'Field key on row objects, optional header label, and optional grouped header band title.' },
          { name: 'valueGetter', type: '(row, column) => unknown', description: 'Derives cell values once for rendering, sorting, filtering, data bars, aggregation, and CSV/print export.' },
          { name: 'width / minWidth / maxWidth', type: 'number', description: 'Column width constraints in pixels. The last column expands cleanly with flex: 1 0 auto.' },
          { name: 'align', type: "'left' | 'right' | 'center'", description: 'Cell and header horizontal text alignment.' },
          { name: 'pinned', type: "'left' | 'right' | false", description: 'Pins the column to the left or right edge with sticky positioning.' },
          { name: 'hidden / sortable', type: 'boolean', description: 'Hides the column initially or disables click-to-sort on the header.' },
          { name: 'valueFormat / format', type: 'TableValueFormat / (val, row) => string', description: 'Built-in number/currency/percent formatting or a custom formatting function.' },
          { name: 'wrapText', type: 'boolean', description: 'Wraps long cell descriptions across multiple lines and automatically activates variable-height virtualization (autoRowHeight).' },
          { name: 'colSpan / rowSpan', type: '(row, rowIndex) => number', description: 'Horizontal/vertical cell spanning. colSpan clamps at pinned left/right boundaries; rowSpan clamps at group/detail boundaries and visible viewport edges. Keyboard navigation keeps stable aria-rowindex/aria-colindex grid coordinates.' },
          { name: 'dataBar', type: 'boolean | { color?: string; max?: number }', description: 'Renders an inline proportional progress bar behind numeric cell values.' },
          { name: 'thresholds', type: 'TableThresholdRule[]', description: 'Conditional color rules ({ gte?, lte?, color }) applied to numeric cells.' },
          { name: 'cellRenderer', type: 'TableCellRenderer', description: 'Returns an HTMLElement or { element, destroy } for custom DOM cells with teardown cleanup.' },
          { name: 'aggFunc', type: "'sum' | 'avg' | 'min' | 'max' | 'count' | 'countDistinct' | TableCustomAggFunc", description: 'Built-in or custom (rows, column, values) => number | null aggregation for pinnedTotals and group subtotals. Numeric built-ins ignore nulls; countDistinct ignores null/empty values and formats as an integer count; custom aggregates format with valueFormat/format (e.g., weighted margin).' },
        ],
      },
      {
        id: 'column-methods-callbacks',
        heading: 'Column Methods & Callbacks',
        apiRows: [
          { name: 'setColumnOrder(order) / moveColumn(key, toIndex)', type: 'void', description: 'Reorders columns programmatically.' },
          { name: 'setColumnWidth(key, width)', type: 'void', description: 'Updates a column width in pixels and fires onColumnResize.' },
          { name: 'setColumnVisibility(key, visible)', type: 'void', description: 'Shows or hides a column and fires onColumnVisibilityChange.' },
          { name: 'setColumnPin(key, pin)', type: 'void', description: 'Pins or unpins a column (left, right, or false) and fires onColumnPinChange.' },
          { name: 'onColumnOrderChange / onColumnResize / onColumnVisibilityChange / onColumnPinChange', type: 'callbacks', description: 'Persist user-driven column layout changes back to application state.' },
        ],
      },
    ],
  },
  {
    id: 'table-rows-api',
    title: 'Rows & Data Model API',
    parentTitle: 'Table API',
    category: 'API Reference',
    summary:
      'Manage in-memory rows, live streaming transactions, multi-level grouping, tree hierarchies, master/detail panels, pagination, and remote block loading.',
    keywords: [
      'rows',
      'setRows',
      'applyTransaction',
      'groupBy',
      'treeData',
      'detailRenderer',
      'pinnedTotals',
      'pagination',
      'remoteRowSource',
      'RemoteRowModel',
    ],
    sections: [
      {
        id: 'rows-transactions-example',
        heading: 'Live Streaming Transactions & Remote Row Source',
        codeTabs: [
          {
            label: 'Streaming Transactions',
            language: 'ts',
            content: `// Apply incremental updates without replacing the whole dataset
table.applyTransaction({
  add: [{ id: 'ord-99', account: 'Globex', arr: 84000, status: 'Active' }],
  addIndex: 0,
  update: [{ id: 'ord-12', account: 'Northwind', arr: 158000, status: 'Active' }],
  remove: ['ord-04'],
});`,
          },
          {
            label: 'Remote Row Source',
            language: 'ts',
            content: `const table = new PallattuTable(container, {
  rows: [],
  columns,
  remoteRowSource: {
    blockSize: 100,
    maxCachedBlocks: 12,
    async getRows({ startRow, endRow, sorts, searchQuery, columnFilters, signal }) {
      const res = await fetch('/api/orders/query', {
        method: 'POST',
        body: JSON.stringify({ startRow, endRow, sorts, searchQuery, columnFilters }),
        signal,
      });
      return res.json(); // { rows: TableRow[], totalRows: number }
    },
  },
});`,
          },
        ],
      },
      {
        id: 'row-model-options',
        heading: 'Row Structure, Hierarchy & Remote Options',
        apiRows: [
          { name: 'groupBy', type: 'string | string[]', description: 'Single field or ordered field array for collapsible multi-level row grouping with aggregates.' },
          { name: 'treeData', type: '{ idField?: string; parentField: string }', description: 'Renders parent-child tree hierarchy with indentation and expand/collapse toggles.' },
          { name: 'detailRenderer', type: '(row, rowKey) => HTMLElement | { element, destroy }', description: 'Expandable master/detail panel per row with automatic cleanup on collapse or destroy.' },
          { name: 'pinnedTotals', type: 'boolean', description: 'Displays a sticky summary footer row aggregating filtered rows using column aggFunc.' },
          { name: 'pagination', type: 'boolean | TablePaginationOptions', description: 'Client-side pagination ({ pageSize, pageSizeOptions, currentPage }).' },
          { name: 'remoteRowSource', type: 'TableRemoteRowSource', description: 'Block-based async loader with LRU block cache, remote groupKeys/groupPath child loading, requested measures, pivot metadata, server-computed grand aggregates over unloaded rows, AbortController cancellation, and retry.' },
          { name: 'TableRemoteBlockRequest', type: '{ startRow, endRow, sorts, searchQuery, columnFilters, groupKeys?, groupPath?, measures?, pivot?, signal? }', description: 'Client contract sent to getRows(). Root group requests pass groupPath: []; expanding a group passes its path (e.g. ["North"]). In-flight requests abort via signal on sort/filter/search/destroy.' },
          { name: 'TableRemoteBlockResult', type: '{ rows, totalRows, groups?, aggregates?, pivot? }', description: 'Return groups for intermediate levels and rows for leaves. Child pages use parent-relative offsets and totalRows counts the immediate children of the requested parent. Return aggregates for grand totals over all matching rows.' },
          { name: 'findable / setFindQuery / findNext / findPrevious', type: 'boolean | methods', description: 'Find-in-results bar. Highlights matches in filtered rows and visible columns, moves the active cell with Enter / Shift+Enter, scrolls offscreen matches into view, and announces the match position. Remote sources search loaded rows only.' },
          { name: 'selectable', type: 'boolean', description: 'Enables row checkbox selection and fires onSelectionChange and onSelectionDescriptorChange.' },
          { name: 'selectAllMatching() / getSelectionDescriptor()', type: 'TableSelectionDescriptor', description: 'Query-based selection across remote or filtered records ({ mode, includedRowKeys, excludedRowKeys, query, totalMatchingRows, selectedCount }) without fetching unloaded rows. Sort changes preserve allMatching selections and exclusions; filter or search changes reset allMatching back to explicit empty selection.' },
        ],
      },
      {
        id: 'row-model-methods',
        heading: 'Row, Pagination & Remote Methods',
        apiRows: [
          { name: 'setRows(rows) / getRows()', type: 'void / TableRow[]', description: 'Replaces or reads the current row array.' },
          { name: 'applyTransaction(tx)', type: '{ added, updated, removed }', description: 'Applies incremental add, update, and remove operations keyed by rowKey.' },
          { name: 'setSelectedRowKeys(keys) / getSelectedRowKeys() / getSelectedRows()', type: 'void / string[] / TableRow[]', description: 'Controls or inspects selected rows.' },
          { name: 'setFocusedRowKey(key) / getFocusedRowKey()', type: 'void / string | null', description: 'Gets or sets the active keyboard-focused row.' },
          { name: 'toggleRowDetail(rowKey)', type: 'boolean', description: 'Expands or collapses the master/detail panel for a specific row.' },
          { name: 'setPage(page) / setPageSize(size) / getPaginationInfo()', type: 'void / TablePaginationInfo', description: 'Controls client-side pagination state.' },
          { name: 'refreshRemote() / retryRemote() / getRemoteStats()', type: 'void / stats', description: 'Clears cached remote blocks, retries failed requests, or inspects cache/in-flight stats.' },
        ],
      },
    ],
  },
  {
    id: 'table-editing-api',
    title: 'Editing, Selection & Clipboard API',
    parentTitle: 'Table API',
    category: 'API Reference',
    summary:
      'Inline cell editors, async commit hooks with rollback, validation, copy-on-write mutation control, undo/redo history, cell range summaries, and TSV clipboard.',
    keywords: [
      'editable',
      'editor',
      'validate',
      'onBeforeEditCommit',
      'onCellEdit',
      'onEditError',
      'mutateRows',
      'undo',
      'redo',
      'clipboard',
      'tsv',
      'selection',
    ],
    sections: [
      {
        id: 'editing-validation-example',
        heading: 'Validation & Async Server Commit with Rollback',
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `const table = new PallattuTable(container, {
  rows,
  editable: true,
  mutateRows: false, // copy-on-write default
  columns: [
    {
      key: 'arr',
      label: 'ARR',
      editable: (row) => row.status !== 'Closed',
      editor: 'number',
      validate: (next) => (Number(next) < 0 ? 'ARR cannot be negative' : null),
    },
  ],
  async onBeforeEditCommit(changes) {
    const res = await fetch('/api/rows/patch', {
      method: 'PATCH',
      body: JSON.stringify({ changes }),
    });
    if (!res.ok) throw new Error('Save rejected by server');
  },
  onEditError(err) {
    console.error('Rolled back edit:', err.message);
  },
});`,
        },
      },
      {
        id: 'editing-options-callbacks',
        heading: 'Editing Options, Column Hooks & Callbacks',
        apiRows: [
          { name: 'editable', type: 'boolean (table) | boolean | ((row) => boolean) (column)', description: 'Enables inline editing, TSV copy/paste, fill-down, and Ctrl/Cmd+Z undo.' },
          { name: 'editMode', type: "'immediate' | 'batch'", description: "Default 'immediate' commits each cell edit right away. Set 'batch' to stage edits across multiple rows in a review bar with validation counts, Save Changes, Retry Failed, and Discard All." },
          { name: 'onSaveDrafts', type: '(drafts: TableDraftCellChange[]) => TableBatchSaveResult | void | Promise<...>', description: 'Batch save callback returning { acceptedRowKeys?, rejectedRows? }. Accepted rows persist and leave the draft map; rejected rows stay editable for correction and retry without resubmitting persisted rows.' },
          { name: 'mutateRows', type: 'boolean', description: 'Default false (copy-on-write replaces edited row objects). Set true to mutate row objects in place.' },
          { name: 'column.editor / column.editorOptions', type: 'TableEditorType | TableCellEditor', description: 'Built-in text, number, date, boolean, or select editors, or a custom editor factory.' },
          { name: 'column.validate', type: '(nextValue, ctx) => string | null | undefined', description: 'Synchronous validator returning an error message string to block invalid commits.' },
          { name: 'onBeforeEditCommit', type: '(changes) => boolean | void | Promise<boolean | void>', description: 'Async or sync guard before commit. Return false or reject to roll back cleanly.' },
          { name: 'onCellEdit / onEditError', type: 'callbacks', description: 'Notified after committed edits or when onBeforeEditCommit throws.' },
          { name: 'onCellSelectionChange', type: '(summary, range) => void', description: 'Fires with live cellCount, numericCount, sum, avg, min, and max for single or disjoint multi-range selections (overlapping cells across ranges are deduplicated and counted once; TSV copy outputs in display-row then visible-column order).' },
          { name: 'addCellRange / setCellRanges / fillRight', type: 'methods', description: 'Supports Ctrl/Cmd+Click disjoint cell ranges, drag fill handle on the active editable cell, and Ctrl/Cmd+D (fillDown) / Ctrl/Cmd+R (fillRight) respecting column validate() and read-only cells.' },
        ],
      },
      {
        id: 'editing-methods',
        heading: 'Editing, Undo & Range Selection Methods',
        apiRows: [
          { name: 'startCellEdit(rowKey, columnKey) / cancelCellEdit()', type: 'boolean / void', description: 'Programmatically opens or cancels an active inline cell editor.' },
          { name: 'undo() / redo()', type: 'boolean', description: 'Steps backward or forward through the EditHistoryStack.' },
          { name: 'setCellRange(anchor, focus) / getSelectedCellRange() / getSelectedRangeData()', type: 'void / TableCellCoords[] / TableRangeData', description: 'Sets or reads the selected rectangular cell range, or extracts structured category + numeric series rows (respecting current filters/sorts and valueGetters) for charting.' },
          { name: 'getSelectionSummary()', type: 'TableSelectionSummary', description: 'Returns cellCount, numericCount, sum, avg, min, and max for the active range.' },
          { name: 'copySelectionToTsv()', type: 'string', description: 'Serializes the selected cell range to tab-separated values for spreadsheet paste.' },
        ],
      },
    ],
  },
  {
    id: 'table-filtering-export-api',
    title: 'Filtering, Sorting, Menus & Export API',
    parentTitle: 'Table API',
    category: 'API Reference',
    summary:
      'Multi-column sorting, structured text/number/date/set filters, custom cell context menus, formula-safe CSV export, and printable HTML.',
    keywords: [
      'sort',
      'TableSort',
      'filter',
      'TableColumnFilter',
      'searchable',
      'contextMenu',
      'exportCsv',
      'buildPrintHtml',
      'escapeFormulas',
    ],
    sections: [
      {
        id: 'filter-export-example',
        heading: 'Programmatic Filters, Context Menu & CSV Export',
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `table.setSorts([{ key: 'arr', direction: 'desc' }]);
table.setColumnFilter('arr', { type: 'number', operator: 'gte', value: 50000 });
table.setColumnFilter('status', { type: 'set', values: ['Active', 'Trial'] });

// Export only filtered rows with spreadsheet formula escaping
const csv = table.exportCsv({ scope: 'filtered', escapeFormulas: true });`,
        },
      },
      {
        id: 'filter-sort-options',
        heading: 'Filtering, Sorting, Context Menu & Export Options',
        apiRows: [
          { name: 'searchable / columnFilters', type: 'boolean', description: 'Enables the global toolbar search input and per-column filter controls.' },
          { name: 'column.filterType', type: "'text' | 'number' | 'date' | 'set'", description: 'Selects the filter operator UI and matching strategy for a column.' },
          { name: 'getContextMenuItems', type: '(ctx: TableContextMenuContext) => TableContextMenuItem[]', description: 'Returns custom menu items on cell right-click with row, column, and cell value context.' },
          { name: 'exportable / exportFilename', type: 'boolean / string', description: 'Shows the toolbar CSV export button and configures the default download filename.' },
          { name: 'onSortChange / onFilterChange', type: 'callbacks', description: 'Fired when active sorts, column filters, or global search query change.' },
        ],
      },
      {
        id: 'filter-export-methods',
        heading: 'Filtering, Sorting & Export Methods',
        apiRows: [
          { name: 'setSorts(sorts)', type: 'void', description: 'Applies single or multi-column sort specs (TableSort[]).' },
          { name: 'setSearchQuery(query) / getSearchQuery()', type: 'void / string', description: 'Updates or reads the global text search query.' },
          { name: 'setColumnFilter(key, filter)', type: 'void', description: 'Sets a structured TableColumnFilter (text, number, date, set, and/or) or clears it with null.' },
          { name: 'exportCsv(options?)', type: 'string', description: 'Exports filtered, selected, or all rows as RFC 4180 CSV with optional escapeFormulas protection.' },
          { name: 'exportXlsx(options?) / downloadXlsx(filename?, options?)', type: 'Uint8Array', description: 'Generates or downloads a zero-dependency OpenXML .xlsx workbook with typed dates, per-column currency symbols (USD, EUR, GBP, JPY, INR, or ISO code), percent, grouped header merges, bold totals row, and XML 1.0 control-character stripping (U+0000-U+0008, U+000B, U+000C, U+000E-U+001F) so worksheets are always well-formed.' },
          { name: 'buildPrintHtml(title?, scope?)', type: 'string', description: 'Generates clean standalone HTML markup for printing filtered, selected, or all rows.' },
        ],
      },
      {
        id: 'export-comparison',
        heading: 'Comparing XLSX, CSV, and Print Export',
        table: {
          headers: ['Format', 'Cell Types & Formats', 'Grouped Headers & Totals', 'Best Use Case'],
          rows: [
            ['XLSX (exportXlsx / downloadXlsx)', 'Native Excel dates (yyyy-mm-dd), numeric currency ($#,##0.00), percent (0.0%), booleans', 'Merged group header bands + bold typed totals row', 'Financial reports and spreadsheet handoffs without reformatting'],
            ['CSV (exportCsv)', 'Plain formatted text with formula neutralization (escapeFormulas)', 'Flat header row; supports filtered, selected, or all scopes', 'Lightweight data pipelines and universal text import'],
            ['Print HTML (buildPrintHtml)', 'Formatted display strings styled for @media print', 'Clean tabular print layout; supports filtered, selected, or all scopes', 'Browser print-to-PDF and archival snapshots'],
          ],
        },
      },
    ],
  },
];

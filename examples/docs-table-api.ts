import type { DocPage } from './docs-types.js';
import { TABLE_WORKSPACE_API_PAGE } from './docs-table-workspace-api.js';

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
        paragraphs: [
          'For workspace panels (groupPanel, sideBar, statusBar), see [Workspace Panels, Sparklines & Streaming API](#docs/table-workspace-api). For pinned bottom rows, row styling, and overlays, see [Rows, Grouping & Remote Data API](#docs/table-rows-api).',
        ],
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
          { name: 'key', type: 'string', description: 'Field key on row objects.' },
          { name: 'label', type: 'string', description: 'Optional header label displayed in the column header.' },
          { name: 'group', type: 'string', description: 'Optional grouped header band title spanning adjacent columns with the same group.' },
          { name: 'valueGetter', type: '(row, column) => unknown', description: 'Derives cell values once for rendering, sorting, filtering, and export.' },
          { name: 'valueParser', type: '(rawValue, row, column) => unknown', description: 'Parses string input from cell editors or TSV paste before validation and commit.' },
          { name: 'valueSetter', type: '(row, nextValue, column) => TableRow | void', description: 'Writes structured edits back to nested or computed fields (copy-on-write when returning a new row).' },
          { name: 'headerTooltip', type: 'string', description: 'Custom tooltip shown on header hover and announced via header title metadata.' },
          { name: 'wrapHeaderText', type: 'boolean', description: 'Allows long column header titles to wrap onto multiple lines instead of truncating.' },
          { name: 'headerRenderer', type: '(column) => HTMLElement | { element, destroy }', description: 'Custom DOM header renderer with optional teardown hook on unmount or column rebuild.' },
          { name: 'headerMenu', type: 'boolean', description: 'Controls whether the per-column header menu button is shown (when headerMenus is enabled).' },
          { name: 'cellClass', type: 'string | ((ctx) => string | string[] | undefined)', description: 'Static or conditional CSS classes applied per cell based on value and row context.' },
          { name: 'cellStyle', type: 'Record<string, string> | ((ctx) => Record<string, string> | undefined)', description: 'Static or conditional inline styles applied per cell.' },
          { name: 'sparkline', type: 'boolean | TableSparklineOptions', description: 'Renders an inline SVG line, bar, or area sparkline when the cell holds a numeric array (see Workspace API).' },
          { name: 'enableCellChangeFlash', type: 'boolean', description: 'Flashes cells up or down briefly when values change via applyTransactionAsync (see Workspace API).' },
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
          { name: 'treeData', type: '{ idField?: string; parentField?: string; getDataPath?: (row: TableRow) => string[] }', description: 'Renders hierarchical tree rows via idField/parentField links or string path arrays returned by getDataPath(), with indentation and expand/collapse toggles.' },
          { name: 'detailRenderer', type: '(row, rowKey) => HTMLElement | { element, destroy }', description: 'Expandable master/detail panel per row with automatic cleanup on collapse or destroy.' },
          { name: 'detailTable', type: 'TableDetailTableOptions', description: 'Declarative nested master/detail PallattuTable sub-grid ({ rowsField?, getRows?, columns?, height?, tableOptions?, onChildCellEdit? }) with automatic expand/collapse toggles and cleanup.' },
          { name: 'pinnedTotals', type: 'boolean', description: 'Displays a sticky summary footer row aggregating filtered rows using column aggFunc.' },
          { name: 'pinnedBottomRows', type: 'TableRow[]', description: 'Sticky reference or benchmark rows pinned at the bottom of the table above any totals footer.' },
          { name: 'rowDragReorder', type: 'boolean', description: 'Adds a pointer and keyboard-accessible drag handle column for reordering rows directly.' },
          { name: 'getRowClass', type: '(row, index) => string | string[] | undefined', description: 'Applies custom CSS classes conditionally per row.' },
          { name: 'getRowStyle', type: '(row, index) => Record<string, string> | undefined', description: 'Applies custom inline styles conditionally per row.' },
          { name: 'emptyOverlayRenderer', type: '(ctx) => HTMLElement | { element, destroy }', description: 'Custom empty-state overlay renderer with optional cleanup callback.' },
          { name: 'loadingOverlayRenderer', type: '(ctx) => HTMLElement | { element, destroy }', description: 'Custom loading-state overlay renderer with optional cleanup callback.' },
          { name: 'pagination', type: 'boolean | TablePaginationOptions', description: 'Client-side pagination ({ pageSize, pageSizeOptions, currentPage }).' },
          { name: 'remoteRowSource', type: 'TableRemoteRowSource', description: 'Block-based async loader with LRU block cache, remote groupKeys/groupPath child loading, requested measures, pivot metadata, server-computed grand aggregates over unloaded rows, AbortController cancellation, and retry.' },
          { name: 'TableRemoteBlockRequest', type: '{ startRow, endRow, sorts, searchQuery, columnFilters, groupKeys?, groupPath?, measures?, pivot?, selectionEligibility?, signal? }', description: 'Client contract sent to getRows(). Root group requests pass groupPath: []; expanding a group passes its path (e.g. ["North"]). In-flight requests abort via signal on sort/filter/search/destroy.' },
          { name: 'TableRemoteBlockResult', type: '{ rows, totalRows, selectableTotalRows?, groups?, aggregates?, pivot? }', description: 'Return groups for intermediate levels and rows for leaves. Child pages use parent-relative offsets and totalRows counts the immediate children of the requested parent. Return selectableTotalRows when selectionEligibility is active and aggregates for grand totals over all matching rows.' },
          { name: 'findable / setFindQuery / findNext / findPrevious', type: 'boolean | methods', description: 'Find-in-results bar. Highlights matches in filtered rows and visible columns, moves the active cell with Enter / Shift+Enter, scrolls offscreen matches into view, and announces the match position. Remote sources search loaded rows only.' },
          { name: 'selectable / selectionEligibility', type: 'boolean | "single" | "multiple" / TableSelectionEligibility', description: 'Enables row checkbox selection and fires onSelectionChange and onSelectionDescriptorChange. Pair isRowSelectable with declarative selectionEligibility on remote tables so selectAllMatching() applies safely across unloaded rows.' },
          { name: 'selectAllMatching() / getSelectionDescriptor()', type: 'TableSelectionDescriptor', description: 'Query-based selection across remote or filtered records ({ mode, includedRowKeys, excludedRowKeys, query, totalMatchingRows, selectedCount, eligibility?, selectableTotalRows?, selectedCountExact?, selectionScope? }) without fetching unloaded rows. Remote tables with isRowSelectable fall back to loaded eligible rows when selectionEligibility is omitted. Sort changes preserve allMatching selections and exclusions; filter or search changes reset allMatching back to explicit empty selection.' },
        ],
      },
      {
        id: 'row-model-methods',
        heading: 'Row, Pagination & Remote Methods',
        apiRows: [
          { name: 'setRows(rows) / getRows()', type: 'void / TableRow[]', description: 'Replaces or reads the current row array.' },
          { name: 'applyTransaction(tx)', type: 'TableTransactionResult', description: 'Applies incremental add, update, and remove operations synchronously in a single pass.' },
          { name: 'moveRowTo(sourceKey, targetKey)', type: 'boolean', description: 'Programmatically reorders a row relative to another row key (emits onRowReorder).' },
          { name: 'setGroupBy(fields)', type: 'void', description: 'Updates active grouping fields (single key or ordered key array). See Workspace API for side bar and cell flash methods.' },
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
      'editMode',
      'singleClickEdit',
      'typeToEdit',
      'enterNavigatesVertically',
      'autocomplete',
      'multiselect',
      'textarea',
      'valueParser',
      'valueSetter',
      'allowRowAdd',
      'allowRowDelete',
      'rowDragReorder',
      'editor',
      'validate',
      'onBeforeEditCommit',
      'onRowEditCommit',
      'onCellEdit',
      'onEditError',
      'mutateRows',
      'undo',
      'redo',
      'clipboard',
      'tsv',
      'selection',
      'fillRight',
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
        id: 'editing-spreadsheet-editors',
        heading: 'Spreadsheet Keyboard Flow & Rich Editors',
        paragraphs: [
          'Enable singleClickEdit, typeToEdit, and enterNavigatesVertically for rapid keyboard data entry with autocomplete, multiselect, and textarea editors, plus valueParser/valueSetter for structured row updates.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `const table = new PallattuTable(container, {
  rows,
  rowKey: 'id',
  editable: true,
  singleClickEdit: true,
  typeToEdit: true,
  enterNavigatesVertically: true,
  columns: [
    { key: 'owner', label: 'Owner', editor: 'autocomplete', editorOptions: ['Ada Lovelace', 'Grace Hopper', 'Linus Torvalds'] },
    { key: 'tags', label: 'Tags', editor: 'multiselect', editorOptions: ['SaaS', 'Renewal', 'EMEA', 'VIP'] },
    { key: 'notes', label: 'Notes', editor: 'textarea' },
    {
      key: 'arrText',
      label: 'ARR',
      valueGetter: (row) => row.metrics.arr,
      valueParser: (rawValue) => Number(String(rawValue).replace(/[^0-9.-]/g, '')),
      valueSetter: (row, nextValue) => ({ ...row, metrics: { ...row.metrics, arr: Number(nextValue) } }),
    },
  ],
});`,
        },
      },
      {
        id: 'editing-row-crud',
        heading: 'Full-Row Editing & Inline Row CRUD',
        paragraphs: [
          'Use editMode: "row" to edit all editable cells in a row together with Save Row / Cancel actions, and pair allowRowAdd, allowRowDelete, and rowDragReorder for inline queue management.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `const table = new PallattuTable(container, {
  rows,
  rowKey: 'id',
  selectable: true,
  editable: true,
  editMode: 'row',
  allowRowAdd: true,
  allowRowDelete: true,
  rowDragReorder: true,
  createEmptyRow: () => ({ id: \`R-\${Date.now()}\`, task: 'New Task', owner: 'Unassigned', status: 'Backlog' }),
  onRowEditCommit: async (rowKey, _changes, nextRow) => {
    await saveRowToServer(rowKey, nextRow);
  },
  onRowDelete: (_rows, rowKeys) => {
    console.log('Deleted rows:', rowKeys);
  },
});`,
        },
      },
      {
        id: 'editing-options-callbacks',
        heading: 'Editing Options, Column Hooks & Callbacks',
        apiRows: [
          { name: 'editable', type: 'boolean (table) | boolean | ((row) => boolean) (column)', description: 'Enables inline editing, TSV copy/paste, fill-down, and Ctrl/Cmd+Z undo.' },
          { name: 'editMode', type: "'immediate' | 'batch' | 'row'", description: "Default 'immediate' commits each cell edit right away; 'batch' stages edits across multiple rows in a review bar; 'row' edits all editable cells in a row together with Save Row / Cancel." },
          { name: 'singleClickEdit', type: 'boolean', description: 'Enters edit mode immediately on single click of an editable cell.' },
          { name: 'typeToEdit', type: 'boolean', description: 'Starts editing the focused cell when any printable key is pressed, seeding the editor input.' },
          { name: 'enterNavigatesVertically', type: 'boolean', description: 'Moves focus down to the next row after committing a cell edit with Enter.' },
          { name: 'allowRowAdd', type: 'boolean', description: 'Shows a built-in Add Row toolbar action when editable is true.' },
          { name: 'allowRowDelete', type: 'boolean', description: 'Shows a built-in Delete Selected toolbar action when rows are selected.' },
          { name: 'createEmptyRow', type: '() => TableRow', description: 'Factory supplying initial row data when the user clicks Add Row or table.addRow() is called without arguments.' },
          { name: 'onRowAdd', type: '(row) => boolean | void | Promise<boolean | void>', description: 'Optional guard/notification callback fired when adding a new row.' },
          { name: 'onRowDelete', type: '(rows, rowKeys) => boolean | void | Promise<boolean | void>', description: 'Optional guard/notification callback fired when deleting selected or targeted rows.' },
          { name: 'onRowEditCommit', type: '(rowKey, changes, row) => boolean | void | Promise<boolean | void>', description: 'Async or sync commit hook for full-row edit mode; reject or return false to roll back the row.' },
          { name: 'rowDragReorder', type: 'boolean', description: 'Enables drag-and-drop row reordering handle column alongside full-row editing or CRUD.' },
          { name: 'onSaveDrafts', type: '(drafts: TableDraftCellChange[]) => TableBatchSaveResult | void | Promise<...>', description: 'Batch save callback returning { acceptedRowKeys?, rejectedRows? }. Accepted rows persist and leave the draft map; rejected rows stay editable for correction and retry without resubmitting persisted rows.' },
          { name: 'mutateRows', type: 'boolean', description: 'Default false (copy-on-write replaces edited row objects). Set true to mutate row objects in place.' },
          { name: 'column.editor / column.editorOptions', type: 'TableEditorType | TableCellEditor', description: 'Built-in text, number, date, boolean, select, textarea, autocomplete, or multiselect editors, or a custom editor factory.' },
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
          { name: 'startCellEdit(rowKey, colKey)', type: 'boolean', description: 'Opens the cell editor programmatically on the target cell.' },
          { name: 'cancelCellEdit()', type: 'void', description: 'Cancels the active cell edit and restores focus to the cell.' },
          { name: 'startRowEdit(rowKey)', type: 'boolean', description: 'Enters full-row edit mode for rowKey.' },
          { name: 'commitRowEdit()', type: 'Promise<boolean>', description: 'Validates and commits all pending changes in the active row edit.' },
          { name: 'cancelRowEdit()', type: 'void', description: 'Discards unsaved changes in the active row edit.' },
          { name: 'addRow(row?, index?)', type: 'Promise<TableRow | null>', description: 'Inserts a new row via createEmptyRow or explicit row object.' },
          { name: 'deleteRows(rowKeys)', type: 'Promise<boolean>', description: 'Removes one or more rows after optional onRowDelete confirmation.' },
          { name: 'undo() / redo()', type: 'boolean', description: 'Steps backward or forward through the EditHistoryStack.' },
          { name: 'setCellRange(anchor, focus) / getSelectedCellRange() / getSelectedRangeData()', type: 'void / TableCellCoords[] / TableRangeData', description: 'Sets or reads the selected rectangular cell range, or extracts structured category + numeric series rows (respecting current filters/sorts and valueGetters) for charting.' },
          { name: 'getSelectionSummary()', type: 'TableSelectionSummary', description: 'Returns cellCount, numericCount, sum, avg, min, and max for the active range.' },
          { name: 'copySelectionToTsv(includeHeaders?) / clearSelectedCells()', type: 'string / Promise<boolean>', description: 'Serializes selected cells to TSV (Ctrl+Shift+C includes column headers) or clears editable selected cells on Delete/Backspace.' },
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
      'filterPopovers',
      'filterChips',
      'setFilter',
      'headerMenus',
      'columnDragReorder',
      'fitColumnToContent',
      'clearAllFilters',
      'searchable',
      'contextMenu',
      'exportCsv',
      'exportXlsx',
      'freezeHeader',
      'autoFilter',
      'buildPrintHtml',
      'escapeFormulas',
      'scrollToRow',
      'scrollToColumn',
      'expandAllGroups',
      'collapseAllGroups',
      'setGroupExpanded',
      'toggleColumnGroup',
      'columnGroups',
      'columnGroupShow',
      'lockPosition',
      'lockPinned',
      'lockVisible',
      'flex',
      'rowSelectionMode',
      'isRowSelectable',
      'groupSelectsChildren',
      'getDistinctValues',
      'computeFillSeriesValues',
    ],
    sections: [
      {
        id: 'filter-popovers-example',
        heading: 'Filter Popovers, Set Filter & Active Chips',
        paragraphs: [
          'Enable filterPopovers alongside columnFilters to render per-column filter popovers (searchable value checkboxes for Set filters, operator rules for text/number/date) and removable active filter chips above the table.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `const table = new PallattuTable(container, {
  rows,
  columnFilters: true,
  filterPopovers: true,
  columns: [
    { key: 'account', label: 'Account', filterType: 'text' },
    { key: 'region', label: 'Region', filterType: 'set' },
    { key: 'arr', label: 'ARR', filterType: 'number', valueFormat: 'currency' },
    { key: 'renewal', label: 'Renewal', filterType: 'date' },
  ],
});

// Clear all column filters and search query in one call
table.clearAllFilters();`,
        },
      },
      {
        id: 'header-menus-reorder-example',
        heading: 'Header Menus, Column Drag Reorder & Sizing',
        paragraphs: [
          'Enable headerMenus for per-column Sort Asc/Desc, Pin Left/Right/Unpin, Auto-fit Column, Reset Column Widths, and Hide Column actions, and pair with columnDragReorder for direct drag-and-drop column ordering.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `const table = new PallattuTable(container, {
  rows,
  headerMenus: true,
  columnDragReorder: true,
  selectable: true,
  groupBy: 'region',
  groupSelectsChildren: true,
  isRowSelectable: (row) => row.tier !== 'Archived',
  columnGroups: [
    { id: 'Revenue/H1', label: 'H1 Breakdown', collapsible: true },
  ],
  columns: [
    { key: 'account', label: 'Account', width: 170, lockPosition: 'left', lockPinned: true, lockVisible: true, headerTooltip: 'Primary contracting entity' },
    { key: 'q1', label: 'Q1', group: ['Revenue', 'H1'], width: 90, columnGroupShow: 'open' },
    { key: 'q2', label: 'Q2', group: ['Revenue', 'H1'], width: 90, columnGroupShow: 'open' },
    { key: 'h1', label: 'H1 Total', group: ['Revenue', 'H1'], width: 110, columnGroupShow: 'closed' },
    { key: 'tier', label: 'Support Tier', flex: 1, minWidth: 120, wrapHeaderText: true },
    { key: 'arr', label: 'ARR', width: 120, align: 'right', valueFormat: 'currency' },
  ],
});

// Auto-size a single column, toggle a collapsible header group, or jump to a row
table.fitColumnToContent('account');
table.toggleColumnGroup('Revenue/H1');
table.expandAllGroups();
table.scrollToRow('A-25', 'center');`,
        },
      },
      {
        id: 'filter-export-example',
        heading: 'Programmatic Filters, Context Menu & CSV/XLSX Export',
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `table.setSorts([{ key: 'arr', direction: 'desc' }]);
table.setColumnFilter('arr', { type: 'number', operator: 'gte', value: 50000 });
table.setColumnFilter('status', { type: 'set', values: ['Active', 'Trial'] });

// Export filtered rows as CSV with formula neutralization
const csv = table.exportCsv({ scope: 'filtered', escapeFormulas: true });

// Or download a formatted OpenXML workbook with frozen header and Excel auto-filter
table.downloadXlsx('pipeline.xlsx', {
  scope: 'filtered',
  freezeHeader: true,
  autoFilter: true,
});`,
        },
      },
      {
        id: 'filter-sort-options',
        heading: 'Filtering, Sorting, Context Menu & Export Options',
        apiRows: [
          { name: 'searchable', type: 'boolean', description: 'Enables the global quick search bar in the table toolbar.' },
          { name: 'columnFilters', type: 'boolean', description: 'Renders the per-column filter header row below column titles.' },
          { name: 'remoteRowSource.getDistinctValues', type: '(req: TableRemoteDistinctValuesRequest) => Promise<...>', description: 'Optional async provider for remote Set Filter value checklists with debounced filterSearch, AbortSignal cancellation, loading/error states, and Retry recovery.' },
          { name: 'filterPopovers', type: 'boolean', description: 'Replaces plain inputs with searchable Set checkboxes (plus async remoteRowSource.getDistinctValues loading with abort/retry) and typed operator popovers plus dismissible active filter chips.' },
          { name: 'selectable / rowSelectionMode / isRowSelectable / groupSelectsChildren', type: 'boolean | single | multiple / predicate / boolean', description: 'Configures single or multi-row selection, per-row selection eligibility, Shift+Click range toggling, and group/tree cascading checkboxes.' },
          { name: 'columnGroups / col.group / col.columnGroupShow', type: 'TableColumnGroupConfig[] / string | string[] / open | closed | always', description: 'Configures multi-tier column header bands with collapsible toggles persisted in TableState.collapsedColumnGroups.' },
          { name: 'col.flex / col.lockPosition / col.lockPinned / col.lockVisible', type: 'number / boolean | left | right / boolean', description: 'Distributes remaining viewport width proportionally across flex columns and locks column order, pin state, or visibility.' },
          { name: 'headerMenus', type: 'boolean', description: 'Adds a per-column menu button with Sort, Pin Left/Right/Unpin, Auto-fit Width, Reset Widths, and Hide Column.' },
          { name: 'columnDragReorder', type: 'boolean', description: 'Allows dragging leaf column headers horizontally to reorder columns.' },
          { name: 'column.filterType', type: "'text' | 'number' | 'date' | 'set'", description: 'Selects the filter operator UI and matching strategy for a column.' },
          { name: 'getContextMenuItems', type: '(ctx: TableContextMenuContext) => TableContextMenuItem[]', description: 'Returns custom menu items on cell right-click with row, column, and cell value context.' },
          { name: 'exportable / exportFilename', type: 'boolean / string', description: 'Shows the toolbar CSV export button and configures the default download filename.' },
          { name: 'onSortChange / onFilterChange', type: 'callbacks', description: 'Fired when active sorts, column filters, or global search query change.' },
        ],
      },
      {
        id: 'filter-export-methods',
        heading: 'Filtering, Sorting, Column Sizing & Export Methods',
        apiRows: [
          { name: 'setSorts(sorts)', type: 'void', description: 'Applies single or multi-column sort specs (TableSort[]).' },
          { name: 'setSearchQuery(query) / getSearchQuery()', type: 'void / string', description: 'Updates or reads the global text search query.' },
          { name: 'setColumnFilter(key, filter)', type: 'void', description: 'Sets a structured TableColumnFilter (text, number, date, set, and/or) or clears it with null.' },
          { name: 'clearAllFilters()', type: 'void', description: 'Clears all active column filters and the global search query.' },
          { name: 'fitColumnToContent(key)', type: 'void', description: 'Measures rendered header and cell content to auto-fit a column width.' },
          { name: 'scrollToRow(rowKey, align?) / scrollToColumn(columnKey)', type: 'boolean', description: 'Imperatively scrolls a data row (auto, top, center, or bottom) or unpinned column into the viewport.' },
          { name: 'expandAllGroups() / collapseAllGroups() / setGroupExpanded(key, expanded) / toggleColumnGroup(id)', type: 'void / boolean', description: 'Programmatically expands or collapses row/tree groups and collapsible column header groups.' },
          { name: 'collectDistinctColumnValues(rows, column)', type: '{ values: string[]; blankCount: number }', description: 'Helper extracting sorted distinct formatted values and blank count for Set filters.' },
          { name: 'exportCsv(options?)', type: 'string', description: 'Exports filtered, selected, or all rows as RFC 4180 CSV with optional escapeFormulas protection.' },
          { name: 'exportXlsx(options?) / downloadXlsx(filename?, options?)', type: 'Uint8Array', description: 'Generates or downloads a zero-dependency OpenXML .xlsx workbook with typed dates, per-column currency/percent formats, grouped header merges, bold totals row, and XML 1.0 control-character stripping.' },
          { name: 'toMultiSheetXlsx(sheets, options?)', type: 'Uint8Array', description: 'Generates a multi-sheet OpenXML .xlsx workbook with sheet name deduplication and shared conditional-format styles across worksheets (also available from @pallattu/table/xlsx).' },
          { name: 'xlsxOption: freezeHeader / autoFilter / columnWidths', type: 'boolean / Record<string, number>', description: 'Options passed to exportXlsx/downloadXlsx to freeze header panes, attach sheet AutoFilter, or override column widths.' },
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
  TABLE_WORKSPACE_API_PAGE,
];

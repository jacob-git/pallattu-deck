import type { DocPage } from './docs-types.js';

export const TABLE_WORKSPACE_API_PAGE: DocPage = {
  id: 'table-workspace-api',
  title: 'Workspace Panels, Sparklines & Streaming',
  parentTitle: 'Table API',
  category: 'API Reference',
  summary:
    'Drag-to-group bar, group display modes and footers, dockable Side Bar, bottom Status Bar, inline SVG sparklines, and coalesced async transactions with cell flash.',
  keywords: [
    'groupPanel',
    'groupDisplayType',
    'groupIncludeFooter',
    'groupDefaultExpanded',
    'setGroupBy',
    'sideBar',
    'setSideBarPanel',
    'statusBar',
    'sparkline',
    'renderCellSparkline',
    'extractSparklineValues',
    'applyTransactionAsync',
    'flushAsyncTransactions',
    'enableCellChangeFlash',
    'asyncTransactionWaitMs',
    'flashCells',
    'conditionalFormats',
    'setConditionalFormats',
    'colorScale',
    'iconSet',
  ],
  sections: [
    {
      id: 'workspace-panels-example',
      heading: 'Group Panel, Side Bar, Status Bar & Sparklines',
      paragraphs: [
        'Enable groupPanel for a drag-to-group drop bar above the grid, sideBar for a dockable Columns/Filters/Pivot drawer, statusBar for live row and range summaries at the bottom, and column.sparkline for zero-dependency SVG micro-charts.',
      ],
      codeTabs: [
        {
          label: 'TypeScript',
          language: 'ts',
          content: `import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('workspace')!, {
  rows,
  rowKey: 'id',
  selectable: true,
  columnFilters: true,
  groupPanel: true,
  groupDisplayType: 'singleColumn',
  groupIncludeFooter: true,
  groupDefaultExpanded: 1,
  sideBar: { panels: ['columns', 'filters', 'pivot'], defaultPanel: 'columns', position: 'right' },
  statusBar: { showRowCount: true, showFilteredCount: true, showSelectedCount: true, showAggregations: true },
  columns: [
    { key: 'account', label: 'Account', width: 160 },
    { key: 'region', label: 'Region', width: 110, filterType: 'set' },
    { key: 'mrr', label: 'MRR', width: 110, valueFormat: 'currency', aggFunc: 'sum', enableCellChangeFlash: true },
    { key: 'trend', label: 'Trend', width: 110, sparkline: { type: 'area' } },
  ],
});`,
        },
        {
          label: 'React',
          language: 'tsx',
          content: `import { PallattuTableView } from '@pallattu/react/table';
import type { TableColumn } from '@pallattu/table';

export function WorkspaceGrid({ rows, columns }: { rows: Record<string, unknown>[]; columns: TableColumn[] }) {
  return (
    <div style={{ height: 420 }}>
      <PallattuTableView
        rows={rows}
        rowKey="id"
        selectable
        columnFilters
        groupPanel
        groupIncludeFooter
        sideBar
        statusBar
        enableCellChangeFlash
        columns={columns}
      />
    </div>
  );
}`,
        },
      ],
    },
    {
      id: 'workspace-grouping-options',
      heading: 'Group Panel & Display Options',
      apiRows: [
        { name: 'groupPanel', type: 'boolean', description: 'Renders a drag-to-group bar above the grid with removable group pills, order arrows, and a keyboard-accessible field picker.' },
        { name: 'groupDisplayType', type: "'singleColumn' | 'multipleColumns' | 'groupRows'", description: 'Controls whether grouped rows indent inside the first column, align under each grouped column, or span full width with inline subtotal pills.' },
        { name: 'groupIncludeFooter', type: 'boolean', description: 'Appends a subtotal footer row at the end of every expanded group.' },
        { name: 'groupDefaultExpanded', type: 'number', description: 'Sets initial group expansion depth (-1 expands all, 0 collapses all, N expands depths below N).' },
        { name: 'setGroupBy(groupBy)', type: 'void', description: 'Updates active grouping fields (string, string[], or undefined) and refreshes the group panel and display rows.' },
      ],
    },
    {
      id: 'workspace-sidebar-statusbar',
      heading: 'Side Bar & Status Bar Options',
      apiRows: [
        { name: 'sideBar', type: 'boolean | TableSideBarOptions', description: 'Dockable vertical tool panel ({ panels, defaultPanel, position }) hosting Columns, Filters, and Pivot drawers.' },
        { name: 'setSideBarPanel(panel)', type: "void ('columns' | 'filters' | 'pivot' | null)", description: 'Opens a specific side bar drawer tab or closes the drawer with null.' },
        { name: 'statusBar', type: 'boolean | TableStatusBarOptions', description: 'Bottom status bar showing total rows, filtered count, selected count, range aggregations, and optional customPanels(ctx).' },
      ],
    },
    {
      id: 'workspace-sparklines',
      heading: 'Inline SVG Sparklines',
      apiRows: [
        { name: 'column.sparkline', type: 'boolean | TableSparklineOptions', description: "Renders an inline SVG sparkline ({ type: 'line' | 'bar' | 'area', color?, negativeColor?, fillOpacity?, height? }) from numeric arrays or { value } objects." },
        { name: 'renderCellSparkline(value, config)', type: 'SVGSVGElement', description: 'Standalone helper exported by @pallattu/table to render a sparkline SVG outside the grid.' },
        { name: 'extractSparklineValues(value)', type: 'number[]', description: 'Normalizes raw arrays of numbers or { value } objects into finite numeric series.' },
      ],
    },
    {
      id: 'workspace-streaming-flash',
      heading: 'Coalesced Async Transactions & Cell Flash',
      paragraphs: [
        'Use applyTransactionAsync() for high-frequency live feeds. Updates queued within asyncTransactionWaitMs (default 50 ms) coalesce into a single render pass, and numeric or value diffs flash green (up), red (down), or accent (neutral) when enableCellChangeFlash is set.',
      ],
      code: {
        label: 'TypeScript',
        language: 'ts',
        content: `// Coalesce burst updates and flash changed cells
await Promise.all([
  table.applyTransactionAsync({ update: [{ id: 'W-101', mrr: 15250 }] }),
  table.applyTransactionAsync({ add: [{ id: 'W-106', account: 'Apex', mrr: 6400 }] }),
]);

// Or highlight specific cells explicitly
table.flashCells([{ rowKey: 'W-101', columnKey: 'mrr', direction: 'up' }], 900);`,
      },
      apiRows: [
        { name: 'applyTransactionAsync(tx)', type: 'Promise<TableAsyncTransactionResult>', description: 'Queues add/update/remove operations into a micro-batch window and resolves with applied rows and changedCells diffs.' },
        { name: 'flushAsyncTransactions()', type: 'TableAsyncTransactionResult | null', description: 'Flushes any queued async transactions immediately without waiting for the batch timer.' },
        { name: 'enableCellChangeFlash', type: 'boolean (table or column)', description: 'Enables automatic directional flash highlights on updated cells during async transaction batches.' },
        { name: 'asyncTransactionWaitMs', type: 'number', description: 'Coalescing window in milliseconds for applyTransactionAsync (default 50).' },
        { name: 'flashCells(cells, durationMs?)', type: 'void', description: 'Temporarily flashes the specified { rowKey, columnKey, direction? } cells for durationMs (default 900 ms).' },
      ],
    },
    {
      id: 'workspace-conditional-formatting',
      heading: 'Declarative Conditional Formatting & XLSX Rules',
      paragraphs: [
        'Configure conditionalFormats (or call setConditionalFormats(rules)) with highlight rules (gt, gte, lt, lte, eq, neq, between, contains, notContains, topN, bottomN with applyToRow and stopIfTrue), 2- or 3-stop colorScale gradients with automatic WCAG contrast text colors, and 4 iconSet families (arrows, traffic, flags, check). Rules persist inside TableState and export as native OpenXML <conditionalFormatting> + <dxfs> definitions in .xlsx workbooks.',
      ],
      apiRows: [
        { name: 'conditionalFormats', type: 'TableConditionalFormatRule[]', description: 'Declarative highlight, colorScale, and iconSet rules evaluated across filtered rows and persisted in TableState.' },
        { name: 'getConditionalFormats() / setConditionalFormats(rules)', type: 'TableConditionalFormatRule[] / void', description: 'Reads or updates active conditional formatting rules and notifies TableState listeners.' },
      ],
    },
    {
      id: 'workspace-state-sync',
      heading: 'Multi-View & Cross-Tab State Sync',
      paragraphs: [
        'Connect multiple PallattuTable instances across split panes or browser tabs using createTableStateSync(). Sync scoped sorts, filters, search, column layout, selection, grouping, pivot, or calculatedColumns via createMemoryTableSyncHub() or createBroadcastChannelTableTransport().',
      ],
      apiRows: [
        { name: 'createTableStateSync(table, options)', type: 'TableStateSyncController', description: 'Bidirectionally synchronizes scoped TableState changes with loop prevention, optional debounceMs, and conflictPolicy ("last-write-wins" | "ignore-remote-when-dirty").' },
        { name: 'createMemoryTableSyncHub() / createBroadcastChannelTableTransport(channel)', type: 'TableStateSyncTransport', description: 'Built-in transports for intra-page multi-view linking or cross-tab BroadcastChannel synchronization.' },
        { name: 'table.subscribeState(listener)', type: '() => void', description: 'Subscribes external controllers to committed TableState snapshots without overwriting options.onStateChange.' },
      ],
    },
  ],
};

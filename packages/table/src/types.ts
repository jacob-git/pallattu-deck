import type { TableMessages } from './messages.js';

export type { TableMessages } from './messages.js';

export type TableRow = Record<string, unknown>;

export type TablePinPosition = 'left' | 'right' | false;

export type TableRowSelectionMode = 'single' | 'multiple';

export interface TableColumnGroupConfig {
  id: string;
  label?: string;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
}

export interface TableRemoteDistinctValueItem {
  value: string | number | boolean | null;
  label?: string;
  count?: number;
}

export interface TableRemoteDistinctValuesRequest {
  columnKey: string;
  searchQuery: string;
  columnFilters: Record<string, TableColumnFilter>;
  filterExpression?: TableFilterExpression | null;
  filterSearch?: string;
  signal?: AbortSignal;
}

export type TableValueGetter = (row: TableRow, column: TableColumn) => unknown;

export type TableCustomAggFunc = (
  rows: TableRow[],
  column: TableColumn,
  values: unknown[]
) => number | null;

export type TableAggFunc =
  | 'sum'
  | 'avg'
  | 'min'
  | 'max'
  | 'count'
  | 'countDistinct'
  | TableCustomAggFunc;

export interface TableTreeDataOptions {
  idField?: string;
  parentField?: string;
  getDataPath?: (row: TableRow) => string[];
}

export interface TableContextMenuContext {
  row: TableRow;
  rowKey: string;
  column: TableColumn;
  value: unknown;
}

export interface TableContextMenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  onSelect: (ctx: TableContextMenuContext) => void;
}

export interface TableCsvExportOptions {
  scope?: 'filtered' | 'selected' | 'all';
  escapeFormulas?: boolean;
}

export interface TableXlsxExportOptions {
  scope?: 'filtered' | 'selected' | 'all';
  sheetName?: string;
  includeTotals?: boolean;
  escapeFormulas?: boolean;
  freezeHeader?: boolean;
  autoFilter?: boolean;
  columnWidths?: boolean;
  conditionalFormats?: TableConditionalFormatRule[];
}

export interface TableXlsxSheetInput {
  name: string;
  rows: TableRow[];
  columns: TableColumn[];
  options?: Omit<TableXlsxExportOptions, 'sheetName'>;
}

export interface TableDetailTableOptions {
  /** Row property containing nested detail records (e.g. 'items' or 'orders'). */
  rowsField?: string;
  /** Custom resolver returning detail records for an expanded parent row. */
  getRows?: (parentRow: TableRow, parentRowKey: string) => TableRow[];
  /** Explicit detail sub-grid columns (auto-inferred from detail rows when omitted). */
  columns?: TableColumn[] | ((parentRow: TableRow, parentRowKey: string) => TableColumn[]);
  /** Pixel height of the mounted detail sub-grid (default 180). */
  height?: number;
  /** Additional TableOptions forwarded to the nested child grid (default compact density). */
  tableOptions?:
    | Partial<Omit<TableOptions, 'rows' | 'columns'>>
    | ((parentRow: TableRow, parentRowKey: string) => Partial<Omit<TableOptions, 'rows' | 'columns'>>);
  /** Accessible empty state text when a parent row has 0 detail records. */
  emptyMessage?: string;
  /** Render a built-in expand/collapse toggle button in the first visible column (default true). */
  showToggleButton?: boolean;
  /** Callback invoked when cells in the nested detail grid are edited. */
  onChildCellEdit?: (parentRow: TableRow, parentRowKey: string, changes: TableCellChange[]) => void;
}

export interface TableSparklineOptions {
  type?: 'line' | 'bar' | 'area';
  color?: string;
  negativeColor?: string;
  fillOpacity?: number;
  height?: number;
}

export type TableGroupDisplayType = 'singleColumn' | 'multipleColumns' | 'groupRows';

export interface TableStatusBarContext {
  totalRows: number;
  filteredRows: number;
  selectedRows: number;
  selectionSummary: TableSelectionSummary;
}

export type TableStatusBarOptions =
  | boolean
  | {
      showRowCount?: boolean;
      showFilteredCount?: boolean;
      showSelectedCount?: boolean;
      showAggregations?: boolean;
      customPanels?: Array<(ctx: TableStatusBarContext) => HTMLElement | string>;
    };

export type TableSideBarPanelId = 'columns' | 'filters' | 'pivot';

export type TableSideBarOptions =
  | boolean
  | {
      panels?: TableSideBarPanelId[];
      defaultPanel?: TableSideBarPanelId | null;
      position?: 'left' | 'right';
    };

export type TableOverlayRenderer = () => HTMLElement | { element: HTMLElement; destroy?: () => void };

export interface TableAsyncTransactionResult {
  add: TableRow[];
  update: TableRow[];
  remove: Array<string | TableRow>;
  changedCells: Array<{ rowKey: string; columnKey: string; direction: 'up' | 'down' | 'neutral' }>;
}

export type TableDetailRenderer = (
  row: TableRow,
  rowKey: string
) => HTMLElement | { element: HTMLElement; destroy?: () => void };

export type TableEditorType =
  | 'text'
  | 'number'
  | 'date'
  | 'boolean'
  | 'select'
  | 'textarea'
  | 'autocomplete'
  | 'multiselect';

export type TableValueFormat =
  | 'number'
  | 'currency'
  | 'percent'
  | {
      type: 'number' | 'currency' | 'percent';
      currency?: string;
      decimals?: number;
      locale?: string;
    };

export interface TableThresholdRule {
  gte?: number;
  lte?: number;
  color: string;
}

export type TableConditionalHighlightOperator =
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'eq'
  | 'neq'
  | 'between'
  | 'contains'
  | 'notContains'
  | 'topN'
  | 'bottomN';

export type TableConditionalIconSet = 'arrows' | 'traffic' | 'flags' | 'check';

export interface TableConditionalFormatStyle {
  backgroundColor?: string;
  textColor?: string;
  bold?: boolean;
  italic?: boolean;
}

export interface TableConditionalHighlightRule {
  id: string;
  kind: 'highlight';
  columnKey: string;
  operator: TableConditionalHighlightOperator;
  value?: number | string | [number, number];
  valueEnd?: number;
  style: TableConditionalFormatStyle;
  applyToRow?: boolean;
  stopIfTrue?: boolean;
}

export interface TableConditionalColorScaleRule {
  id: string;
  kind: 'colorScale';
  columnKey: string;
  colors: [string, string] | [string, string, string];
  min?: number;
  mid?: number;
  max?: number;
}

export interface TableConditionalIconSetRule {
  id: string;
  kind: 'iconSet';
  columnKey: string;
  iconSet: TableConditionalIconSet;
  thresholds?: [number, number];
  reverse?: boolean;
}

export type TableConditionalFormatRule =
  | TableConditionalHighlightRule
  | TableConditionalColorScaleRule
  | TableConditionalIconSetRule;

export interface TableCellRenderContext {
  value: unknown;
  row: TableRow;
  rowKey: string;
  column: TableColumn;
  rowIndex: number;
}

export type TableCellRenderer = (
  ctx: TableCellRenderContext
) => HTMLElement | { element: HTMLElement; destroy?: () => void };

export interface TableCellEditorContext extends TableCellRenderContext {
  commit: (nextValue: unknown) => void;
  cancel: () => void;
  /** When true (batch draft mode), editors forward invalid values to commit() so drafts can be reviewed together. */
  allowInvalidCommit?: boolean;
  /** Initial printable character when editing started via type-to-edit. */
  initialChar?: string;
  /** Commits the current editor value and moves focus to an adjacent editable cell. */
  commitAndMove?: (nextValue: unknown, move: 'nextCol' | 'prevCol' | 'nextRow' | 'prevRow') => void;
}

export interface TableCellEditorInstance {
  element: HTMLElement;
  focus?: () => void;
  getValue?: () => unknown;
  destroy?: () => void;
}

export type TableCellEditor = (ctx: TableCellEditorContext) => TableCellEditorInstance;

export type TableCellValidator = (
  nextValue: unknown,
  ctx: TableCellRenderContext
) => string | null | undefined;

export type TableEditMode = 'immediate' | 'batch' | 'row';

export interface TableDraftCellChange {
  rowKey: string;
  columnKey: string;
  originalValue: unknown;
  draftValue: unknown;
  validationError: string | null;
  saveError: string | null;
}

export interface TableBatchSaveResult {
  acceptedRowKeys?: string[];
  rejectedRows?: Record<string, string>;
}

export interface TableCellChange {
  rowKey: string;
  columnKey: string;
  previousValue: unknown;
  nextValue: unknown;
  row: TableRow;
}

export interface TableCellCoords {
  rowKey: string;
  columnKey: string;
}

export interface TableCellRange {
  start: TableCellCoords;
  end: TableCellCoords;
}

export interface TableSelectionSummary {
  cellCount: number;
  numericCount: number;
  sum: number;
  avg: number;
  min: number | null;
  max: number | null;
}

export interface TableRangeData {
  rowKeys: string[];
  columnKeys: string[];
  rows: TableRow[];
  categoryField: string | null;
  numericFields: string[];
}

export type TableColumnFilter =
  | string
  | {
      type: 'text';
      operator: 'contains' | 'notContains' | 'eq' | 'notEquals' | 'startsWith' | 'endsWith' | 'blank' | 'notBlank';
      value?: string;
    }
  | {
      type: 'number';
      operator: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'between' | 'blank' | 'notBlank';
      value?: number | [number | null, number | null];
    }
  | {
      type: 'date';
      operator: 'eq' | 'neq' | 'after' | 'before' | 'between' | 'blank' | 'notBlank';
      value?: string | [string | null, string | null];
    }
  | {
      type: 'set';
      values: Array<string | number | boolean>;
      includeBlank?: boolean;
    }
  | {
      type: 'and' | 'or';
      conditions: TableColumnFilter[];
    };

export interface TableColumn {
  key: string;
  label?: string;
  group?: string | string[];
  /** Controls visibility inside a collapsible column group ('open' | 'closed' | 'always'). */
  columnGroupShow?: 'open' | 'closed' | 'always';
  /** Proportional flex weight used to fill remaining viewport width when no explicit width was dragged. */
  flex?: number;
  /** Locks column position against drag or API reorder ('left' keeps first, 'right' keeps last, true freezes slot). */
  lockPosition?: boolean | 'left' | 'right';
  /** Prevents pinning or unpinning this column from menus, side bar, or API calls. */
  lockPinned?: boolean;
  /** Prevents hiding this column from menus, side bar, or API calls. */
  lockVisible?: boolean;
  /** Optional derived cell value getter used consistently for rendering, sorting, filtering, aggregation, and export. */
  valueGetter?: TableValueGetter;
  /** Optional parser invoked when editing or pasting string input for this column. */
  valueParser?: (rawValue: string, row: TableRow, column: TableColumn) => unknown;
  /** Optional setter invoked when writing an edited value back onto a row object. */
  valueSetter?: (row: TableRow, nextValue: unknown, column: TableColumn) => TableRow | void;
  aggFunc?: TableAggFunc;
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  /** Ascending local comparison of resolved, non-null values. Return zero to use the next sort key. */
  comparator?: (left: unknown, right: unknown, leftRow: TableRow, rightRow: TableRow) => number;
  pinned?: TablePinPosition;
  hidden?: boolean;
  filterType?: 'text' | 'number' | 'date' | 'set';
  editable?: boolean | ((row: TableRow) => boolean);
  editor?: TableEditorType | TableCellEditor;
  editorOptions?: Array<string | { value: string; label: string }>;
  validate?: TableCellValidator;
  cellRenderer?: TableCellRenderer;
  headerTooltip?: string;
  wrapHeaderText?: boolean;
  headerRenderer?: (column: TableColumn) => HTMLElement | { element: HTMLElement; destroy?: () => void };
  headerMenu?: boolean;
  cellClass?: string | ((ctx: TableCellRenderContext) => string | undefined);
  cellStyle?: Partial<CSSStyleDeclaration> | ((ctx: TableCellRenderContext) => Partial<CSSStyleDeclaration> | undefined);
  sparkline?: boolean | TableSparklineOptions;
  enableCellChangeFlash?: boolean;
  dataBar?: boolean | { color?: string; max?: number };
  thresholds?: TableThresholdRule[];
  valueFormat?: TableValueFormat;
  format?: (value: unknown, row: TableRow) => string;
  /** Wrap long cell text across multiple lines instead of single-line ellipsis. */
  wrapText?: boolean;
  /** Optional horizontal cell span across adjacent unpinned columns (clamped at pinned boundaries). */
  colSpan?: (row: TableRow, rowIndex: number) => number;
  /** Optional vertical cell span across consecutive data rows (clamped at group/detail boundaries). */
  rowSpan?: (row: TableRow, rowIndex: number) => number;
}

export interface TableSort {
  key: string;
  direction: 'asc' | 'desc';
}

export type TableSelectionMode = 'explicit' | 'allMatching';

export type TableFilterExpression =
  | { field: string; operator: 'contains' | 'equals'; value: string }
  | { field: string; operator: 'lt' | 'gt' | 'eq'; value: number }
  | { join: 'and' | 'or'; conditions: TableFilterExpression[] };

export interface TableSelectionQuerySnapshot {
  sorts: TableSort[];
  searchQuery: string;
  columnFilters: Record<string, TableColumnFilter>;
  filterExpression?: TableFilterExpression | null;
  groupKeys?: string[];
}

export interface TableSelectionEligibility {
  /** Serialized filter expression matching the same predicate as isRowSelectable for remote datasets. */
  filterExpression?: TableFilterExpression;
  /** Host-defined opaque eligibility predicate or rule identifier sent to remote selection consumers. */
  rule?: string | Record<string, unknown>;
}

export interface TableSelectionDescriptor {
  mode: TableSelectionMode;
  includedRowKeys: string[];
  excludedRowKeys: string[];
  query: TableSelectionQuerySnapshot;
  totalMatchingRows: number;
  selectedCount: number;
  /** Host-provided eligibility rule metadata forwarded when selectionEligibility is configured. */
  eligibility?: TableSelectionEligibility;
  /** Total selectable rows reported by the remote source across all matching records, if available. */
  selectableTotalRows?: number;
  /** False when remote allMatching cannot compute an exact total count across unloaded rows. */
  selectedCountExact?: boolean;
  /** Scope of the selection: 'allMatching' for full query scope, or 'loaded' when restricted to loaded eligible rows. */
  selectionScope?: 'allMatching' | 'loaded';
}

export type TablePivotAggFunc = 'sum' | 'avg' | 'min' | 'max' | 'count' | 'countDistinct';

export interface TablePivotValueConfig {
  field: string;
  aggFunc: TablePivotAggFunc;
  label?: string;
}

export interface TablePivotConfig {
  enabled: boolean;
  rowFields: string[];
  columnFields: string[];
  values: TablePivotValueConfig[];
  showRowTotals?: boolean;
  showGrandTotals?: boolean;
}

export interface TableCalculatedColumn {
  key: string;
  label?: string;
  /** Arithmetic over column keys, e.g. `profit / revenue`. Supports + - * /, parentheses, abs, round, min, max, coalesce. */
  formula: string;
  valueFormat?: TableColumn['valueFormat'];
  width?: number;
  align?: 'left' | 'right' | 'center';
}

export interface TableState {
  version: 1;
  sorts: TableSort[];
  searchQuery: string;
  columnFilters: Record<string, TableColumnFilter>;
  filterExpression?: TableFilterExpression | null;
  columnOrder: string[];
  columnWidths: Record<string, number>;
  hiddenColumns: string[];
  pinnedRowKeys?: string[];
  rowOrder?: string[];
  pinnedColumns: Record<string, 'left' | 'right'>;
  selectedRowKeys: string[];
  calculatedColumns?: TableCalculatedColumn[];
  selectionMode?: TableSelectionMode;
  excludedRowKeys?: string[];
  focusedRowKey: string | null;
  collapsedGroups: string[];
  collapsedColumnGroups?: string[];
  groupBy?: string | string[];
  pivot?: TablePivotConfig | null;
  conditionalFormats?: TableConditionalFormatRule[];
}

export interface TableRowTransaction {
  add?: TableRow[];
  addIndex?: number;
  update?: TableRow[];
  remove?: Array<string | TableRow>;
}

export interface TablePaginationOptions {
  pageSize?: number;
  pageSizeOptions?: number[];
  currentPage?: number;
}

export interface TablePaginationInfo {
  enabled: boolean;
  page: number;
  pageSize: number;
  totalRows: number;
  totalPages: number;
}

export interface TableRemoteMeasureSpec {
  field: string;
  aggFunc: 'sum' | 'avg' | 'min' | 'max' | 'count' | 'countDistinct';
}

export interface TableRemotePivotMetadata {
  pivotMode?: boolean;
  pivotCols?: string[];
  pivotValues?: string[];
}

export interface TableRemoteGroupRow {
  groupKey: string;
  label: string;
  path: string[];
  childCount: number;
  aggregates?: Record<string, number>;
}

export interface TableRemoteBlockRequest {
  startRow: number;
  endRow: number;
  sorts: TableSort[];
  searchQuery: string;
  columnFilters: Record<string, TableColumnFilter>;
  filterExpression?: TableFilterExpression | null;
  /** Ordered group-by column keys when remote grouping is active. */
  groupKeys?: string[];
  /** Path of parent group values being expanded (empty array = root level). */
  groupPath?: string[];
  /** Requested column measures to aggregate over all matching (including unloaded) rows. */
  measures?: TableRemoteMeasureSpec[];
  /** Optional pivot metadata forwarded to server-side row models. */
  pivot?: TableRemotePivotMetadata;
  /** Optional host-defined eligibility rule matching isRowSelectable for server-side allMatching requests. */
  selectionEligibility?: TableSelectionEligibility;
  signal?: AbortSignal;
}

export interface TableRemoteBlockResult {
  rows: TableRow[];
  totalRows: number;
  /** Optional server-computed count of selectable matching rows when selectionEligibility is supplied. */
  selectableTotalRows?: number;
  /** Optional server-computed group rows at the requested groupPath. */
  groups?: TableRemoteGroupRow[];
  /** Optional server-computed grand totals over all matching (including unloaded) rows. */
  aggregates?: Record<string, number>;
  /** Optional server-returned pivot metadata. */
  pivot?: TableRemotePivotMetadata;
}

export interface TableRemoteRowSource {
  getRows: (request: TableRemoteBlockRequest) => Promise<TableRemoteBlockResult>;
  getDistinctValues?: (
    request: TableRemoteDistinctValuesRequest
  ) => Promise<Array<TableRemoteDistinctValueItem | string | number | boolean | null>>;
  blockSize?: number;
  maxCachedBlocks?: number;
}

export type TableDensity = 'compact' | 'comfortable' | 'spacious';

export type TableDirection = 'ltr' | 'rtl';

export interface TableThemeTokens {
  fontFamily?: string;
  bg?: string;
  surface?: string;
  surfaceSubtle?: string;
  border?: string;
  text?: string;
  textMuted?: string;
  accent?: string;
  accentHover?: string;
  accentText?: string;
  radius?: string;
  shadow?: string;
}

export interface TableOptions {
  rows: TableRow[];
  columns?: TableColumn[];
  /** Custom theme tokens applied as --pd-* CSS custom properties on the table root. */
  theme?: TableThemeTokens;
  /** Row density preset controlling default row height and font size. */
  density?: TableDensity;
  /** Optional text direction ('ltr' or 'rtl'). Inherits from document when omitted. */
  dir?: TableDirection;
  /** Optional BCP 47 locale tag for number/currency formatting defaults. */
  locale?: string;
  /** Optional i18n message overrides for table UI labels. */
  messages?: TableMessages;
  /** Single field or ordered array of fields for multi-level row grouping. */
  groupBy?: string | string[];
  /** Tree-data hierarchy configuration (parent-child indentation and expand/collapse). */
  treeData?: TableTreeDataOptions;
  /** Optional expandable master/detail row renderer. */
  detailRenderer?: TableDetailRenderer;
  /** Optional declarative master/detail sub-grid configuration (renders a nested PallattuTable on row expand). */
  detailTable?: TableDetailTableOptions;
  /** Show sticky totals footer row across filtered rows. */
  pinnedTotals?: boolean;
  /** Optional custom context menu items on cell right-click. */
  getContextMenuItems?: (ctx: TableContextMenuContext) => TableContextMenuItem[];
  rowHeight?: number;
  /** Enable variable-height row virtualization for wrapped text and expanded detail panels. */
  autoRowHeight?: boolean;
  /** Optional per-row height callback in pixels. */
  getRowHeight?: (row: TableRow, rowIndex: number) => number;
  /** Optional height in pixels for expanded master/detail rows. */
  detailRowHeight?: number;
  overscan?: number;
  /** Enable horizontal column virtualization for wide tables (auto-enabled above 20 center columns unless false). */
  virtualizeColumns?: boolean;
  /** Number of extra unpinned columns to render on each horizontal side (default 3). */
  columnOverscan?: number;
  /** Client-side pagination controls. */
  pagination?: boolean | TablePaginationOptions;
  /** Independent remote row-source contract for block loading, server sort/filter, cache eviction, and retry. */
  remoteRowSource?: TableRemoteRowSource;
  searchable?: boolean;
  /** Formula-driven columns appended after the base columns; also persisted through TableState. */
  calculatedColumns?: TableCalculatedColumn[];
  /** Show a formula editor in the toolbar of a local table. */
  editableCalculatedColumns?: boolean;
  /** Interactive pivot mode configuration, formula-driven calculated columns, or declarative conditional formatting. */
  conditionalFormats?: TableConditionalFormatRule[];
  pivot?: TablePivotConfig;
  /** Show the interactive Pivot field panel button in the toolbar for local rows. */
  pivotable?: boolean;
  /**
   * Shows a find-in-results bar. Matches highlight within the current filtered rows and visible columns.
   * For remote sources only loaded rows are searched.
   */
  findable?: boolean;
  columnFilters?: boolean;
  /** Enable per-column filter popovers (defaults to true when columnFilters is enabled). */
  filterPopovers?: boolean;
  /** Enable per-column header menus (true shows a visible menu button; right-click works unless false). */
  headerMenus?: boolean;
  /** Enable pointer drag-and-drop column header reordering (default true on non-pivot headers). */
  columnDragReorder?: boolean;
  /** Show a leading drag handle column to reorder local rows by pointer. */
  rowDragReorder?: boolean;
  /** Enable row selection ('single' | 'multiple' | boolean; true defaults to 'multiple'). */
  selectable?: boolean | TableRowSelectionMode;
  /** Explicit row selection mode ('single' | 'multiple', default 'multiple'). */
  rowSelectionMode?: TableRowSelectionMode;
  /** Per-row predicate controlling whether a row checkbox can be toggled. */
  isRowSelectable?: (row: TableRow, rowIndex: number) => boolean;
  /**
   * Declarative server-evaluatable eligibility rule matching `isRowSelectable`.
   * Required on remote tables so `selectAllMatching()` can safely operate across unloaded rows.
   */
  selectionEligibility?: TableSelectionEligibility;
  /** Show group/parent checkboxes that select or clear all selectable descendant rows. */
  groupSelectsChildren?: boolean;
  /** Optional configuration for collapsible or labeled multi-tier column header groups. */
  columnGroups?: TableColumnGroupConfig[];
  editable?: boolean;
  /** 'immediate' (default), 'batch' for multi-row draft review, or 'row' for full-row inline editing. */
  editMode?: TableEditMode;
  /** Enter cell editing on single click instead of double-click. */
  singleClickEdit?: boolean;
  /** Start editing when typing a printable character on a focused editable cell (default true). */
  typeToEdit?: boolean;
  /** Pressing Enter while editing commits and moves to the row below. */
  enterNavigatesVertically?: boolean;
  /** Show an Add Row toolbar button and enable table.addRow(). */
  allowRowAdd?: boolean;
  /** Show a Delete Selected toolbar button and enable table.deleteRows(). */
  allowRowDelete?: boolean;
  /** Factory for new rows created via the Add Row control. */
  createEmptyRow?: () => TableRow;
  onRowAdd?: (row: TableRow) => boolean | void | Promise<boolean | void>;
  onRowDelete?: (rows: TableRow[], rowKeys: string[]) => boolean | void | Promise<boolean | void>;
  onRowEditCommit?: (
    rowKey: string,
    changes: TableCellChange[],
    nextRow: TableRow
  ) => boolean | void | Promise<boolean | void>;
  getRowClass?: (row: TableRow, rowIndex: number) => string | undefined;
  getRowStyle?: (row: TableRow, rowIndex: number) => Partial<CSSStyleDeclaration> | undefined;
  /** Optional reference rows pinned at the bottom of the scrolling grid above the totals footer. */
  pinnedBottomRows?: TableRow[];
  emptyOverlayRenderer?: TableOverlayRenderer;
  loadingOverlayRenderer?: TableOverlayRenderer;
  /** Show a drag-to-group drop bar above the grid. */
  groupPanel?: boolean;
  groupDisplayType?: TableGroupDisplayType;
  /** Append a subtotal footer row at the end of each expanded group. */
  groupIncludeFooter?: boolean;
  /** Default expanded depth for groups (-1 = all expanded, 0 = all collapsed, N = expand levels < N). */
  groupDefaultExpanded?: number;
  sideBar?: TableSideBarOptions;
  statusBar?: TableStatusBarOptions;
  /** Flash updated numeric/value cells after applyTransactionAsync or flashCells(). */
  enableCellChangeFlash?: boolean;
  /** Coalescing window in milliseconds for applyTransactionAsync (default 50). */
  asyncTransactionWaitMs?: number;
  /**
   * Controls row mutation ownership during edits.
   * Default `false`: copy-on-write replaces edited row objects without mutating caller objects in place.
   */
  mutateRows?: boolean;
  rowKey?: string | ((row: TableRow, index: number) => string);
  exportable?: boolean;
  exportFilename?: string;
  initialState?: Partial<TableState>;
  state?: Partial<TableState>;
  /** Show pin and move controls for local records with stable keys. */
  rowActions?: boolean;
  onRowClick?: (row: TableRow, index: number) => void;
  onSelectionChange?: (selectedRows: TableRow[]) => void;
  /** Fired whenever row selection changes, including query-based 'allMatching' selections and exclusions. */
  onSelectionDescriptorChange?: (descriptor: TableSelectionDescriptor) => void;
  onStateChange?: (state: TableState) => void;
  onSortChange?: (sorts: TableSort[]) => void;
  onFilterChange?: (filters: Record<string, TableColumnFilter>, searchQuery: string) => void;
  onColumnOrderChange?: (order: string[]) => void;
  onColumnResize?: (key: string, width: number) => void;
  onColumnVisibilityChange?: (hiddenColumns: string[]) => void;
  onColumnPinChange?: (pinnedColumns: Record<string, 'left' | 'right'>) => void;
  onBeforeEditCommit?: (changes: TableCellChange[]) => boolean | void | Promise<boolean | void>;
  /** Batch draft save callback used when editMode === 'batch'. Return acceptedRowKeys / rejectedRows for partial host acceptance. */
  onSaveDrafts?: (
    drafts: TableDraftCellChange[]
  ) => TableBatchSaveResult | void | Promise<TableBatchSaveResult | void>;
  onDraftsChange?: (drafts: TableDraftCellChange[]) => void;
  onCellEdit?: (changes: TableCellChange[]) => void;
  onEditError?: (error: Error, changes: TableCellChange[]) => void;
  onCellSelectionChange?: (summary: TableSelectionSummary, range: TableCellCoords[]) => void;
  onPivotChange?: (pivot: TablePivotConfig | null) => void;
  onExplainSubtotal?: (ctx: {
    groupField: string;
    groupValue: unknown;
    columnKey: string;
    value: unknown;
    rows: TableRow[];
  }) => void;
}

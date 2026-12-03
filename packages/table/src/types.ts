export type TableRow = Record<string, unknown>;

export type TablePinPosition = 'left' | 'right' | false;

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

export type TableColumnFilter =
  | string
  | {
      type: 'text';
      operator: 'contains' | 'eq' | 'startsWith' | 'endsWith';
      value: string;
    }
  | {
      type: 'number';
      operator: 'eq' | 'gt' | 'gte' | 'lt' | 'lte' | 'between';
      value: number | [number | null, number | null];
    }
  | {
      type: 'date';
      operator: 'eq' | 'after' | 'before' | 'between';
      value: string | [string | null, string | null];
    }
  | {
      type: 'set';
      values: Array<string | number | boolean>;
    }
  | {
      type: 'and' | 'or';
      conditions: TableColumnFilter[];
    };

export interface TableColumn {
  key: string;
  label?: string;
  group?: string;
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  pinned?: TablePinPosition;
  hidden?: boolean;
  filterType?: 'text' | 'number' | 'date' | 'set';
  dataBar?: boolean | { color?: string; max?: number };
  thresholds?: TableThresholdRule[];
  valueFormat?: TableValueFormat;
  format?: (value: unknown, row: TableRow) => string;
}

export interface TableSort {
  key: string;
  direction: 'asc' | 'desc';
}

export interface TableState {
  version: 1;
  sorts: TableSort[];
  searchQuery: string;
  columnFilters: Record<string, TableColumnFilter>;
  columnOrder: string[];
  columnWidths: Record<string, number>;
  hiddenColumns: string[];
  pinnedColumns: Record<string, 'left' | 'right'>;
  selectedRowKeys: string[];
  focusedRowKey: string | null;
  collapsedGroups: string[];
  groupBy?: string;
}

export interface TableOptions {
  rows: TableRow[];
  columns?: TableColumn[];
  groupBy?: string;
  rowHeight?: number;
  overscan?: number;
  searchable?: boolean;
  columnFilters?: boolean;
  selectable?: boolean;
  rowKey?: string | ((row: TableRow, index: number) => string);
  exportable?: boolean;
  exportFilename?: string;
  initialState?: Partial<TableState>;
  state?: Partial<TableState>;
  onRowClick?: (row: TableRow, index: number) => void;
  onSelectionChange?: (selectedRows: TableRow[]) => void;
  onStateChange?: (state: TableState) => void;
  onSortChange?: (sorts: TableSort[]) => void;
  onFilterChange?: (filters: Record<string, TableColumnFilter>, searchQuery: string) => void;
  onColumnOrderChange?: (order: string[]) => void;
  onColumnResize?: (key: string, width: number) => void;
  onColumnVisibilityChange?: (hiddenColumns: string[]) => void;
  onColumnPinChange?: (pinnedColumns: Record<string, 'left' | 'right'>) => void;
}

export type TableRow = Record<string, unknown>;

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

export interface TableColumn {
  key: string;
  label?: string;
  width?: number;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  pinned?: 'left';
  hidden?: boolean;
  valueFormat?: TableValueFormat;
  format?: (value: unknown, row: TableRow) => string;
}

export interface TableSort {
  key: string;
  direction: 'asc' | 'desc';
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
  rowKey?: string;
  exportable?: boolean;
  exportFilename?: string;
  onRowClick?: (row: TableRow, index: number) => void;
  onSelectionChange?: (selectedRows: TableRow[]) => void;
}

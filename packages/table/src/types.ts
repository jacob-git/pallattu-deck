export type TableRow = Record<string, unknown>;

export interface TableColumn {
  key: string;
  label?: string;
  width?: number;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  format?: (value: unknown, row: TableRow) => string;
}

export interface TableSort {
  key: string;
  direction: 'asc' | 'desc';
}

export interface TableOptions {
  rows: TableRow[];
  columns?: TableColumn[];
  rowHeight?: number;
  overscan?: number;
  searchable?: boolean;
  exportable?: boolean;
  exportFilename?: string;
  onRowClick?: (row: TableRow, index: number) => void;
}

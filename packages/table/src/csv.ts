import { formatTableCellValue } from './format.js';
import type { TableColumn, TableRow } from './types.js';

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = value instanceof Date ? value.toISOString() : String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function toCsv(rows: TableRow[], columns: TableColumn[]): string {
  const header = columns.map((col) => escapeCsvCell(col.label ?? col.key)).join(',');
  const lines = rows.map((row) =>
    columns
      .map((col) => {
        const raw = row[col.key];
        const formatted = col.format
          ? col.format(raw, row)
          : col.valueFormat
            ? formatTableCellValue(raw, col.valueFormat)
            : raw;
        return escapeCsvCell(formatted);
      })
      .join(',')
  );
  return [header, ...lines].join('\r\n');
}

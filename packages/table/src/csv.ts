import { formatTableCellValue } from './format.js';
import { getTableCellValue } from './row-model.js';
import type { TableColumn, TableRow } from './types.js';

export interface ToCsvOptions {
  /** Neutralize leading spreadsheet formula characters (=, +, -, @, tab, CR) with a leading single quote (default true). */
  escapeFormulas?: boolean;
}

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;

function escapeCsvCell(value: unknown, escapeFormulas: boolean): string {
  if (value === null || value === undefined) return '';
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (escapeFormulas && FORMULA_TRIGGER_RE.test(text) && !/^-\d+(\.\d+)?$/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function toCsv(
  rows: TableRow[],
  columns: TableColumn[],
  options: ToCsvOptions = {}
): string {
  const escapeFormulas = options.escapeFormulas ?? true;
  const header = columns
    .map((col) => escapeCsvCell(col.label ?? col.key, escapeFormulas))
    .join(',');
  const lines = rows.map((row) =>
    columns
      .map((col) => {
        const raw = getTableCellValue(row, col);
        const formatted = col.format
          ? col.format(raw, row)
          : col.valueFormat
            ? formatTableCellValue(raw, col.valueFormat)
            : raw;
        return escapeCsvCell(formatted, escapeFormulas);
      })
      .join(',')
  );
  return [header, ...lines].join('\r\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildTablePrintHtml(
  rows: TableRow[],
  columns: TableColumn[],
  title = 'Table Export'
): string {
  const ths = columns
    .map((c) => `<th>${escapeHtml(c.label ?? c.key)}</th>`)
    .join('');
  const trs = rows
    .map((row) => {
      const tds = columns
        .map((col) => {
          const raw = getTableCellValue(row, col);
          const formatted = col.format
            ? col.format(raw, row)
            : col.valueFormat
              ? formatTableCellValue(raw, col.valueFormat)
              : raw === null || raw === undefined
                ? ''
                : String(raw);
          return `<td>${escapeHtml(formatted)}</td>`;
        })
        .join('');
      return `<tr>${tds}</tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 20px; }
  h1 { font-size: 16px; margin: 0 0 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; font-weight: 600; }
  @media print { body { margin: 0; } tr { page-break-inside: avoid; } }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>
</body>
</html>`;
}

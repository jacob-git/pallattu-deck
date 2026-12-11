import { buildTablePrintHtml as buildRawPrintHtml, toCsv } from './csv.js';
import type { ResolvedTableMessages } from './messages.js';
import { PIVOT_SUBTOTAL_FIELD } from './pivot-engine.js';
import type {
  TableColumn,
  TableConditionalFormatRule,
  TableCsvExportOptions,
  TableOptions,
  TableRow,
  TableXlsxExportOptions,
} from './types.js';
import { toXlsx } from './xlsx.js';

export interface TableExportContext {
  getOptions: () => TableOptions;
  getMessages: () => ResolvedTableMessages;
  getVisibleColumns: () => TableColumn[];
  getSelectedRows: () => TableRow[];
  getProcessedRows: () => TableRow[];
  isPivotActive: () => boolean;
  getConditionalFormats?: () => TableConditionalFormatRule[];
}

function resolveScopedRows(
  ctx: TableExportContext,
  scope: 'filtered' | 'selected' | 'all'
): TableRow[] {
  if (scope === 'selected') return ctx.getSelectedRows();
  if (scope === 'all') return ctx.getOptions().rows;
  return ctx.getProcessedRows();
}

function triggerFileDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Exports scoped table rows as RFC-4180 CSV text. */
export function exportTableCsv(
  ctx: TableExportContext,
  options?: TableCsvExportOptions
): string {
  const rows = resolveScopedRows(ctx, options?.scope ?? 'filtered');
  return toCsv(rows, ctx.getVisibleColumns(), {
    escapeFormulas: options?.escapeFormulas ?? true,
  });
}

/** Triggers a browser CSV file download for the current filtered rows. */
export function downloadTableCsv(ctx: TableExportContext): void {
  const csv = exportTableCsv(ctx);
  const filename = ctx.getOptions().exportFilename ?? 'pallattu-table.csv';
  triggerFileDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename);
}

/** Exports scoped table rows into an OpenXML XLSX byte buffer. */
export function exportTableXlsx(
  ctx: TableExportContext,
  options?: TableXlsxExportOptions
): Uint8Array {
  const baseRows = resolveScopedRows(ctx, options?.scope ?? 'filtered');
  const rows = ctx.isPivotActive()
    ? baseRows.filter((row) => !row[PIVOT_SUBTOTAL_FIELD])
    : baseRows;
  return toXlsx(rows, ctx.getVisibleColumns(), {
    sheetName: options?.sheetName ?? ctx.getMessages().exportTitle,
    includeTotals: options?.includeTotals ?? Boolean(ctx.getOptions().pinnedTotals),
    escapeFormulas: options?.escapeFormulas ?? true,
    freezeHeader: options?.freezeHeader,
    autoFilter: options?.autoFilter,
    columnWidths: options?.columnWidths,
    conditionalFormats: options?.conditionalFormats ?? ctx.getConditionalFormats?.(),
  });
}

/** Exports XLSX bytes and triggers a browser file download when DOM URLs are available. */
export function downloadTableXlsx(
  ctx: TableExportContext,
  filename = 'pallattu-table.xlsx',
  options?: TableXlsxExportOptions
): Uint8Array {
  const bytes = exportTableXlsx(ctx, options);
  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    triggerFileDownload(
      new Blob([copy], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      filename
    );
  }
  return bytes;
}

/** Builds accessible print-ready HTML for the requested row scope. */
export function buildTablePrintHtmlForScope(
  ctx: TableExportContext,
  title = ctx.getMessages().exportTitle,
  scope: 'filtered' | 'selected' | 'all' = 'filtered'
): string {
  const rows = resolveScopedRows(ctx, scope);
  return buildRawPrintHtml(rows, ctx.getVisibleColumns(), title);
}

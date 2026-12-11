import {
  toMultiSheetXlsx,
  type TableColumn,
  type TableConditionalFormatRule,
  type TableRow,
  type TableXlsxSheetInput,
} from '@pallattu/table';
import type {
  DatasetRow,
  DeckConfig,
  DeckParameterValue,
  FilterRule,
  WidgetConfig,
} from './types.js';

export interface DeckXlsxExportOptions {
  /** Export widgets across all pages or only the currently active page (default 'allPages'). */
  scope?: 'activePage' | 'allPages';
  /** Include a leading 'Summary' worksheet with dashboard metadata and KPI values (default true). */
  includeSummary?: boolean;
  /** Include chart widget underlying query data as worksheets (default true). */
  includeCharts?: boolean;
  /** Neutralize leading spreadsheet formula characters '=', '+', '-', '@' (default true). */
  escapeFormulas?: boolean;
  /** Default filename used by downloadXlsx(). */
  filename?: string;
}

export interface DeckXlsxExportInput {
  config: DeckConfig;
  activePageId?: string | null;
  filters?: FilterRule[];
  parameters?: Record<string, DeckParameterValue>;
  queryWidget: (widget: WidgetConfig) => DatasetRow[];
}

function inferColumnsFromRows(rows: DatasetRow[]): TableColumn[] {
  const first = rows[0];
  if (!first) {
    return [{ key: 'value', label: 'Value', width: 160 }];
  }
  return Object.keys(first).map((key) => ({
    key,
    label: key,
    width: 140,
  }));
}

function selectTargetWidgets(
  config: DeckConfig,
  scope: 'activePage' | 'allPages',
  activePageId?: string | null
): WidgetConfig[] {
  if (scope === 'activePage' && activePageId) {
    const firstPageId = config.pages?.[0]?.id;
    return config.widgets.filter((w) => (w.pageId ?? firstPageId) === activePageId);
  }
  return config.widgets;
}

/**
 * Exports a Studio dashboard into a multi-sheet `.xlsx` workbook containing an optional
 * Summary/KPI overview sheet plus individual typed worksheets for table and chart widgets.
 */
export function exportDeckToXlsx(
  input: DeckXlsxExportInput,
  options: DeckXlsxExportOptions = {}
): Uint8Array {
  const scope = options.scope ?? 'allPages';
  const includeSummary = options.includeSummary !== false;
  const includeCharts = options.includeCharts !== false;
  const escapeFormulas = options.escapeFormulas !== false;

  const targetWidgets = selectTargetWidgets(input.config, scope, input.activePageId);
  const sheets: TableXlsxSheetInput[] = [];

  if (includeSummary) {
    const summaryRows: TableRow[] = [
      { item: 'Dashboard', detail: input.config.title || 'Untitled Dashboard', value: '' },
      { item: 'Scope', detail: scope, value: input.activePageId ?? 'All pages' },
      { item: 'Widgets Exported', detail: 'Matching data widgets', value: targetWidgets.length },
      {
        item: 'Active Filters',
        detail:
          (input.filters ?? []).length > 0
            ? (input.filters ?? []).map((f) => `${f.field} ${f.operator} ${String(f.value ?? '')}`).join('; ')
            : 'None',
        value: (input.filters ?? []).length,
      },
    ];

    const paramEntries = Object.entries(input.parameters ?? {});
    if (paramEntries.length > 0) {
      for (const [key, val] of paramEntries) {
        summaryRows.push({
          item: 'Parameter',
          detail: key,
          value: Array.isArray(val) ? val.join(', ') : val == null ? '' : String(val),
        });
      }
    }

    for (const widget of targetWidgets) {
      if (widget.type !== 'kpi') continue;
      const rows = input.queryWidget(widget);
      const yField = typeof widget.options?.yField === 'string' ? widget.options.yField : '';
      const rawVal = rows[0] && yField ? rows[0][yField] : rows[0] ? Object.values(rows[0])[0] : null;
      summaryRows.push({
        item: 'KPI',
        detail: widget.title || widget.id,
        value: rawVal ?? '',
      });
    }

    sheets.push({
      name: 'Summary',
      rows: summaryRows,
      columns: [
        { key: 'item', label: 'Item', width: 140 },
        { key: 'detail', label: 'Detail', width: 240 },
        { key: 'value', label: 'Value', width: 140 },
      ],
      options: { freezeHeader: true },
    });
  }

  for (const widget of targetWidgets) {
    if (widget.type !== 'table' && !(includeCharts && widget.type === 'chart')) {
      continue;
    }
    const rows = input.queryWidget(widget);
    const configuredCols =
      widget.type === 'table' && Array.isArray(widget.options?.columns)
        ? (widget.options.columns as TableColumn[])
        : [];
    const columns = configuredCols.length > 0 ? configuredCols : inferColumnsFromRows(rows);
    const conditionalFormats =
      widget.type === 'table' && Array.isArray(widget.options?.conditionalFormats)
        ? (widget.options.conditionalFormats as TableConditionalFormatRule[])
        : undefined;

    sheets.push({
      name: widget.title || widget.id,
      rows: rows as TableRow[],
      columns,
      options: {
        freezeHeader: true,
        autoFilter: true,
        includeTotals: widget.type === 'table' && Boolean(widget.options?.pinnedTotals),
        conditionalFormats,
      },
    });
  }

  return toMultiSheetXlsx(sheets, { escapeFormulas });
}

export function downloadDeckXlsxBytes(bytes: Uint8Array, filename = 'pallattu-dashboard.xlsx'): Uint8Array {
  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return bytes;
}

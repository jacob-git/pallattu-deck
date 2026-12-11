import { createExportDocument } from './serialize.js';
import type {
  ExportBlock,
  ExportChartBlock,
  ExportChartSeries,
  ExportDocument,
  ExportImageBlock,
  ExportKpiItem,
  ExportPageSettings,
  ExportSlideOrSection,
  ExportTableBlock,
  ExportTableCellValue,
  ExportTableRow,
  ExportTheme,
} from './types.js';

export type TemplateMissingPlaceholderPolicy = 'empty' | 'keep' | 'throw';

export type ExportTemplateBlock = ExportBlock & {
  when?: string;
  rowsBinding?: string;
  totalsBinding?: string;
  itemsBinding?: string;
  sourceBinding?: string;
  categoriesBinding?: string;
  seriesBinding?: string;
};

export interface ExportTemplateSection extends Omit<ExportSlideOrSection, 'blocks'> {
  when?: string;
  repeatFor?: string;
  itemAs?: string;
  blocks: ExportTemplateBlock[];
}

export interface ExportDocumentTemplate extends Omit<ExportDocument, 'version' | 'sections'> {
  version?: 1;
  sections: ExportTemplateSection[];
}

export interface RenderExportTemplateOptions {
  missingPlaceholder?: TemplateMissingPlaceholderPolicy;
  formatValue?: (value: unknown, path: string) => string;
}

const FORBIDDEN_PATH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
const PLACEHOLDER_RE = /\{\{\s*([^{}]+?)\s*\}\}/g;

export function resolveTemplatePath(scope: Record<string, unknown>, path: string): unknown {
  const trimmed = path.trim();
  if (!trimmed) return undefined;

  const segments = trimmed.split('.');
  let current: unknown = scope;

  for (const segment of segments) {
    if (!segment || FORBIDDEN_PATH_SEGMENTS.has(segment)) {
      return undefined;
    }
    if (current === null || current === undefined) {
      return undefined;
    }
    if (Array.isArray(current)) {
      const idx = Number(segment);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
        return undefined;
      }
      current = current[idx];
      continue;
    }
    if (typeof current === 'object') {
      const record = current as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(record, segment)) {
        return undefined;
      }
      current = record[segment];
      continue;
    }
    return undefined;
  }

  return current;
}

function isConditionTruthy(whenExpr: string | undefined, scope: Record<string, unknown>): boolean {
  if (!whenExpr) return true;
  const trimmed = whenExpr.trim();
  if (!trimmed) return true;
  const negated = trimmed.startsWith('!');
  const path = negated ? trimmed.slice(1).trim() : trimmed;
  const value = resolveTemplatePath(scope, path);
  const baseTruthy = Array.isArray(value) ? value.length > 0 : Boolean(value);
  return negated ? !baseTruthy : baseTruthy;
}

export function interpolateTemplateString(
  input: string,
  scope: Record<string, unknown>,
  options: RenderExportTemplateOptions = {}
): string {
  const policy = options.missingPlaceholder ?? 'empty';

  return input.replace(PLACEHOLDER_RE, (fullMatch, rawPath: string) => {
    const path = rawPath.trim();
    const resolved = resolveTemplatePath(scope, path);

    if (resolved === undefined || resolved === null) {
      if (policy === 'throw') {
        throw new Error(`Missing template placeholder value for "${path}".`);
      }
      if (policy === 'keep') {
        return fullMatch;
      }
      return '';
    }

    if (options.formatValue) {
      return options.formatValue(resolved, path);
    }
    if (resolved instanceof Date) {
      return resolved.toISOString();
    }
    return String(resolved);
  });
}

function interpolateOptional(
  value: string | undefined,
  scope: Record<string, unknown>,
  options: RenderExportTemplateOptions
): string | undefined {
  return value === undefined ? undefined : interpolateTemplateString(value, scope, options);
}

function renderTableCell(
  value: ExportTableCellValue,
  scope: Record<string, unknown>,
  options: RenderExportTemplateOptions
): ExportTableCellValue {
  return typeof value === 'string' ? interpolateTemplateString(value, scope, options) : value;
}

function renderTableRow(
  row: ExportTableRow,
  scope: Record<string, unknown>,
  options: RenderExportTemplateOptions
): ExportTableRow {
  const out: ExportTableRow = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = renderTableCell(v, scope, options);
  }
  return out;
}

function renderTemplateBlock(
  block: ExportTemplateBlock,
  scope: Record<string, unknown>,
  options: RenderExportTemplateOptions
): ExportBlock | null {
  if (!isConditionTruthy(block.when, scope)) {
    return null;
  }

  switch (block.type) {
    case 'heading':
      return {
        type: 'heading',
        level: block.level,
        text: interpolateTemplateString(block.text, scope, options),
      };
    case 'text': {
      let items = block.items?.map((item) => interpolateTemplateString(item, scope, options));
      if (block.itemsBinding) {
        const bound = resolveTemplatePath(scope, block.itemsBinding);
        if (Array.isArray(bound)) {
          items = bound.map((v) => String(v ?? ''));
        }
      }
      return {
        type: 'text',
        ...(block.variant ? { variant: block.variant } : {}),
        ...(block.text !== undefined ? { text: interpolateTemplateString(block.text, scope, options) } : {}),
        ...(items ? { items } : {}),
        ...(block.tone ? { tone: block.tone } : {}),
      };
    }
    case 'kpiRow': {
      let items: ExportKpiItem[] = block.items.map((item) => ({
        label: interpolateTemplateString(item.label, scope, options),
        value: interpolateTemplateString(item.value, scope, options),
        ...(item.delta !== undefined ? { delta: interpolateTemplateString(item.delta, scope, options) } : {}),
        ...(item.tone ? { tone: item.tone } : {}),
      }));
      if (block.itemsBinding) {
        const bound = resolveTemplatePath(scope, block.itemsBinding);
        if (Array.isArray(bound)) {
          items = bound.filter(
            (v): v is ExportKpiItem => typeof v === 'object' && v !== null && 'label' in v && 'value' in v
          );
        }
      }
      return { type: 'kpiRow', items };
    }
    case 'table': {
      let rows = block.rows.map((r) => renderTableRow(r, scope, options));
      if (block.rowsBinding) {
        const boundRows = resolveTemplatePath(scope, block.rowsBinding);
        if (Array.isArray(boundRows)) {
          rows = boundRows as ExportTableRow[];
        }
      }
      let totalsRow = block.totalsRow ? renderTableRow(block.totalsRow, scope, options) : undefined;
      if (block.totalsBinding) {
        const boundTotals = resolveTemplatePath(scope, block.totalsBinding);
        if (boundTotals && typeof boundTotals === 'object' && !Array.isArray(boundTotals)) {
          totalsRow = boundTotals as ExportTableRow;
        }
      }
      const columns = block.columns.map((c) => ({
        ...c,
        label: interpolateTemplateString(c.label, scope, options),
      }));
      const caption = interpolateOptional(block.caption, scope, options);
      const result: ExportTableBlock = {
        type: 'table',
        ...(caption !== undefined ? { caption } : {}),
        columns,
        rows,
        ...(totalsRow ? { totalsRow } : {}),
      };
      return result;
    }
    case 'image': {
      const base: ExportImageBlock = {
        type: 'image',
        ...(block.dataUrl !== undefined ? { dataUrl: interpolateTemplateString(block.dataUrl, scope, options) } : {}),
        ...(block.bytes ? { bytes: block.bytes } : {}),
        ...(block.mimeType ? { mimeType: block.mimeType } : {}),
        ...(block.widthPx ? { widthPx: block.widthPx } : {}),
        ...(block.heightPx ? { heightPx: block.heightPx } : {}),
        ...(block.fit ? { fit: block.fit } : {}),
        alt: interpolateTemplateString(block.alt, scope, options),
        ...(block.caption !== undefined ? { caption: interpolateTemplateString(block.caption, scope, options) } : {}),
      };
      if (block.sourceBinding) {
        const bound = resolveTemplatePath(scope, block.sourceBinding);
        if (typeof bound === 'string') {
          base.dataUrl = bound;
        } else if (bound && typeof bound === 'object' && !Array.isArray(bound)) {
          const media = bound as Partial<ExportImageBlock>;
          if (media.dataUrl !== undefined) base.dataUrl = media.dataUrl;
          if (media.bytes instanceof Uint8Array) base.bytes = media.bytes;
          if (media.mimeType) base.mimeType = media.mimeType;
          if (typeof media.widthPx === 'number') base.widthPx = media.widthPx;
          if (typeof media.heightPx === 'number') base.heightPx = media.heightPx;
          if (typeof media.alt === 'string') base.alt = media.alt;
          if (typeof media.caption === 'string') base.caption = media.caption;
        }
      }
      return base;
    }
    case 'svg':
      return {
        type: 'svg',
        markup: interpolateTemplateString(block.markup, scope, options),
        ...(block.pngFallbackDataUrl ? { pngFallbackDataUrl: block.pngFallbackDataUrl } : {}),
        ...(block.widthPx ? { widthPx: block.widthPx } : {}),
        ...(block.heightPx ? { heightPx: block.heightPx } : {}),
        alt: interpolateTemplateString(block.alt, scope, options),
        ...(block.caption !== undefined ? { caption: interpolateTemplateString(block.caption, scope, options) } : {}),
      };
    case 'chart': {
      let categories = block.categories?.map((c) => interpolateTemplateString(c, scope, options));
      if (block.categoriesBinding) {
        const boundCats = resolveTemplatePath(scope, block.categoriesBinding);
        if (Array.isArray(boundCats)) {
          categories = boundCats.map((v) => String(v ?? ''));
        }
      }
      let series: ExportChartSeries[] = block.series.map((s) => ({
        ...s,
        name: interpolateTemplateString(s.name, scope, options),
        values: [...s.values],
        ...(s.xValues ? { xValues: [...s.xValues] } : {}),
      }));
      if (block.seriesBinding) {
        const boundSeries = resolveTemplatePath(scope, block.seriesBinding);
        if (Array.isArray(boundSeries)) {
          series = boundSeries
            .filter(
              (item): item is ExportChartSeries =>
                typeof item === 'object' &&
                item !== null &&
                'name' in item &&
                'values' in item &&
                Array.isArray((item as ExportChartSeries).values)
            )
            .map((item) => ({
              ...item,
              values: [...item.values],
              ...(item.xValues ? { xValues: [...item.xValues] } : {}),
            }));
        }
      }
      const chartOut: ExportChartBlock = {
        ...block,
        type: 'chart',
        alt: interpolateTemplateString(block.alt, scope, options),
        ...(block.title !== undefined ? { title: interpolateTemplateString(block.title, scope, options) } : {}),
        ...(block.caption !== undefined ? { caption: interpolateTemplateString(block.caption, scope, options) } : {}),
        ...(block.xAxisTitle !== undefined
          ? { xAxisTitle: interpolateTemplateString(block.xAxisTitle, scope, options) }
          : {}),
        ...(block.yAxisTitle !== undefined
          ? { yAxisTitle: interpolateTemplateString(block.yAxisTitle, scope, options) }
          : {}),
        ...(categories ? { categories } : {}),
        series,
      };
      return chartOut;
    }
    case 'speakerNotes':
      return {
        type: 'speakerNotes',
        text: interpolateTemplateString(block.text, scope, options),
      };
    case 'pageBreak':
      return { type: 'pageBreak' };
    case 'slideBreak':
      return { type: 'slideBreak' };
  }
}

function renderTemplateSection(
  sec: ExportTemplateSection,
  scope: Record<string, unknown>,
  options: RenderExportTemplateOptions
): ExportSlideOrSection | null {
  if (!isConditionTruthy(sec.when, scope)) {
    return null;
  }
  const blocks: ExportBlock[] = [];
  for (const blk of sec.blocks) {
    const rendered = renderTemplateBlock(blk, scope, options);
    if (rendered) blocks.push(rendered);
  }
  return {
    ...(sec.id !== undefined ? { id: interpolateTemplateString(sec.id, scope, options) } : {}),
    ...(sec.title !== undefined ? { title: interpolateTemplateString(sec.title, scope, options) } : {}),
    ...(sec.subtitle !== undefined ? { subtitle: interpolateTemplateString(sec.subtitle, scope, options) } : {}),
    ...(sec.pageBreakBefore !== undefined ? { pageBreakBefore: sec.pageBreakBefore } : {}),
    ...(sec.speakerNotes !== undefined
      ? { speakerNotes: interpolateTemplateString(sec.speakerNotes, scope, options) }
      : {}),
    blocks,
  };
}

export function renderExportTemplate(
  template: ExportDocumentTemplate,
  data: Record<string, unknown> = {},
  options: RenderExportTemplateOptions = {}
): ExportDocument {
  const sections: ExportSlideOrSection[] = [];

  for (const sec of template.sections) {
    if (sec.repeatFor) {
      const arr = resolveTemplatePath(data, sec.repeatFor);
      if (!Array.isArray(arr)) continue;
      const itemKey = sec.itemAs?.trim() || 'item';
      arr.forEach((item, index) => {
        const itemScope: Record<string, unknown> = {
          ...data,
          [itemKey]: item,
          $index: index,
          $number: index + 1,
        };
        const rendered = renderTemplateSection(sec, itemScope, options);
        if (rendered) sections.push(rendered);
      });
    } else {
      const rendered = renderTemplateSection(sec, data, options);
      if (rendered) sections.push(rendered);
    }
  }

  const page: ExportPageSettings | undefined = template.page
    ? {
        ...template.page,
        ...(template.page.headerText !== undefined
          ? { headerText: interpolateTemplateString(template.page.headerText, data, options) }
          : {}),
        ...(template.page.footerText !== undefined
          ? { footerText: interpolateTemplateString(template.page.footerText, data, options) }
          : {}),
      }
    : undefined;

  const theme: ExportTheme | undefined = template.theme
    ? {
        ...template.theme,
        ...(template.theme.fontFamily !== undefined
          ? { fontFamily: interpolateTemplateString(template.theme.fontFamily, data, options) }
          : {}),
      }
    : undefined;

  return createExportDocument({
    ...(template.id !== undefined ? { id: interpolateTemplateString(template.id, data, options) } : {}),
    title: interpolateTemplateString(template.title, data, options),
    ...(template.subtitle !== undefined
      ? { subtitle: interpolateTemplateString(template.subtitle, data, options) }
      : {}),
    ...(template.author !== undefined ? { author: interpolateTemplateString(template.author, data, options) } : {}),
    ...(template.createdAt !== undefined
      ? { createdAt: interpolateTemplateString(template.createdAt, data, options) }
      : {}),
    ...(template.locale !== undefined ? { locale: interpolateTemplateString(template.locale, data, options) } : {}),
    ...(theme ? { theme } : {}),
    ...(page ? { page } : {}),
    sections,
    ...(template.speakerNotes !== undefined
      ? { speakerNotes: interpolateTemplateString(template.speakerNotes, data, options) }
      : {}),
  });
}

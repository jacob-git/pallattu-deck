import { createExportDocument } from './serialize.js';
import type {
  ExportBlock,
  ExportChartBlock,
  ExportDocument,
  ExportKpiItem,
  ExportOrientation,
  ExportPdfSize,
  ExportSlideAspect,
  ExportSlideOrSection,
  ExportTableColumn,
  ExportTableRow,
  ExportTheme,
} from './types.js';

export interface DeckFilterProvenance {
  field: string;
  label?: string;
  operator?: string;
  value: string | string[];
}

export interface DeckPageSnapshot {
  id: string;
  title: string;
  subtitle?: string;
}

export interface DeckWidgetSnapshot {
  id: string;
  title: string;
  type: 'kpi' | 'chart' | 'table' | 'text' | string;
  pageId?: string;
  position?: { x: number; y: number; w: number; h: number };
  kpi?: {
    label?: string;
    value: string;
    delta?: string;
    tone?: 'neutral' | 'positive' | 'negative';
  };
  chart?: {
    nativeChart?: Omit<ExportChartBlock, 'type' | 'alt'> & { alt?: string };
    pngDataUrl?: string;
    svgMarkup?: string;
    widthPx?: number;
    heightPx?: number;
    alt?: string;
    caption?: string;
  };
  table?: {
    columns: ExportTableColumn[];
    rows: ExportTableRow[];
    totalsRow?: ExportTableRow;
    caption?: string;
  };
  text?: {
    variant?: 'paragraph' | 'bullets' | 'callout';
    text?: string;
    items?: string[];
    tone?: 'neutral' | 'info' | 'warning' | 'positive' | 'negative';
  };
}

export interface DeckExportSnapshot {
  id?: string;
  title: string;
  subtitle?: string;
  author?: string;
  createdAt?: string;
  locale?: string;
  theme?: ExportTheme;
  activePageId?: string;
  pages?: DeckPageSnapshot[];
  activeFilters?: DeckFilterProvenance[];
  widgets: DeckWidgetSnapshot[];
}

export interface DeckExportAdapterOptions {
  scope?: 'allPages' | 'activePage';
  includeFilters?: boolean;
  pdfSize?: ExportPdfSize;
  orientation?: ExportOrientation;
  slideAspect?: ExportSlideAspect;
  showPageNumbers?: boolean;
  headerText?: string;
  footerText?: string;
  theme?: ExportTheme;
}

function formatFilterSummary(filters: DeckFilterProvenance[]): string {
  const parts = filters.map((f) => {
    const label = f.label ?? f.field;
    const op = f.operator ? ` ${f.operator}` : '';
    const val = Array.isArray(f.value) ? f.value.join(', ') : f.value;
    return `${label}${op}: ${val}`;
  });
  return `Active filters: ${parts.join(' | ')}`;
}

function sortWidgetsByReadingOrder(widgets: DeckWidgetSnapshot[]): DeckWidgetSnapshot[] {
  return widgets
    .map((widget, index) => ({ widget, index }))
    .sort((a, b) => {
      const ay = a.widget.position?.y ?? Number.MAX_SAFE_INTEGER;
      const by = b.widget.position?.y ?? Number.MAX_SAFE_INTEGER;
      if (ay !== by) return ay - by;
      const ax = a.widget.position?.x ?? Number.MAX_SAFE_INTEGER;
      const bx = b.widget.position?.x ?? Number.MAX_SAFE_INTEGER;
      if (ax !== bx) return ax - bx;
      return a.index - b.index;
    })
    .map((entry) => entry.widget);
}

function mapWidgetsToBlocks(widgets: DeckWidgetSnapshot[]): ExportBlock[] {
  const ordered = sortWidgetsByReadingOrder(widgets);
  const blocks: ExportBlock[] = [];
  let kpiBuffer: ExportKpiItem[] = [];

  const flushKpis = (): void => {
    while (kpiBuffer.length > 0) {
      blocks.push({ type: 'kpiRow', items: kpiBuffer.slice(0, 4) });
      kpiBuffer = kpiBuffer.slice(4);
    }
  };

  for (const widget of ordered) {
    if (widget.type === 'kpi' && widget.kpi) {
      kpiBuffer.push({
        label: widget.kpi.label ?? widget.title,
        value: widget.kpi.value,
        ...(widget.kpi.delta ? { delta: widget.kpi.delta } : {}),
        ...(widget.kpi.tone ? { tone: widget.kpi.tone } : {}),
      });
      continue;
    }

    flushKpis();

    if (widget.type === 'chart' && widget.chart) {
      const alt = widget.chart.alt ?? widget.title;
      if (widget.chart.nativeChart) {
        const nativeSpec = widget.chart.nativeChart;
        blocks.push({
          ...nativeSpec,
          type: 'chart',
          alt: nativeSpec.alt ?? alt,
          caption: nativeSpec.caption ?? widget.chart.caption ?? widget.title,
        });
      } else if (widget.chart.svgMarkup) {
        blocks.push({
          type: 'svg',
          markup: widget.chart.svgMarkup,
          ...(widget.chart.pngDataUrl ? { pngFallbackDataUrl: widget.chart.pngDataUrl } : {}),
          ...(widget.chart.widthPx ? { widthPx: widget.chart.widthPx } : {}),
          ...(widget.chart.heightPx ? { heightPx: widget.chart.heightPx } : {}),
          alt,
          caption: widget.chart.caption ?? widget.title,
        });
      } else if (widget.chart.pngDataUrl) {
        blocks.push({
          type: 'image',
          dataUrl: widget.chart.pngDataUrl,
          mimeType: 'image/png',
          ...(widget.chart.widthPx ? { widthPx: widget.chart.widthPx } : {}),
          ...(widget.chart.heightPx ? { heightPx: widget.chart.heightPx } : {}),
          alt,
          caption: widget.chart.caption ?? widget.title,
        });
      }
      continue;
    }

    if (widget.type === 'table' && widget.table) {
      blocks.push({
        type: 'table',
        caption: widget.table.caption ?? widget.title,
        columns: widget.table.columns,
        rows: widget.table.rows,
        ...(widget.table.totalsRow ? { totalsRow: widget.table.totalsRow } : {}),
      });
      continue;
    }

    if (widget.type === 'text' && widget.text) {
      blocks.push({ type: 'heading', level: 3, text: widget.title });
      blocks.push({
        type: 'text',
        variant: widget.text.variant ?? 'paragraph',
        ...(widget.text.text ? { text: widget.text.text } : {}),
        ...(widget.text.items ? { items: widget.text.items } : {}),
        ...(widget.text.tone ? { tone: widget.text.tone } : {}),
      });
    }
  }

  flushKpis();
  return blocks;
}

export function buildExportDocumentFromDeckSnapshot(
  snapshot: DeckExportSnapshot,
  options: DeckExportAdapterOptions = {}
): ExportDocument {
  const scope = options.scope ?? 'allPages';
  const includeFilters = options.includeFilters !== false;
  const pages = snapshot.pages && snapshot.pages.length > 0 ? snapshot.pages : null;
  const selectedPages =
    pages && scope === 'activePage' && snapshot.activePageId
      ? pages.filter((p) => p.id === snapshot.activePageId)
      : pages;

  const filterBlock: ExportBlock | null =
    includeFilters && snapshot.activeFilters && snapshot.activeFilters.length > 0
      ? { type: 'text', variant: 'callout', tone: 'info', text: formatFilterSummary(snapshot.activeFilters) }
      : null;

  const sections: ExportSlideOrSection[] = [];

  if (selectedPages && selectedPages.length > 0) {
    selectedPages.forEach((page, idx) => {
      const pageWidgets = snapshot.widgets.filter(
        (w) => w.pageId === page.id || (!w.pageId && idx === 0)
      );
      const blocks = mapWidgetsToBlocks(pageWidgets);
      if (idx === 0 && filterBlock) {
        blocks.unshift(filterBlock);
      }
      sections.push({
        id: page.id,
        title: page.title,
        ...(page.subtitle ? { subtitle: page.subtitle } : {}),
        ...(idx > 0 ? { pageBreakBefore: true } : {}),
        blocks,
      });
    });
  } else {
    const blocks = mapWidgetsToBlocks(snapshot.widgets);
    if (filterBlock) {
      blocks.unshift(filterBlock);
    }
    sections.push({
      title: snapshot.title,
      blocks,
    });
  }

  return createExportDocument({
    ...(snapshot.id ? { id: snapshot.id } : {}),
    title: snapshot.title,
    ...(snapshot.subtitle ? { subtitle: snapshot.subtitle } : {}),
    ...(snapshot.author ? { author: snapshot.author } : {}),
    ...(snapshot.createdAt ? { createdAt: snapshot.createdAt } : {}),
    ...(snapshot.locale ? { locale: snapshot.locale } : {}),
    ...(options.theme ?? snapshot.theme ? { theme: options.theme ?? snapshot.theme } : {}),
    page: {
      pdfSize: options.pdfSize ?? 'letter',
      orientation: options.orientation ?? 'portrait',
      slideAspect: options.slideAspect ?? '16:9',
      repeatTableHeaders: true,
      showPageNumbers: options.showPageNumbers ?? true,
      ...(options.headerText ? { headerText: options.headerText } : {}),
      ...(options.footerText ? { footerText: options.footerText } : {}),
    },
    sections,
  });
}

import { cloneConfig } from './config.js';
import type {
  DeckNarrowLayoutItem,
  DeckPaginationConfig,
  DeckSectionConfig,
  WidgetConfig,
} from './types.js';

export interface SectionWidgetGroup {
  section: DeckSectionConfig | null;
  widgets: WidgetConfig[];
}

export interface ResolvedNarrowLayoutItem {
  widget: WidgetConfig;
  order: number;
  h: number;
  hiddenOnNarrow: boolean;
}

export interface PaginatedSheet {
  pageNumber: number;
  pageCount: number;
  headerText: string;
  footerText: string;
  sections: SectionWidgetGroup[];
  totalRows: number;
}

function sortWidgetsReadingOrder(widgets: WidgetConfig[]): WidgetConfig[] {
  return [...widgets].sort((a, b) => {
    if (a.position.y !== b.position.y) return a.position.y - b.position.y;
    if (a.position.x !== b.position.x) return a.position.x - b.position.x;
    return a.id.localeCompare(b.id);
  });
}

export function groupWidgetsBySection(
  widgets: WidgetConfig[],
  sections: DeckSectionConfig[] | undefined,
  activePageId: string | null,
  defaultPageId: string | null
): SectionWidgetGroup[] {
  if (!sections || sections.length === 0) {
    return [{ section: null, widgets: [...widgets] }];
  }

  const pageSections = activePageId
    ? sections.filter((s) => (s.pageId ?? defaultPageId) === activePageId)
    : sections;

  if (pageSections.length === 0) {
    return [{ section: null, widgets: [...widgets] }];
  }

  const orderedSections = [...pageSections]
    .map((s, idx) => ({ section: s, idx }))
    .sort((a, b) => {
      const ao = a.section.order ?? Number.POSITIVE_INFINITY;
      const bo = b.section.order ?? Number.POSITIVE_INFINITY;
      if (ao !== bo) return ao - bo;
      return a.idx - b.idx;
    })
    .map((entry) => entry.section);

  const buckets = new Map<string, WidgetConfig[]>();
  for (const s of orderedSections) {
    buckets.set(s.id, []);
  }
  const ungrouped: WidgetConfig[] = [];

  for (const w of widgets) {
    if (w.sectionId && buckets.has(w.sectionId)) {
      buckets.get(w.sectionId)!.push(w);
    } else {
      ungrouped.push(w);
    }
  }

  const result: SectionWidgetGroup[] = [];
  for (const section of orderedSections) {
    result.push({
      section,
      widgets: buckets.get(section.id) ?? [],
    });
  }
  if (ungrouped.length > 0) {
    result.push({ section: null, widgets: ungrouped });
  }
  return result;
}

export function resolveNarrowLayout(
  widgets: WidgetConfig[],
  narrowLayout: DeckNarrowLayoutItem[] | undefined
): ResolvedNarrowLayoutItem[] {
  const overrideMap = new Map<string, DeckNarrowLayoutItem>();
  if (narrowLayout) {
    for (const item of narrowLayout) {
      overrideMap.set(item.widgetId, item);
    }
  }

  const readingOrder = sortWidgetsReadingOrder(widgets);
  const readingRank = new Map<string, number>();
  readingOrder.forEach((w, idx) => readingRank.set(w.id, idx));

  const entries = widgets.map((widget) => {
    const override = overrideMap.get(widget.id);
    return {
      widget,
      hasOverride: Boolean(override),
      order: override ? override.order : (readingRank.get(widget.id) ?? 0),
      h:
        override && typeof override.h === 'number' && Number.isFinite(override.h) && override.h > 0
          ? override.h
          : widget.position.h,
      hiddenOnNarrow: Boolean(override?.hidden),
    };
  });

  entries.sort((a, b) => {
    if (a.hasOverride !== b.hasOverride) return a.hasOverride ? -1 : 1;
    if (a.order !== b.order) return a.order - b.order;
    return (readingRank.get(a.widget.id) ?? 0) - (readingRank.get(b.widget.id) ?? 0);
  });

  return entries.map((entry, idx) => ({
    widget: entry.widget,
    order: idx,
    h: entry.h,
    hiddenOnNarrow: entry.hiddenOnNarrow,
  }));
}

export function moveWidgetInNarrowLayout(
  widgets: WidgetConfig[],
  narrowLayout: DeckNarrowLayoutItem[] | undefined,
  widgetId: string,
  delta: -1 | 1
): DeckNarrowLayoutItem[] {
  const resolved = resolveNarrowLayout(widgets, narrowLayout);
  const idx = resolved.findIndex((item) => item.widget.id === widgetId);
  if (idx === -1) {
    return resolved.map((item, i) => ({
      widgetId: item.widget.id,
      order: i,
      ...(item.h !== item.widget.position.h ? { h: item.h } : {}),
      ...(item.hiddenOnNarrow ? { hidden: true } : {}),
    }));
  }

  const targetIdx = Math.max(0, Math.min(resolved.length - 1, idx + delta));
  if (targetIdx !== idx) {
    const [moved] = resolved.splice(idx, 1);
    if (moved) {
      resolved.splice(targetIdx, 0, moved);
    }
  }

  return resolved.map((item, i) => ({
    widgetId: item.widget.id,
    order: i,
    ...(item.h !== item.widget.position.h ? { h: item.h } : {}),
    ...(item.hiddenOnNarrow ? { hidden: true } : {}),
  }));
}

export function interpolatePaginationText(
  template: string,
  meta: { page: number; pageCount: number; title: string; date: string }
): string {
  return template
    .replace(/\{\{page\}\}/g, String(meta.page))
    .replace(/\{\{pageCount\}\}/g, String(meta.pageCount))
    .replace(/\{\{title\}\}/g, meta.title)
    .replace(/\{\{date\}\}/g, meta.date);
}

export function computePaginatedPages(input: {
  title: string;
  sections: SectionWidgetGroup[];
  pagination?: DeckPaginationConfig;
  dateLabel?: string;
}): PaginatedSheet[] {
  const pagination = input.pagination;
  const maxRowsPerPage = Math.max(
    1,
    pagination?.maxRowsPerPage ?? (pagination?.orientation === 'landscape' ? 7 : 10)
  );
  const dateLabel = input.dateLabel ?? new Date().toISOString().slice(0, 10);

  interface DraftSheet {
    sections: SectionWidgetGroup[];
    totalRows: number;
  }

  const drafts: DraftSheet[] = [];
  let current: DraftSheet = { sections: [], totalRows: 0 };

  const pushSheet = () => {
    if (current.sections.length > 0) {
      drafts.push(current);
      current = { sections: [], totalRows: 0 };
    }
  };

  const appendWidgetToCurrent = (section: DeckSectionConfig | null, widget: WidgetConfig) => {
    const existingGroup = current.sections.find(
      (g) => (g.section?.id ?? null) === (section?.id ?? null)
    );
    if (existingGroup) {
      existingGroup.widgets.push(widget);
    } else {
      current.sections.push({
        section: section ? cloneConfig(section) : null,
        widgets: [widget],
      });
    }
    current.totalRows += Math.max(1, widget.position.h);
  };

  for (const group of input.sections) {
    if (group.section?.collapsed) continue;
    const sorted = sortWidgetsReadingOrder(group.widgets);
    if (sorted.length === 0) continue;

    if (group.section?.pageBreakBefore && current.sections.length > 0) {
      pushSheet();
    }

    for (const widget of sorted) {
      const h = Math.max(1, widget.position.h);
      if (widget.pageBreakBefore && current.sections.length > 0) {
        pushSheet();
      } else if (current.totalRows > 0 && current.totalRows + h > maxRowsPerPage) {
        pushSheet();
      }
      appendWidgetToCurrent(group.section, widget);
    }
  }

  if (current.sections.length > 0) {
    drafts.push(current);
  }

  if (drafts.length === 0) {
    drafts.push({ sections: [], totalRows: 0 });
  }

  const pageCount = drafts.length;
  const showNumbers = pagination?.showPageNumbers !== false;
  const defaultHeader = showNumbers ? '{{title}} | Page {{page}} of {{pageCount}}' : '{{title}}';
  const defaultFooter = showNumbers ? 'Page {{page}} of {{pageCount}}' : '';
  const headerTpl = pagination?.repeatHeader ?? defaultHeader;
  const footerTpl = pagination?.repeatFooter ?? defaultFooter;

  return drafts.map((draft, idx) => {
    const pageNumber = idx + 1;
    const meta = {
      page: pageNumber,
      pageCount,
      title: input.title,
      date: dateLabel,
    };
    return {
      pageNumber,
      pageCount,
      headerText: headerTpl ? interpolatePaginationText(headerTpl, meta) : '',
      footerText: footerTpl ? interpolatePaginationText(footerTpl, meta) : '',
      sections: draft.sections,
      totalRows: draft.totalRows,
    };
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPaginatedPrintHtml(
  sheets: PaginatedSheet[],
  pagination?: DeckPaginationConfig
): string {
  const size = pagination?.pageSize ?? 'letter';
  const orientation = pagination?.orientation ?? 'portrait';

  const pagesHtml = sheets
    .map((sheet) => {
      const sectionsHtml = sheet.sections
        .map((group) => {
          const secTitle = group.section
            ? `<h2 class="pd-print-section-title">${escapeHtml(group.section.title)}</h2>`
            : '';
          const widgetsHtml = group.widgets
            .map(
              (w) =>
                `<div class="pd-print-widget-stub" data-widget-id="${escapeHtml(w.id)}"><strong>${escapeHtml(w.title)}</strong></div>`
            )
            .join('');
          return `<section class="pd-print-section">${secTitle}${widgetsHtml}</section>`;
        })
        .join('');

      return `<article class="pd-print-sheet" data-pd-print-page="${sheet.pageNumber}">
  <header class="pd-print-header">${escapeHtml(sheet.headerText)}</header>
  <main class="pd-print-sheet-body">${sectionsHtml}</main>
  <footer class="pd-print-footer">${escapeHtml(sheet.footerText)}</footer>
</article>`;
    })
    .join('\n');

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { size: ${size} ${orientation}; margin: 16mm; }
  .pd-print-sheet { break-after: page; page-break-after: always; font-family: sans-serif; }
  .pd-print-sheet:last-child { break-after: auto; page-break-after: auto; }
  .pd-print-header { font-size: 12px; color: #475569; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; margin-bottom: 12px; }
  .pd-print-footer { font-size: 11px; color: #64748b; border-top: 1px solid #cbd5e1; padding-top: 6px; margin-top: 12px; }
</style>
</head>
<body>
${pagesHtml}
</body>
</html>`;
}

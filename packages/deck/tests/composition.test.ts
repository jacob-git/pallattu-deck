import { describe, expect, it } from 'vitest';
import {
  buildPaginatedPrintHtml,
  computePaginatedPages,
  groupWidgetsBySection,
  interpolatePaginationText,
  moveWidgetInNarrowLayout,
  resolveNarrowLayout,
} from '../src/core/composition.js';
import { createDefaultConfig } from '../src/core/config.js';
import { DeckStore } from '../src/core/store.js';
import type { DeckSectionConfig, WidgetConfig } from '../src/core/types.js';

const WIDGETS: WidgetConfig[] = [
  {
    id: 'w-kpi',
    type: 'kpi',
    title: 'Total Revenue',
    sectionId: 'sec-1',
    position: { x: 0, y: 0, w: 4, h: 2 },
  },
  {
    id: 'w-note',
    type: 'text',
    title: 'Executive Note',
    sectionId: 'sec-1',
    position: { x: 4, y: 0, w: 8, h: 2 },
  },
  {
    id: 'w-chart',
    type: 'chart',
    title: 'Quarterly Trend',
    sectionId: 'sec-2',
    position: { x: 0, y: 2, w: 12, h: 5 },
  },
  {
    id: 'w-table',
    type: 'table',
    title: 'Audit Table',
    sectionId: 'sec-3',
    position: { x: 0, y: 7, w: 12, h: 4 },
  },
];

const SECTIONS: DeckSectionConfig[] = [
  { id: 'sec-2', title: 'Performance', order: 1, collapsible: true },
  { id: 'sec-1', title: 'Summary', order: 0, collapsible: true },
  { id: 'sec-3', title: 'Appendix', order: 2, pageBreakBefore: true },
];

describe('Page composition, narrow layouts, and pagination', () => {
  it('groups widgets by ordered sections and isolates ungrouped widgets', () => {
    const extra: WidgetConfig = {
      id: 'w-extra',
      type: 'text',
      title: 'Ungrouped',
      position: { x: 0, y: 12, w: 12, h: 2 },
    };
    const grouped = groupWidgetsBySection([...WIDGETS, extra], SECTIONS, null, null);
    expect(grouped.map((g) => g.section?.id ?? null)).toEqual(['sec-1', 'sec-2', 'sec-3', null]);
    expect(grouped[0]!.widgets.map((w) => w.id)).toEqual(['w-kpi', 'w-note']);
    expect(grouped[3]!.widgets.map((w) => w.id)).toEqual(['w-extra']);
  });

  it('resolves custom narrow layout order, height, hidden flags, and moves items without mutating desktop positions', () => {
    const narrow = [
      { widgetId: 'w-chart', order: 0, h: 6 },
      { widgetId: 'w-kpi', order: 1 },
      { widgetId: 'w-note', order: 2, hidden: true },
    ];
    const resolved = resolveNarrowLayout(WIDGETS, narrow);
    expect(resolved.map((r) => r.widget.id)).toEqual(['w-chart', 'w-kpi', 'w-note', 'w-table']);
    expect(resolved[0]!.h).toBe(6);
    expect(resolved[2]!.hiddenOnNarrow).toBe(true);

    const moved = moveWidgetInNarrowLayout(WIDGETS, narrow, 'w-kpi', -1);
    expect(moved.map((m) => m.widgetId)).toEqual(['w-kpi', 'w-chart', 'w-note', 'w-table']);
    expect(moved[1]!.h).toBe(6);
    expect(moved[2]!.hidden).toBe(true);
    // Desktop positions stay untouched
    expect(WIDGETS[0]!.position).toEqual({ x: 0, y: 0, w: 4, h: 2 });
    expect(WIDGETS[2]!.position).toEqual({ x: 0, y: 2, w: 12, h: 5 });
  });

  it('computes paginated sheets with section breaks, widget breaks, maxRowsPerPage, and repeated headers', () => {
    expect(
      interpolatePaginationText('{{title}} | Page {{page}} of {{pageCount}} ({{date}})', {
        title: 'Board Packet',
        page: 1,
        pageCount: 3,
        date: '2026-12-08',
      })
    ).toBe('Board Packet | Page 1 of 3 (2026-12-08)');

    const groups = groupWidgetsBySection(WIDGETS, SECTIONS, null, null);
    const sheets = computePaginatedPages({
      title: 'Board Packet',
      sections: groups,
      pagination: {
        pageSize: 'letter',
        orientation: 'portrait',
        repeatHeader: '{{title}} | Page {{page}} of {{pageCount}}',
        repeatFooter: 'Confidential | {{date}}',
        maxRowsPerPage: 8,
        showPageNumbers: true,
      },
      dateLabel: '2026-12-08',
    });

    // sec-1 (2+2=4 rows? wait: kpi h=2, note h=2 -> 4) + sec-2 (chart h=5 -> 4+5=9 > 8 so auto-break!),
    // then sec-3 has pageBreakBefore -> 3 sheets total!
    expect(sheets).toHaveLength(3);
    expect(sheets[0]!.headerText).toBe('Board Packet | Page 1 of 3');
    expect(sheets[0]!.footerText).toBe('Confidential | 2026-12-08');
    expect(sheets[0]!.sections[0]!.widgets.map((w) => w.id)).toEqual(['w-kpi', 'w-note']);
    expect(sheets[1]!.sections[0]!.widgets.map((w) => w.id)).toEqual(['w-chart']);
    expect(sheets[2]!.sections[0]!.widgets.map((w) => w.id)).toEqual(['w-table']);

    // Explicit widget pageBreakBefore also forces a break
    const withWidgetBreak = WIDGETS.map((w) =>
      w.id === 'w-note' ? { ...w, pageBreakBefore: true } : w
    );
    const breakSheets = computePaginatedPages({
      title: 'Split',
      sections: [{ section: null, widgets: withWidgetBreak }],
      pagination: { maxRowsPerPage: 20 },
    });
    expect(breakSheets[0]!.widgets ?? breakSheets[0]!.sections[0]!.widgets.map((w) => w.id)).toEqual([
      'w-kpi',
    ]);

    const html = buildPaginatedPrintHtml(sheets, { pageSize: 'a4', orientation: 'landscape' });
    expect(html).toContain('@page { size: a4 landscape;');
    expect(html).toContain('Board Packet | Page 1 of 3');
    expect(html).toContain('Board Packet | Page 3 of 3');
    expect(html).toContain('data-pd-print-page="3"');
  });

  it('separates interactive section collapse from edit-mode undo history in DeckStore', () => {
    const cfg = createDefaultConfig({
      id: 'store-comp',
      title: 'Store Test',
      sections: [{ id: 'sec-1', title: 'Summary', collapsible: true }],
      widgets: [WIDGETS[0]!],
    });
    const store = new DeckStore(cfg, 'edit');
    expect(store.canUndo).toBe(false);

    expect(store.toggleSectionCollapsed('sec-1')).toBe(true);
    expect(store.getConfig().sections?.[0]?.collapsed).toBe(true);
    expect(store.canUndo).toBe(false);

    store.setNarrowLayout([{ widgetId: 'w-kpi', order: 0, hidden: true }]);
    expect(store.canUndo).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.getConfig().narrowLayout).toBeUndefined();
  });
});

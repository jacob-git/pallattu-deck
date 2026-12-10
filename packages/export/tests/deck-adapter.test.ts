import { describe, expect, it } from 'vitest';
import { buildExportDocumentFromDeckSnapshot, type DeckExportSnapshot } from '@pallattu/export';

const SAMPLE_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('buildExportDocumentFromDeckSnapshot', () => {
  it('sorts widgets by grid reading order, groups KPIs into rows of 4, and emits filter provenance', () => {
    const snapshot: DeckExportSnapshot = {
      id: 'ops-deck',
      title: 'Operations Dashboard',
      subtitle: 'Weekly Review',
      activePageId: 'p1',
      activeFilters: [
        { field: 'region', label: 'Region', value: ['NA', 'EMEA'] },
        { field: 'status', value: 'Active' },
      ],
      pages: [
        { id: 'p1', title: 'Page One', subtitle: 'Summary' },
        { id: 'p2', title: 'Page Two' },
      ],
      widgets: [
        {
          id: 'w-table',
          title: 'Accounts',
          type: 'table',
          pageId: 'p1',
          position: { x: 0, y: 4, w: 12, h: 4 },
          table: {
            columns: [{ key: 'name', label: 'Name' }],
            rows: [{ name: 'Northwind' }],
          },
        },
        {
          id: 'w-kpi-5',
          title: 'Margin',
          type: 'kpi',
          pageId: 'p1',
          position: { x: 8, y: 1, w: 4, h: 2 },
          kpi: { value: '71%' },
        },
        {
          id: 'w-kpi-1',
          title: 'Revenue',
          type: 'kpi',
          pageId: 'p1',
          position: { x: 0, y: 0, w: 3, h: 2 },
          kpi: { value: '$4.2M', delta: '+14%', tone: 'positive' },
        },
        {
          id: 'w-kpi-2',
          title: 'Orders',
          type: 'kpi',
          pageId: 'p1',
          position: { x: 3, y: 0, w: 3, h: 2 },
          kpi: { value: '1,240' },
        },
        {
          id: 'w-kpi-3',
          title: 'AOV',
          type: 'kpi',
          pageId: 'p1',
          position: { x: 6, y: 0, w: 3, h: 2 },
          kpi: { value: '$3,387' },
        },
        {
          id: 'w-kpi-4',
          title: 'Retention',
          type: 'kpi',
          pageId: 'p1',
          position: { x: 9, y: 0, w: 3, h: 2 },
          kpi: { value: '114%' },
        },
        {
          id: 'w-chart-svg',
          title: 'Trend',
          type: 'chart',
          pageId: 'p1',
          position: { x: 0, y: 2, w: 6, h: 2 },
          chart: { svgMarkup: '<svg viewBox="0 0 100 40"><rect/></svg>', pngDataUrl: SAMPLE_PNG, alt: 'Trend chart' },
        },
        {
          id: 'w-chart-png',
          title: 'Mix',
          type: 'chart',
          pageId: 'p1',
          position: { x: 6, y: 2, w: 6, h: 2 },
          chart: { pngDataUrl: SAMPLE_PNG, alt: 'Mix chart' },
        },
        {
          id: 'w-p2-note',
          title: 'Appendix Note',
          type: 'text',
          pageId: 'p2',
          position: { x: 0, y: 0, w: 12, h: 2 },
          text: { variant: 'paragraph', text: 'Second page methodology note.' },
        },
      ],
    };

    const allPages = buildExportDocumentFromDeckSnapshot(snapshot, { scope: 'allPages' });
    expect(allPages.sections).toHaveLength(2);
    expect(allPages.sections[1]?.pageBreakBefore).toBe(true);
    expect(allPages.sections[1]?.blocks.map((b) => b.type)).toEqual(['heading', 'text']);

    const p1Blocks = allPages.sections[0]!.blocks;
    expect(p1Blocks.map((b) => b.type)).toEqual([
      'text', // active filters callout
      'kpiRow', // first 4 KPIs
      'kpiRow', // 5th KPI
      'svg', // y=2, x=0
      'image', // y=2, x=6
      'table', // y=4, x=0
    ]);
    if (p1Blocks[0]?.type === 'text') {
      expect(p1Blocks[0].variant).toBe('callout');
      expect(p1Blocks[0].text).toContain('Region: NA, EMEA');
      expect(p1Blocks[0].text).toContain('status: Active');
    }
    if (p1Blocks[1]?.type === 'kpiRow') {
      expect(p1Blocks[1].items).toHaveLength(4);
      expect(p1Blocks[1].items[0]?.label).toBe('Revenue');
    }
    if (p1Blocks[3]?.type === 'svg') {
      expect(p1Blocks[3].pngFallbackDataUrl).toBe(SAMPLE_PNG);
    }

    const activeOnly = buildExportDocumentFromDeckSnapshot(snapshot, {
      scope: 'activePage',
      includeFilters: false,
    });
    expect(activeOnly.sections).toHaveLength(1);
    expect(activeOnly.sections[0]?.blocks[0]?.type).toBe('kpiRow');
  });
});

import { describe, expect, it } from 'vitest';
import { createDefaultConfig, exportDeckToXlsx } from '../src/index.js';

function readStoreZipEntries(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map<string, string>();
  let pos = 0;

  while (pos + 30 <= bytes.length) {
    const sig = view.getUint32(pos, true);
    if (sig !== 0x04034b50) break;
    const size = view.getUint32(pos + 22, true);
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const name = decoder.decode(bytes.subarray(pos + 30, pos + 30 + nameLen));
    const dataStart = pos + 30 + nameLen + extraLen;
    entries.set(name, decoder.decode(bytes.subarray(dataStart, dataStart + size)));
    pos = dataStart + size;
  }

  return entries;
}

describe('exportDeckToXlsx', () => {
  it('exports Summary + KPIs, table widgets, and chart widgets into a multi-sheet XLSX workbook', () => {
    const cfg = createDefaultConfig({ title: 'Executive Ops' });
    cfg.pages = [
      { id: 'p1', title: 'Page 1' },
      { id: 'p2', title: 'Page 2' },
    ];
    cfg.widgets = [
      {
        id: 'w-kpi',
        type: 'kpi',
        title: 'Total ARR',
        pageId: 'p1',
        position: { x: 0, y: 0, w: 4, h: 2 },
        options: { yField: 'arr' },
      },
      {
        id: 'w-table',
        type: 'table',
        title: 'Accounts',
        pageId: 'p1',
        position: { x: 0, y: 2, w: 8, h: 4 },
        options: {
          pinnedTotals: true,
          columns: [
            { key: 'name', label: 'Account' },
            { key: 'arr', label: 'ARR', valueFormat: 'currency', aggFunc: 'sum' },
          ],
        },
      },
      {
        id: 'w-chart',
        type: 'chart',
        title: 'Monthly Trend',
        pageId: 'p2',
        position: { x: 0, y: 0, w: 6, h: 4 },
        options: { chartType: 'line', xField: 'month', yField: 'arr' },
      },
    ];

    const queryWidget = (w: { id: string }) => {
      if (w.id === 'w-kpi') return [{ arr: 250000 }];
      if (w.id === 'w-table') {
        return [
          { name: 'Northwind', arr: 150000 },
          { name: 'Meridian', arr: 100000 },
        ];
      }
      return [
        { month: 'Jan', arr: 110000 },
        { month: 'Feb', arr: 140000 },
      ];
    };

    const allBytes = exportDeckToXlsx({ config: cfg, activePageId: 'p1', queryWidget });
    expect(allBytes[0]).toBe(0x50);
    expect(allBytes[1]).toBe(0x4b);

    const allEntries = readStoreZipEntries(allBytes);
    const workbook = allEntries.get('xl/workbook.xml') ?? '';
    expect(workbook).toContain('name="Summary"');
    expect(workbook).toContain('name="Accounts"');
    expect(workbook).toContain('name="Monthly Trend"');

    const summaryXml = allEntries.get('xl/worksheets/sheet1.xml') ?? '';
    expect(summaryXml).toContain('Executive Ops');
    expect(summaryXml).toContain('Total ARR');
    expect(summaryXml).toContain('250000');

    const pageOnlyEntries = readStoreZipEntries(
      exportDeckToXlsx({ config: cfg, activePageId: 'p1', queryWidget }, { scope: 'activePage' })
    );
    expect(pageOnlyEntries.has('xl/worksheets/sheet2.xml')).toBe(true);
    expect(pageOnlyEntries.has('xl/worksheets/sheet3.xml')).toBe(false);
  });
});

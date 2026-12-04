import { describe, expect, it } from 'vitest';
import { buildRowHeightLayout, estimateWrappedRowHeight, type TableColumn } from '../src/index.js';
import type { DisplayRow } from '../src/row-model.js';

describe('variable row height layout and wrapped text estimation', () => {
  const cols: TableColumn[] = [
    { key: 'id', width: 90 },
    { key: 'description', width: 160, wrapText: true },
  ];

  it('estimates taller heights for long wrapped descriptions and preserves base height for short text', () => {
    const shortH = estimateWrappedRowHeight(
      { id: '1', description: 'Short note' },
      cols,
      (c) => c.width ?? 140,
      36
    );
    const longH = estimateWrappedRowHeight(
      {
        id: '2',
        description:
          'Long multi-line incident description explaining root cause, regional impact, customer mitigation steps, and follow-up validation criteria.',
      },
      cols,
      (c) => c.width ?? 140,
      36
    );
    expect(shortH).toBe(36);
    expect(longH).toBeGreaterThan(90);
  });

  it('computes prefix sums for mixed wrapped rows and expanded detail panels with binary-search range lookup', () => {
    const displayRows: DisplayRow[] = [
      { kind: 'data', row: { id: '1', description: 'Short' }, dataIndex: 0 },
      { kind: 'detail', row: { id: '1', description: 'Short' }, rowKey: '1', dataIndex: 0 },
      {
        kind: 'data',
        row: {
          id: '2',
          description:
            'Wrapped description spanning multiple lines inside a narrow column to verify prefix-sum offsets.',
        },
        dataIndex: 1,
      },
      { kind: 'data', row: { id: '3', description: 'Short' }, dataIndex: 2 },
    ];

    const layout = buildRowHeightLayout({
      displayRows,
      columns: cols,
      getColumnWidth: (c) => c.width ?? 140,
      baseRowHeight: 36,
      autoRowHeight: true,
      detailRowHeight: 100,
    });

    expect(layout.variable).toBe(true);
    expect(layout.getHeight(0)).toBe(36);
    expect(layout.getHeight(1)).toBe(100);
    expect(layout.getHeight(2)).toBeGreaterThan(36);
    expect(layout.getOffset(0)).toBe(0);
    expect(layout.getOffset(1)).toBe(36);
    expect(layout.getOffset(2)).toBe(136);
    expect(layout.totalHeight).toBe(36 + 100 + layout.getHeight(2) + 36);

    const range = layout.findRange(140, 160, 0);
    expect(range.startIdx).toBe(2);
    expect(range.endIdx).toBe(4);
  });

  it('stays in fast O(1) fixed-height mode when autoRowHeight and wrapText are off', () => {
    const fixedCols: TableColumn[] = [{ key: 'id', width: 90 }];
    const displayRows: DisplayRow[] = Array.from({ length: 100 }, (_, i) => ({
      kind: 'data',
      row: { id: String(i) },
      dataIndex: i,
    }));
    const layout = buildRowHeightLayout({
      displayRows,
      columns: fixedCols,
      getColumnWidth: () => 90,
      baseRowHeight: 36,
    });
    expect(layout.variable).toBe(false);
    expect(layout.totalHeight).toBe(3600);
    expect(layout.getOffset(50)).toBe(1800);
  });
});

import { describe, expect, it, vi } from 'vitest';
import {
  extractSparklineValues,
  toXlsx,
  type TableColumn,
  type TableRow,
} from '../src/index.js';
import { buildDisplayRows } from '../src/row-model.js';
import { AsyncTransactionBatcher, diffUpdatedRows } from '../src/async-transactions.js';

function readStoreZipEntry(bytes: Uint8Array, targetName: string): string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  let pos = 0;
  while (pos + 30 <= bytes.length) {
    if (view.getUint32(pos, true) !== 0x04034b50) break;
    const size = view.getUint32(pos + 22, true);
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const name = decoder.decode(bytes.subarray(pos + 30, pos + 30 + nameLen));
    const dataStart = pos + 30 + nameLen + extraLen;
    if (name === targetName) {
      return decoder.decode(bytes.subarray(dataStart, dataStart + size));
    }
    pos = dataStart + size;
  }
  return null;
}

describe('sparklines, grouping enhancements, async transactions, and XLSX extensions', () => {
  it('extracts sparkline numeric values from numbers or point objects', () => {
    expect(extractSparklineValues([10, 20, -5, 15])).toEqual([10, 20, -5, 15]);
    expect(extractSparklineValues([{ value: 2 }, { value: 4 }, { value: 'skip' }])).toEqual([2, 4]);
    expect(extractSparklineValues('not-an-array')).toEqual([]);
  });

  it('builds group footers, honors groupDefaultExpanded, and supports treeData.getDataPath', () => {
    const rows: TableRow[] = [
      { id: '1', region: 'North', team: 'A', rev: 100 },
      { id: '2', region: 'North', team: 'B', rev: 200 },
      { id: '3', region: 'South', team: 'C', rev: 50 },
    ];
    const cols: TableColumn[] = [
      { key: 'region' },
      { key: 'team' },
      { key: 'rev', aggFunc: 'sum' },
    ];

    const collapsedAtRoot = buildDisplayRows(rows, cols, 'region', new Set(), undefined, {
      groupDefaultExpanded: 0,
      groupIncludeFooter: true,
    });
    expect(collapsedAtRoot.map((r) => r.kind)).toEqual(['group', 'group']);

    const expandedNorth = buildDisplayRows(rows, cols, 'region', new Set(), undefined, {
      groupDefaultExpanded: 0,
      expandedGroups: new Set(['North']),
      groupIncludeFooter: true,
    });
    expect(expandedNorth.map((r) => r.kind)).toEqual([
      'group',
      'data',
      'data',
      'groupFooter',
      'group',
    ]);
    const footer = expandedNorth[3]!;
    expect(footer.kind === 'groupFooter' && footer.subtotals.rev).toBe(300);

    const pathRows: TableRow[] = [
      { id: 'p1', path: ['Org'] },
      { id: 'p2', path: ['Org', 'Eng'] },
      { id: 'p3', path: ['Org', 'Eng', 'UI'] },
    ];
    const treeDisplay = buildDisplayRows(pathRows, [{ key: 'id' }], undefined, new Set(), undefined, {
      treeData: { idField: 'id', getDataPath: (r) => r.path as string[] },
    });
    expect(treeDisplay.map((r) => (r.kind === 'data' ? r.treeDepth : -1))).toEqual([0, 1, 2]);
  });

  it('coalesces async transactions and detects up/down cell diffs', async () => {
    vi.useFakeTimers();
    const prev: TableRow[] = [{ id: '1', price: 100, note: 'a' }];
    const cols: TableColumn[] = [{ key: 'id' }, { key: 'price' }, { key: 'note' }];
    expect(
      diffUpdatedRows(
        prev,
        [{ id: '1', price: 115, note: 'b' }],
        (r) => String(r.id),
        cols,
        { rows: prev, enableCellChangeFlash: true }
      )
    ).toEqual([
      { rowKey: '1', columnKey: 'price', direction: 'up' },
      { rowKey: '1', columnKey: 'note', direction: 'neutral' },
    ]);

    const flushed: Array<{ add: number; update: number }> = [];
    const batcher = new AsyncTransactionBatcher(
      () => 40,
      (merged) => {
        flushed.push({ add: merged.add?.length ?? 0, update: merged.update?.length ?? 0 });
        return {
          add: merged.add ?? [],
          update: merged.update ?? [],
          remove: merged.remove ?? [],
          changedCells: [],
        };
      }
    );

    const p1 = batcher.enqueue({ add: [{ id: '2' }] });
    const p2 = batcher.enqueue({ update: [{ id: '1', price: 90 }] });
    expect(flushed.length).toBe(0);

    vi.advanceTimersByTime(45);
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(flushed).toEqual([{ add: 1, update: 1 }]);
    expect(r1.add).toHaveLength(1);
    expect(r2.update).toHaveLength(1);
    batcher.destroy();
    vi.useRealTimers();
  });

  it('emits freezeHeader, autoFilter, and optional columnWidths in XLSX output', () => {
    const rows: TableRow[] = [{ name: 'Alpha', amount: 120 }];
    const cols: TableColumn[] = [
      { key: 'name', label: 'Name', width: 210 },
      { key: 'amount', label: 'Amount', width: 105 },
    ];
    const bytes = toXlsx(rows, cols, {
      freezeHeader: true,
      autoFilter: true,
      columnWidths: true,
    });
    const sheetXml = readStoreZipEntry(bytes, 'xl/worksheets/sheet1.xml')!;
    expect(sheetXml).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
    expect(sheetXml).toContain('<autoFilter ref="A1:B2"/>');
    expect(sheetXml).toContain('<col min="1" max="1" width="30" customWidth="1"/>');

    const noColsBytes = toXlsx(rows, cols, { columnWidths: false });
    const noColsXml = readStoreZipEntry(noColsBytes, 'xl/worksheets/sheet1.xml')!;
    expect(noColsXml).not.toContain('<cols>');
  });
});

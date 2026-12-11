import { describe, expect, it } from 'vitest';
import {
  resolveDetailTableColumns,
  resolveDetailTableRows,
  toMultiSheetXlsx,
  type TableColumn,
  type TableRow,
} from '../src/index.js';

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

describe('multi-sheet XLSX export (toMultiSheetXlsx)', () => {
  it('writes multiple sheets, deduplicates >31-char sheet names, and offsets conditional format dxfIds', () => {
    const cols: TableColumn[] = [
      { key: 'region', label: 'Region' },
      { key: 'revenue', label: 'Revenue', valueFormat: 'currency' },
    ];
    const rowsA: TableRow[] = [{ region: 'North', revenue: 95000 }];
    const rowsB: TableRow[] = [{ region: 'West', revenue: 42000 }];

    const bytes = toMultiSheetXlsx([
      {
        name: 'Very Long Worksheet Name Over Limit',
        rows: rowsA,
        columns: cols,
        options: {
          conditionalFormats: [
            {
              id: 'r1',
              kind: 'highlight',
              columnKey: 'revenue',
              operator: 'gte',
              value: 50000,
              style: { backgroundColor: '#dcfce7', textColor: '#166534' },
            },
          ],
        },
      },
      {
        name: 'Very Long Worksheet Name Over Limit',
        rows: rowsB,
        columns: cols,
        options: {
          conditionalFormats: [
            {
              id: 'r2',
              kind: 'highlight',
              columnKey: 'revenue',
              operator: 'lt',
              value: 50000,
              style: { backgroundColor: '#fee2e2', textColor: '#991b1b' },
            },
          ],
        },
      },
      { name: 'Summary', rows: [{ region: 'All', revenue: 137000 }], columns: cols },
    ]);

    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);

    const entries = readStoreZipEntries(bytes);
    expect(entries.has('xl/worksheets/sheet1.xml')).toBe(true);
    expect(entries.has('xl/worksheets/sheet2.xml')).toBe(true);
    expect(entries.has('xl/worksheets/sheet3.xml')).toBe(true);

    const workbookXml = entries.get('xl/workbook.xml') ?? '';
    expect(workbookXml).toContain('Very Long Worksheet Name Over L');
    expect(workbookXml).toContain('Very Long Worksheet Name Ov (2)');
    expect(workbookXml).toContain('name="Summary"');

    const sheet1 = entries.get('xl/worksheets/sheet1.xml') ?? '';
    const sheet2 = entries.get('xl/worksheets/sheet2.xml') ?? '';
    const styles = entries.get('xl/styles.xml') ?? '';

    expect(sheet1).toContain('dxfId="0"');
    expect(sheet2).toContain('dxfId="1"');
    expect(styles).toContain('<dxfs count="2">');
  });

  it('creates a valid Summary sheet when given an empty sheet list', () => {
    const entries = readStoreZipEntries(toMultiSheetXlsx([]));
    expect(entries.get('xl/workbook.xml')).toContain('name="Summary"');
    expect(entries.has('xl/worksheets/sheet1.xml')).toBe(true);
  });
});

describe('declarative detailTable helpers', () => {
  it('resolves nested child rows via rowsField or getRows and infers columns when omitted', () => {
    const parent: TableRow = {
      id: 'ORD-1',
      customer: 'Acme',
      items: [
        { sku: 'SKU-1', qty: 3, total: 300 },
        { sku: 'SKU-2', qty: 1, total: 120 },
      ],
    };

    const byField = resolveDetailTableRows(parent, 'ORD-1', { rowsField: 'items' });
    expect(byField).toHaveLength(2);
    expect(resolveDetailTableColumns(byField, parent, 'ORD-1', { rowsField: 'items' })).toEqual([
      { key: 'sku', label: 'sku' },
      { key: 'qty', label: 'qty' },
      { key: 'total', label: 'total' },
    ]);

    const explicitCols: TableColumn[] = [{ key: 'sku', label: 'SKU' }];
    const byGetter = resolveDetailTableRows(parent, 'ORD-1', {
      getRows: (_row, key) => [{ sku: `${key}-CUSTOM`, qty: 5 }],
      columns: explicitCols,
    });
    expect(byGetter).toEqual([{ sku: 'ORD-1-CUSTOM', qty: 5 }]);
    expect(resolveDetailTableColumns(byGetter, parent, 'ORD-1', { columns: explicitCols })).toEqual(
      explicitCols
    );
  });
});

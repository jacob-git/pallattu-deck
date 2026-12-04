import { describe, expect, it } from 'vitest';
import { toXlsx, type TableColumn, type TableRow } from '../src/index.js';

function readStoreZipEntries(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map<string, string>();
  let pos = 0;

  while (pos + 30 <= bytes.length) {
    const sig = view.getUint32(pos, true);
    if (sig !== 0x04034b50) break;
    const method = view.getUint16(pos + 8, true);
    expect(method).toBe(0);
    const size = view.getUint32(pos + 22, true);
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const name = decoder.decode(bytes.subarray(pos + 30, pos + 30 + nameLen));
    const dataStart = pos + 30 + nameLen + extraLen;
    const content = decoder.decode(bytes.subarray(dataStart, dataStart + size));
    entries.set(name, content);
    pos = dataStart + size;
  }

  return entries;
}

describe('typed OpenXML XLSX export', () => {
  it('generates a valid .xlsx archive with dates, currency, derived percent, grouped headers, formula escaping, and totals', () => {
    const rows: TableRow[] = [
      { id: '1', account: 'Northwind', closeDate: '2026-01-15', revenue: 100000, cost: 60000 },
      { id: '2', account: '=HYPERLINK("bad")', closeDate: new Date(Date.UTC(2026, 2, 1)), revenue: 50000, cost: 20000 },
    ];

    const columns: TableColumn[] = [
      { key: 'account', label: 'Account', aggFunc: 'countDistinct' },
      { key: 'closeDate', label: 'Close Date', filterType: 'date' },
      { key: 'revenue', label: 'Revenue', group: 'Financials', valueFormat: 'currency', aggFunc: 'sum' },
      { key: 'cost', label: 'Cost', group: 'Financials', valueFormat: 'currency', aggFunc: 'sum' },
      {
        key: 'margin',
        label: 'Margin',
        group: 'Financials',
        valueFormat: 'percent',
        valueGetter: (r) => (Number(r.revenue) > 0 ? (Number(r.revenue) - Number(r.cost)) / Number(r.revenue) : null),
        aggFunc: (grp) => {
          const rev = grp.reduce((s, r) => s + Number(r.revenue || 0), 0);
          const profit = grp.reduce((s, r) => s + (Number(r.revenue || 0) - Number(r.cost || 0)), 0);
          return rev > 0 ? profit / rev : null;
        },
      },
    ];

    const bytes = toXlsx(rows, columns, {
      sheetName: 'Q1 Report',
      includeTotals: true,
      escapeFormulas: true,
    });

    // Verify ZIP magic bytes (PK\x03\x04)
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    const entries = readStoreZipEntries(bytes);
    expect(Array.from(entries.keys())).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ]);

    const workbookXml = entries.get('xl/workbook.xml')!;
    expect(workbookXml).toContain('name="Q1 Report"');

    const stylesXml = entries.get('xl/styles.xml')!;
    expect(stylesXml).toContain('formatCode="$#,##0.00"');
    expect(stylesXml).toContain('formatCode="0.0%"');
    expect(stylesXml).toContain('formatCode="yyyy-mm-dd"');

    const sheetXml = entries.get('xl/worksheets/sheet1.xml')!;
    // Grouped header band merged across C1:E1 (Financials)
    expect(sheetXml).toContain('<mergeCell ref="C1:E1"/>');
    // Typed Excel date serial for 2026-01-15 = 46037 with date style s="5"
    expect(sheetXml).toContain('<c r="B3" t="n" s="5"><v>46037</v></c>');
    // Typed numeric currency cell (s="3") and derived percent cell (s="4")
    expect(sheetXml).toContain('<c r="C3" t="n" s="3"><v>100000</v></c>');
    expect(sheetXml).toContain('<c r="E3" t="n" s="4"><v>0.4</v></c>');
    // Formula neutralization on leading '=' string
    expect(sheetXml).toContain('&apos;=HYPERLINK(&quot;bad&quot;)');
    // Bold totals row (Row 5): countDistinct (s="7"), currency sum (s="8"), weighted margin (s="9")
    expect(sheetXml).toContain('<c r="A5" t="n" s="7"><v>2</v></c>');
    expect(sheetXml).toContain('<c r="C5" t="n" s="8"><v>150000</v></c>');
    expect(sheetXml).toContain('<c r="E5" t="n" s="9"><v>0.4666666666666667</v></c>');
  });
});

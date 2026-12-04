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

function resolveStyleFormatCode(stylesXml: string, styleIndex: number): string | null {
  const numFmts = new Map<number, string>();
  for (const m of stylesXml.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]+)"\/>/g)) {
    numFmts.set(Number(m[1]), m[2]!.replace(/&quot;/g, '"'));
  }
  const cellXfsBlock = stylesXml.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1] ?? '';
  const xfs = Array.from(cellXfsBlock.matchAll(/<xf [^>]*numFmtId="(\d+)"[^>]*\/>/g)).map((m) =>
    Number(m[1])
  );
  const numFmtId = xfs[styleIndex];
  if (numFmtId === undefined) return null;
  return numFmts.get(numFmtId) ?? String(numFmtId);
}

function getCellStyleAndValue(sheetXml: string, ref: string): { style: number; value: string } | null {
  const m = sheetXml.match(new RegExp(`<c r="${ref}" t="n" s="(\\d+)"><v>([^<]+)</v></c>`));
  if (!m) return null;
  return { style: Number(m[1]), value: m[2]! };
}

describe('typed OpenXML XLSX export', () => {
  it('generates a valid .xlsx archive with dates, USD/EUR currencies, derived percent, grouped headers, formula escaping, and totals (issue #8)', () => {
    const rows: TableRow[] = [
      { id: '1', account: 'Northwind', closeDate: '2026-01-15', revenueUsd: 100000, revenueEur: 12, cost: 60000 },
      {
        id: '2',
        account: '=HYPERLINK("bad")',
        closeDate: new Date(Date.UTC(2026, 2, 1)),
        revenueUsd: 50000,
        revenueEur: 28,
        cost: 20000,
      },
    ];

    const columns: TableColumn[] = [
      { key: 'account', label: 'Account', aggFunc: 'countDistinct' },
      { key: 'closeDate', label: 'Close Date', filterType: 'date' },
      {
        key: 'revenueUsd',
        label: 'Revenue (USD)',
        group: 'Financials',
        valueFormat: { type: 'currency', currency: 'USD' },
        aggFunc: 'sum',
      },
      {
        key: 'revenueEur',
        label: 'Revenue (EUR)',
        group: 'Financials',
        valueFormat: { type: 'currency', currency: 'EUR' },
        aggFunc: 'sum',
      },
      {
        key: 'margin',
        label: 'Margin',
        group: 'Financials',
        valueFormat: 'percent',
        valueGetter: (r) =>
          Number(r.revenueUsd) > 0
            ? (Number(r.revenueUsd) - Number(r.cost)) / Number(r.revenueUsd)
            : null,
        aggFunc: (grp) => {
          const rev = grp.reduce((s, r) => s + Number(r.revenueUsd || 0), 0);
          const profit = grp.reduce((s, r) => s + (Number(r.revenueUsd || 0) - Number(r.cost || 0)), 0);
          return rev > 0 ? profit / rev : null;
        },
      },
    ];

    const bytes = toXlsx(rows, columns, {
      sheetName: 'Q1 Report',
      includeTotals: true,
      escapeFormulas: true,
    });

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

    const stylesXml = entries.get('xl/styles.xml')!;
    const sheetXml = entries.get('xl/worksheets/sheet1.xml')!;

    // Grouped header band merged across C1:E1 (Financials)
    expect(sheetXml).toContain('<mergeCell ref="C1:E1"/>');

    // Typed Excel date serial for 2026-01-15 = 46037 with yyyy-mm-dd format
    const dateCell = getCellStyleAndValue(sheetXml, 'B3')!;
    expect(dateCell.value).toBe('46037');
    expect(resolveStyleFormatCode(stylesXml, dateCell.style)).toBe('yyyy-mm-dd');

    // USD and EUR columns preserve distinct currency symbols in both data and totals rows
    const usdCell = getCellStyleAndValue(sheetXml, 'C3')!;
    const eurCell = getCellStyleAndValue(sheetXml, 'D3')!;
    expect(usdCell.value).toBe('100000');
    expect(eurCell.value).toBe('12');
    expect(resolveStyleFormatCode(stylesXml, usdCell.style)).toBe('"$"#,##0.00');
    expect(resolveStyleFormatCode(stylesXml, eurCell.style)).toBe('"€"#,##0.00');

    const usdTotal = getCellStyleAndValue(sheetXml, 'C5')!;
    const eurTotal = getCellStyleAndValue(sheetXml, 'D5')!;
    expect(usdTotal.value).toBe('150000');
    expect(eurTotal.value).toBe('40');
    expect(resolveStyleFormatCode(stylesXml, usdTotal.style)).toBe('"$"#,##0.00');
    expect(resolveStyleFormatCode(stylesXml, eurTotal.style)).toBe('"€"#,##0.00');

    // Derived percent cell and weighted margin total
    const marginCell = getCellStyleAndValue(sheetXml, 'E3')!;
    const marginTotal = getCellStyleAndValue(sheetXml, 'E5')!;
    expect(marginCell.value).toBe('0.4');
    expect(Number(marginTotal.value)).toBeCloseTo(70000 / 150000, 6);
    expect(resolveStyleFormatCode(stylesXml, marginCell.style)).toBe('0.0%');
    expect(resolveStyleFormatCode(stylesXml, marginTotal.style)).toBe('0.0%');

    // Formula neutralization
    expect(sheetXml).toContain('&apos;=HYPERLINK(&quot;bad&quot;)');
  });

  it('strips XML 1.0 illegal control characters in cell text, headers, and sheet names while preserving surrounding text (issue #9)', () => {
    const bytes = toXlsx(
      [{ id: '1', note: 'Alpha\u0000Beta\u0007Gamma\u001FDelta\nLine2' }],
      [{ key: 'note', label: 'Header\u0000Title\u0008', group: 'Group\u000BName' }],
      { sheetName: 'Sheet\u0000One' }
    );

    const entries = readStoreZipEntries(bytes);
    const sheetXml = entries.get('xl/worksheets/sheet1.xml')!;
    const workbookXml = entries.get('xl/workbook.xml')!;

    // No illegal XML 1.0 control characters remain anywhere in XML outputs
    const illegalRe = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;
    expect(illegalRe.test(sheetXml)).toBe(false);
    expect(illegalRe.test(workbookXml)).toBe(false);

    // Surrounding text and valid newline preserved
    expect(sheetXml).toContain('AlphaBetaGammaDelta\nLine2');
    expect(sheetXml).toContain('HeaderTitle');
    expect(sheetXml).toContain('GroupName');
    expect(workbookXml).toContain('name="SheetOne"');
  });
});

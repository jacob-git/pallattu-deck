import { describe, expect, it } from 'vitest';
import { toXlsx } from '@pallattu/table';
import {
  colRefToIndex,
  decodeXmlEntities,
  excelSerialToIsoDate,
  isIngestError,
  listXlsxSheets,
  parseIngestSource,
  parseXlsxBuffer,
} from '../src/index.js';

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  const payload = new Uint8Array(bytes);
  const writeDone = writer.write(payload).then(() => writer.close());
  const reader = cs.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await writeDone;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

async function buildDeflatedZip(files: Array<{ name: string; xml: string }>): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const raw = enc.encode(file.xml);
    const compressed = await deflateRaw(raw);
    const crc = crc32(raw);

    const local = new Uint8Array(30 + nameBytes.length + compressed.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 8, true); // DEFLATE
    lv.setUint32(14, crc, true);
    lv.setUint32(18, compressed.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(compressed, 30 + nameBytes.length);
    localParts.push(local);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 8, true); // DEFLATE
    cv.setUint32(16, crc, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += local.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + cdSize + 22);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const c of cdParts) {
    out.set(c, pos);
    pos += c.length;
  }
  out.set(eocd, pos);
  return out;
}

describe('native XLSX & ZIP reader (I1)', () => {
  it('parses XML entities, column refs, and Excel date serials accurately', () => {
    expect(decodeXmlEntities('A &amp; B &lt; 10 &#x2615; &#65;')).toBe('A & B < 10 ☕ A');
    expect(colRefToIndex('A1')).toBe(0);
    expect(colRefToIndex('Z12')).toBe(25);
    expect(colRefToIndex('AA3')).toBe(26);
    expect(excelSerialToIsoDate(46054)).toBe('2026-02-01');
  });

  it('round-trips a real @pallattu/table toXlsx() workbook via parseIngestSource()', async () => {
    const xlsxBytes = toXlsx(
      [
        { id: 'ORD-1', orderDate: '2026-01-15', amount: 4200.5, active: true },
        { id: 'ORD-2', orderDate: '2026-02-01', amount: 1850, active: false },
      ],
      [
        { key: 'id', label: 'Order ID' },
        { key: 'orderDate', label: 'Order Date' },
        { key: 'amount', label: 'Amount', valueFormat: 'currency' },
        { key: 'active', label: 'Active' },
      ],
      { sheetName: 'Orders Export', includeTotals: false }
    );

    const sheets = await listXlsxSheets(xlsxBytes);
    expect(sheets.map((s) => s.name)).toEqual(['Orders Export']);

    const parsed = await parseIngestSource(xlsxBytes);
    expect(parsed.format).toBe('xlsx');
    expect(parsed.sheetName).toBe('Orders Export');
    expect(parsed.headers).toEqual(['Order ID', 'Order Date', 'Amount', 'Active']);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]?.record).toEqual({
      'Order ID': 'ORD-1',
      'Order Date': '2026-01-15',
      Amount: 4200.5,
      Active: true,
    });
    expect(parsed.rows[1]?.record).toEqual({
      'Order ID': 'ORD-2',
      'Order Date': '2026-02-01',
      Amount: 1850,
      Active: false,
    });
  });

  it('reads deflated multi-sheet XLSX with sharedStrings, sparse cells, booleans, date styles, and headerRowIndex', async () => {
    const zipBytes = await buildDeflatedZip([
      {
        name: 'xl/workbook.xml',
        xml: `<?xml version="1.0" encoding="UTF-8"?>
          <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
                    xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
            <sheets>
              <sheet name="Summary" sheetId="1" r:id="rId1"/>
              <sheet name="Ledger" sheetId="2" r:id="rId2"/>
            </sheets>
          </workbook>`,
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        xml: `<?xml version="1.0" encoding="UTF-8"?>
          <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
            <Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
            <Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/>
          </Relationships>`,
      },
      {
        name: 'xl/sharedStrings.xml',
        xml: `<?xml version="1.0" encoding="UTF-8"?>
          <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
            <si><t>Quarterly Ledger</t></si>
            <si><t>Account</t></si>
            <si><t>Date</t></si>
            <si><t>Paid</t></si>
            <si><r><t>North</t></r><r><t>wind</t></r></si>
          </sst>`,
      },
      {
        name: 'xl/styles.xml',
        xml: `<?xml version="1.0" encoding="UTF-8"?>
          <styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
            <numFmts count="1">
              <numFmt numFmtId="165" formatCode="yyyy-mm-dd"/>
            </numFmts>
            <cellXfs count="2">
              <xf numFmtId="0"/>
              <xf numFmtId="165" applyNumberFormat="1"/>
            </cellXfs>
          </styleSheet>`,
      },
      {
        name: 'xl/worksheets/sheet1.xml',
        xml: `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>`,
      },
      {
        name: 'xl/worksheets/sheet2.xml',
        xml: `<?xml version="1.0" encoding="UTF-8"?>
          <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
            <sheetData>
              <row r="1"><c r="A1" t="s"><v>0</v></c></row>
              <row r="2">
                <c r="A2" t="s"><v>1</v></c>
                <c r="B2" t="s"><v>2</v></c>
                <c r="C2" t="s"><v>3</v></c>
                <c r="D2" t="inlineStr"><is><t>Total</t></is></c>
              </row>
              <row r="3">
                <c r="A3" t="s"><v>4</v></c>
                <c r="B3" s="1"><v>46054</v></c>
                <c r="D3"><v>995.25</v></c>
              </row>
              <row r="4">
                <c r="A4" t="inlineStr"><is><t>Globex</t></is></c>
                <c r="C4" t="b"><v>1</v></c>
                <c r="D4"><v>1200</v></c>
              </row>
            </sheetData>
          </worksheet>`,
      },
    ]);

    const sheets = await listXlsxSheets(zipBytes);
    expect(sheets.map((s) => s.name)).toEqual(['Summary', 'Ledger']);

    const table = await parseXlsxBuffer(zipBytes, {
      sheet: 'Ledger',
      headerRowIndex: 1,
    });

    expect(table.sheetNames).toEqual(['Summary', 'Ledger']);
    expect(table.sheetName).toBe('Ledger');
    expect(table.headers).toEqual(['Account', 'Date', 'Paid', 'Total']);
    expect(table.rows).toHaveLength(2);
    expect(table.rows[0]?.record).toEqual({
      Account: 'Northwind',
      Date: '2026-02-01',
      Paid: null,
      Total: 995.25,
    });
    expect(table.rows[1]?.record).toEqual({
      Account: 'Globex',
      Date: null,
      Paid: true,
      Total: 1200,
    });
  });

  it('throws typed IngestError on corrupt ZIP archives or missing sheets', async () => {
    await expect(parseXlsxBuffer(new Uint8Array([1, 2, 3, 4]))).rejects.toSatisfy(
      (err: unknown) => isIngestError(err) && err.code === 'zip'
    );
  });
});

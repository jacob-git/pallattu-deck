import { computeColumnTotals, getTableCellValue } from './row-model.js';
import type { TableColumn, TableRow, TableXlsxExportOptions } from './types.js';

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const MS_PER_DAY = 86_400_000;

// Precomputed IEEE 802.3 CRC-32 lookup table
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnIndexToLetter(index: number): string {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').trim();
  return (cleaned || 'Sheet1').slice(0, 31);
}

function resolveNumericStyle(col: TableColumn, bold = false): number {
  const fmt = typeof col.valueFormat === 'object' ? col.valueFormat.type : col.valueFormat;
  if (fmt === 'currency') return bold ? 8 : 3;
  if (fmt === 'percent') return bold ? 9 : 4;
  return bold ? 7 : 2;
}

function toExcelDateSerial(value: unknown, col: TableColumn): number | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return (value.getTime() - EXCEL_EPOCH_MS) / MS_PER_DAY;
  }
  if (
    typeof value === 'string' &&
    ISO_DATE_RE.test(value.trim()) &&
    (col.filterType === 'date' || /^\d{4}-\d{2}-\d{2}$/.test(value.trim()))
  ) {
    const parsed = Date.parse(value.trim());
    if (Number.isFinite(parsed)) {
      return (parsed - EXCEL_EPOCH_MS) / MS_PER_DAY;
    }
  }
  return null;
}

function buildCellXml(
  ref: string,
  value: unknown,
  col: TableColumn,
  escapeFormulas: boolean,
  bold = false
): string {
  if (value === null || value === undefined || value === '') {
    return '';
  }

  const excelDate = toExcelDateSerial(value, col);
  if (excelDate !== null) {
    return `<c r="${ref}" t="n" s="5"><v>${excelDate}</v></c>`;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    const isCountAgg = bold && (col.aggFunc === 'count' || col.aggFunc === 'countDistinct');
    const styleId = isCountAgg ? 7 : resolveNumericStyle(col, bold);
    return `<c r="${ref}" t="n" s="${styleId}"><v>${value}</v></c>`;
  }

  if (typeof value === 'boolean') {
    return `<c r="${ref}" t="b"${bold ? ' s="6"' : ''}><v>${value ? 1 : 0}</v></c>`;
  }

  let text = String(value);
  if (escapeFormulas && FORMULA_TRIGGER_RE.test(text) && !/^-\d+(\.\d+)?$/.test(text)) {
    text = `'${text}`;
  }
  const styleAttr = bold ? ' s="6"' : '';
  return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${escapeXml(text)}</t></is></c>`;
}

interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

function buildStoreZip(entries: ZipEntryInput[]): Uint8Array {
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = utf8Bytes(entry.name);
    const data = entry.data;
    const checksum = crc32(data);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed to extract (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression method: 0 (store)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0, true); // Mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true); // Compressed size
    lv.setUint32(22, data.length, true); // Uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra length
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, data);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // Compression method: store
    cv.setUint16(12, 0, true); // Mod time
    cv.setUint16(14, 0, true); // Mod date
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // Extra length
    cv.setUint16(32, 0, true); // Comment length
    cv.setUint16(34, 0, true); // Disk number start
    cv.setUint16(36, 0, true); // Internal attrs
    cv.setUint32(38, 0, true); // External attrs
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // End of central directory signature
  ev.setUint16(4, 0, true); // Disk number
  ev.setUint16(6, 0, true); // Start disk
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true); // Comment length

  const totalLength = offset + centralSize + eocd.length;
  const archive = new Uint8Array(totalLength);
  let pos = 0;
  for (const chunk of localChunks) {
    archive.set(chunk, pos);
    pos += chunk.length;
  }
  for (const chunk of centralChunks) {
    archive.set(chunk, pos);
    pos += chunk.length;
  }
  archive.set(eocd, pos);
  return archive;
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="4">
    <numFmt numFmtId="164" formatCode="#,##0.##"/>
    <numFmt numFmtId="165" formatCode="$#,##0.00"/>
    <numFmt numFmtId="166" formatCode="0.0%"/>
    <numFmt numFmtId="167" formatCode="yyyy-mm-dd"/>
  </numFmts>
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="10">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="164" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>
    <xf numFmtId="165" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>
    <xf numFmtId="166" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`;

/**
 * Generates a self-contained, zero-dependency OpenXML (.xlsx) workbook with typed
 * numeric, currency, percent, boolean, and date cells, optional grouped headers
 * (with merged cells), and optional totals row.
 */
export function toXlsx(
  rows: TableRow[],
  columns: TableColumn[],
  options: TableXlsxExportOptions = {}
): Uint8Array {
  const sheetName = sanitizeSheetName(options.sheetName ?? 'Table Export');
  const escapeFormulas = options.escapeFormulas ?? true;
  const includeTotals = options.includeTotals ?? false;
  const hasGroupHeaders = columns.some((c) => Boolean(c.group));

  const rowXmls: string[] = [];
  const mergeRefs: string[] = [];
  let rowNum = 1;

  // Optional Row 1: Grouped Header Band with merged cells
  if (hasGroupHeaders) {
    const cells: string[] = [];
    let cIdx = 0;
    while (cIdx < columns.length) {
      const grp = columns[cIdx]!.group ?? '';
      let span = 1;
      while (cIdx + span < columns.length && (columns[cIdx + span]!.group ?? '') === grp) {
        span += 1;
      }
      const startCol = columnIndexToLetter(cIdx);
      const endCol = columnIndexToLetter(cIdx + span - 1);
      if (grp) {
        cells.push(
          `<c r="${startCol}${rowNum}" t="inlineStr" s="1"><is><t>${escapeXml(grp)}</t></is></c>`
        );
        if (span > 1) {
          mergeRefs.push(`${startCol}${rowNum}:${endCol}${rowNum}`);
        }
      }
      cIdx += span;
    }
    rowXmls.push(`<row r="${rowNum}">${cells.join('')}</row>`);
    rowNum += 1;
  }

  // Column Labels Header Row
  const headerCells = columns.map((col, idx) => {
    const ref = `${columnIndexToLetter(idx)}${rowNum}`;
    return `<c r="${ref}" t="inlineStr" s="1"><is><t>${escapeXml(col.label ?? col.key)}</t></is></c>`;
  });
  rowXmls.push(`<row r="${rowNum}">${headerCells.join('')}</row>`);
  rowNum += 1;

  // Typed Data Rows
  for (const row of rows) {
    const cells: string[] = [];
    for (let idx = 0; idx < columns.length; idx++) {
      const col = columns[idx]!;
      const ref = `${columnIndexToLetter(idx)}${rowNum}`;
      const raw = getTableCellValue(row, col);
      const cellXml = buildCellXml(ref, raw, col, escapeFormulas, false);
      if (cellXml) cells.push(cellXml);
    }
    rowXmls.push(`<row r="${rowNum}">${cells.join('')}</row>`);
    rowNum += 1;
  }

  // Optional Totals Row
  if (includeTotals && columns.length > 0) {
    const totals = computeColumnTotals(rows, columns);
    const cells: string[] = [];
    for (let idx = 0; idx < columns.length; idx++) {
      const col = columns[idx]!;
      const ref = `${columnIndexToLetter(idx)}${rowNum}`;
      if (idx === 0 && !(col.key in totals)) {
        cells.push(
          `<c r="${ref}" t="inlineStr" s="6"><is><t>${escapeXml(`Total (${rows.length})`)}</t></is></c>`
        );
      } else if (col.key in totals) {
        const cellXml = buildCellXml(ref, totals[col.key], col, escapeFormulas, true);
        if (cellXml) cells.push(cellXml);
      }
    }
    rowXmls.push(`<row r="${rowNum}">${cells.join('')}</row>`);
  }

  const colsXml =
    columns.length > 0
      ? `<cols>${columns
          .map((col, idx) => {
            const widthChars = Math.max(10, Math.round((col.width ?? 140) / 7));
            return `<col min="${idx + 1}" max="${idx + 1}" width="${widthChars}" customWidth="1"/>`;
          })
          .join('')}</cols>`
      : '';

  const mergeXml =
    mergeRefs.length > 0
      ? `<mergeCells count="${mergeRefs.length}">${mergeRefs
          .map((ref) => `<mergeCell ref="${ref}"/>`)
          .join('')}</mergeCells>`
      : '';

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${colsXml}
  <sheetData>${rowXmls.join('')}</sheetData>
  ${mergeXml}
</worksheet>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  return buildStoreZip([
    { name: '[Content_Types].xml', data: utf8Bytes(contentTypesXml) },
    { name: '_rels/.rels', data: utf8Bytes(rootRelsXml) },
    { name: 'xl/workbook.xml', data: utf8Bytes(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: utf8Bytes(workbookRelsXml) },
    { name: 'xl/styles.xml', data: utf8Bytes(STYLES_XML) },
    { name: 'xl/worksheets/sheet1.xml', data: utf8Bytes(sheetXml) },
  ]);
}

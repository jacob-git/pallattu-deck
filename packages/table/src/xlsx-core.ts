import { normalizeColumnGroupPath } from './column-groups.js';
import { computeColumnTotals, getTableCellValue } from './row-model.js';
import type { TableColumn, TableRow, TableXlsxExportOptions } from './types.js';
import { buildXlsxConditionalFormatting } from './xlsx-conditional-format.js';

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
// XML 1.0 forbids C0 control characters other than HT (0x09), LF (0x0A), CR (0x0D), plus U+FFFE/U+FFFF.
const INVALID_XML_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const MS_PER_DAY = 86_400_000;

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  INR: '₹',
};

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

export function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** Strips XML 1.0 illegal control characters and escapes XML special characters. */
export function escapeXml(text: string): string {
  return text
    .replace(INVALID_XML_CHARS_RE, '')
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

export function sanitizeSheetName(name: string): string {
  const cleaned = name
    .replace(INVALID_XML_CHARS_RE, '')
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim();
  return (cleaned || 'Sheet1').slice(0, 31);
}

function formatCodeForColumn(col: TableColumn): string {
  const vf = col.valueFormat;
  if (!vf) return '#,##0.##';
  const type = typeof vf === 'object' ? vf.type : vf;
  const decimals = typeof vf === 'object' ? vf.decimals : undefined;
  const frac =
    typeof decimals === 'number' && Number.isFinite(decimals) && decimals >= 0
      ? decimals === 0
        ? ''
        : `.${'0'.repeat(Math.min(8, Math.floor(decimals)))}`
      : null;

  if (type === 'currency') {
    const code = (typeof vf === 'object' && vf.currency ? vf.currency : 'USD').toUpperCase();
    const symbol = CURRENCY_SYMBOLS[code];
    const dec = frac ?? (code === 'JPY' ? '' : '.00');
    if (symbol) return `"${symbol}"#,##0${dec}`;
    return `"${code} "#,##0${dec}`;
  }
  if (type === 'percent') return `0${frac ?? '.0'}%`;
  return `#,##0${frac ?? '.##'}`;
}

export interface XlsxStyleRegistry {
  normalStyleForFormat: (formatCode: string) => number;
  boldStyleForFormat: (formatCode: string) => number;
  dateStyleId: number;
  headerStyleId: number;
  boldTextStyleId: number;
  buildStylesXml: (dxfsXml?: string) => string;
}

export function createStyleRegistry(): XlsxStyleRegistry {
  const numFmts: Array<{ id: number; code: string }> = [];
  const numFmtByCode = new Map<string, number>();
  let nextNumFmtId = 164;

  const ensureNumFmt = (code: string): number => {
    const existing = numFmtByCode.get(code);
    if (existing !== undefined) return existing;
    const id = nextNumFmtId++;
    numFmtByCode.set(code, id);
    numFmts.push({ id, code });
    return id;
  };

  const dateFmtId = ensureNumFmt('yyyy-mm-dd');
  const cellXfs: string[] = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>',
    `<xf numFmtId="${dateFmtId}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`,
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>',
  ];

  const normalByCode = new Map<string, number>();
  const boldByCode = new Map<string, number>();

  const normalStyleForFormat = (code: string): number => {
    const existing = normalByCode.get(code);
    if (existing !== undefined) return existing;
    const numFmtId = ensureNumFmt(code);
    const xfIndex = cellXfs.length;
    cellXfs.push(
      `<xf numFmtId="${numFmtId}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`
    );
    normalByCode.set(code, xfIndex);
    return xfIndex;
  };

  const boldStyleForFormat = (code: string): number => {
    const existing = boldByCode.get(code);
    if (existing !== undefined) return existing;
    const numFmtId = ensureNumFmt(code);
    const xfIndex = cellXfs.length;
    cellXfs.push(
      `<xf numFmtId="${numFmtId}" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>`
    );
    boldByCode.set(code, xfIndex);
    return xfIndex;
  };

  const buildStylesXml = (dxfsXml = ''): string => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="${numFmts.length}">
    ${numFmts.map((f) => `<numFmt numFmtId="${f.id}" formatCode="${escapeXml(f.code)}"/>`).join('\n    ')}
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
  <cellXfs count="${cellXfs.length}">
    ${cellXfs.join('\n    ')}
  </cellXfs>
  ${dxfsXml}
</styleSheet>`;

  return {
    normalStyleForFormat,
    boldStyleForFormat,
    dateStyleId: 2,
    headerStyleId: 1,
    boldTextStyleId: 3,
    buildStylesXml,
  };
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
  styles: XlsxStyleRegistry,
  escapeFormulas: boolean,
  bold = false
): string {
  if (value === null || value === undefined || value === '') {
    return '';
  }

  const excelDate = toExcelDateSerial(value, col);
  if (excelDate !== null) {
    return `<c r="${ref}" t="n" s="${styles.dateStyleId}"><v>${excelDate}</v></c>`;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    const isCountAgg = bold && (col.aggFunc === 'count' || col.aggFunc === 'countDistinct');
    const code = isCountAgg ? '#,##0' : formatCodeForColumn(col);
    const styleId = bold ? styles.boldStyleForFormat(code) : styles.normalStyleForFormat(code);
    return `<c r="${ref}" t="n" s="${styleId}"><v>${value}</v></c>`;
  }

  if (typeof value === 'boolean') {
    const styleAttr = bold ? ` s="${styles.boldTextStyleId}"` : '';
    return `<c r="${ref}" t="b"${styleAttr}><v>${value ? 1 : 0}</v></c>`;
  }

  let text = String(value);
  if (escapeFormulas && FORMULA_TRIGGER_RE.test(text) && !/^-\d+(\.\d+)?$/.test(text)) {
    text = `'${text}`;
  }
  const styleAttr = bold ? ` s="${styles.boldTextStyleId}"` : '';
  return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${escapeXml(text)}</t></is></c>`;
}

export interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

export function buildStoreZip(entries: ZipEntryInput[]): Uint8Array {
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = utf8Bytes(entry.name);
    const data = entry.data;
    const checksum = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const archive = new Uint8Array(offset + centralSize + eocd.length);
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

export function buildWorksheetData(
  rows: TableRow[],
  columns: TableColumn[],
  styles: XlsxStyleRegistry,
  options: Omit<TableXlsxExportOptions, 'sheetName'> = {},
  dxfStartIndex = 0
): { sheetXml: string; dxfs: string[]; dxfsXml: string } {
  const escapeFormulas = options.escapeFormulas ?? true;
  const includeTotals = options.includeTotals ?? false;
  const groupPaths = columns.map((c) => normalizeColumnGroupPath(c.group));
  const maxGroupDepth = groupPaths.reduce((max, p) => Math.max(max, p.length), 0);

  const rowXmls: string[] = [];
  const mergeRefs: string[] = [];
  let rowNum = 1;

  for (let tier = 0; tier < maxGroupDepth; tier++) {
    const cells: string[] = [];
    let cIdx = 0;
    while (cIdx < columns.length) {
      const path = groupPaths[cIdx]!;
      const hasSegment = tier < path.length;
      const prefixKey = hasSegment ? path.slice(0, tier + 1).join('\0') : '';
      let span = 1;
      while (cIdx + span < columns.length) {
        const nextPath = groupPaths[cIdx + span]!;
        const nextKey = tier < nextPath.length ? nextPath.slice(0, tier + 1).join('\0') : '';
        if (nextKey !== prefixKey) break;
        span += 1;
      }
      const startCol = columnIndexToLetter(cIdx);
      const endCol = columnIndexToLetter(cIdx + span - 1);
      if (hasSegment) {
        const grp = path[tier]!;
        cells.push(
          `<c r="${startCol}${rowNum}" t="inlineStr" s="${styles.headerStyleId}"><is><t>${escapeXml(grp)}</t></is></c>`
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

  const headerRowNum = rowNum;
  const headerCells = columns.map((col, idx) => {
    const ref = `${columnIndexToLetter(idx)}${rowNum}`;
    return `<c r="${ref}" t="inlineStr" s="${styles.headerStyleId}"><is><t>${escapeXml(col.label ?? col.key)}</t></is></c>`;
  });
  rowXmls.push(`<row r="${rowNum}">${headerCells.join('')}</row>`);
  rowNum += 1;

  const firstDataRowNum = headerRowNum + 1;
  for (const row of rows) {
    const cells: string[] = [];
    for (let idx = 0; idx < columns.length; idx++) {
      const col = columns[idx]!;
      const ref = `${columnIndexToLetter(idx)}${rowNum}`;
      const raw = getTableCellValue(row, col);
      const cellXml = buildCellXml(ref, raw, col, styles, escapeFormulas, false);
      if (cellXml) cells.push(cellXml);
    }
    rowXmls.push(`<row r="${rowNum}">${cells.join('')}</row>`);
    rowNum += 1;
  }
  const lastDataRowNum = Math.max(headerRowNum, rowNum - 1);

  if (includeTotals && columns.length > 0) {
    const totals = computeColumnTotals(rows, columns);
    const cells: string[] = [];
    for (let idx = 0; idx < columns.length; idx++) {
      const col = columns[idx]!;
      const ref = `${columnIndexToLetter(idx)}${rowNum}`;
      if (idx === 0 && !(col.key in totals)) {
        cells.push(
          `<c r="${ref}" t="inlineStr" s="${styles.boldTextStyleId}"><is><t>${escapeXml(`Total (${rows.length})`)}</t></is></c>`
        );
      } else if (col.key in totals) {
        const cellXml = buildCellXml(ref, totals[col.key], col, styles, escapeFormulas, true);
        if (cellXml) cells.push(cellXml);
      }
    }
    rowXmls.push(`<row r="${rowNum}">${cells.join('')}</row>`);
  }

  const headerRowsCount = maxGroupDepth + 1;
  const sheetViewsXml = options.freezeHeader
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRowsCount}" topLeftCell="A${headerRowsCount + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : '';

  const colsXml =
    options.columnWidths !== false && columns.length > 0
      ? `<cols>${columns
          .map((col, idx) => {
            const widthChars = Math.max(8, Math.round((col.width ?? 140) / 7));
            return `<col min="${idx + 1}" max="${idx + 1}" width="${widthChars}" customWidth="1"/>`;
          })
          .join('')}</cols>`
      : '';

  const autoFilterXml =
    options.autoFilter && columns.length > 0
      ? `<autoFilter ref="A${headerRowNum}:${columnIndexToLetter(columns.length - 1)}${lastDataRowNum}"/>`
      : '';

  const mergeXml =
    mergeRefs.length > 0
      ? `<mergeCells count="${mergeRefs.length}">${mergeRefs
          .map((ref) => `<mergeCell ref="${ref}"/>`)
          .join('')}</mergeCells>`
      : '';

  const cf = buildXlsxConditionalFormatting({
    rules: options.conditionalFormats,
    columns,
    firstDataRow: firstDataRowNum,
    lastDataRow: lastDataRowNum,
    dxfStartIndex,
  });

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${sheetViewsXml}
  ${colsXml}
  <sheetData>${rowXmls.join('')}</sheetData>
  ${autoFilterXml}
  ${mergeXml}
  ${cf.worksheetXml}
</worksheet>`;

  return { sheetXml, dxfs: cf.dxfs, dxfsXml: cf.dxfsXml };
}

import { buildParsedTable } from './delimited.js';
import { IngestError, assertNotAborted } from './errors.js';
import type {
  IngestCellValue,
  ParsedIngestTable,
  XlsxParseOptions,
  XlsxSheetInfo,
} from './types.js';
import { extractZipEntry, readZipEntries, type ZipEntry } from './zip.js';

const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const MS_PER_DAY = 86_400_000;
const BUILTIN_DATE_FMT_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

export function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (full, entity: string) => {
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default: {
        const codePoint = entity.startsWith('#x')
          ? Number.parseInt(entity.slice(2), 16)
          : entity.startsWith('#')
            ? Number.parseInt(entity.slice(1), 10)
            : Number.NaN;
        if (!Number.isFinite(codePoint) || codePoint < 0 || codePoint > 0x10ffff) {
          return full;
        }
        return String.fromCodePoint(codePoint);
      }
    }
  });
}

export function colRefToIndex(ref: string): number {
  let index = 0;
  for (let i = 0; i < ref.length; i++) {
    const code = ref.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      index = index * 26 + (code - 64);
    } else if (code >= 97 && code <= 122) {
      index = index * 26 + (code - 96);
    } else {
      break;
    }
  }
  return Math.max(0, index - 1);
}

export function excelSerialToIsoDate(serial: number): string {
  const ms = Math.round(EXCEL_EPOCH_MS + serial * MS_PER_DAY);
  const iso = new Date(ms).toISOString();
  return Math.abs(serial - Math.round(serial)) < 1e-6 ? iso.slice(0, 10) : iso;
}

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(attrText)) !== null) {
    const key = match[1];
    const value = match[2] ?? match[3] ?? '';
    if (key) {
      attrs[key] = decodeXmlEntities(value);
    }
  }
  return attrs;
}

function toUint8Array(input: ArrayBuffer | Uint8Array): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

async function readXmlEntry(
  bytes: Uint8Array,
  entries: Map<string, ZipEntry>,
  path: string
): Promise<string | null> {
  const entry = entries.get(path);
  if (!entry) return null;
  const content = await extractZipEntry(bytes, entry);
  return new TextDecoder('utf-8').decode(content);
}

function resolveSheetPath(target: string): string {
  const cleaned = target.replace(/^\/+/, '');
  if (cleaned.startsWith('xl/')) return cleaned;
  if (cleaned.startsWith('../')) return cleaned.slice(3);
  return `xl/${cleaned}`;
}

function parseWorkbookSheets(workbookXml: string, relsXml: string | null): XlsxSheetInfo[] {
  const relTargets = new Map<string, string>();
  if (relsXml) {
    const relRe = /<Relationship\b([^>]*)\/?>/g;
    let relMatch: RegExpExecArray | null;
    while ((relMatch = relRe.exec(relsXml)) !== null) {
      const attrs = parseAttributes(relMatch[1] ?? '');
      if (attrs.Id && attrs.Target) {
        relTargets.set(attrs.Id, resolveSheetPath(attrs.Target));
      }
    }
  }

  const sheets: XlsxSheetInfo[] = [];
  const sheetRe = /<sheet\b([^>]*)\/?>/g;
  let match: RegExpExecArray | null;
  while ((match = sheetRe.exec(workbookXml)) !== null) {
    const attrs = parseAttributes(match[1] ?? '');
    const name = attrs.name ?? `Sheet${sheets.length + 1}`;
    const rid = attrs['r:id'] ?? attrs.id;
    const index = sheets.length;
    const path = (rid ? relTargets.get(rid) : undefined) ?? `xl/worksheets/sheet${index + 1}.xml`;
    sheets.push({ name, index, path });
  }

  return sheets;
}

function isDateFormatCode(code: string): boolean {
  const stripped = code
    .replace(/"[^"]*"/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\\./g, '')
    .toLowerCase();
  return /(?:yyyy|yy|mm|dd|hh|ss)/.test(stripped);
}

function parseDateStyleIndices(stylesXml: string | null): Set<number> {
  const dateStyles = new Set<number>();
  if (!stylesXml) return dateStyles;

  const customDateFmtIds = new Set<number>();
  const fmtRe = /<numFmt\b([^>]*)\/?>/g;
  let fmtMatch: RegExpExecArray | null;
  while ((fmtMatch = fmtRe.exec(stylesXml)) !== null) {
    const attrs = parseAttributes(fmtMatch[1] ?? '');
    const id = Number(attrs.numFmtId);
    if (Number.isFinite(id) && attrs.formatCode && isDateFormatCode(attrs.formatCode)) {
      customDateFmtIds.add(id);
    }
  }

  const cellXfsMatch = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
  if (!cellXfsMatch) return dateStyles;

  const xfRe = /<xf\b([^>]*)(?:\/>|>[\s\S]*?<\/xf>)/g;
  let xfMatch: RegExpExecArray | null;
  let xfIndex = 0;
  while ((xfMatch = xfRe.exec(cellXfsMatch[1] ?? '')) !== null) {
    const attrs = parseAttributes(xfMatch[1] ?? '');
    const numFmtId = Number(attrs.numFmtId ?? '0');
    if (BUILTIN_DATE_FMT_IDS.has(numFmtId) || customDateFmtIds.has(numFmtId)) {
      dateStyles.add(xfIndex);
    }
    xfIndex += 1;
  }

  return dateStyles;
}

function parseSharedStrings(sstXml: string | null): string[] {
  if (!sstXml) return [];
  const strings: string[] = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let siMatch: RegExpExecArray | null;

  while ((siMatch = siRe.exec(sstXml)) !== null) {
    const inner = siMatch[1] ?? '';
    const withoutPhonetic = inner.replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g, '');
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tMatch: RegExpExecArray | null;
    let combined = '';
    while ((tMatch = tRe.exec(withoutPhonetic)) !== null) {
      combined += decodeXmlEntities(tMatch[1] ?? '');
    }
    strings.push(combined);
  }

  return strings;
}

function extractTagText(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`);
  const m = re.exec(xml);
  return m ? decodeXmlEntities(m[1] ?? '') : null;
}

function extractInlineString(cellInner: string): string {
  const isBody = extractTagText(cellInner, 'is') ?? cellInner;
  const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let m: RegExpExecArray | null;
  let text = '';
  while ((m = tRe.exec(isBody)) !== null) {
    text += decodeXmlEntities(m[1] ?? '');
  }
  return text;
}

function parseCellValue(
  typeAttr: string | undefined,
  styleIndex: number,
  cellInner: string,
  sharedStrings: readonly string[],
  dateStyles: ReadonlySet<number>
): IngestCellValue {
  if (typeAttr === 'inlineStr') {
    return extractInlineString(cellInner);
  }

  const rawV = extractTagText(cellInner, 'v');
  if (rawV === null) {
    return null;
  }

  if (typeAttr === 's') {
    const idx = Number(rawV);
    return Number.isInteger(idx) && idx >= 0 ? (sharedStrings[idx] ?? '') : '';
  }
  if (typeAttr === 'str' || typeAttr === 'e') {
    return rawV;
  }
  if (typeAttr === 'b') {
    return rawV === '1' || rawV.toLowerCase() === 'true';
  }

  const num = Number(rawV);
  if (!Number.isFinite(num)) {
    return rawV;
  }
  if (dateStyles.has(styleIndex)) {
    return excelSerialToIsoDate(num);
  }
  return num;
}

function parseWorksheetRows(
  sheetXml: string,
  sharedStrings: readonly string[],
  dateStyles: ReadonlySet<number>
): IngestCellValue[][] {
  const rows: IngestCellValue[][] = [];
  const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  const cellRe = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;

  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(sheetXml)) !== null) {
    const rowAttrs = parseAttributes(rowMatch[1] ?? '');
    const rowBody = rowMatch[2] ?? '';
    const explicitRowIdx = rowAttrs.r ? Number(rowAttrs.r) - 1 : rows.length;
    const rowIndex = Number.isInteger(explicitRowIdx) && explicitRowIdx >= 0 ? explicitRowIdx : rows.length;

    while (rows.length <= rowIndex) {
      rows.push([]);
    }

    const rowCells = rows[rowIndex]!;
    cellRe.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;
    let fallbackCol = 0;

    while ((cellMatch = cellRe.exec(rowBody)) !== null) {
      const attrs = parseAttributes(cellMatch[1] ?? '');
      const inner = cellMatch[2] ?? '';
      const colIndex = attrs.r ? colRefToIndex(attrs.r) : fallbackCol;
      fallbackCol = colIndex + 1;

      while (rowCells.length <= colIndex) {
        rowCells.push(null);
      }

      const styleIndex = attrs.s ? Number(attrs.s) : 0;
      rowCells[colIndex] = parseCellValue(attrs.t, styleIndex, inner, sharedStrings, dateStyles);
    }
  }

  return rows;
}

export async function listXlsxSheets(
  input: ArrayBuffer | Uint8Array
): Promise<XlsxSheetInfo[]> {
  const bytes = toUint8Array(input);
  const entries = readZipEntries(bytes);
  const workbookXml = await readXmlEntry(bytes, entries, 'xl/workbook.xml');
  if (!workbookXml) {
    throw new IngestError('Invalid XLSX workbook: missing xl/workbook.xml.', 'xlsx');
  }
  const relsXml = await readXmlEntry(bytes, entries, 'xl/_rels/workbook.xml.rels');
  return parseWorkbookSheets(workbookXml, relsXml);
}

export async function parseXlsxBuffer(
  input: ArrayBuffer | Uint8Array,
  options?: XlsxParseOptions
): Promise<ParsedIngestTable> {
  assertNotAborted(options?.signal);
  const bytes = toUint8Array(input);
  const entries = readZipEntries(bytes);

  const workbookXml = await readXmlEntry(bytes, entries, 'xl/workbook.xml');
  if (!workbookXml) {
    throw new IngestError('Invalid XLSX workbook: missing xl/workbook.xml.', 'xlsx');
  }
  const relsXml = await readXmlEntry(bytes, entries, 'xl/_rels/workbook.xml.rels');
  const sheets = parseWorkbookSheets(workbookXml, relsXml);
  if (sheets.length === 0) {
    throw new IngestError('Invalid XLSX workbook: no worksheets found.', 'xlsx');
  }

  assertNotAborted(options?.signal);
  let targetSheet = sheets[0]!;
  if (options?.sheet !== undefined) {
    if (typeof options.sheet === 'number') {
      const byIndex = sheets[options.sheet];
      if (!byIndex) {
        throw new IngestError(`Worksheet index ${options.sheet} out of range.`, 'xlsx');
      }
      targetSheet = byIndex;
    } else {
      const byName = sheets.find((s) => s.name === options.sheet);
      if (!byName) {
        throw new IngestError(`Worksheet "${options.sheet}" not found.`, 'xlsx');
      }
      targetSheet = byName;
    }
  }

  const sheetXml = await readXmlEntry(bytes, entries, targetSheet.path);
  if (!sheetXml) {
    throw new IngestError(`Missing worksheet XML at "${targetSheet.path}".`, 'xlsx');
  }

  assertNotAborted(options?.signal);
  const [sstXml, stylesXml] = await Promise.all([
    readXmlEntry(bytes, entries, 'xl/sharedStrings.xml'),
    readXmlEntry(bytes, entries, 'xl/styles.xml'),
  ]);
  assertNotAborted(options?.signal);

  const sharedStrings = parseSharedStrings(sstXml);
  const dateStyles = parseDateStyleIndices(stylesXml);
  const rawRows = parseWorksheetRows(sheetXml, sharedStrings, dateStyles);

  return buildParsedTable(rawRows, {
    format: 'xlsx',
    headerRowIndex: options?.headerRowIndex ?? 0,
    skipEmptyRows: options?.skipEmptyRows ?? true,
    maxRows: options?.maxRows,
    sheetName: targetSheet.name,
    sheetNames: sheets.map((s) => s.name),
  });
}

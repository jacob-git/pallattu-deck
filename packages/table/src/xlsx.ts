import type {
  TableColumn,
  TableRow,
  TableXlsxExportOptions,
  TableXlsxSheetInput,
} from './types.js';
import {
  buildStoreZip,
  buildWorksheetData,
  createStyleRegistry,
  escapeXml,
  sanitizeSheetName,
  utf8Bytes,
} from './xlsx-core.js';

function deduplicateSheetName(
  rawName: string,
  usedNames: Set<string>,
  fallbackIndex: number
): string {
  const base = sanitizeSheetName(rawName || `Sheet${fallbackIndex}`);
  if (!usedNames.has(base)) {
    usedNames.add(base);
    return base;
  }
  for (let suffix = 2; suffix < 1000; suffix++) {
    const tag = ` (${suffix})`;
    const candidate = `${base.slice(0, Math.max(1, 31 - tag.length))}${tag}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
  }
  return `Sheet${fallbackIndex}`;
}

/**
 * Generates a self-contained, zero-dependency multi-sheet OpenXML (.xlsx) workbook
 * combining typed worksheets, deduplicated sheet names, and merged `<dxfs>` styles.
 */
export function toMultiSheetXlsx(
  sheets: TableXlsxSheetInput[],
  options: { escapeFormulas?: boolean } = {}
): Uint8Array {
  const normalizedSheets: TableXlsxSheetInput[] =
    sheets.length > 0 ? sheets : [{ name: 'Summary', rows: [], columns: [] }];
  const styles = createStyleRegistry();
  const usedNames = new Set<string>();
  const allDxfs: string[] = [];

  const builtSheets = normalizedSheets.map((sheet, idx) => {
    const safeName = deduplicateSheetName(sheet.name, usedNames, idx + 1);
    const ws = buildWorksheetData(
      sheet.rows,
      sheet.columns,
      styles,
      {
        escapeFormulas: options.escapeFormulas,
        ...sheet.options,
      },
      allDxfs.length
    );
    allDxfs.push(...ws.dxfs);
    return { name: safeName, xml: ws.sheetXml };
  });

  const dxfsXml = allDxfs.length > 0 ? `<dxfs count="${allDxfs.length}">${allDxfs.join('')}</dxfs>` : '';

  const sheetOverrides = builtSheets
    .map(
      (_, i) =>
        `  <Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${sheetOverrides}
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const sheetElements = builtSheets
    .map((s, i) => `    <sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('\n');

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${sheetElements}
  </sheets>
</workbook>`;

  const sheetRels = builtSheets
    .map(
      (_, i) =>
        `  <Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('\n');

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheetRels}
  <Relationship Id="rId${builtSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  return buildStoreZip([
    { name: '[Content_Types].xml', data: utf8Bytes(contentTypesXml) },
    { name: '_rels/.rels', data: utf8Bytes(rootRelsXml) },
    { name: 'xl/workbook.xml', data: utf8Bytes(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: utf8Bytes(workbookRelsXml) },
    { name: 'xl/styles.xml', data: utf8Bytes(styles.buildStylesXml(dxfsXml)) },
    ...builtSheets.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: utf8Bytes(s.xml),
    })),
  ]);
}

/**
 * Generates a self-contained, zero-dependency OpenXML (.xlsx) workbook with typed
 * numeric, per-column currency, percent, boolean, and date cells, optional grouped
 * headers (with merged cells), and optional totals row.
 */
export function toXlsx(
  rows: TableRow[],
  columns: TableColumn[],
  options: TableXlsxExportOptions = {}
): Uint8Array {
  const { sheetName, ...rest } = options;
  return toMultiSheetXlsx([{ name: sheetName ?? 'Table Export', rows, columns, options: rest }]);
}

export { buildXlsxConditionalFormatting } from './xlsx-conditional-format.js';
export type { TableXlsxExportOptions, TableXlsxSheetInput } from './types.js';

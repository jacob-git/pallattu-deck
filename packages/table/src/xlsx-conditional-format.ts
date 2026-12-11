import type { TableColumn, TableConditionalFormatRule, TableConditionalIconSet } from './types.js';

function escapeXml(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toArgbHex(color: string | undefined, fallback = 'FFFFFFFF'): string {
  if (!color) return fallback;
  const clean = color.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = clean[0]! + clean[0]!;
    const g = clean[1]! + clean[1]!;
    const b = clean[2]! + clean[2]!;
    return `FF${(r + g + b).toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `FF${clean.toUpperCase()}`;
  }
  return fallback;
}

function colIndexToLetter(index: number): string {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

const OOXML_ICON_SETS: Record<TableConditionalIconSet, string> = {
  arrows: '3Arrows',
  traffic: '3TrafficLights1',
  flags: '3Flags',
  check: '3Symbols2',
};

function formatFormulaLiteral(value: number | string | undefined): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

function buildRowExpressionFormula(
  rule: Extract<TableConditionalFormatRule, { kind: 'highlight' }>,
  colLetter: string,
  firstRow: number,
  lastRow: number
): string | null {
  const cellRef = `$${colLetter}${firstRow}`;
  const val = Array.isArray(rule.value) ? rule.value[0] : rule.value;
  switch (rule.operator) {
    case 'gt':
      return `${cellRef}>${formatFormulaLiteral(val)}`;
    case 'gte':
      return `${cellRef}>=${formatFormulaLiteral(val)}`;
    case 'lt':
      return `${cellRef}<${formatFormulaLiteral(val)}`;
    case 'lte':
      return `${cellRef}<=${formatFormulaLiteral(val)}`;
    case 'eq':
      return `${cellRef}=${formatFormulaLiteral(val)}`;
    case 'neq':
      return `${cellRef}<>${formatFormulaLiteral(val)}`;
    case 'between': {
      const lo = Array.isArray(rule.value) ? rule.value[0] : Number(rule.value ?? 0);
      const hi = Array.isArray(rule.value) ? rule.value[1] : Number(rule.valueEnd ?? 0);
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
      return `AND(${cellRef}>=${Math.min(lo, hi)},${cellRef}<=${Math.max(lo, hi)})`;
    }
    case 'contains':
      return `ISNUMBER(SEARCH(${formatFormulaLiteral(String(val ?? ''))},${cellRef}))`;
    case 'notContains':
      return `ISERROR(SEARCH(${formatFormulaLiteral(String(val ?? ''))},${cellRef}))`;
    case 'topN': {
      const n = Math.max(1, Math.floor(Number(val ?? 5) || 5));
      return `${cellRef}>=LARGE($${colLetter}$${firstRow}:$${colLetter}$${lastRow},${n})`;
    }
    case 'bottomN': {
      const n = Math.max(1, Math.floor(Number(val ?? 5) || 5));
      return `${cellRef}<=SMALL($${colLetter}$${firstRow}:$${colLetter}$${lastRow},${n})`;
    }
  }
}

export function buildXlsxConditionalFormatting(opts: {
  rules: TableConditionalFormatRule[] | undefined;
  columns: TableColumn[];
  firstDataRow: number;
  lastDataRow: number;
  dxfStartIndex?: number;
}): { worksheetXml: string; dxfsXml: string; dxfs: string[]; dxfCount: number } {
  const rules = opts.rules ?? [];
  if (rules.length === 0 || opts.columns.length === 0 || opts.lastDataRow < opts.firstDataRow) {
    return { worksheetXml: '', dxfsXml: '', dxfs: [], dxfCount: 0 };
  }

  const colIndexByKey = new Map(opts.columns.map((c, idx) => [c.key, idx]));
  const lastColLetter = colIndexToLetter(opts.columns.length - 1);
  const dxfs: string[] = [];
  const dxfStart = opts.dxfStartIndex ?? 0;
  const cfBlocks: string[] = [];
  let priority = 1;

  for (const rule of rules) {
    const colIdx = colIndexByKey.get(rule.columnKey);
    if (colIdx === undefined) continue;
    const colLetter = colIndexToLetter(colIdx);
    const colRange = `${colLetter}${opts.firstDataRow}:${colLetter}${opts.lastDataRow}`;

    if (rule.kind === 'highlight') {
      const dxfParts: string[] = [];
      if (rule.style.textColor || rule.style.bold || rule.style.italic) {
        const fontChildren = [
          rule.style.bold ? '<b/>' : '',
          rule.style.italic ? '<i/>' : '',
          rule.style.textColor ? `<color rgb="${toArgbHex(rule.style.textColor, 'FF0F172A')}"/>` : '',
        ].join('');
        dxfParts.push(`<font>${fontChildren}</font>`);
      }
      if (rule.style.backgroundColor) {
        dxfParts.push(
          `<fill><patternFill patternType="solid"><bgColor rgb="${toArgbHex(rule.style.backgroundColor)}"/></patternFill></fill>`
        );
      }
      const dxfId = dxfStart + dxfs.length;
      dxfs.push(`<dxf>${dxfParts.join('')}</dxf>`);

      if (rule.applyToRow) {
        const expr = buildRowExpressionFormula(rule, colLetter, opts.firstDataRow, opts.lastDataRow);
        if (!expr) continue;
        const rowSqref = `A${opts.firstDataRow}:${lastColLetter}${opts.lastDataRow}`;
        const stopAttr = rule.stopIfTrue ? ' stopIfTrue="1"' : '';
        cfBlocks.push(
          `<conditionalFormatting sqref="${rowSqref}"><cfRule type="expression" dxfId="${dxfId}" priority="${priority++}"${stopAttr}><formula>${escapeXml(expr)}</formula></cfRule></conditionalFormatting>`
        );
        continue;
      }

      const stopAttr = rule.stopIfTrue ? ' stopIfTrue="1"' : '';
      const rawVal = Array.isArray(rule.value) ? rule.value[0] : rule.value;

      if (rule.operator === 'contains' || rule.operator === 'notContains') {
        const needle = String(rawVal ?? '');
        const opAttr = rule.operator === 'contains' ? 'containsText' : 'notContains';
        const fn = rule.operator === 'contains' ? `NOT(ISERROR(SEARCH("${needle.replace(/"/g, '""')}",${colLetter}${opts.firstDataRow})))` : `ISERROR(SEARCH("${needle.replace(/"/g, '""')}",${colLetter}${opts.firstDataRow}))`;
        cfBlocks.push(
          `<conditionalFormatting sqref="${colRange}"><cfRule type="${opAttr}" dxfId="${dxfId}" priority="${priority++}" operator="${opAttr}" text="${escapeXml(needle)}"${stopAttr}><formula>${escapeXml(fn)}</formula></cfRule></conditionalFormatting>`
        );
      } else if (rule.operator === 'topN' || rule.operator === 'bottomN') {
        const n = Math.max(1, Math.floor(Number(rawVal ?? 5) || 5));
        const bottomAttr = rule.operator === 'bottomN' ? ' bottom="1"' : '';
        cfBlocks.push(
          `<conditionalFormatting sqref="${colRange}"><cfRule type="top10" dxfId="${dxfId}" priority="${priority++}" rank="${n}"${bottomAttr}${stopAttr}/></conditionalFormatting>`
        );
      } else if (rule.operator === 'between') {
        const lo = Array.isArray(rule.value) ? rule.value[0] : Number(rule.value ?? 0);
        const hi = Array.isArray(rule.value) ? rule.value[1] : Number(rule.valueEnd ?? 0);
        if (Number.isFinite(lo) && Number.isFinite(hi)) {
          cfBlocks.push(
            `<conditionalFormatting sqref="${colRange}"><cfRule type="cellIs" dxfId="${dxfId}" priority="${priority++}" operator="between"${stopAttr}><formula>${Math.min(lo, hi)}</formula><formula>${Math.max(lo, hi)}</formula></cfRule></conditionalFormatting>`
          );
        }
      } else {
        const opMap: Record<string, string> = {
          gt: 'greaterThan',
          gte: 'greaterThanOrEqual',
          lt: 'lessThan',
          lte: 'lessThanOrEqual',
          eq: 'equal',
          neq: 'notEqual',
        };
        const ooOp = opMap[rule.operator] ?? 'equal';
        const fLit = formatFormulaLiteral(rawVal);
        cfBlocks.push(
          `<conditionalFormatting sqref="${colRange}"><cfRule type="cellIs" dxfId="${dxfId}" priority="${priority++}" operator="${ooOp}"${stopAttr}><formula>${escapeXml(fLit)}</formula></cfRule></conditionalFormatting>`
        );
      }
      continue;
    }

    if (rule.kind === 'colorScale') {
      const cfvos: string[] = [
        rule.min !== undefined ? `<cfvo type="num" val="${rule.min}"/>` : '<cfvo type="min"/>',
      ];
      if (rule.colors.length === 3) {
        cfvos.push(
          rule.mid !== undefined ? `<cfvo type="num" val="${rule.mid}"/>` : '<cfvo type="percentile" val="50"/>'
        );
      }
      cfvos.push(
        rule.max !== undefined ? `<cfvo type="num" val="${rule.max}"/>` : '<cfvo type="max"/>'
      );
      const colorsXml = rule.colors.map((c) => `<color rgb="${toArgbHex(c)}"/>`).join('');
      cfBlocks.push(
        `<conditionalFormatting sqref="${colRange}"><cfRule type="colorScale" priority="${priority++}"><colorScale>${cfvos.join('')}${colorsXml}</colorScale></cfRule></conditionalFormatting>`
      );
      continue;
    }

    if (rule.kind === 'iconSet') {
      const iconName = OOXML_ICON_SETS[rule.iconSet] ?? '3Arrows';
      const reverseAttr = rule.reverse ? ' reverse="1"' : '';
      const cfvos = rule.thresholds
        ? `<cfvo type="percent" val="0"/><cfvo type="num" val="${Math.min(rule.thresholds[0], rule.thresholds[1])}"/><cfvo type="num" val="${Math.max(rule.thresholds[0], rule.thresholds[1])}"/>`
        : '<cfvo type="percent" val="0"/><cfvo type="percent" val="33"/><cfvo type="percent" val="67"/>';
      cfBlocks.push(
        `<conditionalFormatting sqref="${colRange}"><cfRule type="iconSet" priority="${priority++}"><iconSet iconSet="${iconName}"${reverseAttr}>${cfvos}</iconSet></cfRule></conditionalFormatting>`
      );
    }
  }

  const dxfsXml = dxfs.length > 0 ? `<dxfs count="${dxfs.length}">${dxfs.join('')}</dxfs>` : '';
  return { worksheetXml: cfBlocks.join(''), dxfsXml, dxfs, dxfCount: dxfs.length };
}

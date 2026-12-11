import { describe, expect, it } from 'vitest';
import {
  contrastTextForHex,
  evaluateCellConditionalFormat,
  prepareConditionalFormatContext,
  toXlsx,
  type TableColumn,
  type TableConditionalFormatRule,
  type TableRow,
} from '../src/index.js';
import { buildTableStateSnapshot } from '../src/table-state-helpers.js';
import { buildXlsxConditionalFormatting } from '../src/xlsx-conditional-format.js';

function readStoreZipEntries(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map<string, string>();
  let pos = 0;

  while (pos + 30 <= bytes.length) {
    if (view.getUint32(pos, true) !== 0x04034b50) break;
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

describe('@pallattu/table conditional formatting engine & XLSX export', () => {
  const columns: TableColumn[] = [
    { key: 'id', label: 'ID' },
    { key: 'account', label: 'Account' },
    { key: 'stage', label: 'Stage' },
    { key: 'revenue', label: 'Revenue', valueFormat: 'currency' },
    { key: 'score', label: 'Score' },
  ];

  const rows: TableRow[] = [
    { id: 'R1', account: 'Northstar', stage: 'Active', revenue: 120000, score: 92 },
    { id: 'R2', account: 'Meridian', stage: 'Risk Review', revenue: 35000, score: 28 },
    { id: 'R3', account: 'Harbor', stage: 'Expansion', revenue: 75000, score: 65 },
    { id: 'R4', account: 'Canyon', stage: 'Paused', revenue: 18000, score: 15 },
    { id: 'R5', account: 'Summit', stage: 'Active', revenue: 95000, score: 80 },
  ];

  it('evaluates highlight operators, applyToRow, stopIfTrue, color scales, WCAG contrast, and icon sets', () => {
    const rules: TableConditionalFormatRule[] = [
      {
        id: 'risk-row',
        kind: 'highlight',
        columnKey: 'stage',
        operator: 'contains',
        value: 'Risk',
        style: { backgroundColor: '#fee2e2', textColor: '#7f1d1d', bold: true },
        applyToRow: true,
        stopIfTrue: true,
      },
      {
        id: 'top2-rev',
        kind: 'highlight',
        columnKey: 'revenue',
        operator: 'topN',
        value: 2,
        style: { backgroundColor: '#dcfce7', bold: true },
      },
      {
        id: 'mid-band',
        kind: 'highlight',
        columnKey: 'revenue',
        operator: 'between',
        value: [50000, 90000],
        style: { backgroundColor: '#dbeafe', italic: true },
      },
      {
        id: 'score-scale',
        kind: 'colorScale',
        columnKey: 'score',
        colors: ['#f8fafc', '#1e3a8a'],
      },
      {
        id: 'score-icons',
        kind: 'iconSet',
        columnKey: 'score',
        iconSet: 'arrows',
      },
    ];

    const ctx = prepareConditionalFormatContext(rows, columns, rules);

    // Row R2 has stage='Risk Review' -> applyToRow & stopIfTrue hits account column too
    const riskAccount = evaluateCellConditionalFormat(rows[1]!, columns[1]!, 'Meridian', rules, ctx);
    expect(riskAccount?.matchedRuleIds).toEqual(['risk-row']);
    expect(riskAccount?.backgroundColor).toBe('#fee2e2');
    expect(riskAccount?.bold).toBe(true);

    // stopIfTrue prevents later highlight rules on R2 even if matched, and applies WCAG auto-contrast for dark blue
    expect(contrastTextForHex('#1e3a8a')).toBe('#f8fafc');
    expect(contrastTextForHex('#eff6ff')).toBe('#0f172a');

    // Top 2 revenue (120000, 95000) match top2-rev with auto-contrasted dark text
    const r1Rev = evaluateCellConditionalFormat(rows[0]!, columns[3]!, 120000, rules, ctx);
    expect(r1Rev?.matchedRuleIds).toContain('top2-rev');
    expect(r1Rev?.textColor).toBe('#0f172a');

    // Between [50000, 90000] matches R3 (75000)
    const r3Rev = evaluateCellConditionalFormat(rows[2]!, columns[3]!, 75000, rules, ctx);
    expect(r3Rev?.matchedRuleIds).toContain('mid-band');
    expect(r3Rev?.italic).toBe(true);

    // High score (92) gets light->dark blue interpolated background & light text + high arrow icon
    const r1Score = evaluateCellConditionalFormat(rows[0]!, columns[4]!, 92, rules, ctx);
    expect(r1Score?.backgroundColor).toBe('#1e3a8a');
    expect(r1Score?.textColor).toBe('#f8fafc');
    expect(r1Score?.icon?.tier).toBe('high');
    expect(r1Score?.icon?.symbol).toBe('▲');

    // Reversed iconSet swaps high and low
    const reversedRule: TableConditionalFormatRule = {
      id: 'rev-icons',
      kind: 'iconSet',
      columnKey: 'score',
      iconSet: 'traffic',
      thresholds: [30, 75],
      reverse: true,
    };
    const r1RevIcon = evaluateCellConditionalFormat(rows[0]!, columns[4]!, 92, [reversedRule], ctx);
    expect(r1RevIcon?.icon?.tier).toBe('low');
    expect(r1RevIcon?.icon?.symbol).toBe('○');
  });

  it('persists conditionalFormats in TableState snapshots and emits OpenXML conditionalFormatting + dxfs in .xlsx', () => {
    const rules: TableConditionalFormatRule[] = [
      {
        id: 'hl-gt',
        kind: 'highlight',
        columnKey: 'revenue',
        operator: 'gt',
        value: 80000,
        style: { backgroundColor: '#dcfce7', textColor: '#14532d', bold: true },
      },
      {
        id: 'hl-row',
        kind: 'highlight',
        columnKey: 'stage',
        operator: 'eq',
        value: 'Paused',
        style: { backgroundColor: '#fee2e2', italic: true },
        applyToRow: true,
      },
      {
        id: 'cs-3',
        kind: 'colorScale',
        columnKey: 'score',
        colors: ['#fee2e2', '#fef3c7', '#bbf7d0'],
      },
      {
        id: 'ic-flags',
        kind: 'iconSet',
        columnKey: 'score',
        iconSet: 'flags',
        thresholds: [35, 75],
      },
    ];

    const state = buildTableStateSnapshot({
      sorts: [],
      searchQuery: '',
      columnFilterValues: new Map(),
      filterExpression: null,
      columnOrder: columns.map((c) => c.key),
      columnWidths: new Map(),
      hiddenColumns: new Set(),
      pinnedColumns: new Map(),
      pinnedRowKeys: new Set(),
      rowOrder: [],
      selectedRowKeys: new Set(),
      calculatedColumns: [],
      options: { rows, columns, conditionalFormats: rules },
      selectionMode: 'explicit',
      excludedRowKeys: new Set(),
      focusedRowKey: null,
      collapsedGroups: new Set(),
      groupBy: undefined,
      pivotConfig: null,
      conditionalFormats: rules,
    });
    expect(state.conditionalFormats).toHaveLength(4);
    expect(state.conditionalFormats?.[0]?.id).toBe('hl-gt');

    const xlsxBytes = toXlsx(rows, columns, { conditionalFormats: rules });
    const entries = readStoreZipEntries(xlsxBytes);
    const sheetXml = entries.get('xl/worksheets/sheet1.xml') ?? '';
    const stylesXml = entries.get('xl/styles.xml') ?? '';

    expect(sheetXml).toContain('<conditionalFormatting sqref="D2:D6">');
    expect(sheetXml).toContain('<cfRule type="cellIs" dxfId="0" priority="1" operator="greaterThan"><formula>80000</formula></cfRule>');
    expect(sheetXml).toContain('<conditionalFormatting sqref="A2:E6">');
    expect(sheetXml).toContain('<cfRule type="expression" dxfId="1" priority="2"><formula>$C2=&quot;Paused&quot;</formula></cfRule>');
    expect(sheetXml).toContain('<cfRule type="colorScale" priority="3">');
    expect(sheetXml).toContain('<cfvo type="percentile" val="50"/>');
    expect(sheetXml).toContain('<iconSet iconSet="3Flags">');

    expect(stylesXml).toContain('<dxfs count="2">');
    expect(stylesXml).toContain('<bgColor rgb="FFDCFCE7"/>');
    expect(stylesXml).toContain('<color rgb="FF14532D"/>');

    // Empty rows guard
    expect(buildXlsxConditionalFormatting({ rules, columns, firstDataRow: 2, lastDataRow: 1 }).worksheetXml).toBe('');
  });
});

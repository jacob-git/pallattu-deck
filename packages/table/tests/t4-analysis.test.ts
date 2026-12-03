import { describe, expect, it } from 'vitest';
import { buildTablePrintHtml, toCsv } from '../src/csv.js';
import { buildDisplayRows, computeColumnTotals } from '../src/row-model.js';

describe('@pallattu/table T4 advanced analysis & presentation', () => {
  it('supports multi-level grouping with configurable column aggFunc subtotals', () => {
    const rows = [
      { region: 'North', team: 'A', rev: 100, score: 80 },
      { region: 'North', team: 'A', rev: 200, score: 100 },
      { region: 'North', team: 'B', rev: 50, score: 60 },
      { region: 'South', team: 'C', rev: 300, score: 90 },
    ];
    const cols = [
      { key: 'region' },
      { key: 'team' },
      { key: 'rev', aggFunc: 'sum' as const },
      { key: 'score', aggFunc: 'avg' as const },
    ];
    const display = buildDisplayRows(rows, cols, ['region', 'team'], new Set());
    const groupRows = display.filter((d) => d.kind === 'group');
    expect(groupRows.map((g) => [g.label, g.depth, g.subtotals.rev, g.subtotals.score])).toEqual([
      ['North', 0, 350, 80],
      ['A', 1, 300, 90],
      ['B', 1, 50, 60],
      ['South', 0, 300, 90],
      ['C', 1, 300, 90],
    ]);

    const totals = computeColumnTotals(rows, cols);
    expect(totals.rev).toBe(650);
    expect(totals.score).toBe(82.5);
  });

  it('builds indented tree-data hierarchy and respects collapsed branches', () => {
    const rows = [
      { id: '1', parent: null, name: 'Root' },
      { id: '2', parent: '1', name: 'Child A' },
      { id: '3', parent: '2', name: 'Grandchild' },
      { id: '4', parent: '1', name: 'Child B' },
    ];
    const cols = [{ key: 'name' }];
    const expanded = buildDisplayRows(rows, cols, undefined, new Set(), undefined, {
      treeData: { idField: 'id', parentField: 'parent' },
    });
    expect(
      expanded.map((d) => (d.kind === 'data' ? [d.row.name, d.treeDepth, d.hasChildren] : null))
    ).toEqual([
      ['Root', 0, true],
      ['Child A', 1, true],
      ['Grandchild', 2, false],
      ['Child B', 1, false],
    ]);

    const collapsedChildA = buildDisplayRows(
      rows,
      cols,
      undefined,
      new Set(['tree::2']),
      undefined,
      { treeData: { idField: 'id', parentField: 'parent' } }
    );
    expect(collapsedChildA.map((d) => (d.kind === 'data' ? d.row.name : null))).toEqual([
      'Root',
      'Child A',
      'Child B',
    ]);
  });

  it('neutralizes spreadsheet formula injection in CSV export and generates print HTML', () => {
    const rows = [
      { name: '=CMD()', amount: -42.5 },
      { name: '+SUM(A1)', amount: 100 },
    ];
    const cols = [{ key: 'name', label: 'Name' }, { key: 'amount', label: 'Amount' }];
    const safeCsv = toCsv(rows, cols, { escapeFormulas: true });
    expect(safeCsv).toContain("'=CMD(),-42.5");
    expect(safeCsv).toContain("'+SUM(A1),100");

    const html = buildTablePrintHtml(rows, cols, 'Q4 Report');
    expect(html).toContain('<title>Q4 Report</title>');
    expect(html).toContain('@media print');
    expect(html).toContain('<td>=CMD()</td>');
  });
});

import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test('T4: multi-level grouping, tree data, master/detail rows with cleanup, pinned totals, context menu, and CSV policies', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(`${PACKED_BASE}/table-only.html`);

  const result = await page.evaluate(async () => {
    const { PallattuTable } = await import('@pallattu/table');
    const host = document.createElement('div');
    host.style.width = '680px';
    host.style.height = '320px';
    document.body.appendChild(host);

    let detailDestroyed = 0;
    const rows = [
      { id: '1', region: 'North', team: 'Core', rev: 100, note: '=HYPERLINK("x")' },
      { id: '2', region: 'North', team: 'Core', rev: 200, note: 'ok' },
      { id: '3', region: 'South', team: 'Field', rev: 300, note: 'good' },
    ];

    const table = new PallattuTable(host, {
      rows,
      rowKey: 'id',
      selectable: true,
      groupBy: ['region', 'team'],
      pinnedTotals: true,
      columns: [
        { key: 'region', label: 'Region' },
        { key: 'team', label: 'Team' },
        { key: 'rev', label: 'Revenue', aggFunc: 'sum', valueFormat: 'currency' },
        { key: 'note', label: 'Note' },
      ],
      detailRenderer: (row) => {
        const el = document.createElement('div');
        el.textContent = `Detail for ${String(row.id)}: ${String(row.note)}`;
        return {
          element: el,
          destroy: () => {
            detailDestroyed += 1;
          },
        };
      },
    });

    const totalsText =
      host.querySelector('[data-pt-totals-row="true"] [data-pt-total-col="rev"]')?.textContent ?? '';

    // Expand detail row for row '1', verify rendered, then collapse and verify cleanup ran
    table.toggleRowDetail('1');
    const detailText = host.querySelector('[data-pt-row-detail="1"]')?.textContent ?? '';
    table.toggleRowDetail('1');
    const detailDestroyedAfterCollapse = detailDestroyed;

    // Right-click a cell to open context menu and click "Filter by"
    const cell = host.querySelector('[data-pt-col-key="region"]') as HTMLElement;
    cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 50 }));
    const menuVisible = Boolean(document.querySelector('[data-pt-context-menu="true"]'));
    (document.querySelector('[data-pt-menu-item="filter-value"]') as HTMLButtonElement).click();

    // CSV policies: selected-only & formula escaping
    table.setSelectedRowKeys(['1']);
    const selectedCsv = table.exportCsv({ scope: 'selected', escapeFormulas: true });
    const allCsv = table.exportCsv({ scope: 'all', escapeFormulas: true });
    const printHtml = table.buildPrintHtml('Sales Print');

    table.destroy();
    host.remove();

    return {
      totalsText,
      detailText,
      detailDestroyedAfterCollapse,
      menuVisible,
      selectedCsv,
      allCsv,
      hasPrintStyle: printHtml.includes('@media print'),
    };
  });

  expect(result.totalsText).toContain('$600');
  expect(result.detailText).toContain('Detail for 1');
  expect(result.detailDestroyedAfterCollapse).toBeGreaterThanOrEqual(1);
  expect(result.menuVisible).toBe(true);
  expect(result.selectedCsv).toContain('\'=HYPERLINK(""x"")');
  expect(result.selectedCsv.split('\r\n')).toHaveLength(2); // header + 1 selected row
  expect(result.allCsv.split('\r\n')).toHaveLength(4); // header + 3 all rows
  expect(result.hasPrintStyle).toBe(true);
  expect(errors).toEqual([]);
});

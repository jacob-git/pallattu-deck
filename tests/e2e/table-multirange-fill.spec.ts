import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Table Disjoint Cell Ranges, Overlap Deduplication, Fill Handle & Fill Across', () => {
  test('selects disjoint and overlapping cell ranges, verifies summary/TSV/chart input, and fills down & across via handle and keyboard respecting validation and read-only cells', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'multirange-fill-host';
      host.style.cssText = 'position:fixed;inset:0;height:360px;background:#fff;z-index:10000;';
      document.body.appendChild(host);

      const table = new PallattuTable(host, {
        rows: [
          { id: 'R1', q1: 10, q2: 20, q3: 30, locked: 99 },
          { id: 'R2', q1: 40, q2: 50, q3: 60, locked: 99 },
          { id: 'R3', q1: 70, q2: 80, q3: 90, locked: 99 },
          { id: 'R4', q1: 100, q2: 110, q3: 120, locked: 99 },
        ],
        rowKey: 'id',
        editable: true,
        searchable: false,
        exportable: false,
        columns: [
          { key: 'id', label: 'ID', width: 70, editable: false },
          { key: 'q1', label: 'Q1', width: 90, align: 'right', editable: true, editor: 'number' },
          {
            key: 'q2',
            label: 'Q2',
            width: 90,
            align: 'right',
            editable: true,
            editor: 'number',
            validate: (v) => (Number(v) <= 50 ? null : 'Q2 max is 50'),
          },
          { key: 'q3', label: 'Q3', width: 90, align: 'right', editable: true, editor: 'number' },
          { key: 'locked', label: 'Locked', width: 90, align: 'right', editable: false },
        ],
      });

      (window as unknown as Record<string, unknown>).__mrTable = table;
    });

    const host = page.locator('#multirange-fill-host');
    const grid = host.locator('[role="grid"]');

    // 1. Select two disjoint ranges: (R1:q1..R1:q2) and (R3:q1..R3:q2)
    // Values: R1 (10, 20) + R3 (70, 80) -> sum = 180, cellCount = 4
    await host.locator('[data-pt-row-key="R1"] [data-pt-col-key="q1"]').click();
    await host.locator('[data-pt-row-key="R1"] [data-pt-col-key="q2"]').click({ modifiers: ['Shift'] });
    await host.locator('[data-pt-row-key="R3"] [data-pt-col-key="q1"]').click({ modifiers: ['ControlOrMeta'] });
    await host.locator('[data-pt-row-key="R3"] [data-pt-col-key="q2"]').click({ modifiers: ['Shift'] });

    const disjoint = await page.evaluate(() => {
      const t = (window as unknown as Record<string, unknown>).__mrTable as {
        getSelectionSummary: () => { cellCount: number; numericCount: number; sum: number };
        copySelectionToTsv: () => string;
        getSelectedRangeData: () => { rowKeys: string[]; columnKeys: string[]; rows: Array<Record<string, unknown>> };
      };
      return {
        summary: t.getSelectionSummary(),
        tsv: t.copySelectionToTsv(),
        chartData: t.getSelectedRangeData(),
      };
    });

    expect(disjoint.summary.cellCount).toBe(4);
    expect(disjoint.summary.sum).toBe(180);
    expect(disjoint.tsv).toBe('10\t20\n70\t80');
    expect(disjoint.chartData.rowKeys).toEqual(['R1', 'R3']);
    expect(disjoint.chartData.columnKeys).toEqual(['q1', 'q2']);

    // 2. Overlapping ranges count each cell ONCE (set union, never double-counted)
    const overlap = await page.evaluate(() => {
      const t = (window as unknown as Record<string, unknown>).__mrTable as {
        setCellRanges: (r: Array<{ start: { rowKey: string; columnKey: string }; end: { rowKey: string; columnKey: string } }>) => void;
        getSelectionSummary: () => { cellCount: number; sum: number };
      };
      // Range 1: R1:q1..R2:q1 (10, 40); Range 2: R2:q1..R3:q1 (40, 70) -> R2:q1 overlaps!
      // Deduplicated union: 10 + 40 + 70 = 120, cellCount = 3
      t.setCellRanges([
        { start: { rowKey: 'R1', columnKey: 'q1' }, end: { rowKey: 'R2', columnKey: 'q1' } },
        { start: { rowKey: 'R2', columnKey: 'q1' }, end: { rowKey: 'R3', columnKey: 'q1' } },
      ]);
      return t.getSelectionSummary();
    });
    expect(overlap.cellCount).toBe(3);
    expect(overlap.sum).toBe(120);

    // 3. Fill across via Ctrl/Cmd+R on R4 (q1=100 -> q2, q3, locked):
    // q2 rejects 100 (validate max 50), q3 accepts 100, locked is read-only (stays 99)!
    await host.locator('[data-pt-row-key="R4"] [data-pt-col-key="q1"]').click();
    await host.locator('[data-pt-row-key="R4"] [data-pt-col-key="locked"]').click({ modifiers: ['Shift'] });
    await grid.focus();
    await grid.press('ControlOrMeta+r');

    const afterFillRight = await page.evaluate(() => {
      const t = (window as unknown as Record<string, unknown>).__mrTable as {
        getRows: () => Array<Record<string, unknown>>;
      };
      return t.getRows().find((r) => r.id === 'R4');
    });
    expect(afterFillRight).toMatchObject({ q1: 100, q2: 110, q3: 100, locked: 99 });

    // 4. Drag fill handle on R1:q1 (value 10) across to R1:q3 -> updates q2=10 (valid <=50) and q3=10
    await host.locator('[data-pt-row-key="R1"] [data-pt-col-key="q1"]').click();
    const handle = host.locator('[data-pt-fill-handle="true"]');
    await expect(handle).toBeVisible();
    const hBox = (await handle.boundingBox())!;
    const targetBox = (await host.locator('[data-pt-row-key="R1"] [data-pt-col-key="q3"]').boundingBox())!;

    await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + hBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2);
    await page.mouse.up();

    const afterHandleDrag = await page.evaluate(() => {
      const t = (window as unknown as Record<string, unknown>).__mrTable as {
        getRows: () => Array<Record<string, unknown>>;
      };
      return t.getRows().find((r) => r.id === 'R1');
    });
    expect(afterHandleDrag).toMatchObject({ q1: 10, q2: 10, q3: 10 });

    // 5. Fill down via Ctrl/Cmd+D on q1 (R1=10 -> R2, R3)
    await host.locator('[data-pt-row-key="R1"] [data-pt-col-key="q1"]').click();
    await host.locator('[data-pt-row-key="R3"] [data-pt-col-key="q1"]').click({ modifiers: ['Shift'] });
    await grid.focus();
    await grid.press('ControlOrMeta+d');

    const afterFillDown = await page.evaluate(() => {
      const t = (window as unknown as Record<string, unknown>).__mrTable as {
        getRows: () => Array<Record<string, unknown>>;
      };
      return t.getRows().map((r) => r.q1);
    });
    expect(afterFillDown).toEqual([10, 10, 10, 100]);
  });
});

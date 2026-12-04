import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Table GitHub Issue Regressions (#7-#13)', () => {
  test('#7 & #10: expanded remote group loads all 3 child blocks (25 children, blockSize 10) and Retry reissues failed group child request without dropping sibling', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'issue-7-10-host';
      host.style.cssText = 'position:fixed;inset:0;height:280px;background:#fff;z-index:10000;padding:8px;';
      document.body.appendChild(host);

      const northRows = Array.from({ length: 25 }, (_, i) => ({
        id: `N-${i + 1}`,
        region: 'North',
        amount: (i + 1) * 10,
      }));
      const southRows = [{ id: 'S-1', region: 'South', amount: 500 }];

      const log: Array<{ path?: string[]; startRow: number; endRow: number }> = [];
      let failSouthOnce = true;

      const table = new PallattuTable(host, {
        rows: [],
        rowKey: 'id',
        groupBy: ['region'],
        searchable: false,
        exportable: false,
        columns: [
          { key: 'id', label: 'ID', width: 120 },
          { key: 'region', label: 'Region', width: 100 },
          { key: 'amount', label: 'Amount', width: 100, align: 'right', aggFunc: 'sum' },
        ],
        remoteRowSource: {
          blockSize: 10,
          async getRows(req) {
            log.push({ path: req.groupPath, startRow: req.startRow, endRow: req.endRow });
            if (req.groupPath && req.groupPath.length === 1) {
              const region = req.groupPath[0]!;
              if (region === 'South') {
                if (failSouthOnce) {
                  failSouthOnce = false;
                  throw new Error('South shard failed');
                }
                return { rows: southRows, totalRows: southRows.length };
              }
              return {
                rows: northRows.slice(req.startRow, req.endRow),
                totalRows: northRows.length,
              };
            }
            return {
              rows: [],
              totalRows: 26,
              groups: [
                { groupKey: 'North', label: 'North', path: ['North'], childCount: 25, aggregates: { amount: 3250 } },
                { groupKey: 'South', label: 'South', path: ['South'], childCount: 1, aggregates: { amount: 500 } },
              ],
            };
          },
        },
      });

      (window as any).__issue710 = { table, log };
    });

    const host = page.locator('#issue-7-10-host');
    await expect(host).toContainText('North (25)');
    await expect(host).toContainText('South (1)');

    // Expand North and scroll down to reach child 25 (N-25) across 3 blocks
    await host.locator('[role="row"]', { hasText: 'North (25)' }).click();
    await expect(host).toContainText('N-1');

    const grid = host.locator('[role="grid"]');
    await grid.evaluate((el) => {
      el.scrollTop = 420;
      el.dispatchEvent(new Event('scroll'));
    });
    await expect(host).toContainText('N-15');

    await grid.evaluate((el) => {
      el.scrollTop = 950;
      el.dispatchEvent(new Event('scroll'));
    });
    await expect(host).toContainText('N-25');

    // Expand South (fails once) -> Retry -> S-1 renders while North remains cached
    await host.locator('[role="row"]', { hasText: 'South (1)' }).click();
    await expect(host).toContainText('South shard failed');
    await host.getByRole('button', { name: 'Retry' }).click();
    await expect(host).toContainText('S-1');

    const log = await page.evaluate(() => (window as any).__issue710.log);
    const northBlocks = log
      .filter((r: any) => r.path?.[0] === 'North')
      .map((r: any) => [r.startRow, r.endRow]);
    expect(northBlocks).toEqual([
      [0, 10],
      [10, 20],
      [20, 30],
    ]);
    const southCalls = log.filter((r: any) => r.path?.[0] === 'South');
    expect(southCalls).toHaveLength(2);
  });

  test('#8 & #9: browser DOMParser validates XLSX XML with control chars and EUR/USD currency formats', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    const parsed = await page.evaluate(async () => {
      const { toXlsx } = await import('/packages/table/src/index.ts');
      const bytes = toXlsx(
        [{ id: '1', note: 'Before\u0000After\u0007End', eur: 12, usd: 25 }],
        [
          { key: 'note', label: 'Note\u0000Col' },
          { key: 'eur', label: 'EUR', valueFormat: { type: 'currency', currency: 'EUR' }, aggFunc: 'sum' },
          { key: 'usd', label: 'USD', valueFormat: { type: 'currency', currency: 'USD' }, aggFunc: 'sum' },
        ],
        { includeTotals: true }
      );

      // Extract store-mode ZIP entries
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const dec = new TextDecoder();
      const files: Record<string, string> = {};
      let pos = 0;
      while (pos + 30 <= bytes.length && view.getUint32(pos, true) === 0x04034b50) {
        const size = view.getUint32(pos + 22, true);
        const nameLen = view.getUint16(pos + 26, true);
        const extraLen = view.getUint16(pos + 28, true);
        const name = dec.decode(bytes.subarray(pos + 30, pos + 30 + nameLen));
        const start = pos + 30 + nameLen + extraLen;
        files[name] = dec.decode(bytes.subarray(start, start + size));
        pos = start + size;
      }

      const parser = new DOMParser();
      const sheetDoc = parser.parseFromString(files['xl/worksheets/sheet1.xml']!, 'application/xml');
      const stylesDoc = parser.parseFromString(files['xl/styles.xml']!, 'application/xml');
      return {
        sheetErrors: sheetDoc.querySelectorAll('parsererror').length,
        stylesErrors: stylesDoc.querySelectorAll('parsererror').length,
        sheetText: sheetDoc.documentElement.textContent ?? '',
        stylesXml: files['xl/styles.xml']!,
      };
    });

    expect(parsed.sheetErrors).toBe(0);
    expect(parsed.stylesErrors).toBe(0);
    expect(parsed.sheetText).toContain('BeforeAfterEnd');
    expect(parsed.sheetText).toContain('NoteCol');
    expect(parsed.stylesXml).toContain('€');
    expect(parsed.stylesXml).toContain('$');
  });

  test('#11: keyboard navigation scrolls variable-height rows cleanly into the visible grid body', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'issue-11-host';
      host.style.cssText = 'position:fixed;inset:0;height:260px;background:#fff;z-index:10000;padding:8px;';
      document.body.appendChild(host);

      const rows = Array.from({ length: 12 }, (_, i) => ({ id: `r${i + 1}`, name: `Row ${i + 1}` }));
      new PallattuTable(host, {
        rows,
        rowKey: 'id',
        searchable: false,
        exportable: false,
        getRowHeight: (_row, idx) => (idx % 2 === 0 ? 90 : 60),
        columns: [
          { key: 'id', label: 'ID', width: 90 },
          { key: 'name', label: 'Name', width: 160 },
        ],
      });
    });

    const host = page.locator('#issue-11-host');
    const grid = host.locator('[role="grid"]');
    await grid.focus();

    // Navigate down from unfocused (-1) to index 8 (r9) via 9 ArrowDown presses
    for (let i = 0; i < 9; i++) {
      await grid.press('ArrowDown');
    }

    const downBounds = await host.evaluate((el) => {
      const scroller = el.querySelector('[role="grid"]')!;
      const header = el.querySelector('[role="rowgroup"]')!;
      const focused = el.querySelector('[data-pt-row-key="r9"]')!;
      const sRect = scroller.getBoundingClientRect();
      const hRect = header.getBoundingClientRect();
      const fRect = focused.getBoundingClientRect();
      return {
        bodyTop: hRect.bottom,
        bodyBottom: sRect.bottom,
        rowTop: fRect.top,
        rowBottom: fRect.bottom,
      };
    });
    expect(downBounds.rowTop).toBeGreaterThanOrEqual(downBounds.bodyTop - 2);
    expect(downBounds.rowBottom).toBeLessThanOrEqual(downBounds.bodyBottom + 2);

    // Navigate back up 8 rows from index 8 (r9) to index 0 (r1)
    for (let i = 0; i < 8; i++) {
      await grid.press('ArrowUp');
    }
    const upBounds = await host.evaluate((el) => {
      const scroller = el.querySelector('[role="grid"]')!;
      const header = el.querySelector('[role="rowgroup"]')!;
      const focused = el.querySelector('[data-pt-row-key="r1"]')!;
      const sRect = scroller.getBoundingClientRect();
      const hRect = header.getBoundingClientRect();
      const fRect = focused.getBoundingClientRect();
      return {
        bodyTop: hRect.bottom,
        bodyBottom: sRect.bottom,
        rowTop: fRect.top,
        rowBottom: fRect.bottom,
      };
    });
    expect(upBounds.rowTop).toBeGreaterThanOrEqual(upBounds.bodyTop - 2);
    expect(upBounds.rowBottom).toBeLessThanOrEqual(upBounds.bodyBottom + 2);
  });

  test('#12: scrolling a long rowSpan anchor out of view keeps covered cells hidden and shows first row after span', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'issue-12-host';
      host.style.cssText = 'position:fixed;inset:0;height:220px;background:#fff;z-index:10000;padding:8px;';
      document.body.appendChild(host);

      const rows = Array.from({ length: 25 }, (_, i) => ({
        id: `s${i}`,
        group: i === 0 ? 'Region-Anchor' : i < 20 ? `Hidden-${i}` : 'After-Span',
        item: `Item ${i}`,
      }));

      new PallattuTable(host, {
        rows,
        rowKey: 'id',
        overscan: 2,
        searchable: false,
        exportable: false,
        columns: [
          { key: 'group', label: 'Group', width: 150, rowSpan: (_r, idx) => (idx === 0 ? 20 : 1) },
          { key: 'item', label: 'Item', width: 150 },
        ],
      });
    });

    const host = page.locator('#issue-12-host');
    const grid = host.locator('[role="grid"]');
    await expect(host).toContainText('Region-Anchor');

    // Scroll into the middle of the 20-row span so anchor row 0 leaves the rendered window
    await grid.evaluate((el) => {
      el.scrollTop = 380;
      el.dispatchEvent(new Event('scroll'));
    });

    const midText = await host.evaluate((el) => {
      const visibleCells = Array.from(el.querySelectorAll('[data-pt-col-key="group"]')).filter(
        (c) => (c as HTMLElement).style.visibility !== 'hidden'
      );
      return visibleCells.map((c) => c.textContent?.trim() ?? '');
    });
    expect(midText).toContain('Region-Anchor');
    expect(midText.some((t) => t.startsWith('Hidden-'))).toBe(false);

    // Scroll to row 20 (first row after span) -> After-Span is visible
    await grid.evaluate((el) => {
      el.scrollTop = 700;
      el.dispatchEvent(new Event('scroll'));
    });
    await expect(host).toContainText('After-Span');

    // Scroll back to top -> Region-Anchor still clean, no Hidden-* exposed
    await grid.evaluate((el) => {
      el.scrollTop = 0;
      el.dispatchEvent(new Event('scroll'));
    });
    const topText = await host.evaluate((el) => {
      const visibleCells = Array.from(el.querySelectorAll('[data-pt-col-key="group"]')).filter(
        (c) => (c as HTMLElement).style.visibility !== 'hidden'
      );
      return visibleCells.map((c) => c.textContent?.trim() ?? '');
    });
    expect(topText).toContain('Region-Anchor');
    expect(topText.some((t) => t.startsWith('Hidden-'))).toBe(false);
  });

  test('#13: clipboard TSV and selection summaries include derived valueGetter columns', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    const result = await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;inset:0;height:240px;background:#fff;z-index:10000;';
      document.body.appendChild(host);

      const table = new PallattuTable(host, {
        rows: [
          { id: '1', revenue: 100, cost: 90 }, // derived margin = 10
          { id: '2', revenue: 100, cost: 80 }, // derived margin = 20
        ],
        rowKey: 'id',
        searchable: false,
        exportable: false,
        columns: [
          { key: 'revenue', label: 'Revenue', width: 100 },
          {
            key: 'margin',
            label: 'Margin',
            width: 100,
            valueGetter: (r) => Number(r.revenue) - Number(r.cost),
          },
        ],
      });

      // Select derived margin cells (10 and 20)
      table.setCellRange(
        { rowKey: '1', columnKey: 'margin' },
        { rowKey: '2', columnKey: 'margin' }
      );
      const derivedSummary = table.getSelectionSummary();
      const derivedTsv = table.copySelectionToTsv();

      // Select mixed stored (100, 100) + derived (10, 20) -> sum = 230
      table.setCellRange(
        { rowKey: '1', columnKey: 'revenue' },
        { rowKey: '2', columnKey: 'margin' }
      );
      const mixedSummary = table.getSelectionSummary();
      const mixedTsv = table.copySelectionToTsv();

      table.destroy();
      host.remove();
      return { derivedSummary, derivedTsv, mixedSummary, mixedTsv };
    });

    expect(result.derivedSummary.cellCount).toBe(2);
    expect(result.derivedSummary.numericCount).toBe(2);
    expect(result.derivedSummary.sum).toBe(30);
    expect(result.derivedTsv).toBe('10\n20');

    expect(result.mixedSummary.cellCount).toBe(4);
    expect(result.mixedSummary.numericCount).toBe(4);
    expect(result.mixedSummary.sum).toBe(230);
    expect(result.mixedTsv).toBe('100\t10\n100\t20');
  });

  test('#12 follow-up: clicking or editing a scrolled-past merged cell targets the anchor row', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'issue-12-actions-host';
      host.style.cssText = 'position:fixed;inset:0;height:220px;background:#fff;z-index:10000;';
      document.body.appendChild(host);

      const rows = Array.from({ length: 24 }, (_, i) => ({
        id: `r${i}`,
        merged: i === 0 ? 'anchor' : `covered${i}`,
        label: `Row ${i}`,
      }));

      const table = new PallattuTable(host, {
        rows,
        rowKey: 'id',
        searchable: false,
        exportable: false,
        columns: [
          {
            key: 'merged',
            label: 'Merged',
            width: 140,
            editable: true,
            rowSpan: (_row, idx) => (idx === 0 ? 20 : 1),
          },
          { key: 'label', label: 'Label', width: 140 },
        ],
      });
      (window as unknown as Record<string, unknown>).__issue12Table = table;
    });

    const host = page.locator('#issue-12-actions-host');
    const grid = host.locator('[role="grid"]');

    // Scroll anchor row (index 0) well above the rendered overscan window
    await grid.evaluate((el) => {
      el.scrollTop = 360;
      el.dispatchEvent(new Event('scroll'));
    });

    // Click the visible continued merged cell labeled "anchor"
    const visibleMergedCell = host.locator('[data-pt-col-key="merged"]', { hasText: 'anchor' }).first();
    await expect(visibleMergedCell).toBeVisible();
    await visibleMergedCell.click();

    const copyAndActive = await page.evaluate(() => {
      const table = (window as unknown as Record<string, unknown>).__issue12Table as {
        copySelectionToTsv: () => string;
        getSelectedCellRange: () => Array<{ rowKey: string; columnKey: string }>;
      };
      return {
        tsv: table.copySelectionToTsv(),
        range: table.getSelectedCellRange(),
      };
    });
    expect(copyAndActive.tsv).toBe('anchor');
    expect(copyAndActive.range).toEqual([{ rowKey: 'r0', columnKey: 'merged' }]);

    // Double-clicking the continued merged cell edits the anchor row value
    await visibleMergedCell.dblclick();
    const editorInput = host.locator('[role="grid"] input').first();
    await expect(editorInput).toBeVisible();
    await expect(editorInput).toHaveValue('anchor');
    await editorInput.fill('anchor-updated');
    await editorInput.press('Enter');

    const editedAnchor = await page.evaluate(() => {
      const table = (window as unknown as Record<string, unknown>).__issue12Table as {
        copySelectionToTsv: () => string;
        getRows: () => Array<Record<string, unknown>>;
      };
      const rows = table.getRows();
      return {
        tsv: table.copySelectionToTsv(),
        anchorVal: rows[0]?.merged,
        covered8Val: rows[8]?.merged,
      };
    });
    expect(editedAnchor.tsv).toBe('anchor-updated');
    expect(editedAnchor.anchorVal).toBe('anchor-updated');
    expect(editedAnchor.covered8Val).toBe('covered8');
  });

  test('#7 follow-up: tall viewport fetches all visible child blocks on expand and empty group has no loading placeholder', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 1200 });
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'issue-7-tall-host';
      host.style.cssText = 'position:fixed;inset:0;height:1200px;background:#fff;z-index:10000;';
      document.body.appendChild(host);

      const allNorth = Array.from({ length: 25 }, (_, i) => ({
        id: `N-${i + 1}`,
        region: 'North',
        revenue: (i + 1) * 10,
      }));

      new PallattuTable(host, {
        rows: [],
        rowKey: 'id',
        searchable: false,
        exportable: false,
        groupBy: ['region'],
        columns: [
          { key: 'id', label: 'ID', width: 100 },
          { key: 'region', label: 'Region', width: 100 },
          { key: 'revenue', label: 'Revenue', width: 100, align: 'right' },
        ],
        remoteRowSource: {
          blockSize: 10,
          async getRows(req) {
            if (!req.groupPath || req.groupPath.length === 0) {
              return {
                rows: [],
                totalRows: 25,
                groups: [
                  { groupKey: 'region=North', path: ['North'], label: 'North', childCount: 25 },
                  { groupKey: 'region=Empty', path: ['Empty'], label: 'Empty', childCount: 0 },
                ],
              };
            }
            if (req.groupPath[0] === 'Empty') {
              return { rows: [], totalRows: 0 };
            }
            return {
              rows: allNorth.slice(req.startRow, req.endRow),
              totalRows: allNorth.length,
            };
          },
        },
      });
    });

    const host = page.locator('#issue-7-tall-host');
    await expect(host).toContainText('North');
    await expect(host).toContainText('Empty');

    // Expand North (25 rows, blockSize 10) in a 1200px tall viewport (no scrollbar):
    // all 3 blocks must load automatically without any scroll event
    await host.locator('[role="row"][aria-expanded]', { hasText: 'North' }).click();
    await expect(host).toContainText('N-1');
    await expect(host).toContainText('N-15');
    await expect(host).toContainText('N-25');
    await expect(host.locator('[data-pt-row-loading="true"]')).toHaveCount(0);

    // Expand Empty (0 children): must NOT leave a permanent "Loading row 1..." placeholder
    await host.locator('[role="row"][aria-expanded]', { hasText: 'Empty' }).click();
    await expect(host.locator('[data-pt-row-loading="true"]')).toHaveCount(0);
    await expect(host).not.toContainText('Loading row');
  });

  test('#13 follow-up: clipboard TSV and selection summaries resolve derived columns on loaded remote rows', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'issue-13-remote-host';
      host.style.cssText = 'position:fixed;inset:0;height:260px;background:#fff;z-index:10000;';
      document.body.appendChild(host);

      const remoteRows = [
        { id: 'rem-1', revenue: 100, cost: 90 }, // derived margin = 10
        { id: 'rem-2', revenue: 150, cost: 120 }, // derived margin = 30
      ];

      const table = new PallattuTable(host, {
        rows: [],
        rowKey: 'id',
        searchable: false,
        exportable: false,
        columns: [
          { key: 'revenue', label: 'Revenue', width: 100 },
          {
            key: 'margin',
            label: 'Margin',
            width: 100,
            valueGetter: (r) => Number(r.revenue) - Number(r.cost),
          },
        ],
        remoteRowSource: {
          blockSize: 10,
          async getRows(req) {
            return {
              rows: remoteRows.slice(req.startRow, req.endRow),
              totalRows: remoteRows.length,
            };
          },
        },
      });
      (window as unknown as Record<string, unknown>).__issue13RemoteTable = table;
    });

    const host = page.locator('#issue-13-remote-host');
    await expect(host).toContainText('100');
    await expect(host).toContainText('10');

    // Click the derived margin cell on the first loaded remote row
    const marginCell = host.locator('[data-pt-row-key="rem-1"] [data-pt-col-key="margin"]');
    await marginCell.click();

    const single = await page.evaluate(() => {
      const table = (window as unknown as Record<string, unknown>).__issue13RemoteTable as {
        copySelectionToTsv: () => string;
        getSelectionSummary: () => { cellCount: number; numericCount: number; sum: number };
      };
      return {
        tsv: table.copySelectionToTsv(),
        summary: table.getSelectionSummary(),
      };
    });
    expect(single.tsv).toBe('10');
    expect(single.summary.cellCount).toBe(1);
    expect(single.summary.numericCount).toBe(1);
    expect(single.summary.sum).toBe(10);

    // Shift-click second remote row's margin cell -> range sum = 40, TSV = "10\n30"
    await host
      .locator('[data-pt-row-key="rem-2"] [data-pt-col-key="margin"]')
      .click({ modifiers: ['Shift'] });
    const multi = await page.evaluate(() => {
      const table = (window as unknown as Record<string, unknown>).__issue13RemoteTable as {
        copySelectionToTsv: () => string;
        getSelectionSummary: () => { cellCount: number; numericCount: number; sum: number };
      };
      return {
        tsv: table.copySelectionToTsv(),
        summary: table.getSelectionSummary(),
      };
    });
    expect(multi.tsv).toBe('10\n30');
    expect(multi.summary.cellCount).toBe(2);
    expect(multi.summary.sum).toBe(40);
  });
});

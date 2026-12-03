import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('GitHub issue regressions (#1 through #6)', () => {
  test('#1: editing and pasting after sorting rows without IDs targets the intended record including offscreen rows', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(`${PACKED_BASE}/table-only.html`);

    const result = await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');
      const host = document.createElement('div');
      host.style.width = '600px';
      host.style.height = '220px';
      document.body.appendChild(host);

      const rows = [
        { name: 'A', value: 20 },
        { name: 'B', value: 10 },
        ...Array.from({ length: 20 }, (_, i) => ({ name: `Mid-${i}`, value: 30 + i })),
        { name: 'Z', value: 5 },
      ];

      const table = new PallattuTable(host, {
        rows,
        editable: true,
        selectable: true,
        columns: [
          { key: 'name', label: 'Name', editable: false },
          { key: 'value', label: 'Value', editor: 'number', editable: true },
        ],
      });

      // Sort ascending by value -> order becomes Z (5), B (10), A (20), Mid-0..Mid-19
      table.setSorts([{ key: 'value', direction: 'asc' }]);

      // First visible row is Z (__row_22), second is B (__row_1)
      const rowEls = host.querySelectorAll('[role="row"][data-pt-row-key]');
      const firstRowEl = rowEls[0] as HTMLElement;
      const firstRowKey = firstRowEl.getAttribute('data-pt-row-key')!;
      const secondRowEl = rowEls[1] as HTMLElement;
      const secondRowKey = secondRowEl.getAttribute('data-pt-row-key')!;

      // Edit B via pasteTsv after selecting B's value cell
      table.setCellRange(
        { rowKey: secondRowKey, columnKey: 'value' },
        { rowKey: secondRowKey, columnKey: 'value' }
      );
      await table.pasteTsv('99');

      const afterPaste = table.getRows();
      const aAfterPaste = afterPaste.find((r) => r.name === 'A')!.value;
      const bAfterPaste = afterPaste.find((r) => r.name === 'B')!.value;
      const zAfterPaste = afterPaste.find((r) => r.name === 'Z')!.value;

      // Undo should restore B to 10 without touching A
      await table.undoEdit();
      const bAfterUndo = table.getRows().find((r) => r.name === 'B')!.value;
      const aAfterUndo = table.getRows().find((r) => r.name === 'A')!.value;

      // Redo should restore B to 99
      await table.redoEdit();
      const bAfterRedo = table.getRows().find((r) => r.name === 'B')!.value;

      // Fill down from currently visible row 0 (Z, value 5) to row 1 (A, value 20)
      // (B moved to the end after becoming 99 due to ascending sort)
      const currentRows = host.querySelectorAll('[role="row"][data-pt-row-key]');
      const topKey = (currentRows[0] as HTMLElement).getAttribute('data-pt-row-key')!;
      const nextKey = (currentRows[1] as HTMLElement).getAttribute('data-pt-row-key')!;
      table.setCellRange(
        { rowKey: topKey, columnKey: 'value' },
        { rowKey: nextKey, columnKey: 'value' }
      );
      await table.fillDown();
      const aAfterFill = table.getRows().find((r) => r.name === 'A')!.value;
      const offscreenRowValue = table.getRows().find((r) => r.name === 'Mid-19')!.value;

      table.destroy();
      host.remove();

      return {
        firstRowKey,
        secondRowKey,
        aAfterPaste,
        bAfterPaste,
        zAfterPaste,
        bAfterUndo,
        aAfterUndo,
        bAfterRedo,
        aAfterFill,
        offscreenRowValue,
      };
    });

    expect(result.firstRowKey).toBe('__row_22');
    expect(result.secondRowKey).toBe('__row_1');
    expect(result.aAfterPaste).toBe(20);
    expect(result.bAfterPaste).toBe(99);
    expect(result.zAfterPaste).toBe(5);
    expect(result.bAfterUndo).toBe(10);
    expect(result.aAfterUndo).toBe(20);
    expect(result.bAfterRedo).toBe(99);
    expect(result.aAfterFill).toBe(5);
    expect(result.offscreenRowValue).toBe(49);
    expect(errors).toEqual([]);
  });

  test('#2: rejected async table save does not roll back unrelated or newer accepted edits, and setRows/destroy invalidate stale saves', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(`${PACKED_BASE}/table-only.html`);

    const result = await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');

      const runScenario = async (mutateRows: boolean) => {
        const host = document.createElement('div');
        host.style.width = '500px';
        host.style.height = '200px';
        document.body.appendChild(host);

        const deferreds: Array<{ resolve: (v: boolean) => void; reject: (e: Error) => void }> = [];
        const table = new PallattuTable(host, {
          rows: [
            { id: 'a', value: 1 },
            { id: 'b', value: 2 },
          ],
          rowKey: 'id',
          editable: true,
          mutateRows,
          columns: [
            { key: 'id', label: 'ID', editable: false },
            { key: 'value', label: 'Value', editor: 'number', editable: true },
          ],
          onBeforeEditCommit: () =>
            new Promise<boolean>((resolve, reject) => {
              deferreds.push({ resolve, reject });
            }),
        });

        // 1. Start edit a -> 10 (pending), then b -> 20 (accepted), then reject a -> 10
        const p1 = table.commitCellChanges([
          { rowKey: 'a', columnKey: 'value', previousValue: 1, nextValue: 10, row: { id: 'a', value: 1 } },
        ]);
        const p2 = table.commitCellChanges([
          { rowKey: 'b', columnKey: 'value', previousValue: 2, nextValue: 20, row: { id: 'b', value: 2 } },
        ]);
        deferreds[1]!.resolve(true);
        await p2;
        deferreds[0]!.reject(new Error('Save A failed'));
        await p1;

        const afterConcurrent = table.getRows().map((r) => ({ id: r.id, value: r.value }));

        // 2a. Overlapping edits both rejected (reject 1st then 2nd): 1 -> 10 -> 20 => must return to 1
        const r1 = table.commitCellChanges([
          { rowKey: 'a', columnKey: 'value', previousValue: 1, nextValue: 10, row: { id: 'a', value: 1 } },
        ]);
        const r2 = table.commitCellChanges([
          { rowKey: 'a', columnKey: 'value', previousValue: 10, nextValue: 20, row: { id: 'a', value: 10 } },
        ]);
        deferreds[2]!.reject(new Error('Reject 1st'));
        await r1;
        deferreds[3]!.reject(new Error('Reject 2nd'));
        await r2;
        const afterBothRejectedOrder12 = table.getRows().find((r) => r.id === 'a')!.value;

        // 2b. Overlapping edits both rejected (reject 2nd then 1st): 1 -> 10 -> 20 => must return to 1
        const r3 = table.commitCellChanges([
          { rowKey: 'a', columnKey: 'value', previousValue: 1, nextValue: 10, row: { id: 'a', value: 1 } },
        ]);
        const r4 = table.commitCellChanges([
          { rowKey: 'a', columnKey: 'value', previousValue: 10, nextValue: 20, row: { id: 'a', value: 10 } },
        ]);
        deferreds[5]!.reject(new Error('Reject 2nd first'));
        await r4;
        deferreds[4]!.reject(new Error('Reject 1st second'));
        await r3;
        const afterBothRejectedOrder21 = table.getRows().find((r) => r.id === 'a')!.value;

        // 2c. Overlapping edit on same cell: a -> 15 (pending), a -> 30 (accepted), reject a -> 15, then undo
        // Undo MUST restore 1 (the last accepted value), never the rejected 15!
        const p3 = table.commitCellChanges([
          { rowKey: 'a', columnKey: 'value', previousValue: 1, nextValue: 15, row: { id: 'a', value: 1 } },
        ]);
        const p4 = table.commitCellChanges([
          { rowKey: 'a', columnKey: 'value', previousValue: 15, nextValue: 30, row: { id: 'a', value: 15 } },
        ]);
        deferreds[7]!.resolve(true);
        await p4;
        deferreds[6]!.reject(new Error('Stale A failed'));
        await p3;

        const afterSameCell = table.getRows().map((r) => ({ id: r.id, value: r.value }));

        // Undo the accepted 1 -> 30 edit (approve undo save)
        const undoPromise = table.undoEdit();
        deferreds[8]!.resolve(true);
        await undoPromise;
        const afterUndoAccepted = table.getRows().find((r) => r.id === 'a')!.value;

        // 3. setRows() invalidates a pending save
        const p5 = table.commitCellChanges([
          { rowKey: 'a', columnKey: 'value', previousValue: 1, nextValue: 99, row: { id: 'a', value: 1 } },
        ]);
        table.setRows([
          { id: 'a', value: 500 },
          { id: 'b', value: 600 },
        ]);
        deferreds[9]!.reject(new Error('Should be ignored after setRows'));
        await p5;

        const afterSetRows = table.getRows().map((r) => ({ id: r.id, value: r.value }));

        table.destroy();
        host.remove();
        return {
          afterConcurrent,
          afterBothRejectedOrder12,
          afterBothRejectedOrder21,
          afterSameCell,
          afterUndoAccepted,
          afterSetRows,
        };
      };

      const cow = await runScenario(false);
      const mut = await runScenario(true);
      return { cow, mut };
    });

    for (const mode of [result.cow, result.mut]) {
      expect(mode.afterConcurrent).toEqual([
        { id: 'a', value: 1 },
        { id: 'b', value: 20 },
      ]);
      expect(mode.afterBothRejectedOrder12).toBe(1);
      expect(mode.afterBothRejectedOrder21).toBe(1);
      expect(mode.afterSameCell).toEqual([
        { id: 'a', value: 30 },
        { id: 'b', value: 20 },
      ]);
      expect(mode.afterUndoAccepted).toBe(1);
      expect(mode.afterSetRows).toEqual([
        { id: 'a', value: 500 },
        { id: 'b', value: 600 },
      ]);
    }
    expect(errors).toEqual([]);
  });

  test('#3, #4, #5: studio async-to-local transition, column visibility preserving settings, and chart X-field preserving split grouping', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(`${PACKED_BASE}/studio.html`);

    const result = await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig } = await import('@pallattu/deck');
      const host = document.createElement('div');
      host.style.width = '1100px';
      host.style.height = '760px';
      document.body.appendChild(host);

      let resolveRemote!: (v: any) => void;
      const remotePromise = new Promise((res) => {
        resolveRemote = res;
      });

      const localRows = [
        { month: 'Jan', region: 'North', category: 'Cloud', revenue: 100, units: 5 },
        { month: 'Jan', region: 'South', category: 'Data', revenue: 200, units: 8 },
        { month: 'Feb', region: 'North', category: 'Cloud', revenue: 150, units: 6 },
        { month: 'Feb', region: 'South', category: 'Data', revenue: 250, units: 9 },
      ];

      const deck = new PallattuDeck({
        mode: 'edit',
        datasets: [{ id: 'local', name: 'Local Sales', rows: localRows }],
        asyncSources: [
          {
            id: 'remote',
            name: 'Remote Sales',
            query: () => remotePromise as any,
          },
        ],
        config: createDefaultConfig({
          id: 'issue-studio-test',
          widgets: [
            {
              id: 'w-async-tbl',
              type: 'table',
              title: 'Table Widget',
              position: { x: 0, y: 0, w: 6, h: 4 },
              query: { datasetId: 'remote' },
              options: {
                columns: [
                  {
                    key: 'revenue',
                    label: 'Gross Revenue',
                    valueFormat: 'currency',
                    width: 200,
                    pinned: 'right',
                    dataBar: true,
                    thresholds: [{ op: 'gte', value: 150, color: '#10b981' }],
                  },
                  { key: 'units', label: 'Units Sold', width: 120 },
                ],
              },
            },
            {
              id: 'w-split-chart',
              type: 'chart',
              title: 'Split Chart',
              position: { x: 6, y: 0, w: 6, h: 4 },
              query: {
                datasetId: 'local',
                groupBy: ['month', 'category'],
                aggregations: [{ field: 'revenue', op: 'sum' }],
              },
              options: {
                chartType: 'bar',
                xField: 'month',
                seriesField: 'category',
              },
            },
          ],
        }),
      });
      deck.mount(host);

      // #3: Switch table widget from pending async remote source to local dataset, then resolve stale remote
      deck.updateWidget('w-async-tbl', { query: { datasetId: 'local' } });
      resolveRemote({
        rows: [{ month: 'STALE', region: 'STALE', category: 'STALE', revenue: 9999, units: 99 }],
        totalRows: 1,
        schema: [],
      });
      await new Promise((r) => setTimeout(r, 20));
      const asyncWidgetText = host.querySelector('[data-widget-id="w-async-tbl"]')?.textContent ?? '';

      // #4: Open inspector for table widget, hide Units Sold, inspect retained Revenue column
      (host.querySelector('section[data-widget-id="w-async-tbl"]') as HTMLElement).click();
      const labels = Array.from(host.querySelectorAll('.pd-inspector label.pd-multiselect-item'));
      const unitsLabel = labels.find((el) => el.textContent?.includes('Units Sold'));
      const unitsChk = unitsLabel?.querySelector('input[type="checkbox"]') as HTMLInputElement;
      unitsChk.checked = false;
      unitsChk.dispatchEvent(new Event('change', { bubbles: true }));

      const colsAfterHide = deck
        .exportConfig()
        .widgets.find((w: any) => w.id === 'w-async-tbl')!.options!.columns as any[];

      // Re-show Units Sold and verify its custom label & width were retained
      const labels2 = Array.from(host.querySelectorAll('.pd-inspector label.pd-multiselect-item'));
      const unitsChk2 = labels2
        .find((el) => el.textContent?.includes('Units Sold'))
        ?.querySelector('input[type="checkbox"]') as HTMLInputElement;
      unitsChk2.checked = true;
      unitsChk2.dispatchEvent(new Event('change', { bubbles: true }));

      const colsAfterShow = deck
        .exportConfig()
        .widgets.find((w: any) => w.id === 'w-async-tbl')!.options!.columns as any[];

      // #5: Open inspector for split chart, change X-Axis from month to region
      (host.querySelector('section[data-widget-id="w-split-chart"]') as HTMLElement).click();
      const fieldGroups = Array.from(host.querySelectorAll('.pd-inspector .pd-inspector-field'));
      const xGroup = fieldGroups.find((g) => g.textContent?.includes('Category / X-Axis'));
      const xSelect = xGroup?.querySelector('select') as HTMLSelectElement;
      xSelect.value = 'region';
      xSelect.dispatchEvent(new Event('change', { bubbles: true }));

      const chartWidgetAfterX = deck
        .exportConfig()
        .widgets.find((w: any) => w.id === 'w-split-chart')!;
      const legendTextAfterX =
        host.querySelector('[data-widget-id="w-split-chart"] .pc-chart-legend')?.textContent ?? '';

      // Selecting same field (category) as X when split is category deduplicates groupBy
      const xGroup2 = Array.from(host.querySelectorAll('.pd-inspector .pd-inspector-field')).find((g) =>
        g.textContent?.includes('Category / X-Axis')
      );
      const xSelect2 = xGroup2?.querySelector('select') as HTMLSelectElement;
      xSelect2.value = 'category';
      xSelect2.dispatchEvent(new Event('change', { bubbles: true }));
      const groupBySameField = deck
        .exportConfig()
        .widgets.find((w: any) => w.id === 'w-split-chart')!.query!.groupBy;

      // Undo restores ['region', 'category']
      deck.undo();
      const groupByAfterUndo = deck
        .exportConfig()
        .widgets.find((w: any) => w.id === 'w-split-chart')!.query!.groupBy;

      deck.destroy();
      host.remove();

      return {
        asyncWidgetText,
        colsAfterHide,
        colsAfterShow,
        chartGroupByAfterX: chartWidgetAfterX.query?.groupBy,
        chartSeriesFieldAfterX: chartWidgetAfterX.options?.seriesField,
        legendTextAfterX,
        groupBySameField,
        groupByAfterUndo,
      };
    });

    // #3 assertions
    expect(result.asyncWidgetText).not.toContain('STALE');
    expect(result.asyncWidgetText).not.toContain('Loading data');

    // #4 assertions
    const revCol = result.colsAfterHide.find((c: any) => c.key === 'revenue');
    expect(revCol).toMatchObject({
      key: 'revenue',
      label: 'Gross Revenue',
      valueFormat: 'currency',
      width: 200,
      pinned: 'right',
      dataBar: true,
      hidden: false,
    });
    expect(revCol.thresholds).toEqual([{ op: 'gte', value: 150, color: '#10b981' }]);
    expect(result.colsAfterHide.find((c: any) => c.key === 'units')?.hidden).toBe(true);
    expect(result.colsAfterShow.find((c: any) => c.key === 'units')).toMatchObject({
      key: 'units',
      label: 'Units Sold',
      width: 120,
      hidden: false,
    });

    // #5 assertions
    expect(result.chartGroupByAfterX).toEqual(['region', 'category']);
    expect(result.chartSeriesFieldAfterX).toBe('category');
    expect(result.legendTextAfterX).toContain('Cloud');
    expect(result.legendTextAfterX).toContain('Data');
    expect(result.legendTextAfterX).not.toContain('Other');
    expect(result.groupBySameField).toEqual(['category']);
    expect(result.groupByAfterUndo).toEqual(['region', 'category']);

    expect(errors).toEqual([]);
  });

  test('#6: linear and irregular-time bars align with line points in combo, stacked, normalized, and single-point charts', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(`${PACKED_BASE}/charts-only.html`);

    const result = await page.evaluate(async () => {
      const { PallattuChart } = await import('@pallattu/charts');
      const host = document.createElement('div');
      host.style.width = '600px';
      host.style.height = '280px';
      document.body.appendChild(host);

      // 1. Linear combo chart at X = 0, 1, 100
      const linearCombo = new PallattuChart(host, {
        type: 'combo',
        xField: 'x',
        xAxis: { type: 'linear' },
        series: [
          { key: 'bars', label: 'Bars', type: 'bar' },
          { key: 'line', label: 'Line', type: 'line' },
        ],
        data: [
          { x: 0, bars: 10, line: 10 },
          { x: 1, bars: 20, line: 20 },
          { x: 100, bars: 30, line: 30 },
        ],
      });

      const barCenters = Array.from(host.querySelectorAll('svg rect[rx="3"]')).map((r) => {
        const x = Number(r.getAttribute('x'));
        const w = Number(r.getAttribute('width'));
        return x + w / 2;
      });
      const dotCenters = Array.from(host.querySelectorAll('svg circle')).map((c) =>
        Number(c.getAttribute('cx'))
      );

      // 2. Irregular time combo chart
      linearCombo.update({
        type: 'combo',
        xField: 'ts',
        xAxis: { type: 'time', timeZone: 'UTC' },
        series: [
          { key: 'bars', label: 'Bars', type: 'bar' },
          { key: 'line', label: 'Line', type: 'line' },
        ],
        data: [
          { ts: '2026-01-01T00:00:00Z', bars: 15, line: 15 },
          { ts: '2026-01-02T00:00:00Z', bars: 25, line: 25 },
          { ts: '2026-01-31T00:00:00Z', bars: 40, line: 40 },
        ],
      });
      const timeBarCenters = Array.from(host.querySelectorAll('svg rect[rx="3"]')).map((r) => {
        const x = Number(r.getAttribute('x'));
        const w = Number(r.getAttribute('width'));
        return x + w / 2;
      });
      const timeDotCenters = Array.from(host.querySelectorAll('svg circle')).map((c) =>
        Number(c.getAttribute('cx'))
      );

      // 3. Stacked bar on linear X with single data point
      linearCombo.update({
        type: 'stackedBar',
        xField: 'x',
        xAxis: { type: 'linear' },
        series: [
          { key: 'a', label: 'A' },
          { key: 'b', label: 'B' },
        ],
        data: [{ x: 42, a: 10, b: 20 }],
      });
      const singlePointRects = Array.from(host.querySelectorAll('svg rect[rx="2"]')).map((r) => ({
        x: Number(r.getAttribute('x')),
        w: Number(r.getAttribute('width')),
      }));

      // 4. Category-axis bars retain equal spacing
      linearCombo.update({
        type: 'bar',
        xField: 'cat',
        series: [{ key: 'v', label: 'V' }],
        data: [
          { cat: 'A', v: 10 },
          { cat: 'B', v: 20 },
          { cat: 'C', v: 30 },
        ],
      });
      const catBarCenters = Array.from(host.querySelectorAll('svg rect[rx="3"]')).map((r) => {
        const x = Number(r.getAttribute('x'));
        const w = Number(r.getAttribute('width'));
        return x + w / 2;
      });

      linearCombo.destroy();
      host.remove();

      return { barCenters, dotCenters, timeBarCenters, timeDotCenters, singlePointRects, catBarCenters };
    });

    // Bar centers match line point centers exactly on linear X
    expect(result.barCenters).toHaveLength(3);
    expect(result.dotCenters).toHaveLength(3);
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(result.barCenters[i]! - result.dotCenters[i]!)).toBeLessThan(0.5);
    }
    // First two points (0 and 1) are much closer than 1 and 100
    expect(result.barCenters[1]! - result.barCenters[0]!).toBeLessThan(
      (result.barCenters[2]! - result.barCenters[1]!) * 0.05
    );

    // Irregular time bar centers match line point centers
    expect(result.timeBarCenters).toHaveLength(3);
    expect(result.timeDotCenters).toHaveLength(3);
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(result.timeBarCenters[i]! - result.timeDotCenters[i]!)).toBeLessThan(0.5);
    }

    // Single-point stacked bar renders finite positive width inside plot
    expect(result.singlePointRects).toHaveLength(2);
    expect(result.singlePointRects[0]!.w).toBeGreaterThan(5);
    expect(result.singlePointRects[0]!.x).toBeGreaterThan(0);

    // Category-axis bars remain equally spaced
    const gap1 = result.catBarCenters[1]! - result.catBarCenters[0]!;
    const gap2 = result.catBarCenters[2]! - result.catBarCenters[1]!;
    expect(Math.abs(gap1 - gap2)).toBeLessThan(0.5);

    expect(errors).toEqual([]);
  });
});

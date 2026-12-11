import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Studio Deterministic Safe-Patch Protocol', () => {
  test('previews without mutating, rejects invalid patches, applies valid multi-op patches, and undoes atomically', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/studio.html`);

    const summary = await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig } = await import('@pallattu/deck');
      document.body.innerHTML = '';
      const host = document.createElement('div');
      host.style.cssText = 'width:1050px;height:660px;';
      document.body.appendChild(host);

      const base = createDefaultConfig({ title: 'Initial Ops' });
      const rows = [
        { month: 'Jan', revenue: 42000 },
        { month: 'Feb', revenue: 51000 },
        { month: 'Mar', revenue: 64000 },
      ];
      base.datasets = [{ id: 'sales', name: 'Sales', rowCount: rows.length }];
      base.widgets = [
        {
          id: 'w-main-chart',
          type: 'chart',
          title: 'Monthly Sales',
          position: { x: 0, y: 0, w: 6, h: 4 },
          query: { datasetId: 'sales' },
          options: { chartType: 'line', xField: 'month', yField: 'revenue' },
        },
      ];

      const deck = new PallattuDeck({
        config: base,
        mode: 'edit',
        datasets: [{ id: 'sales', name: 'Sales', rows }],
      });
      deck.mount(host);
      (window as unknown as { __patchDeck: typeof deck }).__patchDeck = deck;

      const patchDoc = {
        version: 1,
        operations: [
          { op: 'setMetadata', title: 'Copilot Ops View' },
          {
            op: 'addWidget',
            widget: {
              id: 'w-copilot-kpi',
              type: 'kpi',
              title: 'Total Revenue',
              query: {
                datasetId: 'sales',
                aggregations: [{ field: 'revenue', op: 'sum', as: 'revSum' }],
              },
              options: { chartType: 'kpi', yField: 'revSum', valueFormat: 'currency' },
            },
          },
          {
            op: 'setChartAnnotations',
            widgetId: 'w-main-chart',
            annotations: [{ id: 'goal-1', type: 'line', axis: 'y', value: 55000, label: 'Goal' }],
          },
        ],
      };

      const preview = deck.previewPatch(patchDoc, { strictDiagnostics: true });
      const countBeforeApply = deck.exportConfig().widgets.length;
      const titleBeforeApply = deck.exportConfig().title;

      const badApply = deck.applyPatch({
        version: 1,
        operations: [{ op: 'removeWidget', widgetId: 'missing-widget' }],
      });

      const okApply = deck.applyPatch(patchDoc, { strictDiagnostics: true });

      return {
        previewValid: preview.valid,
        diffCount: preview.diffSummary.length,
        countBeforeApply,
        titleBeforeApply,
        badApplied: badApply.applied,
        badErrors: badApply.errors,
        okApplied: okApply.applied,
        titleAfterApply: deck.exportConfig().title,
        countAfterApply: deck.exportConfig().widgets.length,
      };
    });

    expect(summary.previewValid).toBe(true);
    expect(summary.diffCount).toBeGreaterThanOrEqual(2);
    expect(summary.countBeforeApply).toBe(1);
    expect(summary.titleBeforeApply).toBe('Initial Ops');
    expect(summary.badApplied).toBe(false);
    expect(summary.badErrors.length).toBeGreaterThan(0);
    expect(summary.okApplied).toBe(true);
    expect(summary.titleAfterApply).toBe('Copilot Ops View');
    expect(summary.countAfterApply).toBe(2);

    await expect(page.locator('[data-widget-id="w-copilot-kpi"]')).toBeVisible();
    await expect(page.locator('[data-widget-id="w-main-chart"] [data-pc-annotation]')).toHaveCount(1);

    // Atomic undo reverts entire patch in a single step
    await page.evaluate(() => {
      (window as unknown as { __patchDeck: { undo: () => boolean } }).__patchDeck.undo();
    });
    await expect(page.locator('[data-widget-id="w-copilot-kpi"]')).toHaveCount(0);
    await expect(page.locator('[data-widget-id="w-main-chart"] [data-pc-annotation]')).toHaveCount(0);

    expect(errors).toEqual([]);
  });
});

import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test('S3: multi-page tabs, templates, autosave/revisions/conflicts, capabilities, and custom widget validation + error isolation', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(`${PACKED_BASE}/studio.html`);

  const result = await page.evaluate(async () => {
    const { PallattuDeck, createConfigFromTemplate, DASHBOARD_TEMPLATES } = await import(
      '@pallattu/deck'
    );
    const host = document.createElement('div');
    host.style.width = '1100px';
    host.style.height = '720px';
    document.body.appendChild(host);

    const cfg = createConfigFromTemplate('analytics-grid', {
      datasetId: 'sales',
      dimensionField: 'region',
      measureField: 'revenue',
    });
    // Add a broken custom widget + an invalid-options custom widget on page 1
    cfg.widgets.push(
      {
        id: 'w-crash',
        type: 'crashy',
        title: 'Crash Widget',
        pageId: 'overview',
        position: { x: 0, y: 4, w: 6, h: 2 },
      },
      {
        id: 'w-invalid',
        type: 'validated',
        title: 'Validated Widget',
        pageId: 'overview',
        position: { x: 6, y: 4, w: 6, h: 2 },
        options: { requiredKey: '' },
      }
    );

    let saveCalls = 0;
    let simulateConflict = false;
    const deck = new PallattuDeck({
      config: cfg,
      mode: 'edit',
      autosaveDelayMs: 40,
      capabilities: {
        allowEdit: true,
        allowedWidgetTypes: ['chart', 'kpi'],
      },
      datasets: [
        {
          id: 'sales',
          rows: [
            { region: 'North', revenue: 100 },
            { region: 'South', revenue: 200 },
          ],
        },
      ],
      widgets: [
        {
          type: 'crashy',
          label: 'Crashy',
          mount() {
            throw new Error('Boom inside custom widget');
          },
        },
        {
          type: 'validated',
          label: 'Validated',
          version: 1,
          validateOptions(opts) {
            return opts.requiredKey ? null : 'requiredKey must be non-empty';
          },
          mount(ctx) {
            ctx.container.textContent = String(ctx.widget.options?.requiredKey);
          },
        },
      ],
      onSave: async (_config, meta) => {
        saveCalls += 1;
        if (simulateConflict) {
          return { conflict: true, revision: meta.revision };
        }
        return { revision: meta.revision + 1 };
      },
    });
    deck.mount(host);

    // 1. Verify multi-page tab filtering + custom widget error isolation + option validation
    const tabCount = host.querySelectorAll('[role="tab"]').length;
    const overviewWidgets = host.querySelectorAll('section.pd-widget').length;
    const crashErrorText =
      host.querySelector('[data-widget-id="w-crash"] [data-pd-widget-error="true"]')?.textContent ??
      '';
    const validationErrorText =
      host.querySelector('[data-widget-id="w-invalid"] [data-pd-widget-error="true"]')
        ?.textContent ?? '';

    // 2. Verify capabilities filtered the Add Widget dropdown
    const addOptions = Array.from(
      host.querySelectorAll('.pd-add-widget-select option')
    ).map((o) => (o as HTMLOptionElement).value);

    // 3. Switch to Details tab -> shows only the Details table widget
    (host.querySelector('[data-pd-page-id="details"]') as HTMLButtonElement).click();
    const detailsWidgets = host.querySelectorAll('section.pd-widget').length;

    // 4. Add a new page -> triggers autosave and increments revision
    deck.addPage('Summary');
    await new Promise((r) => setTimeout(r, 90));
    const statusAfterAutosave = deck.getSaveStatus();

    // 5. Trigger conflict on save
    simulateConflict = true;
    await deck.save();
    const statusAfterConflict = deck.getSaveStatus();

    // 6. Verify read-only capabilities hide Edit Dashboard button
    const hostRo = document.createElement('div');
    document.body.appendChild(hostRo);
    const roDeck = new PallattuDeck({
      config: createConfigFromTemplate('executive-kpi', { datasetId: 'sales' }),
      mode: 'edit',
      capabilities: { allowEdit: false },
      datasets: [{ id: 'sales', rows: [{ region: 'North', revenue: 100 }] }],
    });
    roDeck.mount(hostRo);
    const hasEditBtnWhenDisallowed = Boolean(hostRo.querySelector('[data-pd-focus-key="mode"]'));

    deck.destroy();
    roDeck.destroy();
    host.remove();
    hostRo.remove();

    return {
      templateCount: DASHBOARD_TEMPLATES.length,
      tabCount,
      overviewWidgets,
      detailsWidgets,
      crashErrorText,
      validationErrorText,
      addOptions,
      saveCalls,
      statusAfterAutosave,
      statusAfterConflict,
      hasEditBtnWhenDisallowed,
    };
  });

  expect(result.templateCount).toBe(3);
  expect(result.tabCount).toBe(2);
  expect(result.overviewWidgets).toBe(3);
  expect(result.detailsWidgets).toBe(1);
  expect(result.crashErrorText).toContain('Boom inside custom widget');
  expect(result.validationErrorText).toContain('requiredKey must be non-empty');
  expect(result.addOptions).toEqual(['', 'chart', 'kpi']);
  expect(result.saveCalls).toBeGreaterThanOrEqual(2);
  expect(result.statusAfterAutosave.status).toBe('saved');
  expect(result.statusAfterAutosave.revision).toBeGreaterThanOrEqual(2);
  expect(result.statusAfterConflict.status).toBe('conflict');
  expect(result.hasEditBtnWhenDisallowed).toBe(false);
  expect(errors).toEqual([]);
});

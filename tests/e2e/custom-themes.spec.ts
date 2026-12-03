import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Custom Themes across Table, Charts, Studio, and Demo', () => {
  test('applies custom theme tokens, brand palettes, and density across all products', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    const result = await page.evaluate(async () => {
      const [{ PallattuTable }, { PallattuChart }, { PallattuDeck, registerTheme }] =
        await Promise.all([
          import('/packages/table/src/index.ts'),
          import('/packages/charts/src/index.ts'),
          import('/packages/deck/src/index.ts'),
        ]);

      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:0;top:0;width:800px;background:#fff;z-index:9999;';
      document.body.appendChild(host);

      // 1. Standalone Table with theme tokens and compact density
      const tableEl = document.createElement('div');
      tableEl.style.height = '220px';
      host.appendChild(tableEl);
      const table = new PallattuTable(tableEl, {
        rows: [
          { id: '1', name: 'Alpha', amount: 120 },
          { id: '2', name: 'Beta', amount: 240 },
        ],
        density: 'compact',
        theme: {
          accent: '#059669',
          fontFamily: 'Georgia, serif',
        },
      });
      const tableRoot = tableEl.querySelector<HTMLElement>('.pt-table-root')!;
      const compactDensity = tableRoot.dataset.density;
      const tableAccent = tableRoot.style.getPropertyValue('--pd-accent');
      const compactRowHeight =
        tableEl.querySelector<HTMLElement>('[role="row"][aria-rowindex="2"]')?.style.height ?? '';

      table.update({
        rows: [
          { id: '1', name: 'Alpha', amount: 120 },
          { id: '2', name: 'Beta', amount: 240 },
        ],
        density: 'spacious',
        theme: { accent: '#c2410c' },
      });
      const spaciousRowHeight =
        tableEl.querySelector<HTMLElement>('[role="row"][aria-rowindex="2"]')?.style.height ?? '';
      const updatedTableAccent = tableRoot.style.getPropertyValue('--pd-accent');

      // 2. Standalone Chart inheriting --pd-chart-1 CSS palette
      const chartWrap = document.createElement('div');
      chartWrap.style.cssText = 'width:400px;height:220px;--pd-chart-1:#059669;--pd-chart-2:#0d9488;';
      host.appendChild(chartWrap);
      const chart = new PallattuChart(chartWrap, {
        type: 'bar',
        xField: 'q',
        yField: 'v',
        data: [
          { q: 'Q1', v: 10 },
          { q: 'Q2', v: 20 },
        ],
      });
      const firstBarFill = chartWrap.querySelector('svg rect[fill]')?.getAttribute('fill');

      // Update CSS palette and re-render
      chartWrap.style.setProperty('--pd-chart-1', '#c2410c');
      chart.resize();
      const updatedBarFill = chartWrap
        .querySelector('svg rect[fill]')
        ?.getAttribute('fill');

      // 3. Studio Deck with registerTheme + setTheme + setDensity
      registerTheme({
        name: 'e2e-emerald',
        base: 'dark',
        density: 'compact',
        tokens: {
          accent: '#10b981',
          chartColors: ['#10b981', '#38bdf8'],
        },
      });
      const deckEl = document.createElement('div');
      deckEl.style.width = '760px';
      host.appendChild(deckEl);
      const deck = new PallattuDeck({ theme: 'e2e-emerald' }).mount(deckEl);
      const deckRoot = deckEl.querySelector<HTMLElement>('.pd-root')!;
      const deckBase = deckRoot.dataset.theme;
      const deckThemeName = deckRoot.dataset.themeName;
      const deckDensity = deckRoot.dataset.density;
      const deckAccent = deckRoot.style.getPropertyValue('--pd-accent');
      const deckChart1 = deckRoot.style.getPropertyValue('--pd-chart-1');

      table.destroy();
      chart.destroy();
      deck.destroy();
      host.remove();

      return {
        compactDensity,
        tableAccent,
        compactRowHeight,
        spaciousRowHeight,
        updatedTableAccent,
        firstBarFill,
        updatedBarFill,
        deckBase,
        deckThemeName,
        deckDensity,
        deckAccent,
        deckChart1,
      };
    });

    expect(result.compactDensity).toBe('compact');
    expect(result.tableAccent).toBe('#059669');
    expect(result.compactRowHeight).toBe('30px');
    expect(result.spaciousRowHeight).toBe('44px');
    expect(result.updatedTableAccent).toBe('#c2410c');
    expect(result.firstBarFill).toBe('#059669');
    expect(result.updatedBarFill).toBe('#c2410c');
    expect(result.deckBase).toBe('dark');
    expect(result.deckThemeName).toBe('e2e-emerald');
    expect(result.deckDensity).toBe('compact');
    expect(result.deckAccent).toBe('#10b981');
    expect(result.deckChart1).toBe('#10b981');
  });

  test('demo brand theme switcher updates studio and root tokens', async ({ page }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    const brandSelect = page.locator('#select-brand-theme');
    await brandSelect.selectOption('emerald');

    await expect(page.locator('#deck-mount .pd-root')).toHaveAttribute(
      'data-theme-name',
      'emerald-light'
    );
    const rootAccent = await page.evaluate(() =>
      document.documentElement.style.getPropertyValue('--pd-accent')
    );
    expect(rootAccent).toBe('#059669');

    // Toggle dark mode while keeping emerald brand active
    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('#deck-mount .pd-root')).toHaveAttribute(
      'data-theme-name',
      'emerald-dark'
    );
    await expect(page.locator('#deck-mount .pd-root')).toHaveAttribute('data-theme', 'dark');
  });
});

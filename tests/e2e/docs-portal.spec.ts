import { expect, test, type Page } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

async function selectProduct(
  page: Page,
  product: 'studio' | 'table' | 'charts' | 'transport' | 'ingest' | 'schedule' | 'flow' | 'query' | 'diff' | 'forms' | 'export' | 'layout'
): Promise<void> {
  await page.locator('#btn-products-menu').click();
  await page.locator(`#products-dropdown-menu [data-product-nav="${product}"]`).click();
}

test.describe('Docs Portal, Interactive Theme Builder, and Quick Search', () => {
  test('renders docs pages from sidebar, supports deep links, and interactive theme builder works live', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    // Navigate to Getting Started doc: demo hero banner should hide and TOC should appear
    await page.locator('[data-doc="getting-started"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Getting Started');
    await expect(page.locator('.hero')).toBeHidden();
    await expect(page.locator('.docs-toc')).toBeVisible();
    expect(page.url()).toContain('#docs/getting-started');

    // Navigate to Theming & Builder
    await page.locator('[data-doc="theming-api"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Theming & Brand Builder');
    await expect(page.locator('#docs-theme-builder-host .tb-preview svg')).toBeVisible();
    await expect(page.locator('#docs-theme-builder-host .pt-table-root')).toBeVisible();

    // Change density to compact and verify preview table row height + generated TS snippet update
    await page.locator('[data-tb="density"]').selectOption('compact');
    await expect(page.locator('[data-tb-code]')).toContainText("density: 'compact'");
    const previewRowHeight = await page
      .locator('#docs-theme-builder-host [role="row"][aria-rowindex="2"]')
      .evaluate((el) => (el as HTMLElement).style.height);
    expect(previewRowHeight).toBe('30px');

    // Apply custom theme to entire demo
    await page.locator('[data-tb-action="apply-site"]').click();
    await expect(page.locator('#deck-mount .pd-root')).toHaveAttribute('data-density', 'compact');

    // Deep link reload directly into Capability Matrix
    await page.goto(`${DEV_BASE}#docs/matrix`);
    await expect(page.locator('#docs-content-root h2')).toHaveText(
      'Capability & Performance Matrix'
    );

    expect(errors).toEqual([]);
  });

  test('quick search modal filters API symbols and jumps directly to the matching doc', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    // Open via top bar button
    await page.locator('#btn-quick-search').click();
    await expect(page.locator('#quick-search-modal')).toBeVisible();

    // Search for an API option and press Enter
    await page.locator('#quick-search-input').fill('remoteRowSource');
    await expect(page.locator('#quick-search-list .qs-item').first()).toContainText(
      'remoteRowSource'
    );
    await page.locator('#quick-search-input').press('Enter');

    await expect(page.locator('#quick-search-modal')).not.toBeVisible();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Rows & Data Model API');
    await expect(page.locator('body')).toHaveAttribute('data-product', 'table');
    await expect(page.locator('#app-sidebar [data-doc="table-rows-api"]')).toHaveClass(/active/);
    await expect(page.locator('#app-sidebar [data-doc="table-rows-api"]')).toBeVisible();

    // Quick search finds Transport middleware API symbols and navigates to Foundations Transport docs
    await page.locator('#btn-quick-search').click();
    await expect(page.locator('#quick-search-modal')).toBeVisible();
    await page.locator('#quick-search-input').fill('withDedupe');
    await expect(page.locator('#quick-search-list .qs-item').first()).toContainText('withDedupe');
    await page.locator('#quick-search-input').press('Enter');

    await expect(page.locator('#quick-search-modal')).not.toBeVisible();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Middleware & Traffic Control');
    await expect(page.locator('body')).toHaveAttribute('data-product', 'transport');
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/transport');
    await expect(page.locator('#app-sidebar [data-doc="transport-middleware-api"]')).toHaveClass(/active/);

    // Quick search finds withCache API symbol and jumps directly to Response Caching & SWR
    await page.locator('#btn-quick-search').click();
    await expect(page.locator('#quick-search-modal')).toBeVisible();
    await page.locator('#quick-search-input').fill('withCache');
    await expect(page.locator('#quick-search-list .qs-item').first()).toContainText('withCache');
    await page.locator('#quick-search-input').press('Enter');
    await expect(page.locator('#docs-content-root h2')).toHaveText('Response Caching & SWR');
    await expect(page.locator('#app-sidebar [data-doc="transport-cache-api"]')).toHaveClass(/active/);

    // Quick search finds Ingest symbols and navigates directly to Ingest docs
    await page.locator('#btn-quick-search').click();
    await expect(page.locator('#quick-search-modal')).toBeVisible();
    await page.locator('#quick-search-input').fill('serializeMappingPreset');
    await expect(page.locator('#quick-search-list .qs-item').first()).toContainText('Column Mapping');
    await page.locator('#quick-search-input').press('Enter');
    await expect(page.locator('#docs-content-root h2')).toHaveText(
      'Column Mapping, Coercion & Validation'
    );
    await expect(page.locator('body')).toHaveAttribute('data-product', 'ingest');
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/ingest');

    // Quick search finds Export symbols and navigates directly to Export docs
    await page.locator('#btn-quick-search').click();
    await expect(page.locator('#quick-search-modal')).toBeVisible();
    await page.locator('#quick-search-input').fill('onServerExport');
    await expect(page.locator('#quick-search-list .qs-item').first()).toContainText(
      'Deck Adapter & Export UI'
    );
    await page.locator('#quick-search-input').press('Enter');
    await expect(page.locator('#docs-content-root h2')).toHaveText('Deck Adapter & Export UI');
    await expect(page.locator('body')).toHaveAttribute('data-product', 'export');
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/export');

    // Quick search finds Java / JVM Companion docs and switches Gradle Kotlin DSL tab
    await page.locator('#btn-quick-search').click();
    await expect(page.locator('#quick-search-modal')).toBeVisible();
    await page.locator('#quick-search-input').fill('ExportTemplateRenderer');
    await expect(page.locator('#quick-search-list .qs-item').first()).toContainText(
      'Java / JVM Companion'
    );
    await page.locator('#quick-search-input').press('Enter');
    await expect(page.locator('#docs-content-root h2')).toHaveText(
      'Java / JVM Companion (pallattu-export-java)'
    );
    await expect(page.locator('body')).toHaveAttribute('data-product', 'export');
    await expect(page.locator('#app-sidebar [data-doc="export-java-api"]')).toHaveClass(/active/);
    await page.locator('.docs-code-tab', { hasText: 'Gradle (Kotlin DSL)' }).click();
    await expect(page.locator('#docs-content-root .docs-code-block pre').first()).toContainText(
      'dev.pallattu:pallattu-pdf'
    );

    // Quick search finds per-product framework adapter docs directly
    await page.locator('#btn-quick-search').click();
    await expect(page.locator('#quick-search-modal')).toBeVisible();
    await page.locator('#quick-search-input').fill('PallattuIngestComponent');
    await expect(page.locator('#quick-search-list .qs-item').first()).toContainText('Ingest in Angular');
    await page.locator('#quick-search-input').press('Enter');
    await expect(page.locator('#docs-content-root h2')).toHaveText('Ingest in Angular');
    await expect(page.locator('#app-sidebar [data-doc="ingest-angular"]')).toHaveClass(/active/);
  });

  test('product sidebars show flat Table, Charts, and Studio API links directly and switch TS/React tabs', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    // No collapsible parent group toggles anywhere in the sidebar
    await expect(page.locator('.sidebar-group-toggle')).toHaveCount(0);

    // Deck homepage renders only Deck sidebar items and Deck install pill by default
    await expect(page.locator('[data-hero-product="studio"]')).toBeVisible();
    await expect(page.locator('[data-hero-product="table"]')).toBeHidden();
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/deck');
    await expect(page.locator('.sidebar-product-panel[data-sidebar-product="studio"]')).toBeVisible();
    await expect(page.locator('.sidebar-product-panel[data-sidebar-product="table"]')).toBeHidden();
    await expect(page.locator('#app-sidebar [data-doc="studio-config-persistence-api"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="studio-react"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="studio-vue"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="studio-angular"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="studio-web-component"]')).toBeVisible();

    await page.locator('#app-sidebar [data-doc="studio-web-component"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Studio Web Component (<pallattu-deck>)');
    await expect(page.locator('#docs-content-root .docs-table tbody tr')).toHaveCount(3);

    // Switch to Table in top nav -> dedicated Table homepage, flat Table API links, and @pallattu/table install pill
    await selectProduct(page, 'table');
    await expect(page.locator('[data-hero-product="table"]')).toBeVisible();
    await expect(page.locator('[data-hero-product="studio"]')).toBeHidden();
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/table');
    await expect(page.locator('.sidebar-product-panel[data-sidebar-product="table"]')).toBeVisible();
    await expect(page.locator('.sidebar-product-panel[data-sidebar-product="studio"]')).toBeHidden();
    await expect(page.locator('#app-sidebar [data-doc="table-columns-api"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="table-react"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="table-vue"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="table-angular"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="table-web-component"]')).toBeVisible();

    await page.locator('#app-sidebar [data-doc="table-vue"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Table in Vue 3');
    await expect(page.locator('#docs-content-root .docs-code-block pre').nth(1)).toContainText('@pallattu/vue/table');
    await expect(page.locator('#docs-content-root .docs-table tbody tr')).toHaveCount(3);

    // Open Table API Overview directly -> shows TS + React code tabs
    await page.locator('[data-doc="table-api"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Table API (@pallattu/table)');
    await page.locator('.docs-code-tab', { hasText: 'React' }).click();
    await expect(page.locator('.docs-code-block pre').first()).toContainText('@pallattu/react/table');

    // Navigate directly to Table Columns API subpage
    await page.locator('#app-sidebar [data-doc="table-columns-api"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Columns API');
    await expect(page.locator('#docs-content-root .docs-breadcrumb')).toContainText('Table API');

    // Switch to Charts in top nav -> dedicated Charts homepage & flat Charts API links
    await selectProduct(page, 'charts');
    await expect(page.locator('[data-hero-product="charts"]')).toBeVisible();
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/charts');
    await expect(page.locator('#app-sidebar [data-doc="charts-modular-api"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="charts-axes-api"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="charts-react"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="charts-vue"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="charts-angular"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="charts-web-component"]')).toBeVisible();
    await page.locator('#app-sidebar [data-doc="charts-modular-api"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Modular Imports & Subpaths');
    await expect(page.locator('#docs-content-root .docs-code-block pre').first()).toContainText('@pallattu/charts/pie');
    await expect(page.locator('#docs-content-root .docs-table').first().locator('tbody tr')).toHaveCount(23);
    await page.locator('#app-sidebar [data-doc="charts-angular"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Charts in Angular');
    await expect(page.locator('#docs-content-root .docs-code-block pre').nth(1)).toContainText('@pallattu/angular/charts');
    await page.locator('[data-doc="charts-axes-api"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Axes, Scales & Formatting API');

    // Deep link directly into Studio Modeling & Widgets subpage auto-switches active product to Deck
    await page.goto(`${DEV_BASE}#docs/studio-modeling-widgets-api`);
    await expect(page.locator('body')).toHaveAttribute('data-product', 'studio');
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/deck');
    await expect(page.locator('#app-sidebar [data-doc="studio-modeling-widgets-api"]')).toHaveClass(/active/);
    await expect(page.locator('#docs-content-root h2')).toHaveText(
      'Semantic Modeling, Async Sources & Custom Widgets'
    );

    // Switch to Transport in top Products dropdown -> Transport hero, split sidebar examples + docs, and @pallattu/transport pill
    await selectProduct(page, 'transport');
    await expect(page.locator('[data-hero-product="transport"]')).toBeVisible();
    await expect(page.locator('#products-menu-label')).toHaveText('Transport');
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/transport');
    await expect(page.locator('#app-sidebar [data-scroll-target="standalone-transport-cache"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-scroll-target="standalone-transport-dedupe"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-scroll-target="standalone-transport-retry"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-scroll-target="standalone-transport-stream"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="transport-api"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="transport-cache-api"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="transport-middleware-api"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="transport-streaming-api"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="transport-adapters-api"]')).toBeVisible();

    await page.locator('#btn-transport-dedupe').click();
    await expect(page.locator('#transport-dedupe-summary')).toContainText('6 caller requests -> 3 upstream fetches');

    await page.locator('#btn-transport-cache').click();
    await expect(page.locator('#transport-cache-summary')).toContainText('Cache: 3 hits (2 fresh, 1 SWR), 1 invalidated');

    // Focusing a single Transport example from sidebar hides sibling cards and restores via Back button
    await page.locator('[data-scroll-target="standalone-transport-cache"]').click();
    expect(page.url()).toContain('#example/standalone-transport-cache');
    await expect(page.locator('#standalone-transport-cache')).toBeVisible();
    await expect(page.locator('#standalone-transport-dedupe')).toBeHidden();
    const cacheCodeToggle = page.locator('[data-code-toggle="standalone-transport-cache"]');
    await cacheCodeToggle.click();
    await expect(cacheCodeToggle).toHaveAttribute('aria-expanded', 'true');
    await page.locator('#btn-back-to-gallery').click();
    await expect(page.locator('#standalone-transport-dedupe')).toBeVisible();

    // Open Transport API directly from top Docs dropdown
    await page.locator('#btn-docs-menu').click();
    await page.locator('#docs-dropdown-menu [data-top-doc="transport-api"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Transport API (@pallattu/transport)');
    await expect(page.locator('body')).toHaveAttribute('data-product', 'transport');
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/transport');

    // Switch to Ingest in top Products dropdown -> Ingest hero, flat sidebar links, and @pallattu/ingest pill
    await selectProduct(page, 'ingest');
    await expect(page.locator('[data-hero-product="ingest"]')).toBeVisible();
    await expect(page.locator('#products-menu-label')).toHaveText('Ingest');
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/ingest');
    await expect(page.locator('#app-sidebar [data-doc="ingest-api"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="ingest-react"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="ingest-vue"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="ingest-angular"]')).toBeVisible();
    await expect(page.locator('#app-sidebar [data-doc="ingest-web-component"]')).toBeVisible();

    await page.locator('#app-sidebar [data-doc="ingest-react"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Ingest in React');
    await expect(page.locator('#docs-content-root .docs-code-block pre').nth(1)).toContainText('@pallattu/react/ingest');

    // Open Ingest API directly from top Docs dropdown
    await page.locator('#btn-docs-menu').click();
    await page.locator('#docs-dropdown-menu [data-top-doc="ingest-api"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Ingest API (@pallattu/ingest)');
    await expect(page.locator('#docs-content-root .docs-table tbody tr')).toHaveCount(7);
    await expect(page.locator('body')).toHaveAttribute('data-product', 'ingest');
  });

  test('every demo card exposes an inline </> Code toggle with TypeScript and React tabs', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    // Studio code toggle
    await page.locator('[data-code-toggle="deck-mount"]').click();
    await expect(page.locator('#studio-code-panel')).toBeVisible();
    await expect(page.locator('#studio-code-panel pre')).toContainText('PallattuDeck');
    await page.locator('#studio-code-panel .card-code-tab', { hasText: 'React' }).click();
    await expect(page.locator('#studio-code-panel pre')).toContainText('PallattuDeckView');

    // Charts tab: Waterfall card code toggle
    await selectProduct(page, 'charts');
    const wfToggle = page.locator('[data-code-toggle="standalone-waterfall"]');
    await wfToggle.click();
    await expect(wfToggle).toHaveAttribute('aria-expanded', 'true');

    // Table tab: new Data Grid examples mount and expose </> Code toggles
    await selectProduct(page, 'table');
    await expect(page.locator('#standalone-grouped-table .pt-table-root')).toBeVisible();
    await expect(page.locator('#standalone-stream-table .pt-table-root')).toBeVisible();
    await expect(page.locator('#standalone-remote-table .pt-table-root')).toBeVisible();
    await expect(page.locator('#standalone-custom-table .pt-table-root')).toBeVisible();
    const remoteCodeToggle = page.locator('[data-code-toggle="standalone-remote-table"]');
    await remoteCodeToggle.click();
    await expect(remoteCodeToggle).toHaveAttribute('aria-expanded', 'true');

    // Clicking a sidebar example opens a dedicated single-example page without scrolling
    await page.locator('[data-scroll-target="standalone-remote-table"]').click();
    expect(page.url()).toContain('#example/standalone-remote-table');
    await expect(page.locator('.hero')).toBeHidden();
    await expect(page.locator('#btn-back-to-gallery')).toBeVisible();
    await expect(page.locator('#standalone-remote-table')).toBeVisible();
    await expect(page.locator('#standalone-tree-table')).toBeHidden();

    // Returning to gallery restores all Data Grid cards
    await page.locator('#btn-back-to-gallery').click();
    await expect(page.locator('#standalone-tree-table')).toBeVisible();

    // Layout tab: Layout card code toggle
    await selectProduct(page, 'layout');
    const layoutToggle = page.locator('[data-code-toggle="standalone-layout"]');
    await layoutToggle.click();
    await expect(layoutToggle).toHaveAttribute('aria-expanded', 'true');
  });

  test('new gallery coverage demos (returns report, custom widget, remote sort/filter, chart-grid sync, bubble/normalized, matrix links) work end-to-end', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    // 1. Returns Report Studio example opens as a dedicated subpage (hero hidden, header shown, hash synced)
    await page.locator('[data-template-jump="returns-finished"]').click();
    expect(page.url()).toContain('#studio/returns-finished');
    await expect(page.locator('.hero')).toBeHidden();
    await expect(page.locator('#studio-page-header')).toBeVisible();
    await expect(page.locator('#studio-page-title')).toHaveText('Order Returns & Joins');
    await expect(page.locator('#returns-guide-banner')).toBeVisible();
    await expect(page.locator('#deck-mount')).toContainText('Monthly Distinct-Order Return Rate');
    await expect(page.locator('#deck-mount svg')).toContainText('March spike');
    await page.locator('#btn-returns-reopen').click();
    await expect(page.locator('#deck-mount svg')).toContainText('March spike');
    await page.locator('#btn-returns-load-blank').click();
    await expect(page.locator('#returns-guide-title')).toContainText('Blank Starting Point');

    // Back to Home button restores the landing hero
    await page.locator('#btn-studio-back-home').click();
    await expect(page.locator('.hero')).toBeVisible();
    await expect(page.locator('#studio-page-header')).toBeHidden();
    await page.locator('[data-template-jump="returns-finished"]').click();

    // 2. Studio custom widget & invalid options error isolation
    await page.locator('#btn-add-custom-widget').click();
    await expect(page.locator('#deck-mount .demo-status-banner-widget')).toBeVisible();
    await page.locator('#btn-add-invalid-widget').click();
    await expect(page.locator('#deck-mount')).toContainText('options.message must be a non-empty string');

    // 3. Charts: Explorer linked table sync + direct flat list of all 23 charts + Bubble/Normalized/Bar/Area/Pie/KPI
    await selectProduct(page, 'charts');
    await expect(page.locator('[data-charts-list="true"]')).toBeVisible();
    await expect(page.locator('#btn-charts-menu-toggle')).toHaveCount(0);
    await expect(page.locator('[data-charts-list="true"] [data-tab-jump="charts"]')).toHaveCount(32);
    await expect(page.locator('#standalone-explorer-table .pt-table-root')).toBeVisible();
    await expect(page.locator('#standalone-horizontal-stacked svg')).toBeVisible();
    await expect(page.locator('#standalone-diverging-bar svg')).toBeVisible();
    await expect(page.locator('#standalone-gauge svg')).toBeVisible();
    await expect(page.locator('#standalone-radar svg')).toBeVisible();
    await expect(page.locator('#standalone-dumbbell svg[role="img"]')).toBeVisible();
    await expect(page.locator('#standalone-calendar-heatmap svg')).toBeVisible();
    await expect(page.locator('#standalone-candlestick svg[role="img"]')).toBeVisible();
    await expect(page.locator('#standalone-sunburst svg')).toBeVisible();
    await expect(page.locator('#standalone-gantt svg')).toBeVisible();
    await expect(page.locator('#standalone-bubble svg')).toBeVisible();
    await expect(page.locator('#standalone-normalized svg')).toBeVisible();
    await expect(page.locator('#standalone-bar svg')).toBeVisible();
    await expect(page.locator('#standalone-area svg')).toBeVisible();
    await expect(page.locator('#standalone-pie svg')).toBeVisible();
    await expect(page.locator('#standalone-kpi')).toContainText('$2,480,000');
    await page.locator('[data-code-toggle="standalone-bubble"]').click();
    await page.locator('#standalone-bubble').locator('..').locator('.card-code-tab', { hasText: 'React' }).click();
    await expect(page.locator('#standalone-bubble').locator('..').locator('.card-code-panel pre')).toContainText(
      '@pallattu/react/charts'
    );

    // 4. Table: 100K remote row model honors global sort and shows request payload
    await selectProduct(page, 'table');
    await expect(page.locator('[data-hero-product="table"]')).toBeVisible();
    await page.locator('[data-scroll-target="standalone-remote-table"]').click();
    await expect(page.locator('#remote-request-preview')).toContainText('100,000 total matches');
    await page.locator('#standalone-remote-table [role="columnheader"]', { hasText: 'Amount' }).click();
    await expect(page.locator('#remote-request-preview')).toContainText('"key":"amount"');

    // Return to gallery and verify Editing Lifecycle custom cellRenderer + Save/Restore View
    await page.locator('#btn-back-to-gallery').click();
    await expect(page.locator('#standalone-custom-table')).toContainText('Healthy');
    await page.locator('#btn-custom-save-view').click();
    await expect(page.locator('#custom-edit-status')).toContainText('Saved view state');
    await page.locator('#btn-custom-restore-view').click();
    await expect(page.locator('#custom-edit-status')).toContainText('Restored saved');

    // 5. Capability Matrix links directly to live demos and API pages
    await page.locator('[data-doc="matrix"]').click();
    await expect(page.locator('#docs-content-root a[href="#example/standalone-bubble"]')).toBeVisible();
    await page.locator('#docs-content-root a[href="#example/standalone-bubble"]').click();
    expect(page.url()).toContain('#example/standalone-bubble');
    await expect(page.locator('#standalone-bubble')).toBeVisible();

    // 6. Schedule product showcase & <pallattu-schedule> render cleanly
    await selectProduct(page, 'schedule');
    await expect(page.locator('[data-hero-product="schedule"]')).toBeVisible();
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/schedule');
    await expect(page.locator('#standalone-schedule-view .ps-root')).toBeVisible();
    await expect(page.locator('#standalone-schedule-wc .ps-root')).toBeVisible();

    // 7. Quick Search jumps to Schedule API docs
    await page.locator('#btn-quick-search').click();
    await page.locator('#quick-search-input').fill('computeCriticalPath');
    await page.locator('#quick-search-input').press('Enter');
    await expect(page.locator('#docs-content-root h2')).toHaveText('Schedule API (@pallattu/schedule)');

    // 8. Flow product showcase & <pallattu-flow> render cleanly
    await selectProduct(page, 'flow');
    await expect(page.locator('[data-hero-product="flow"]')).toBeVisible();
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/flow');
    await expect(page.locator('#standalone-flow-canvas .pf-root')).toBeVisible();
    await expect(page.locator('#standalone-flow-wc .pf-root')).toBeVisible();

    // 9. Quick Search jumps to Flow API docs
    await page.locator('#btn-quick-search').click();
    await page.locator('#quick-search-input').fill('autoLayoutFlowGraph');
    await page.locator('#quick-search-input').press('Enter');
    await expect(page.locator('#docs-content-root h2')).toHaveText('Flow API (@pallattu/flow)');

    // 10. Query product showcase & <pallattu-query> render cleanly
    await selectProduct(page, 'query');
    await expect(page.locator('[data-hero-product="query"]')).toBeVisible();
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/query');
    await expect(page.locator('#standalone-query-builder .pq-root')).toBeVisible();
    await expect(page.locator('#standalone-query-wc .pq-root')).toBeVisible();

    // 11. Quick Search jumps to Query API docs
    await page.locator('#btn-quick-search').click();
    await page.locator('#quick-search-input').fill('compileToSql');
    await page.locator('#quick-search-input').press('Enter');
    await expect(page.locator('#docs-content-root h2')).toHaveText('Query API (@pallattu/query)');

    // 12. Diff product showcase & <pallattu-diff> render cleanly
    await selectProduct(page, 'diff');
    await expect(page.locator('[data-hero-product="diff"]')).toBeVisible();
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/diff');
    await expect(page.locator('#standalone-diff-viewer .pdiff-root')).toBeVisible();
    await expect(page.locator('#standalone-diff-wc .pdiff-root')).toBeVisible();

    // 13. Quick Search jumps to Diff API docs
    await page.locator('#btn-quick-search').click();
    await page.locator('#quick-search-input').fill('applyTableDiffDecisions');
    await page.locator('#quick-search-input').press('Enter');
    await expect(page.locator('#docs-content-root h2')).toHaveText('Diff API (@pallattu/diff)');

    // 14. Forms product showcase & <pallattu-form> render cleanly
    await selectProduct(page, 'forms');
    await expect(page.locator('[data-hero-product="forms"]')).toBeVisible();
    await expect(page.locator('#install-pill-cmd')).toHaveText('npm i @pallattu/forms');
    await expect(page.locator('#standalone-forms-wizard .pfm-root')).toBeVisible();
    await expect(page.locator('#standalone-forms-wc .pfm-root')).toBeVisible();

    // 15. Quick Search jumps to Forms API docs
    await page.locator('#btn-quick-search').click();
    await page.locator('#quick-search-input').fill('serializeFormDraft');
    await page.locator('#quick-search-input').press('Enter');
    await expect(page.locator('#docs-content-root h2')).toHaveText('Forms API (@pallattu/forms)');

    expect(errors).toEqual([]);
  });

  test('focus-mode chart examples collapse empty grid wrappers and expand 3-column grid cards to full width', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(`${DEV_BASE}/#example/standalone-bar`);
    await expect(page.locator('#standalone-bar svg[role="img"]')).toBeVisible();

    const barLayout = await page.evaluate(() => {
      const focusBar = document.getElementById('example-focus-bar')!.getBoundingClientRect();
      const card = document.querySelector('#tab-charts .demo-card.focused-example')!.getBoundingClientRect();
      const tabPanel = document.getElementById('tab-charts')!.getBoundingClientRect();
      return {
        gapBelowFocusBar: card.top - focusBar.bottom,
        widthRatio: card.width / tabPanel.width,
      };
    });
    expect(barLayout.gapBelowFocusBar).toBeGreaterThanOrEqual(0);
    expect(barLayout.gapBelowFocusBar).toBeLessThanOrEqual(24);
    expect(barLayout.widthRatio).toBeGreaterThanOrEqual(0.9);

    await page.goto(`${DEV_BASE}/#example/standalone-boxplot`);
    await expect(page.locator('#standalone-boxplot svg[role="img"]')).toBeVisible();

    const boxplotLayout = await page.evaluate(() => {
      const focusBar = document.getElementById('example-focus-bar')!.getBoundingClientRect();
      const card = document.querySelector('#tab-charts .demo-card.focused-example')!.getBoundingClientRect();
      const tabPanel = document.getElementById('tab-charts')!.getBoundingClientRect();
      return {
        gapBelowFocusBar: card.top - focusBar.bottom,
        widthRatio: card.width / tabPanel.width,
      };
    });
    expect(boxplotLayout.gapBelowFocusBar).toBeGreaterThanOrEqual(0);
    expect(boxplotLayout.gapBelowFocusBar).toBeLessThanOrEqual(24);
    expect(boxplotLayout.widthRatio).toBeGreaterThanOrEqual(0.9);
    expect(errors).toEqual([]);
  });
});

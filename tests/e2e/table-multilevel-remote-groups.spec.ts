import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Table Multi-Level Remote Grouping (region -> account -> invoice)', () => {
  test('expands region -> account -> paged invoices, retries failed account keeping sibling expanded, collapses/re-expands, and drops stale responses on filter change', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'multilevel-remote-host';
      host.style.cssText = 'position:fixed;inset:0;height:820px;background:#fff;z-index:10000;';
      document.body.appendChild(host);

      let failGlobexOnce = true;
      const acmeInvoices = Array.from({ length: 14 }, (_, i) => ({
        id: `INV-A-${i + 1}`,
        region: 'North',
        account: 'Acme',
        amount: (i + 1) * 100,
      }));
      const globexInvoices = Array.from({ length: 4 }, (_, i) => ({
        id: `INV-G-${i + 1}`,
        region: 'North',
        account: 'Globex',
        amount: (i + 1) * 250,
      }));

      new PallattuTable(host, {
        rows: [],
        rowKey: 'id',
        searchable: true,
        exportable: false,
        groupBy: ['region', 'account'],
        columns: [
          { key: 'id', label: 'Invoice', width: 140 },
          { key: 'region', label: 'Region', width: 110 },
          { key: 'account', label: 'Account', width: 120 },
          { key: 'amount', label: 'Amount', width: 110, align: 'right' },
        ],
        remoteRowSource: {
          blockSize: 10,
          async getRows(req) {
            const path = req.groupPath ?? [];
            if (req.searchQuery === 'south') {
              return {
                rows: [],
                totalRows: 2,
                groups: [{ groupKey: 'region=South', path: ['South'], label: 'South', childCount: 2 }],
              };
            }
            // Level 0: Regions
            if (path.length === 0) {
              return {
                rows: [],
                totalRows: 18,
                groups: [{ groupKey: 'region=North', path: ['North'], label: 'North', childCount: 2 }],
              };
            }
            // Level 1: Accounts under North
            if (path.length === 1 && path[0] === 'North') {
              const accounts = [
                { groupKey: 'North/Acme', path: ['North', 'Acme'], label: 'Acme', childCount: 14 },
                { groupKey: 'North/Globex', path: ['North', 'Globex'], label: 'Globex', childCount: 4 },
              ];
              return {
                rows: [],
                totalRows: accounts.length,
                groups: accounts.slice(req.startRow, req.endRow),
              };
            }
            // Level 2: Paged Invoices under North -> Acme
            if (path.length === 2 && path[0] === 'North' && path[1] === 'Acme') {
              return {
                rows: acmeInvoices.slice(req.startRow, req.endRow),
                totalRows: acmeInvoices.length,
              };
            }
            // Level 2: Invoices under North -> Globex (fails once, then succeeds)
            if (path.length === 2 && path[0] === 'North' && path[1] === 'Globex') {
              if (failGlobexOnce) {
                failGlobexOnce = false;
                throw new Error('Globex invoices timeout');
              }
              return {
                rows: globexInvoices.slice(req.startRow, req.endRow),
                totalRows: globexInvoices.length,
              };
            }
            return { rows: [], totalRows: 0 };
          },
        },
      });
    });

    const host = page.locator('#multilevel-remote-host');
    await expect(host).toContainText('North');

    // 1. Expand Region -> North -> loads Accounts (Acme, Globex)
    await host.locator('[role="row"][aria-expanded]', { hasText: 'North' }).click();
    await expect(host).toContainText('Acme');
    await expect(host).toContainText('Globex');

    // 2. Expand Account -> Acme -> loads paged invoices across blocks (1..14)
    await host.locator('[role="row"][aria-expanded]', { hasText: 'Acme' }).click();
    await expect(host).toContainText('INV-A-1');
    await expect(host).toContainText('INV-A-14');
    await expect(host.locator('[data-pt-row-key="INV-A-14"]')).toBeVisible();

    // 3. Expand Account -> Globex -> fails once, sibling Acme stays expanded!
    await host.locator('[role="row"][aria-expanded]', { hasText: 'Globex' }).click();
    const banner = host.locator('[data-pt-remote-banner="true"]');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Globex invoices timeout');
    await expect(host).toContainText('INV-A-1');

    // 4. Retry reloads Globex invoices while keeping Acme expanded
    await banner.getByRole('button', { name: 'Retry' }).click();
    await expect(banner).toBeHidden();
    await expect(host).toContainText('INV-G-1');
    await expect(host).toContainText('INV-G-4');
    await expect(host).toContainText('INV-A-14');

    // 5. Collapse and re-expand Acme -> row identity stays intact
    await host.locator('[role="row"][aria-expanded]', { hasText: 'Acme' }).click();
    await expect(host).not.toContainText('INV-A-14');
    await host.locator('[role="row"][aria-expanded]', { hasText: 'Acme' }).click();
    await expect(host.locator('[data-pt-row-key="INV-A-14"]')).toBeVisible();

    // 6. Filter change resets to filtered root groups cleanly
    await host.locator('input[type="search"]').fill('south');
    await expect(host).toContainText('South');
    await expect(host).not.toContainText('INV-A-14');
  });
});

test('fetches later account pages below expanded invoices and ignores a late reply after search', async ({ page }) => {
  await page.goto(DEV_BASE);
  await page.evaluate(async () => {
    const { PallattuTable } = await import('/packages/table/src/index.ts');
    const host = document.createElement('div');
    host.id = 'paged-accounts';
    host.style.cssText = 'position:fixed;inset:0;height:200px;background:white;z-index:10000';
    document.body.append(host);
    const accounts = Array.from({ length: 30 }, (_, i) => ({
      groupKey: 'account-' + i, label: 'Account ' + i, path: ['North', String(i)], childCount: 40,
    }));
    const invoices = Array.from({ length: 40 }, (_, i) => ({ id: 'invoice-' + i }));
    new PallattuTable(host, {
      rows: [], columns: [{ key: 'id' }], rowKey: 'id', rowHeight: 30, overscan: 1,
      groupBy: ['region', 'account'], searchable: true,
      remoteRowSource: { blockSize: 10, async getRows(req) {
        const path = req.groupPath ?? [];
        if (req.searchQuery) return { rows: [], totalRows: 0, groups: [] };
        if (!path.length) return { rows: [], totalRows: 1200,
          groups: [{ groupKey: 'north', label: 'North', path: ['North'], childCount: accounts.length }] };
        if (path.length === 1) return { rows: [], totalRows: accounts.length, groups: accounts.slice(req.startRow, req.endRow) };
        if (path[1] === '29') {
          await new Promise<void>(resolve => host.addEventListener('release-response', () => resolve(), { once: true }));
          host.dataset.returned = 'yes';
          return { rows: [{ id: 'obsolete-invoice' }], totalRows: 1 };
        }
        return { rows: invoices.slice(req.startRow, req.endRow), totalRows: invoices.length };
      } },
    });
  });
  const host = page.locator('#paged-accounts');
  const grid = host.getByRole('grid');
  await expect(host).toContainText('North');
  await grid.press('Home');
  await grid.press('Enter');
  await expect(host).toContainText('Account 0');
  await grid.press('ArrowDown');
  await grid.press('Space');
  await expect(host).toContainText('invoice-0');
  await host.getByRole('grid').evaluate(el => { el.scrollTop = el.scrollHeight; });
  const last = host.getByRole('row', { name: /Account 29 / });
  await expect(last).toBeVisible();
  await grid.press('End');
  await expect(last).toHaveAttribute('id', /-group-/);
  await expect(grid).toHaveAttribute('aria-activedescendant', (await last.getAttribute('id'))!);
  await grid.press('Enter');
  await host.getByRole('searchbox').fill('different region');
  await expect(last).toHaveCount(0);
  await host.dispatchEvent('release-response');
  await expect(host).toHaveAttribute('data-returned', 'yes');
  await expect(host).not.toContainText('obsolete-invoice');
});

test('expandAllGroups progressively expands newly fetched remote child groups and respects maxDepth', async ({
  page,
}) => {
  await page.goto(DEV_BASE);
  await page.evaluate(async () => {
    const { PallattuTable } = await import('/packages/table/src/index.ts');
    const host = document.createElement('div');
    host.id = 'remote-expand-all-host';
    host.style.cssText = 'position:fixed;inset:0;height:600px;background:#fff;z-index:10000;';
    document.body.innerHTML = '';
    document.body.appendChild(host);

    const table = new PallattuTable(host, {
      rows: [],
      rowKey: 'id',
      groupBy: ['region', 'account'],
      searchable: false,
      exportable: false,
      columns: [
        { key: 'id', label: 'Invoice', width: 140 },
        { key: 'region', label: 'Region', width: 120 },
        { key: 'account', label: 'Account', width: 120 },
      ],
      remoteRowSource: {
        blockSize: 10,
        async getRows(req) {
          const path = req.groupPath ?? [];
          if (path.length === 0) {
            return {
              rows: [],
              totalRows: 2,
              groups: [{ groupKey: 'region=North', path: ['North'], label: 'North', childCount: 1 }],
            };
          }
          if (path.length === 1 && path[0] === 'North') {
            return {
              rows: [],
              totalRows: 1,
              groups: [{ groupKey: 'North/Acme', path: ['North', 'Acme'], label: 'Acme', childCount: 2 }],
            };
          }
          return {
            rows: [
              { id: 'INV-1', region: 'North', account: 'Acme' },
              { id: 'INV-2', region: 'North', account: 'Acme' },
            ],
            totalRows: 2,
          };
        },
      },
    });
    (window as unknown as Record<string, unknown>).__remoteExpandTable = table;
  });

  const host = page.locator('#remote-expand-all-host');
  await expect(host).toContainText('North');

  // maxDepth: 1 expands parent region and leaves newly fetched child account collapsed
  await page.evaluate(() => {
    (
      window as unknown as { __remoteExpandTable: { expandAllGroups: (o?: { maxDepth?: number }) => void } }
    ).__remoteExpandTable.expandAllGroups({ maxDepth: 1 });
  });
  await expect(host).toContainText('Acme');
  await expect(host).not.toContainText('INV-1');

  // Full expandAllGroups() expands parent AND newly fetched child groups down to leaves
  await page.evaluate(() => {
    (
      window as unknown as { __remoteExpandTable: { collapseAllGroups: () => void; expandAllGroups: () => void } }
    ).__remoteExpandTable.collapseAllGroups();
    (
      window as unknown as { __remoteExpandTable: { expandAllGroups: () => void } }
    ).__remoteExpandTable.expandAllGroups();
  });
  await expect(host).toContainText('Acme');
  await expect(host).toContainText('INV-1');
  await expect(host).toContainText('INV-2');
});

test('grouped remote selection aligns display-order isRowSelectable indices across UI and Select All when groups open out of order', async ({
  page,
}) => {
  await page.goto(DEV_BASE);
  await page.evaluate(async () => {
    const { PallattuTable } = await import('/packages/table/src/index.ts');
    const host = document.createElement('div');
    host.id = 'remote-grouped-sel-host';
    host.style.cssText = 'position:fixed;inset:0;height:600px;background:#fff;z-index:10000;';
    document.body.innerHTML = '';
    document.body.appendChild(host);

    const table = new PallattuTable(host, {
      rows: [],
      rowKey: 'id',
      selectable: 'multiple',
      isRowSelectable: (_row, index) => index === 0,
      groupBy: ['grp'],
      searchable: false,
      exportable: false,
      columns: [
        { key: 'id', label: 'ID', width: 120 },
        { key: 'grp', label: 'Group', width: 120 },
      ],
      remoteRowSource: {
        blockSize: 10,
        async getRows(req) {
          const path = req.groupPath ?? [];
          if (path.length === 0) {
            return {
              rows: [],
              totalRows: 4,
              groups: [
                { groupKey: 'grp=A', label: 'Group A', path: ['A'], childCount: 2 },
                { groupKey: 'grp=B', label: 'Group B', path: ['B'], childCount: 2 },
              ],
            };
          }
          const g = path[0]!;
          return {
            rows: [
              { id: `${g}1`, grp: g },
              { id: `${g}2`, grp: g },
            ],
            totalRows: 2,
          };
        },
      },
    });
    (window as unknown as Record<string, unknown>).__remoteGrpSel = table;
  });

  const host = page.locator('#remote-grouped-sel-host');
  await expect(host).toContainText('Group A');
  await expect(host).toContainText('Group B');

  // Open Group B first, then Group A
  await host.getByRole('row', { name: /Group B/ }).click();
  await expect(host).toContainText('B1');
  await host.getByRole('row', { name: /Group A/ }).click();
  await expect(host).toContainText('A1');

  // UI checkbox eligibility follows display order: A1 (index 0) enabled, B1 (index 2) disabled
  await expect(host.locator('input[aria-label="Select row A1"]')).toBeEnabled();
  await expect(host.locator('input[aria-label="Select row B1"]')).toBeDisabled();

  // Select All picks A1 (display index 0), never B1 (load order 0)
  await host.locator('input[aria-label="Select all rows"]').check();
  const afterOpenBoth = await page.evaluate(() => {
    const t = (window as unknown as {
      __remoteGrpSel: {
        getSelectedRowKeys: () => string[];
        getSelectedRows: () => Array<{ id: string }>;
        getSelectionDescriptor: () => { mode: string; includedRowKeys: string[]; selectedCount: number };
      };
    }).__remoteGrpSel;
    return {
      keys: t.getSelectedRowKeys(),
      rows: t.getSelectedRows().map((r) => r.id),
      desc: t.getSelectionDescriptor(),
    };
  });
  expect(afterOpenBoth.keys).toEqual(['A1']);
  expect(afterOpenBoth.rows).toEqual(['A1']);
  expect(afterOpenBoth.desc).toMatchObject({
    mode: 'explicit',
    includedRowKeys: ['A1'],
    selectedCount: 1,
  });

  // Collapse Group A -> cached A1 stays available in getSelectedCount, getSelectedRowKeys, and getSelectedRows
  await host.getByRole('row', { name: /Group A/ }).click();
  await expect(host.locator('input[aria-label="Select row B1"]')).toBeEnabled();
  const whileACollapsed = await page.evaluate(() => {
    const t = (window as unknown as {
      __remoteGrpSel: {
        getSelectedCount: () => number;
        getSelectedRowKeys: () => string[];
        getSelectedRows: () => Array<{ id: string }>;
      };
    }).__remoteGrpSel;
    return {
      count: t.getSelectedCount(),
      keys: t.getSelectedRowKeys(),
      rows: t.getSelectedRows().map((r) => r.id),
    };
  });
  expect(whileACollapsed).toEqual({ count: 1, keys: ['A1'], rows: ['A1'] });

  // Clearing and selecting all now targets B1 (display index 0)
  await host.locator('input[aria-label="Select all rows"]').uncheck();
  await host.locator('input[aria-label="Select all rows"]').check();
  const afterCollapseA = await page.evaluate(() => {
    const t = (window as unknown as {
      __remoteGrpSel: {
        getSelectedRowKeys: () => string[];
        getSelectionDescriptor: () => { includedRowKeys: string[]; selectedCount: number };
      };
    }).__remoteGrpSel;
    return {
      keys: t.getSelectedRowKeys(),
      desc: t.getSelectionDescriptor(),
    };
  });
  expect(afterCollapseA.keys).toEqual(['B1']);
  expect(afterCollapseA.desc.includedRowKeys).toEqual(['B1']);

  // Collapse Group B too (both groups collapsed): cached B1 stays in count, keys, and getSelectedRows()
  await host.getByRole('row', { name: /Group B/ }).click();
  await expect(host.locator('input[aria-label="Select row B1"]')).toHaveCount(0);
  const whileBothCollapsed = await page.evaluate(() => {
    const t = (window as unknown as {
      __remoteGrpSel: {
        getSelectedCount: () => number;
        getSelectedRowKeys: () => string[];
        getSelectedRows: () => Array<{ id: string }>;
      };
    }).__remoteGrpSel;
    return {
      count: t.getSelectedCount(),
      keys: t.getSelectedRowKeys(),
      rows: t.getSelectedRows().map((r) => r.id),
    };
  });
  expect(whileBothCollapsed).toEqual({ count: 1, keys: ['B1'], rows: ['B1'] });

  // Reopen Group B: B1 remains checked and present in count, keys, and rows
  await host.getByRole('row', { name: /Group B/ }).click();
  await expect(host.locator('input[aria-label="Select row B1"]')).toBeChecked();
  const afterReopenB = await page.evaluate(() => {
    const t = (window as unknown as {
      __remoteGrpSel: {
        getSelectedCount: () => number;
        getSelectedRowKeys: () => string[];
        getSelectedRows: () => Array<{ id: string }>;
      };
    }).__remoteGrpSel;
    return {
      count: t.getSelectedCount(),
      keys: t.getSelectedRowKeys(),
      rows: t.getSelectedRows().map((r) => r.id),
    };
  });
  expect(afterReopenB).toEqual({ count: 1, keys: ['B1'], rows: ['B1'] });
});

test('retains cached selected rows in getSelectedCount, getSelectedRowKeys, and getSelectedRows through collapse and reopen', async ({
  page,
}) => {
  await page.goto(DEV_BASE);
  await page.evaluate(async () => {
    const { PallattuTable } = await import('/packages/table/src/index.ts');
    const host = document.createElement('div');
    host.id = 'remote-collapse-sel-host';
    host.style.cssText = 'position:fixed;inset:0;height:600px;background:#fff;z-index:10000;';
    document.body.innerHTML = '';
    document.body.appendChild(host);

    const table = new PallattuTable(host, {
      rows: [],
      rowKey: 'id',
      selectable: 'multiple',
      groupBy: ['grp'],
      searchable: false,
      exportable: false,
      columns: [
        { key: 'id', label: 'ID', width: 120 },
        { key: 'grp', label: 'Group', width: 120 },
      ],
      remoteRowSource: {
        blockSize: 10,
        async getRows(req) {
          const path = req.groupPath ?? [];
          if (path.length === 0) {
            return {
              rows: [],
              totalRows: 4,
              groups: [
                { groupKey: 'grp=A', label: 'Group A', path: ['A'], childCount: 2 },
                { groupKey: 'grp=B', label: 'Group B', path: ['B'], childCount: 2 },
              ],
            };
          }
          const g = path[0]!;
          return {
            rows: [
              { id: `${g}1`, grp: g, value: 10 },
              { id: `${g}2`, grp: g, value: 20 },
            ],
            totalRows: 2,
          };
        },
      },
    });
    (window as unknown as Record<string, unknown>).__remoteCollapseSel = table;
  });

  const host = page.locator('#remote-collapse-sel-host');
  await expect(host).toContainText('Group A');

  // Open Group A and select A1
  await host.getByRole('row', { name: /Group A/ }).click();
  await expect(host).toContainText('A1');
  await host.locator('input[aria-label="Select row A1"]').check();

  const readSelection = () =>
    page.evaluate(() => {
      const t = (window as unknown as {
        __remoteCollapseSel: {
          getSelectedCount: () => number;
          getSelectedRowKeys: () => string[];
          getSelectedRows: () => Array<{ id: string; grp: string; value: number }>;
        };
      }).__remoteCollapseSel;
      return {
        count: t.getSelectedCount(),
        keys: t.getSelectedRowKeys(),
        rows: t.getSelectedRows(),
      };
    });

  expect(await readSelection()).toEqual({
    count: 1,
    keys: ['A1'],
    rows: [{ id: 'A1', grp: 'A', value: 10 }],
  });

  // Collapse Group A: count, keys, and cached row objects stay intact
  await host.getByRole('row', { name: /Group A/ }).click();
  await expect(host.locator('input[aria-label="Select row A1"]')).toHaveCount(0);
  expect(await readSelection()).toEqual({
    count: 1,
    keys: ['A1'],
    rows: [{ id: 'A1', grp: 'A', value: 10 }],
  });

  // Reopen Group A: selection and UI checkbox remain consistent
  await host.getByRole('row', { name: /Group A/ }).click();
  await expect(host.locator('input[aria-label="Select row A1"]')).toBeChecked();
  expect(await readSelection()).toEqual({
    count: 1,
    keys: ['A1'],
    rows: [{ id: 'A1', grp: 'A', value: 10 }],
  });
});

test('keeps remote Select All selectedCount consistent through group collapse and reopen when selectableTotalRows is omitted', async ({
  page,
}) => {
  await page.goto(DEV_BASE);
  await page.evaluate(async () => {
    const { PallattuTable } = await import('/packages/table/src/index.ts');
    const host = document.createElement('div');
    host.id = 'remote-collapse-allmatching-host';
    host.style.cssText = 'position:fixed;inset:0;height:600px;background:#fff;z-index:10000;';
    document.body.innerHTML = '';
    document.body.appendChild(host);

    const table = new PallattuTable(host, {
      rows: [],
      rowKey: 'id',
      selectable: 'multiple',
      groupBy: ['grp'],
      searchable: false,
      exportable: false,
      isRowSelectable: (row) => row.eligible === true,
      selectionEligibility: { rule: 'eligible = true' },
      columns: [
        { key: 'id', label: 'ID', width: 120 },
        { key: 'grp', label: 'Group', width: 120 },
      ],
      remoteRowSource: {
        blockSize: 10,
        async getRows(req) {
          const path = req.groupPath ?? [];
          if (path.length === 0) {
            return {
              rows: [],
              totalRows: 4,
              groups: [
                { groupKey: 'grp=A', label: 'Group A', path: ['A'], childCount: 2 },
                { groupKey: 'grp=B', label: 'Group B', path: ['B'], childCount: 2 },
              ],
            };
          }
          const g = path[0]!;
          return {
            rows: [
              { id: `${g}1`, grp: g, eligible: true },
              { id: `${g}2`, grp: g, eligible: false },
            ],
            totalRows: 2,
          };
        },
      },
    });
    (window as unknown as Record<string, unknown>).__remoteCollapseAll = table;
  });

  const host = page.locator('#remote-collapse-allmatching-host');
  await expect(host).toContainText('Group A');
  await expect(host).toContainText('Group B');

  await host.getByRole('row', { name: /Group A/ }).click();
  await expect(host).toContainText('A1');
  await host.getByRole('row', { name: /Group B/ }).click();
  await expect(host).toContainText('B1');

  await expect(host.locator('input[aria-label="Select row A1"]')).toBeEnabled();
  await expect(host.locator('input[aria-label="Select row A2"]')).toBeDisabled();
  await expect(host.locator('input[aria-label="Select row B1"]')).toBeEnabled();
  await expect(host.locator('input[aria-label="Select row B2"]')).toBeDisabled();

  const readState = (selectAllFirst = false) =>
    page.evaluate((runSelectAll) => {
      const t = (window as unknown as {
        __remoteCollapseAll: {
          selectAllMatching: () => void;
          getSelectedCount: () => number;
          getSelectedRows: () => Array<{ id: string }>;
          getSelectionDescriptor: () => {
            mode: string;
            selectedCount: number;
            selectedCountExact: boolean;
            excludedRowKeys: string[];
          };
        };
      }).__remoteCollapseAll;
      if (runSelectAll) t.selectAllMatching();
      const desc = t.getSelectionDescriptor();
      return {
        count: t.getSelectedCount(),
        descCount: desc.selectedCount,
        descExact: desc.selectedCountExact,
        mode: desc.mode,
        excluded: desc.excludedRowKeys,
        rows: t.getSelectedRows().map((r) => r.id).sort(),
      };
    }, selectAllFirst);

  // Select all eligible rows across both open groups (A1 and B1)
  expect(await readState(true)).toEqual({
    count: 2,
    descCount: 2,
    descExact: false,
    mode: 'allMatching',
    excluded: [],
    rows: ['A1', 'B1'],
  });

  // Collapse Group A: selectedCount remains 2 (not 1)
  await host.getByRole('row', { name: /Group A/ }).click();
  await expect(host.locator('input[aria-label="Select row A1"]')).toHaveCount(0);
  expect(await readState(false)).toEqual({
    count: 2,
    descCount: 2,
    descExact: false,
    mode: 'allMatching',
    excluded: [],
    rows: ['A1', 'B1'],
  });

  // Collapse Group B too: selectedCount remains 2 (not 0)
  await host.getByRole('row', { name: /Group B/ }).click();
  await expect(host.locator('input[aria-label="Select row B1"]')).toHaveCount(0);
  expect(await readState(false)).toEqual({
    count: 2,
    descCount: 2,
    descExact: false,
    mode: 'allMatching',
    excluded: [],
    rows: ['A1', 'B1'],
  });

  // Reopen both groups: checkboxes and selection counts stay consistent
  await host.getByRole('row', { name: /Group A/ }).click();
  await host.getByRole('row', { name: /Group B/ }).click();
  await expect(host.locator('input[aria-label="Select row A1"]')).toBeChecked();
  await expect(host.locator('input[aria-label="Select row B1"]')).toBeChecked();
  await expect(host.locator('input[aria-label="Select row A2"]')).toBeDisabled();
  await expect(host.locator('input[aria-label="Select row B2"]')).toBeDisabled();
  expect(await readState(false)).toEqual({
    count: 2,
    descCount: 2,
    descExact: false,
    mode: 'allMatching',
    excluded: [],
    rows: ['A1', 'B1'],
  });

  // Exclude A1 and collapse both groups again: selectedCount stays 1 and rows=['B1']
  await host.locator('input[aria-label="Select row A1"]').uncheck();
  await host.getByRole('row', { name: /Group A/ }).click();
  await host.getByRole('row', { name: /Group B/ }).click();
  await expect(host.locator('input[aria-label="Select row A1"]')).toHaveCount(0);
  await expect(host.locator('input[aria-label="Select row B1"]')).toHaveCount(0);
  expect(await readState(false)).toEqual({
    count: 1,
    descCount: 1,
    descExact: false,
    mode: 'allMatching',
    excluded: ['A1'],
    rows: ['B1'],
  });
});

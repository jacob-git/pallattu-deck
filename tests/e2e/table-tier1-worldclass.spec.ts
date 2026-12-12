import { expect, test } from '@playwright/test';

const PACKED_TABLE_URL = 'http://127.0.0.1:4179/table-only.html';

test.describe('Table World-Class Tier 1 Ergonomics & Async Set Filter', () => {
  test('supports pointer drag cell range selection, live fill-handle preview, smart series fill, and Ctrl+Z undo', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(PACKED_TABLE_URL);

    await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');
      const host = document.createElement('div');
      host.id = 'wc-drag-host';
      host.style.cssText = 'width:760px;height:360px;margin:16px';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const rows = [
        { id: 'R1', qty: 10, due: '2026-01-01', label: 'Task 01' },
        { id: 'R2', qty: 20, due: '2026-01-02', label: 'Task 02' },
        { id: 'R3', qty: 0, due: '', label: '' },
        { id: 'R4', qty: 0, due: '', label: '' },
        { id: 'R5', qty: 0, due: '', label: '' },
      ];

      (window as unknown as Record<string, unknown>).__wcDrag = new PallattuTable(host, {
        rows,
        rowKey: 'id',
        editable: true,
        searchable: false,
        exportable: false,
        columns: [
          { key: 'id', label: 'ID', width: 70, editable: false },
          { key: 'qty', label: 'Qty', width: 100, align: 'right', editable: true, editor: 'number' },
          { key: 'due', label: 'Due', width: 130, editable: true },
          { key: 'label', label: 'Label', width: 130, editable: true },
        ],
      });
    });

    const host = page.locator('#wc-drag-host');

    // 1. Click-and-drag rectangular selection from R1:qty to R2:due
    const r1Qty = host.locator('[data-pt-row-key="R1"] [data-pt-col-key="qty"]');
    const r2Due = host.locator('[data-pt-row-key="R2"] [data-pt-col-key="due"]');
    const b1 = (await r1Qty.boundingBox())!;
    const b2 = (await r2Due.boundingBox())!;

    await page.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2);
    await page.mouse.down();
    await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2, { steps: 6 });
    await page.mouse.up();

    const dragResult = await page.evaluate(() => {
      const t = (window as unknown as Record<string, unknown>).__wcDrag as {
        getSelectedCellRange: () => Array<{ rowKey: string; columnKey: string }>;
        getSelectionSummary: () => { cellCount: number; sum: number };
      };
      return {
        coords: t.getSelectedCellRange(),
        summary: t.getSelectionSummary(),
      };
    });

    expect(dragResult.coords).toHaveLength(4);
    expect(dragResult.summary.cellCount).toBe(4);
    expect(dragResult.summary.sum).toBe(30);

    // 2. Select R1:qty..R2:qty, verify fill handle sits at R2:qty, drag down to R4:qty with live preview
    await r1Qty.click();
    const r2Qty = host.locator('[data-pt-row-key="R2"] [data-pt-col-key="qty"]');
    await r2Qty.click({ modifiers: ['Shift'] });

    const handle = host.locator('[data-pt-fill-handle="true"]');
    await expect(handle).toBeVisible();
    const hBox = (await handle.boundingBox())!;
    const r4QtyBox = (await host.locator('[data-pt-row-key="R4"] [data-pt-col-key="qty"]').boundingBox())!;

    await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + hBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(r4QtyBox.x + r4QtyBox.width / 2, r4QtyBox.y + r4QtyBox.height / 2, { steps: 5 });

    // Live preview indicator should highlight R3:qty and R4:qty before pointerup
    await expect(host.locator('[data-pt-fill-preview="true"]')).toHaveCount(2);
    await page.mouse.up();

    const afterNumericSeries = await page.evaluate(() => {
      const t = (window as unknown as Record<string, unknown>).__wcDrag as {
        getRows: () => Array<Record<string, unknown>>;
      };
      return t.getRows().map((r) => r.qty);
    });
    expect(afterNumericSeries).toEqual([10, 20, 30, 40, 0]);

    // 3. Undo restores R3 and R4 to 0
    await host.locator('[role="grid"]').focus();
    await page.keyboard.press('ControlOrMeta+z');
    const afterUndo = await page.evaluate(() => {
      const t = (window as unknown as Record<string, unknown>).__wcDrag as {
        getRows: () => Array<Record<string, unknown>>;
      };
      return t.getRows().map((r) => r.qty);
    });
    expect(afterUndo).toEqual([10, 20, 0, 0, 0]);

    // 4. Smart ISO date series fill down from R1:due..R2:due to R4:due
    await host.locator('[data-pt-row-key="R1"] [data-pt-col-key="due"]').click();
    await host.locator('[data-pt-row-key="R2"] [data-pt-col-key="due"]').click({ modifiers: ['Shift'] });
    const dateHandle = host.locator('[data-pt-fill-handle="true"]');
    const dhBox = (await dateHandle.boundingBox())!;
    const r4DueBox = (await host.locator('[data-pt-row-key="R4"] [data-pt-col-key="due"]').boundingBox())!;

    await page.mouse.move(dhBox.x + dhBox.width / 2, dhBox.y + dhBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(r4DueBox.x + r4DueBox.width / 2, r4DueBox.y + r4DueBox.height / 2, { steps: 4 });
    await page.mouse.up();

    const afterDateSeries = await page.evaluate(() => {
      const t = (window as unknown as Record<string, unknown>).__wcDrag as {
        getRows: () => Array<Record<string, unknown>>;
      };
      return t.getRows().map((r) => r.due);
    });
    expect(afterDateSeries).toEqual(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '']);
    expect(errors).toEqual([]);
  });

  test('supports single selection, isRowSelectable, Shift+Click range selection, and groupSelectsChildren', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(PACKED_TABLE_URL);

    // 1. Single selection mode
    await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');
      const host = document.createElement('div');
      host.id = 'wc-single-host';
      host.style.cssText = 'width:680px;height:220px;margin:12px';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      (window as unknown as Record<string, unknown>).__wcSingle = new PallattuTable(host, {
        rows: [
          { id: 'S1', name: 'One' },
          { id: 'S2', name: 'Two' },
          { id: 'S3', name: 'Three' },
        ],
        rowKey: 'id',
        selectable: 'single',
        searchable: false,
        exportable: false,
        columns: [
          { key: 'id', label: 'ID', width: 90 },
          { key: 'name', label: 'Name', width: 160 },
        ],
      });
    });

    const singleHost = page.locator('#wc-single-host');
    await expect(singleHost.locator('[role="grid"]')).toHaveAttribute('aria-multiselectable', 'false');
    await expect(singleHost.locator('[aria-label="Select all rows"]')).toHaveCount(0);

    await singleHost.locator('[aria-label="Select row S1"]').check();
    await singleHost.locator('[aria-label="Select row S2"]').check();
    const singleKeys = await page.evaluate(() => {
      return (window as unknown as { __wcSingle: { getSelectedRowKeys: () => string[] } }).__wcSingle.getSelectedRowKeys();
    });
    expect(singleKeys).toEqual(['S2']);

    // 2. Multi-selection with isRowSelectable, Shift+Click, and groupSelectsChildren
    await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');
      const host = document.createElement('div');
      host.id = 'wc-multi-host';
      host.style.cssText = 'width:680px;height:360px;margin:12px';
      document.body.appendChild(host);

      const rows = [
        { id: 'M1', region: 'North', status: 'Active', arr: 100 },
        { id: 'M2', region: 'North', status: 'Locked', arr: 200 },
        { id: 'M3', region: 'North', status: 'Active', arr: 300 },
        { id: 'M4', region: 'South', status: 'Active', arr: 400 },
        { id: 'M5', region: 'South', status: 'Active', arr: 500 },
      ];

      (window as unknown as Record<string, unknown>).__wcMulti = new PallattuTable(host, {
        rows,
        rowKey: 'id',
        selectable: true,
        groupBy: 'region',
        groupSelectsChildren: true,
        searchable: false,
        exportable: false,
        isRowSelectable: (row) => row.status !== 'Locked',
        columns: [
          { key: 'id', label: 'ID', width: 80 },
          { key: 'region', label: 'Region', width: 100 },
          { key: 'status', label: 'Status', width: 100 },
          { key: 'arr', label: 'ARR', width: 100 },
        ],
      });
    });

    const multiHost = page.locator('#wc-multi-host');
    await expect(multiHost.locator('[role="grid"]')).toHaveAttribute('aria-multiselectable', 'true');

    // M2 is locked -> disabled checkbox
    const m2Chk = multiHost.locator('[aria-label="Select row M2"]');
    await expect(m2Chk).toBeDisabled();
    await expect(m2Chk).toHaveAttribute('aria-disabled', 'true');

    // Click North group checkbox -> selects M1 and M3 (skips M2) without collapsing North group
    const northChk = multiHost.locator('[data-pt-group-select="North"]');
    await northChk.check();
    await expect(multiHost.locator('[data-pt-row-key="M1"]')).toBeVisible();

    const afterGroupCheck = await page.evaluate(() => {
      return (window as unknown as { __wcMulti: { getSelectedRowKeys: () => string[] } }).__wcMulti.getSelectedRowKeys();
    });
    expect(afterGroupCheck.sort()).toEqual(['M1', 'M3']);

    // Uncheck M3 -> North group checkbox becomes indeterminate
    await multiHost.locator('[aria-label="Select row M3"]').uncheck();
    const northIndeterminate = await northChk.evaluate((el) => (el as HTMLInputElement).indeterminate);
    expect(northIndeterminate).toBe(true);

    // Shift+Click M5 from M3 anchor -> selects M3, M4, M5
    await multiHost.locator('[aria-label="Select row M3"]').check();
    await multiHost.locator('[aria-label="Select row M5"]').click({ modifiers: ['Shift'] });
    const afterShiftClick = await page.evaluate(() => {
      return (window as unknown as { __wcMulti: { getSelectedRowKeys: () => string[] } }).__wcMulti.getSelectedRowKeys();
    });
    expect(afterShiftClick.sort()).toEqual(['M1', 'M3', 'M4', 'M5']);

    // Restoring multi-select state into single-select mode clamps to explicit single key
    const singleRestore = await page.evaluate(() => {
      const s = (window as unknown as {
        __wcSingle: {
          setState: (p: Record<string, unknown>) => void;
          selectAllMatching: () => void;
          getState: () => { selectionMode: string; selectedRowKeys: string[] };
          getSelectedRowKeys: () => string[];
          getSelectionDescriptor: () => { mode: string; includedRowKeys: string[]; selectedCount: number };
        };
      }).__wcSingle;
      s.setState({ selectedRowKeys: ['S1', 'S2', 'S3'], selectionMode: 'allMatching' });
      s.selectAllMatching();
      return {
        state: s.getState(),
        keys: s.getSelectedRowKeys(),
        desc: s.getSelectionDescriptor(),
      };
    });
    expect(singleRestore.keys).toHaveLength(1);
    expect(singleRestore.keys).toEqual(['S3']);
    expect(singleRestore.state.selectionMode ?? 'explicit').toBe('explicit');
    expect(singleRestore.desc.mode).toBe('explicit');
    expect(singleRestore.desc.selectedCount).toBe(1);

    // selectAllMatching and setState enforce isRowSelectable (M2 is Locked)
    const multiRules = await page.evaluate(() => {
      const m = (window as unknown as {
        __wcMulti: {
          selectAllMatching: () => void;
          getSelectedRows: () => Array<{ id: string }>;
          getSelectedCount: () => number;
          isRowSelected: (k: string) => boolean;
          getSelectionDescriptor: () => { mode: string; excludedRowKeys: string[]; selectedCount: number };
          setState: (p: Record<string, unknown>) => void;
          getSelectedRowKeys: () => string[];
        };
      }).__wcMulti;
      m.selectAllMatching();
      const allIds = m.getSelectedRows().map((r) => r.id).sort();
      const allCount = m.getSelectedCount();
      const m2Selected = m.isRowSelected('M2');
      const allDesc = m.getSelectionDescriptor();
      m.setState({ selectionMode: 'explicit', selectedRowKeys: ['M1', 'M2'] });
      const restoredIds = m.getSelectedRowKeys();
      return { allIds, allCount, m2Selected, allDesc, restoredIds };
    });
    expect(multiRules.allIds).toEqual(['M1', 'M3', 'M4', 'M5']);
    expect(multiRules.allCount).toBe(4);
    expect(multiRules.m2Selected).toBe(false);
    expect(multiRules.allDesc.excludedRowKeys).toContain('M2');
    expect(multiRules.allDesc.selectedCount).toBe(4);
    expect(multiRules.restoredIds).toEqual(['M1']);
    await expect(m2Chk).not.toBeChecked();
    expect(errors).toEqual([]);
  });

  test('supports flex columns, column locks, multi-tier collapsible column groups, and imperative navigation/group APIs', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(PACKED_TABLE_URL);

    await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');
      const host = document.createElement('div');
      host.id = 'wc-layout-host';
      host.style.cssText = 'width:800px;height:360px;margin:12px';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const rows = Array.from({ length: 40 }, (_, i) => ({
        id: `ID-${i + 1}`,
        region: i % 2 === 0 ? 'North' : 'South',
        q1: 100 + i,
        q2: 200 + i,
        h1: 300 + i * 2,
        notes: `Notes ${i + 1}`,
      }));

      (window as unknown as Record<string, unknown>).__wcLayout = new PallattuTable(host, {
        rows,
        rowKey: 'id',
        headerMenus: true,
        searchable: false,
        exportable: false,
        columnGroups: [
          { id: 'Revenue/H1', label: 'H1 Breakdown', collapsible: true, defaultCollapsed: false },
        ],
        columns: [
          { key: 'id', label: 'ID', width: 90, lockPosition: 'left', lockVisible: true, lockPinned: true },
          { key: 'region', label: 'Region', width: 100 },
          { key: 'q1', label: 'Q1', group: ['Revenue', 'H1'], width: 90, columnGroupShow: 'open' },
          { key: 'q2', label: 'Q2', group: ['Revenue', 'H1'], width: 90, columnGroupShow: 'open' },
          { key: 'h1', label: 'H1 Total', group: ['Revenue', 'H1'], width: 110, columnGroupShow: 'closed' },
          { key: 'notes', label: 'Notes', flex: 1, minWidth: 120 },
        ],
      });
    });

    const host = page.locator('#wc-layout-host');

    // 1. Multi-tier header bands rendered
    await expect(host.locator('[data-pt-header-group-tier]')).toHaveCount(2);
    await expect(host.locator('[data-pt-header-col-key="q1"]')).toBeVisible();
    await expect(host.locator('[data-pt-header-col-key="h1"]')).toHaveCount(0);

    // 2. Flex column stretches Notes to fill remaining width in 800px container
    const notesWidthInitial = await host.locator('[data-pt-header-col-key="notes"]').evaluate((el) => el.getBoundingClientRect().width);
    expect(notesWidthInitial).toBeGreaterThan(300);

    // 3. Toggle collapsible column group 'Revenue/H1' -> hides q1/q2, reveals h1, persists in state
    const toggleBtn = host.locator('[data-pt-col-group-toggle="Revenue/H1"]');
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    await toggleBtn.click();
    await expect(host.locator('[data-pt-header-col-key="q1"]')).toHaveCount(0);
    await expect(host.locator('[data-pt-header-col-key="h1"]')).toBeVisible();

    const collapsedState = await page.evaluate(() => {
      const t = (window as unknown as {
        __wcLayout: {
          getState: () => { collapsedColumnGroups?: string[] };
          moveColumn: (k: string, idx: number) => void;
          setColumnVisibility: (k: string, v: boolean) => void;
          setColumnPin: (k: string, p: 'left' | 'right' | false) => void;
        };
      }).__wcLayout;
      // Attempt disallowed operations on locked 'id' column
      t.moveColumn('id', 3);
      t.setColumnVisibility('id', false);
      t.setColumnPin('id', 'right');
      return {
        state: t.getState(),
      };
    });
    expect(collapsedState.state.collapsedColumnGroups).toContain('Revenue/H1');
    expect(collapsedState.state.columnOrder[0]).toBe('id');
    expect(collapsedState.state.hiddenColumns).not.toContain('id');
    expect(collapsedState.state.pinnedColumns.id).toBeUndefined();

    // 4. Header menu on locked 'id' disables Hide and omits Pin items
    await host.locator('[data-pt-header-menu-btn="id"]').click();
    const idMenu = page.locator('[data-pt-header-menu="id"]');
    await expect(idMenu.locator('[data-pt-header-menu-item="hide-col"]')).toBeDisabled();
    await expect(idMenu.locator('[data-pt-header-menu-item="pin-left"]')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // 5. Imperative scrollToRow and collapseAllGroups / expandAllGroups / setGroupExpanded
    const navCheck = await page.evaluate(() => {
      const t = (window as unknown as {
        __wcLayout: {
          scrollToRow: (rk: string, align?: 'auto' | 'top' | 'center' | 'bottom') => boolean;
          scrollToColumn: (ck: string) => boolean;
          setGroupBy: (gb: string | string[] | undefined) => void;
          collapseAllGroups: () => void;
          expandAllGroups: () => void;
          setGroupExpanded: (gk: string, expanded: boolean) => void;
        };
      }).__wcLayout;
      const scrolled = t.scrollToRow('ID-35', 'top');
      const colScrolled = t.scrollToColumn('notes');
      t.setGroupBy('region');
      t.collapseAllGroups();
      const collapsedVisibleRows = document.querySelectorAll('#wc-layout-host [data-pt-row-key]').length;
      t.expandAllGroups();
      const expandedVisibleRows = document.querySelectorAll('#wc-layout-host [data-pt-row-key]').length;
      t.setGroupExpanded('North', false);
      const afterSingleCollapse = document.querySelectorAll('#wc-layout-host [data-pt-row-key]').length;
      return { scrolled, colScrolled, collapsedVisibleRows, expandedVisibleRows, afterSingleCollapse };
    });

    expect(navCheck.scrolled).toBe(true);
    expect(navCheck.colScrolled).toBe(true);
    expect(navCheck.collapsedVisibleRows).toBe(0);
    expect(navCheck.expandedVisibleRows).toBeGreaterThan(0);
    expect(navCheck.afterSingleCollapse).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('supports async remote Set Filter distinct values with abort, error retry, and filter application', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(PACKED_TABLE_URL);

    await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');
      const host = document.createElement('div');
      host.id = 'wc-remote-set-host';
      host.style.cssText = 'width:760px;height:360px;margin:16px';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const allRows = [
        { id: '1', region: 'North', arr: 100 },
        { id: '2', region: 'South', arr: 200 },
        { id: '3', region: 'East', arr: 300 },
        { id: '4', region: 'West', arr: 400 },
      ];
      let failDistinctOnce = true;
      let abortedCount = 0;

      (window as unknown as Record<string, unknown>).__wcRemoteStats = {
        getAbortedCount: () => abortedCount,
      };

      new PallattuTable(host, {
        rows: [],
        rowKey: 'id',
        columnFilters: true,
        filterPopovers: true,
        searchable: false,
        exportable: false,
        columns: [
          { key: 'id', label: 'ID', width: 90 },
          { key: 'region', label: 'Region', width: 150, filterType: 'set' },
          { key: 'arr', label: 'ARR', width: 120, filterType: 'number' },
        ],
        remoteRowSource: {
          blockSize: 50,
          getDistinctValues: ({ filterSearch, signal }) => {
            return new Promise((resolve, reject) => {
              signal?.addEventListener('abort', () => {
                abortedCount += 1;
                reject(new DOMException('Aborted', 'AbortError'));
              });
              setTimeout(() => {
                if (signal?.aborted) return;
                if (failDistinctOnce) {
                  failDistinctOnce = false;
                  reject(new Error('Simulated distinct load failure'));
                  return;
                }
                const fq = (filterSearch ?? '').trim().toLowerCase();
                const items = ['North', 'South', 'East', 'West']
                  .filter((v) => !fq || v.toLowerCase().includes(fq))
                  .map((v) => ({ value: v, count: 1 }));
                resolve(items);
              }, 45);
            });
          },
          getRows: async ({ startRow, endRow, columnFilters }) => {
            const setSpec = columnFilters.region as { type?: string; values?: string[] } | undefined;
            const matched =
              setSpec?.type === 'set' && Array.isArray(setSpec.values)
                ? allRows.filter((r) => setSpec.values!.includes(r.region))
                : allRows;
            return { rows: matched.slice(startRow, endRow), totalRows: matched.length };
          },
        },
      });
    });

    const host = page.locator('#wc-remote-set-host');
    await expect(host.locator('[data-pt-row-key]')).toHaveCount(4);

    // Open Region Set Filter popover -> first request fails -> Retry succeeds
    const popBtn = host.locator('[data-pt-filter-popover-btn="region"]');
    await popBtn.click();
    const dialog = page.locator('[data-pt-filter-popover="region"]');
    await expect(dialog.locator('[data-pt-filter-error]')).toBeVisible();
    await dialog.locator('[data-pt-filter-retry]').click();
    await expect(dialog.locator('[data-pt-set-value="North"]')).toBeVisible();

    // Clear all, search "West", check West, Apply -> remote grid updates to 1 row
    await dialog.locator('[data-pt-filter-clear-all]').click();
    const searchInput = dialog.locator('[data-pt-filter-value-search]');
    await searchInput.fill('W');
    await searchInput.fill('West');
    await expect(dialog.locator('[data-pt-set-value="West"]')).toBeVisible();
    await dialog.locator('[data-pt-set-value="West"]').check();
    await dialog.locator('[data-pt-filter-popover-apply]').click();

    await expect(host.locator('[data-pt-row-key]')).toHaveCount(1);
    await expect(host.locator('[data-pt-row-key="4"]')).toBeVisible();
    await expect(popBtn).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('supports virtualized offscreen fill drag, keeps all-open group toggle focusable, and runs Ctrl/Meta+Shift+D smart fill', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('http://127.0.0.1:4173/');
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'wc-virt-fill-host';
      host.style.cssText = 'position:fixed;inset:0;width:680px;height:260px;background:#fff;z-index:10000;';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const rows = Array.from({ length: 40 }, (_, i) => ({
        id: `R-${i + 1}`,
        qty: i === 0 ? 10 : i === 1 ? 20 : '',
        note: `N-${i + 1}`,
      }));

      (window as unknown as Record<string, unknown>).__wcVirt = new PallattuTable(host, {
        rows,
        rowKey: 'id',
        editable: true,
        searchable: false,
        exportable: false,
        overscan: 2,
        columnGroups: [{ id: 'grp-detail', label: 'Details', collapsible: true }],
        columns: [
          { key: 'id', label: 'ID', width: 90 },
          { key: 'qty', label: 'Qty', width: 100, editable: true, group: 'grp-detail', columnGroupShow: 'open' },
          { key: 'note', label: 'Note', width: 140, editable: true, group: 'grp-detail', columnGroupShow: 'open' },
        ],
      });
    });

    const host = page.locator('#wc-virt-fill-host');

    // 1. Keyboard activation of all-open column group keeps reopen toggle visible & focused
    const grpToggle = host.locator('[data-pt-col-group-toggle="grp-detail"]');
    await grpToggle.focus();
    await page.keyboard.press('Enter');
    await expect(grpToggle).toBeVisible();
    await expect(grpToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(grpToggle).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(grpToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(grpToggle).toBeFocused();

    // 2. Smart series fill keyboard shortcut (Mod+Shift+D)
    const modKey = process.platform === 'darwin' ? 'Meta' : 'Control';
    await host.locator('[data-pt-row-key="R-1"] [data-pt-col-key="qty"]').click();
    await host.locator('[data-pt-row-key="R-4"] [data-pt-col-key="qty"]').click({ modifiers: ['Shift'] });
    await page.keyboard.press(`${modKey}+Shift+KeyD`);
    await expect(host.locator('[data-pt-row-key="R-3"] [data-pt-col-key="qty"]')).toHaveText('30');
    await expect(host.locator('[data-pt-row-key="R-4"] [data-pt-col-key="qty"]')).toHaveText('40');

    // 3. Smart fill drag across virtualized scroll continues beyond initial viewport
    await host.locator('[data-pt-row-key="R-1"] [data-pt-col-key="qty"]').click();
    await host.locator('[data-pt-row-key="R-2"] [data-pt-col-key="qty"]').click({ modifiers: ['Shift'] });
    const handle = host.locator('[data-pt-fill-handle="true"]');
    const box = await handle.boundingBox();
    expect(box).not.toBeNull();
    const scrollerBox = await host.locator('[role="grid"]').boundingBox();
    expect(scrollerBox).not.toBeNull();

    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width / 2, scrollerBox!.y + scrollerBox!.height - 6, { steps: 6 });
    await page.waitForTimeout(350);
    await page.mouse.up();

    const filledRows = await page.evaluate(() => {
      const t = (window as unknown as { __wcVirt: { getRows: () => Array<{ id: string; qty: unknown }> } }).__wcVirt;
      return t.getRows().filter((r) => typeof r.qty === 'number' && r.qty >= 50).map((r) => [r.id, r.qty]);
    });
    expect(filledRows.length).toBeGreaterThan(2);
    expect(errors).toEqual([]);
  });

  test('preserves includeBlank choice when searching remote Set Filter distinct values', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('http://127.0.0.1:4173/');
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'wc-remote-blank-host';
      host.style.cssText = 'position:fixed;inset:0;width:680px;height:340px;background:#fff;z-index:10000;';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const allRows = [
        { id: '1', region: 'North' },
        { id: '2', region: 'West' },
        { id: '3', region: '' },
      ];
      let appliedFilter: unknown = null;
      (window as unknown as Record<string, unknown>).__getBlankSetFilter = () => appliedFilter;

      new PallattuTable(host, {
        rows: [],
        rowKey: 'id',
        columnFilters: true,
        filterPopovers: true,
        searchable: false,
        exportable: false,
        initialState: {
          columnFilters: {
            region: { type: 'set', values: ['North'], includeBlank: true },
          },
        },
        onFilterChange: (filters) => {
          appliedFilter = filters.region ?? null;
        },
        columns: [
          { key: 'id', label: 'ID', width: 90 },
          { key: 'region', label: 'Region', width: 180, filterType: 'set' },
        ],
        remoteRowSource: {
          blockSize: 25,
          getDistinctValues: async ({ filterSearch }) => {
            const fq = (filterSearch ?? '').trim().toLowerCase();
            const items: Array<{ value: string | null; count: number }> = [
              { value: 'North', count: 1 },
              { value: 'West', count: 1 },
              { value: null, count: 1 },
            ];
            return items.filter((item) => {
              if (!fq) return true;
              if (item.value === null) return false;
              return item.value.toLowerCase().includes(fq);
            });
          },
          getRows: async ({ columnFilters }) => {
            const setSpec = columnFilters.region as
              | { type?: string; values?: string[]; includeBlank?: boolean }
              | undefined;
            const matched =
              setSpec?.type === 'set'
                ? allRows.filter(
                    (r) =>
                      (r.region === '' && Boolean(setSpec.includeBlank)) ||
                      (r.region !== '' && (setSpec.values ?? []).includes(r.region))
                  )
                : allRows;
            return { rows: matched, totalRows: matched.length };
          },
        },
      });
    });

    const host = page.locator('#wc-remote-blank-host');
    await expect(host.locator('[data-pt-row-key]')).toHaveCount(2);

    await host.locator('[data-pt-filter-popover-btn="region"]').click();
    const dialog = page.locator('[data-pt-filter-popover="region"]');
    await expect(dialog.locator('[data-pt-set-blank]')).toBeChecked();

    await dialog.locator('[data-pt-filter-value-search]').fill('West');
    await expect(dialog.locator('[data-pt-set-value="West"]')).toBeVisible();
    await dialog.locator('[data-pt-set-value="West"]').check();
    await dialog.locator('[data-pt-filter-popover-apply]').click();

    const applied = await page.evaluate(() =>
      (window as unknown as { __getBlankSetFilter: () => Record<string, unknown> }).__getBlankSetFilter()
    );
    expect(applied).toMatchObject({
      type: 'set',
      includeBlank: true,
    });
    expect((applied.values as string[]).sort()).toEqual(['North', 'West']);
    await expect(host.locator('[data-pt-row-key]')).toHaveCount(3);
    expect(errors).toEqual([]);
  });

  test('local header Select All with isRowSelectable scales linearly at 2,000 and 4,000 rows', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('http://127.0.0.1:4173/');
    await page.waitForSelector('.pd-root');

    const bench = async (rowCount: number) => {
      await page.evaluate(async (count) => {
        const { PallattuTable } = await import('/packages/table/src/index.ts');
        const host = document.createElement('div');
        host.id = 'wc-select-scale-host';
        host.style.cssText = 'position:fixed;inset:0;height:360px;background:#fff;z-index:10000;';
        document.getElementById('wc-select-scale-host')?.remove();
        document.body.appendChild(host);

        let keyCalls = 0;
        const rows = Array.from({ length: count }, (_, i) => ({ id: `K-${i}`, n: i }));
        const table = new PallattuTable(host, {
          rows,
          rowKey: (row) => {
            keyCalls += 1;
            return String(row.id);
          },
          selectable: 'multiple',
          isRowSelectable: (row) => Number(row.n) % 2 === 0,
          searchable: false,
          exportable: false,
          onSelectionChange: () => {},
          onSelectionDescriptorChange: () => {},
          columns: [
            { key: 'id', label: 'ID', width: 120 },
            { key: 'n', label: 'Index', width: 100 },
          ],
        });
        (window as unknown as Record<string, unknown>).__scaleTest = {
          table,
          resetCalls: () => { keyCalls = 0; },
          getCalls: () => keyCalls,
        };
      }, rowCount);

      await page.evaluate(() => {
        (window as unknown as { __scaleTest: { resetCalls: () => void } }).__scaleTest.resetCalls();
      });
      await page.locator('#wc-select-scale-host input[aria-label="Select all rows"]').check();

      return page.evaluate(() => {
        const s = (window as unknown as {
          __scaleTest: {
            table: { getSelectedCount: () => number; destroy: () => void };
            getCalls: () => number;
          };
        }).__scaleTest;
        const calls = s.getCalls();
        const selectedCount = s.table.getSelectedCount();
        s.table.destroy();
        document.getElementById('wc-select-scale-host')?.remove();
        return { calls, selectedCount };
      });
    };

    const r2k = await bench(2000);
    const r4k = await bench(4000);

    expect(r2k.selectedCount).toBe(1000);
    expect(r4k.selectedCount).toBe(2000);
    expect(r4k.calls).toBeLessThan(40_000);
    expect(r4k.calls / Math.max(1, r2k.calls)).toBeLessThan(2.5);
    expect(errors).toEqual([]);
  });
});

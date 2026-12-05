import { expect, test } from '@playwright/test';

test.describe('T1 Table public state and column controls acceptance', () => {
  test('restores a saved table view in a table-only consumer and retains selection/focus by row ID across sort, filter, and row updates', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4179/table-only.html');

    const result = await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');

      const host = document.createElement('div');
      host.style.height = '280px';
      host.style.width = '680px';
      document.body.appendChild(host);

      const rows = [
        { id: 'R1', region: 'North', category: 'Platform', revenue: 52000, orderDate: '2026-01-10' },
        { id: 'R2', region: 'South', category: 'Analytics', revenue: 18000, orderDate: '2026-02-12' },
        { id: 'R3', region: 'West', category: 'Platform', revenue: 41000, orderDate: '2026-03-14' },
        { id: 'R4', region: 'East', category: 'Services', revenue: 64000, orderDate: '2026-04-16' },
      ];

      const columns = [
        { key: 'id', label: 'ID', group: 'Order', width: 90, minWidth: 70, maxWidth: 140, pinned: 'left' as const },
        { key: 'region', label: 'Region', group: 'Order', width: 100 },
        { key: 'category', label: 'Category', group: 'Details', width: 110 },
        { key: 'orderDate', label: 'Date', group: 'Details', width: 110 },
        { key: 'revenue', label: 'Revenue', group: 'Metrics', width: 120, align: 'right' as const, pinned: 'right' as const },
      ];

      const t1 = new PallattuTable(host, {
        rows,
        columns,
        selectable: true,
        columnFilters: true,
      });

      // Configure state via public T1 APIs
      t1.moveColumn('category', 1);
      t1.setColumnWidth('id', 110);
      t1.setColumnFilter('revenue', { type: 'number', operator: 'gte', value: 25000 });
      t1.setSorts([{ key: 'revenue', direction: 'desc' }]);
      t1.setSelectedRowKeys(['R3']);
      t1.setFocusedRowKey('R3');

      const savedJson = JSON.stringify(t1.getState());
      t1.destroy();

      // Restore into a fresh table instance from serialized JSON
      const restoredState = JSON.parse(savedJson);
      const t2 = new PallattuTable(host, {
        rows,
        columns,
        selectable: true,
        columnFilters: true,
        initialState: restoredState,
      });

      const groupHeaders = [...host.querySelectorAll('.pt-table-group-cell')].map((el) =>
        el.textContent?.trim()
      );
      const restoredFocusedBefore = t2.getFocusedRowKey();
      const restoredSelectedBefore = t2.getSelectedRowKeys();

      // Re-sort ascending and update rows (inserting a new top row) while checking focus & selection stay on R3
      t2.setSorts([{ key: 'revenue', direction: 'asc' }]);
      t2.setRows([
        { id: 'R0', region: 'North', category: 'Platform', revenue: 26000, orderDate: '2026-01-01' },
        ...rows,
      ]);

      const focusedRowEl = host.querySelector('[data-pt-row-focused="true"]');
      const focusedKeyAfterUpdate = focusedRowEl?.getAttribute('data-pt-row-key') ?? null;
      const selectedKeysAfterUpdate = t2.getSelectedRowKeys();
      const rightPinnedCol = host.querySelector('[role="columnheader"][data-pt-sort-key="revenue"]') as HTMLElement | null;
      const rightPinnedStyle = rightPinnedCol ? getComputedStyle(rightPinnedCol) : null;
      const rightPinnedPosition = rightPinnedStyle?.position ?? '';
      const rightPinnedOffset = rightPinnedStyle?.right ?? '';

      t2.destroy();
      host.remove();

      return {
        groupHeaders,
        restoredFocusedBefore,
        restoredSelectedBefore,
        focusedKeyAfterUpdate,
        selectedKeysAfterUpdate,
        rightPinnedPosition,
        rightPinnedOffset,
      };
    });

    expect(result.groupHeaders).toEqual(['Order', 'Details', 'Order', 'Details', 'Metrics']);
    expect(result.restoredFocusedBefore).toBe('R3');
    expect(result.restoredSelectedBefore).toEqual(['R3']);
    expect(result.focusedKeyAfterUpdate).toBe('R3');
    expect(result.selectedKeysAfterUpdate).toEqual(['R3']);
    expect(result.rightPinnedPosition).toBe('sticky');
    expect(result.rightPinnedOffset).toBe('0px');
  });
});

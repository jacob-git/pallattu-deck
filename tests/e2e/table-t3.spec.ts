import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test('T3: wide-table column virtualization, incremental transactions, pagination, and remote row source with LRU/retry/unloaded selection', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(`${PACKED_BASE}/table-only.html`);

  const result = await page.evaluate(async () => {
    const { PallattuTable } = await import('@pallattu/table');

    // 1. Wide table (120 columns x 500 rows) column virtualization benchmark
    const wideHost = document.createElement('div');
    wideHost.style.width = '700px';
    wideHost.style.height = '280px';
    document.body.appendChild(wideHost);

    const wideCols = [
      { key: 'id', label: 'ID', width: 90, pinned: 'left' as const },
      ...Array.from({ length: 118 }, (_, i) => ({ key: `c${i}`, label: `Col ${i}`, width: 110 })),
      { key: 'total', label: 'Total', width: 100, pinned: 'right' as const },
    ];
    const wideRows = Array.from({ length: 500 }, (_, r) => {
      const row: Record<string, unknown> = { id: `W${r}`, total: r * 10 };
      for (let c = 0; c < 118; c++) row[`c${c}`] = r + c;
      return row;
    });

    const tWide = performance.now();
    const wideTable = new PallattuTable(wideHost, {
      rows: wideRows,
      columns: wideCols,
      rowKey: 'id',
      virtualizeColumns: true,
      columnOverscan: 2,
      pagination: { pageSize: 50, pageSizeOptions: [25, 50, 100] },
    });
    const wideInitMs = Math.round(performance.now() - tWide);
    const renderedHeadersStart = wideHost.querySelectorAll('[role="columnheader"]').length;
    const page1Info = wideTable.getPaginationInfo();

    // Scroll horizontally to middle of 120 columns
    const scroller = wideHost.querySelector('[role="grid"]') as HTMLElement;
    scroller.scrollLeft = 6000;
    scroller.dispatchEvent(new Event('scroll'));
    const renderedHeadersMid = wideHost.querySelectorAll('[role="columnheader"]').length;

    // Test pagination navigation + incremental transaction
    wideTable.setPage(2);
    const page3Info = wideTable.getPaginationInfo();
    const txRes = wideTable.applyTransaction({
      add: [{ id: 'W-NEW', total: 9999, c0: 1 }],
      update: [{ id: 'W0', total: 7777, c0: 7 }],
      remove: ['W1'],
    });
    const afterTxTotal = wideTable.getPaginationInfo().totalRows;

    wideTable.destroy();
    wideHost.remove();

    // 2. Independent remote row source with block loading, LRU eviction, failure/retry, and unloaded-row selection
    const remoteHost = document.createElement('div');
    remoteHost.style.width = '640px';
    remoteHost.style.height = '260px';
    document.body.appendChild(remoteHost);

    let failBlock2 = true;
    const remoteTable = new PallattuTable(remoteHost, {
      rows: [],
      rowKey: 'id',
      selectable: true,
      columns: [
        { key: 'id', label: 'ID', width: 100 },
        { key: 'name', label: 'Name', width: 160 },
        { key: 'score', label: 'Score', width: 100 },
      ],
      remoteRowSource: {
        blockSize: 50,
        maxCachedBlocks: 2,
        getRows: async (req) => {
          if (req.startRow === 100 && failBlock2) {
            failBlock2 = false;
            throw new Error('Simulated remote 503');
          }
          const rows = Array.from({ length: req.endRow - req.startRow }, (_, i) => ({
            id: `REM-${req.startRow + i}`,
            name: `Record ${req.startRow + i}`,
            score: (req.startRow + i) * 3,
          }));
          return { rows, totalRows: 5000 };
        },
      },
    });

    await new Promise((r) => setTimeout(r, 30));
    const initialRemoteStats = remoteTable.getRemoteStats();

    // Select an unloaded row key (REM-4500) + a loaded row key (REM-0)
    remoteTable.setSelectedRowKeys(['REM-0', 'REM-4500']);
    const selectedKeysAcrossUnloaded = remoteTable.getSelectedRowKeys();

    // Scroll to row 105 (block 2) -> triggers simulated failure banner -> retry succeeds
    const rScroller = remoteHost.querySelector('[role="grid"]') as HTMLElement;
    rScroller.scrollTop = 105 * 36;
    rScroller.dispatchEvent(new Event('scroll'));
    await new Promise((r) => setTimeout(r, 30));
    const errorAfterScroll = remoteTable.getRemoteStats()?.error ?? null;

    remoteTable.retryRemote();
    await new Promise((r) => setTimeout(r, 30));
    const statsAfterRetry = remoteTable.getRemoteStats();

    remoteTable.destroy();
    remoteHost.remove();

    return {
      wideInitMs,
      renderedHeadersStart,
      renderedHeadersMid,
      page1Info,
      page3Info,
      txRes,
      afterTxTotal,
      initialRemoteStats,
      selectedKeysAcrossUnloaded,
      errorAfterScroll,
      statsAfterRetry,
    };
  });

  console.log(
    'T3_WIDE_BENCHMARK',
    JSON.stringify({
      wide120ColsInitMs: result.wideInitMs,
      headersStart: result.renderedHeadersStart,
      headersMid: result.renderedHeadersMid,
    })
  );

  // Column virtualization kept rendered headers bounded (< 20 out of 120 columns)
  expect(result.renderedHeadersStart).toBeLessThan(20);
  expect(result.renderedHeadersMid).toBeLessThan(20);
  expect(result.page1Info).toEqual({
    enabled: true,
    page: 0,
    pageSize: 50,
    totalRows: 500,
    totalPages: 10,
  });
  expect(result.page3Info.page).toBe(2);
  expect(result.txRes).toEqual({ added: 1, updated: 1, removed: 1 });
  expect(result.afterTxTotal).toBe(500);

  // Remote row source checks
  expect(result.initialRemoteStats?.totalRows).toBe(5000);
  expect(result.selectedKeysAcrossUnloaded).toEqual(['REM-0', 'REM-4500']);
  expect(result.errorAfterScroll).toContain('Simulated remote 503');
  expect(result.statsAfterRetry?.error).toBeNull();
  expect(result.statsAfterRetry?.cachedBlocks).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});

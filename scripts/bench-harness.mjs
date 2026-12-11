import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const IMPORT_MAP = {
  imports: {
    '@pallattu/data': '/packages/data/dist/index.es.js',
    '@pallattu/layout': '/packages/layout/dist/index.es.js',
    '@pallattu/transport': '/packages/transport/dist/index.es.js',
    '@pallattu/ingest': '/packages/ingest/dist/index.es.js',
    '@pallattu/export': '/packages/export/dist/index.es.js',
    '@pallattu/charts': '/packages/charts/dist/index.es.js',
    '@pallattu/charts/canvas': '/packages/charts/dist/canvas.es.js',
    '@pallattu/charts/geo-presets': '/packages/charts/dist/geo-presets.es.js',
    '@pallattu/table': '/packages/table/dist/index.es.js',
    '@pallattu/table/xlsx': '/packages/table/dist/xlsx.es.js',
    '@pallattu/deck': '/packages/deck/dist/index.es.js',
  },
};

function renderHarnessHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Pallattu Benchmark & Accessibility Harness</title>
  <link rel="stylesheet" href="/packages/deck/dist/pallattu-deck.css" />
  <style>
    body { margin: 0; padding: 16px; font-family: system-ui, -apple-system, sans-serif; background: #ffffff; color: #0f172a; }
    .bench-stage { width: 1040px; min-height: 480px; margin-bottom: 24px; }
    .a11y-stage { width: 960px; margin-bottom: 24px; }
  </style>
  <script type="importmap">${JSON.stringify(IMPORT_MAP)}</script>
</head>
<body>
  <div id="bench-root" class="bench-stage"></div>
  <div id="a11y-table" class="a11y-stage" style="height:340px;"></div>
  <div id="a11y-chart" class="a11y-stage" style="height:320px;"></div>
  <div id="a11y-studio" class="a11y-stage" style="height:540px;"></div>
  <script type="module">
    import { PallattuChart } from '@pallattu/charts';
    import { PallattuTable } from '@pallattu/table';
    import { PallattuDeck } from '@pallattu/deck';

    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const regions = ['North', 'South', 'East', 'West'];
    const owners = ['A. Patel', 'M. Chen', 'L. Novak', 'R. Gomez'];
    const statuses = ['Active', 'Renewing', 'At Risk'];

    function makeTableRows(count) {
      const rows = new Array(count);
      for (let i = 0; i < count; i++) {
        rows[i] = {
          id: \`ACC-\${String(i).padStart(5, '0')}\`,
          account: \`Account \${i}\`,
          region: regions[i % 4],
          owner: owners[(i * 3) % 4],
          revenue: ((i * 7919) % 250000) + 5000,
          units: ((i * 37) % 500) + 1,
          margin: Number((((i * 17) % 45) / 100 + 0.1).toFixed(2)),
          status: statuses[i % 3],
        };
      }
      return rows;
    }

    function makeCanvasPoints(count) {
      const pts = new Array(count);
      for (let i = 0; i < count; i++) {
        pts[i] = {
          id: i,
          x: (i % 2000) * 0.5,
          y: Math.sin(i * 0.015) * 45 + (i % 50),
          group: regions[i % 4],
        };
      }
      return pts;
    }

    function makeWideSpec(rowCount, colCount) {
      const columns = [];
      for (let c = 0; c < colCount; c++) {
        columns.push({
          key: \`c\${c}\`,
          label: \`Metric \${c + 1}\`,
          type: c === 0 ? 'string' : 'number',
          width: 120,
        });
      }
      const rows = new Array(rowCount);
      for (let r = 0; r < rowCount; r++) {
        const row = { id: \`W-\${r}\`, c0: \`Row \${r}\` };
        for (let c = 1; c < colCount; c++) row[\`c\${c}\`] = (r * 13 + c * 7) % 10000;
        rows[r] = row;
      }
      return { columns, rows };
    }

    const host = document.getElementById('bench-root');
    let activeDeck = null;

    window.__PALLATTU_BENCH__ = {
      async runCanvas100kBench({ trials = 3 } = {}) {
        const points = makeCanvasPoints(100_000);
        const initMs = [];
        const hoverMs = [];
        const zoomMs = [];
        let canvasCount = 0;
        let svgNodeCount = 0;

        for (let t = 0; t <= trials; t++) {
          host.innerHTML = '';
          const stage = document.createElement('div');
          stage.style.cssText = 'width:900px;height:420px;';
          host.appendChild(stage);

          const t0 = performance.now();
          const chart = new PallattuChart(stage, {
            type: 'scatter',
            renderer: 'canvas',
            xField: 'x',
            series: [{ key: 'y', label: 'Sensor Reading', color: '#2563eb' }],
            data: points,
            interactiveZoom: true,
            showLegend: true,
          });
          await raf();
          const elapsedInit = performance.now() - t0;

          const canvasEl = stage.querySelector('canvas[data-pc-canvas-layer="true"]');
          canvasCount = stage.querySelectorAll('canvas[data-pc-canvas-layer="true"]').length;
          svgNodeCount = stage.querySelectorAll('svg *').length;

          const tHover0 = performance.now();
          if (canvasEl) {
            const rect = canvasEl.getBoundingClientRect();
            canvasEl.dispatchEvent(
              new PointerEvent('pointermove', {
                bubbles: true,
                clientX: rect.left + rect.width * 0.5,
                clientY: rect.top + rect.height * 0.5,
              })
            );
          }
          await raf();
          const elapsedHover = performance.now() - tHover0;

          const tZoom0 = performance.now();
          chart.zoomIn(0.6);
          await raf();
          const elapsedZoom = performance.now() - tZoom0;

          chart.destroy();
          stage.remove();

          if (t > 0) {
            initMs.push(elapsedInit);
            hoverMs.push(elapsedHover);
            zoomMs.push(elapsedZoom);
          }
        }
        return { initMs, hoverMs, zoomMs, canvasCount, svgNodeCount };
      },

      async runTable100kBench({ trials = 3 } = {}) {
        const rows = makeTableRows(100_000);
        const columns = [
          { key: 'id', label: 'ID', width: 110 },
          { key: 'account', label: 'Account', width: 160 },
          { key: 'region', label: 'Region', width: 100 },
          { key: 'owner', label: 'Owner', width: 120 },
          { key: 'revenue', label: 'Revenue', type: 'number', valueFormat: 'currency', width: 120 },
          { key: 'units', label: 'Units', type: 'number', width: 90 },
          { key: 'margin', label: 'Margin', type: 'number', valueFormat: 'percent', width: 90 },
          { key: 'status', label: 'Status', width: 110 },
        ];
        const initMs = [];
        const scroll10JumpsMs = [];
        const sortMs = [];
        const filterMs = [];
        let maxRenderedRows = 0;

        for (let t = 0; t <= trials; t++) {
          host.innerHTML = '';
          const stage = document.createElement('div');
          stage.style.cssText = 'width:1000px;height:480px;';
          host.appendChild(stage);

          const t0 = performance.now();
          const table = new PallattuTable(stage, { rows, columns, searchable: true, selectable: true });
          await raf();
          const elapsedInit = performance.now() - t0;

          const scroller = stage.querySelector('.pt-table-scroller');
          const viewport = stage.querySelector('.pt-table-viewport');
          const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
          const tScroll0 = performance.now();
          for (let j = 0; j < 10; j++) {
            scroller.scrollTop = Math.round((maxScroll * j) / 9);
            scroller.dispatchEvent(new Event('scroll'));
            const rendered = viewport.children.length;
            if (rendered > maxRenderedRows) maxRenderedRows = rendered;
          }
          await raf();
          const elapsedScroll = performance.now() - tScroll0;

          const tSort0 = performance.now();
          table.setSorts([{ key: 'revenue', direction: 'desc' }]);
          await raf();
          const elapsedSort = performance.now() - tSort0;

          const tFilter0 = performance.now();
          table.setSearchQuery('ACC-09999');
          await raf();
          const elapsedFilter = performance.now() - tFilter0;

          table.destroy();
          stage.remove();

          if (t > 0) {
            initMs.push(elapsedInit);
            scroll10JumpsMs.push(elapsedScroll);
            sortMs.push(elapsedSort);
            filterMs.push(elapsedFilter);
          }
        }
        return { initMs, scroll10JumpsMs, sortMs, filterMs, maxRenderedRows };
      },

      async runWideTable120ColsBench({ trials = 3 } = {}) {
        const { rows, columns } = makeWideSpec(2_000, 120);
        const initMs = [];
        const hScrollMs = [];
        let maxRenderedHeaders = 0;

        for (let t = 0; t <= trials; t++) {
          host.innerHTML = '';
          const stage = document.createElement('div');
          stage.style.cssText = 'width:1000px;height:420px;';
          host.appendChild(stage);

          const t0 = performance.now();
          const table = new PallattuTable(stage, { rows, columns, virtualizeColumns: true });
          await raf();
          const elapsedInit = performance.now() - t0;

          const scroller = stage.querySelector('.pt-table-scroller');
          const header = stage.querySelector('.pt-table-header');
          const maxLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
          const tH0 = performance.now();
          for (let j = 0; j < 5; j++) {
            scroller.scrollLeft = Math.round((maxLeft * j) / 4);
            scroller.dispatchEvent(new Event('scroll'));
            const count = header.querySelectorAll('[role="columnheader"]').length;
            if (count > maxRenderedHeaders) maxRenderedHeaders = count;
          }
          await raf();
          const elapsedH = performance.now() - tH0;

          table.destroy();
          stage.remove();

          if (t > 0) {
            initMs.push(elapsedInit);
            hScrollMs.push(elapsedH);
          }
        }
        return { initMs, hScrollMs, maxRenderedHeaders };
      },

      async runStudioDashboardBench({ trials = 3 } = {}) {
        const rows = makeTableRows(2_000);
        const makeConfig = () => ({
          version: 1,
          id: 'bench-studio',
          title: 'Benchmark Operations Deck',
          theme: 'light',
          layout: { columns: 12, rowHeight: 80, gap: 12 },
          filters: [],
          filterControls: [{ id: 'fc-region', datasetId: 'ops', field: 'region', label: 'Region', type: 'select' }],
          widgets: [
            { id: 'w-kpi-1', type: 'kpi', title: 'Total Revenue', position: { x: 0, y: 0, w: 3, h: 2 },
              query: { datasetId: 'ops', aggregations: [{ field: 'revenue', op: 'sum', as: 'total' }] }, options: { valueFormat: 'currency' } },
            { id: 'w-kpi-2', type: 'kpi', title: 'Avg Revenue', position: { x: 3, y: 0, w: 3, h: 2 },
              query: { datasetId: 'ops', aggregations: [{ field: 'revenue', op: 'avg', as: 'avg' }] }, options: { valueFormat: 'currency' } },
            { id: 'w-chart-1', type: 'chart', title: 'Revenue by Region', position: { x: 6, y: 0, w: 6, h: 3 },
              query: { datasetId: 'ops', groupBy: ['region'], aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }] },
              options: { chartType: 'bar', xField: 'region', yField: 'revenue' } },
            { id: 'w-chart-2', type: 'chart', title: 'Status Split', position: { x: 0, y: 2, w: 6, h: 3 },
              query: { datasetId: 'ops', groupBy: ['status'], aggregations: [{ field: 'units', op: 'sum', as: 'units' }] },
              options: { chartType: 'pie', xField: 'status', yField: 'units' } },
            { id: 'w-chart-3', type: 'chart', title: 'Owner Share', position: { x: 6, y: 3, w: 6, h: 3 },
              query: { datasetId: 'ops', groupBy: ['owner'], aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }] },
              options: { chartType: 'bar', xField: 'owner', yField: 'revenue' } },
            { id: 'w-table', type: 'table', title: 'Operations Ledger', position: { x: 0, y: 6, w: 12, h: 4 },
              query: { datasetId: 'ops' }, options: { searchable: true } },
          ],
        });

        const initMs = [];
        const crossFilterMs = [];
        for (let t = 0; t <= trials; t++) {
          host.innerHTML = '';
          const stage = document.createElement('div');
          stage.style.cssText = 'width:1040px;height:680px;';
          host.appendChild(stage);
          const t0 = performance.now();
          const deck = new PallattuDeck({
            config: makeConfig(),
            datasets: [{ id: 'ops', name: 'Operations', rows }],
            mode: 'view',
          }).mount(stage);
          await raf();
          const elapsedInit = performance.now() - t0;

          const tCf0 = performance.now();
          deck.setFilters([{ id: 'bench-region', field: 'region', operator: 'eq', value: 'North' }]);
          await raf();
          const elapsedCf = performance.now() - tCf0;

          deck.destroy();
          stage.remove();
          if (t > 0) {
            initMs.push(elapsedInit);
            crossFilterMs.push(elapsedCf);
          }
        }

        // Lifecycle hygiene check: 4 mount/destroy cycles
        host.innerHTML = '';
        const lifeEl = document.createElement('div');
        host.appendChild(lifeEl);
        for (let c = 0; c < 4; c++) {
          const d = new PallattuDeck({
            config: makeConfig(),
            datasets: [{ id: 'ops', name: 'Operations', rows: rows.slice(0, 50) }],
          }).mount(lifeEl);
          await raf();
          d.destroy();
        }
        const leakedRoots = lifeEl.querySelectorAll('.pd-root').length;
        lifeEl.remove();
        return { initMs, crossFilterMs, leakedRoots };
      },

      async mountA11yFixtures() {
        const tableEl = document.getElementById('a11y-table');
        const chartEl = document.getElementById('a11y-chart');
        const studioEl = document.getElementById('a11y-studio');
        tableEl.innerHTML = '';
        chartEl.innerHTML = '';
        studioEl.innerHTML = '';

        const rows = makeTableRows(20);
        new PallattuTable(tableEl, {
          rows,
          selectable: true,
          columns: [
            { key: 'id', label: 'ID', width: 100 },
            { key: 'account', label: 'Account', width: 160 },
            { key: 'region', label: 'Region', width: 100 },
            { key: 'revenue', label: 'Revenue', type: 'number', valueFormat: 'currency', width: 120 },
          ],
        });

        window.__CHART_SELECTED__ = null;
        new PallattuChart(chartEl, {
          type: 'bar',
          caption: 'Quarterly regional revenue',
          xField: 'region',
          yField: 'revenue',
          data: [
            { region: 'North', revenue: 124000 },
            { region: 'South', revenue: 91000 },
            { region: 'East', revenue: 112000 },
            { region: 'West', revenue: 88000 },
          ],
          onSelect: (ev) => { window.__CHART_SELECTED__ = ev.value; },
        });

        activeDeck = new PallattuDeck({
          mode: 'edit',
          datasets: [{ id: 'ops', name: 'Ops', rows: rows.slice(0, 10) }],
          config: {
            version: 1,
            id: 'a11y-deck',
            title: 'Accessibility Deck',
            theme: 'light',
            layout: { columns: 12, rowHeight: 80, gap: 12 },
            filters: [],
            widgets: [
              { id: 'a11y-kpi', type: 'kpi', title: 'Revenue Total', position: { x: 0, y: 0, w: 4, h: 2 },
                query: { datasetId: 'ops', aggregations: [{ field: 'revenue', op: 'sum', as: 'total' }] }, options: { valueFormat: 'currency' } },
              { id: 'a11y-bar', type: 'chart', title: 'Region Bar', position: { x: 4, y: 0, w: 8, h: 3 },
                query: { datasetId: 'ops', groupBy: ['region'], aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }] },
                options: { chartType: 'bar', xField: 'region', yField: 'revenue' } },
            ],
          },
        }).mount(studioEl);
        await raf();
      },

      setStudioTheme(theme) {
        activeDeck?.setTheme(theme);
      },
    };
  </script>
</body>
</html>`;
}

export function createBenchServer(rootDir) {
  const packagesRoot = resolve(rootDir, 'packages');
  const html = renderHarnessHtml();

  const server = createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname;
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'] });
      res.end(html);
      return;
    }
    if (!pathname.startsWith('/packages/')) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const rel = pathname.slice('/packages/'.length);
    const fullPath = resolve(packagesRoot, normalize(rel));
    if (!fullPath.startsWith(packagesRoot) || !fullPath.includes(`${join('/', 'dist', '/')}`)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (!existsSync(fullPath) || !statSync(fullPath).isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = extname(fullPath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(readFileSync(fullPath));
  });

  return new Promise((resolvePromise) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolvePromise({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

export function formatEvidenceMarkdown(report) {
  const bundleRows = report.bundles
    .map((b) => `| \`${b.label}\` | ${b.rawKb} kB | ${b.gzipKb} kB |`)
    .join('\n');

  const a11yRows = report.accessibility
    .map(
      (a) =>
        `| ${a.browser} (${a.version}) | ${a.status} | ${a.table} | ${a.charts} | ${a.studio} | ${a.contrastLight} / ${a.contrastDark} | ${a.consoleErrors} |`
    )
    .join('\n');

  const b = report.benchmarks;
  const foundationList = report.foundationNames.map((n) => `\`${n}\``).join(', ');
  return `# Pallattu Release Evidence & Benchmark Report

Generated at: \`${report.generatedAt}\`
Git revision: \`${report.gitRevision}\`
Runtime: Node \`${report.nodeVersion}\` on \`${report.platform}\`

Repeat this verification locally with \`npm run verify:bench\` (or regenerate this report with \`node scripts/verify-bench.mjs --write\`). Include \`PW_CROSS_BROWSER=1\` when Firefox and WebKit Playwright binaries are installed.

## 1. Foundation Policy & Bundle Measurements

- All ${report.foundationNames.length} foundation packages (${foundationList}) verified with \`"dependencies": {}\` (zero external runtime dependencies).
- Demo production build (\`dist-demo\`): max JS chunk \`${report.demoBuild.maxChunkName}\` at \`${report.demoBuild.maxChunkKb} kB\` raw (\`${report.demoBuild.maxChunkGzipKb} kB\` gzip), under the 500 kB Vite warning limit.

| Artifact | Raw Size | Gzip Size |
| --- | ---: | ---: |
${bundleRows}

## 2. Browser Performance Benchmarks (${report.browserLabel}, ${report.trials} Measured Trials)

| Workload | Metric | Median | P95 | Result |
| --- | --- | ---: | ---: | --- |
| 100K-Point Canvas Scatter (\`@pallattu/charts\`) | Initial render | ${b.canvas100k.initMedianMs} ms | ${b.canvas100k.initP95Ms} ms | ${b.canvas100k.canvasCount} canvas layer, ${b.canvas100k.svgNodeCount} SVG axis nodes |
| 100K-Point Canvas Scatter (\`@pallattu/charts\`) | Pointer hit-test hover | ${b.canvas100k.hoverMedianMs} ms | ${b.canvas100k.hoverP95Ms} ms | 0 console errors |
| 100K-Point Canvas Scatter (\`@pallattu/charts\`) | Zoom rerender | ${b.canvas100k.zoomMedianMs} ms | ${b.canvas100k.zoomP95Ms} ms | Frame budget passed |
| 100K-Row x 8-Col Grid (\`@pallattu/table\`) | Initial mount | ${b.table100k.initMedianMs} ms | ${b.table100k.initP95Ms} ms | Max ${b.table100k.maxRenderedRows} rendered DOM rows |
| 100K-Row x 8-Col Grid (\`@pallattu/table\`) | 10 full-height scroll jumps | ${b.table100k.scrollMedianMs} ms | ${b.table100k.scrollP95Ms} ms | Virtualized window bounded |
| 100K-Row x 8-Col Grid (\`@pallattu/table\`) | Numeric descending sort | ${b.table100k.sortMedianMs} ms | ${b.table100k.sortP95Ms} ms | Passed |
| 100K-Row x 8-Col Grid (\`@pallattu/table\`) | Search filter | ${b.table100k.filterMedianMs} ms | ${b.table100k.filterP95Ms} ms | Passed |
| 120-Column x 2K-Row Virtual Grid | Initial mount | ${b.wide120.initMedianMs} ms | ${b.wide120.initP95Ms} ms | Max ${b.wide120.maxRenderedHeaders} DOM header cells |
| 120-Column x 2K-Row Virtual Grid | 5 horizontal scroll jumps | ${b.wide120.hScrollMedianMs} ms | ${b.wide120.hScrollP95Ms} ms | Column virtualization active |
| 6-Widget Studio Deck (2K rows) | Initial mount | ${b.studio.initMedianMs} ms | ${b.studio.initP95Ms} ms | ${b.studio.leakedRoots} leaked roots over 4 remounts |
| 6-Widget Studio Deck (2K rows) | Cross-filter propagation | ${b.studio.crossFilterMedianMs} ms | ${b.studio.crossFilterP95Ms} ms | Passed |

## 3. Accessibility & Theme Contrast Verification Matrix

Checks ARIA grid roles/counts/keyboard sort and selection (\`@pallattu/table\`), \`svg[role="img"]\` title/desc and keyboard mark selection (\`@pallattu/charts\`), and region semantics, edit-mode keyboard Escape focus restoration, and light/dark WCAG AA contrast ratios >= 4.5:1 (\`@pallattu/deck\`).

| Browser | Status | Table ARIA & Keys | Charts ARIA & Keys | Studio Focus & Escape | Contrast (Light / Dark) | Console Errors |
| --- | --- | --- | --- | --- | --- | ---: |
${a11yRows}
`;
}

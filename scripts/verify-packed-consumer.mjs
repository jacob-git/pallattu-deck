import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(__dirname, '..');
const TSC_BIN = join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');

const PACKAGES = [
  { dir: 'packages/data', name: '@pallattu/data', foundation: true },
  { dir: 'packages/layout', name: '@pallattu/layout', foundation: true },
  { dir: 'packages/transport', name: '@pallattu/transport', foundation: true },
  { dir: 'packages/ingest', name: '@pallattu/ingest', foundation: true },
  { dir: 'packages/export', name: '@pallattu/export', foundation: true },
  { dir: 'packages/schedule', name: '@pallattu/schedule', foundation: true },
  { dir: 'packages/flow', name: '@pallattu/flow', foundation: true },
  { dir: 'packages/query', name: '@pallattu/query', foundation: true },
  { dir: 'packages/diff', name: '@pallattu/diff', foundation: true },
  { dir: 'packages/forms', name: '@pallattu/forms', foundation: true },
  { dir: 'packages/charts', name: '@pallattu/charts', foundation: true },
  { dir: 'packages/table', name: '@pallattu/table', foundation: true },
  { dir: 'packages/deck', name: '@pallattu/deck', foundation: false },
  { dir: 'packages/react', name: '@pallattu/react', foundation: false },
  { dir: 'packages/vue', name: '@pallattu/vue', foundation: false },
  { dir: 'packages/angular', name: '@pallattu/angular', foundation: false },
  { dir: 'packages/svelte', name: '@pallattu/svelte', foundation: false },
];

function run(cmd, args, cwd) {
  return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(2)} kB`;
}

function measureFile(filePath) {
  const buf = readFileSync(filePath);
  return { raw: buf.byteLength, gzip: gzipSync(buf).byteLength };
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Verification failed: ${message}`);
  }
}

function writeConsumerTsConfig(dir) {
  writeFileSync(
    join(dir, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          strict: true,
          noEmit: true,
          skipLibCheck: false,
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        },
        include: ['consumer.ts'],
      },
      null,
      2
    )
  );
}

function buildBrowserHarness(consumersDir) {
  const harnessDir = join(consumersDir, 'browser-harness');
  mkdirSync(harnessDir, { recursive: true });

  // 1. Table-only consumer (NO studio imports, CSS, or globals)
  writeFileSync(
    join(harnessDir, 'table-only.html'),
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Packed Consumer: Table Only</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 16px; background: #fff; color: #0f172a; }
    body.dark { background: #0f172a; color: #f8fafc; --pd-surface: #1e293b; --pd-surface-subtle: #334155; --pd-border: #475569; --pd-text: #f8fafc; --pd-text-muted: #94a3b8; }
    #mount { height: 320px; width: 760px; margin-top: 12px; }
  </style>
  <script type="importmap">
    { "imports": { "@pallattu/table": "/table-only/node_modules/@pallattu/table/dist/index.es.js" } }
  </script>
</head>
<body>
  <h1>Table-Only Packed Consumer</h1>
  <button id="btn-theme" type="button">Toggle Theme</button>
  <button id="btn-remount" type="button">Remount Cycle (3x)</button>
  <pre id="metrics"></pre>
  <div id="mount"></div>
  <script type="module">
    import { PallattuTable } from '@pallattu/table';

    const rows = Array.from({ length: 1000 }, (_, i) => ({
      id: 'ROW-' + (i + 1),
      region: ['North', 'South', 'East', 'West'][i % 4],
      revenue: (i + 1) * 125,
      units: (i % 25) + 1,
    }));

    const mountEl = document.getElementById('mount');
    const metricsEl = document.getElementById('metrics');
    let selectEvents = 0;

    function createTable() {
      const t0 = performance.now();
      const tbl = new PallattuTable(mountEl, {
        rows,
        searchable: true,
        columnFilters: true,
        selectable: true,
        exportable: true,
        columns: [
          { key: 'id', label: 'ID', width: 110, pinned: 'left' },
          { key: 'region', label: 'Region', width: 120 },
          { key: 'units', label: 'Units', width: 90, align: 'right' },
          { key: 'revenue', label: 'Revenue', width: 140, align: 'right', valueFormat: 'currency', dataBar: true },
        ],
        onSelectionChange: () => { selectEvents += 1; },
      });
      const initMs = +(performance.now() - t0).toFixed(2);
      return { tbl, initMs };
    }

    let { tbl, initMs } = createTable();
    let remountCycles = 0;

    function report() {
      metricsEl.textContent = JSON.stringify({
        product: 'table-only',
        initMs,
        rows: rows.length,
        remountCycles,
        selectEvents,
        hasStudioCss: Boolean(document.querySelector('.pd-root')),
        domRows: mountEl.querySelectorAll('.pt-table-row').length,
      });
    }
    report();

    document.getElementById('btn-theme').addEventListener('click', () => {
      document.body.classList.toggle('dark');
    });

    document.getElementById('btn-remount').addEventListener('click', () => {
      for (let i = 0; i < 3; i++) {
        tbl.destroy();
        const next = createTable();
        tbl = next.tbl;
        initMs = next.initMs;
        remountCycles += 1;
      }
      report();
    });
  </script>
</body>
</html>`
  );

  // 2. Charts-only consumer (NO studio imports, CSS, or globals)
  writeFileSync(
    join(harnessDir, 'charts-only.html'),
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Packed Consumer: Charts Only</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 16px; background: #fff; color: #0f172a; }
    body.dark { background: #0f172a; color: #f8fafc; --pd-border: #475569; --pd-text: #f8fafc; --pd-text-muted: #94a3b8; }
    #mount { height: 320px; width: 640px; margin-top: 12px; border: 1px solid #cbd5e1; padding: 12px; }
  </style>
  <script type="importmap">
    { "imports": { "@pallattu/charts": "/charts-only/node_modules/@pallattu/charts/dist/index.es.js" } }
  </script>
</head>
<body>
  <h1>Charts-Only Packed Consumer</h1>
  <button id="btn-theme" type="button">Toggle Theme</button>
  <button id="btn-remount" type="button">Remount Cycle (3x)</button>
  <pre id="metrics"></pre>
  <div id="mount"></div>
  <script type="module">
    import { PallattuChart } from '@pallattu/charts';

    const data = [
      { month: 'Jan', platform: 42000, analytics: 28500, services: 19200 },
      { month: 'Feb', platform: 51000, analytics: 36400, services: 22400 },
      { month: 'Mar', platform: 58900, analytics: 41200, services: 27600 },
    ];

    const mountEl = document.getElementById('mount');
    const metricsEl = document.getElementById('metrics');
    let selectCount = 0;

    function createChart() {
      const t0 = performance.now();
      const chart = new PallattuChart(mountEl, {
        type: 'horizontalBar',
        data,
        xField: 'month',
        series: [
          { key: 'platform', label: 'Platform' },
          { key: 'analytics', label: 'Analytics' },
          { key: 'services', label: 'Services' },
        ],
        valueFormat: 'currency',
        showLegend: true,
        onSelect: () => { selectCount += 1; report(); },
      });
      const initMs = +(performance.now() - t0).toFixed(2);
      return { chart, initMs };
    }

    let { chart, initMs } = createChart();
    let remountCycles = 0;

    function report() {
      const svg = chart.exportSvg();
      metricsEl.textContent = JSON.stringify({
        product: 'charts-only',
        initMs,
        remountCycles,
        selectCount,
        hasSvgExport: Boolean(svg && svg.includes('<svg')),
        hasStudioCss: Boolean(document.querySelector('.pd-root')),
      });
    }
    report();

    document.getElementById('btn-theme').addEventListener('click', () => {
      document.body.classList.toggle('dark');
    });

    document.getElementById('btn-remount').addEventListener('click', () => {
      for (let i = 0; i < 3; i++) {
        chart.destroy();
        const next = createChart();
        chart = next.chart;
        initMs = next.initMs;
        remountCycles += 1;
      }
      report();
    });
  </script>
</body>
</html>`
  );

  // 2b. Modular single-chart consumer (NO root @pallattu/charts bundle imported)
  writeFileSync(
    join(harnessDir, 'charts-modular.html'),
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Packed Consumer: Modular Subpaths Only</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 16px; background: #fff; color: #0f172a; }
    .mount { height: 240px; width: 420px; margin-top: 12px; border: 1px solid #cbd5e1; padding: 12px; }
  </style>
  <script type="importmap">
    {
      "imports": {
        "@pallattu/charts/core": "/charts-only/node_modules/@pallattu/charts/dist/core.es.js",
        "@pallattu/charts/pie": "/charts-only/node_modules/@pallattu/charts/dist/pie.es.js",
        "@pallattu/charts/gauge": "/charts-only/node_modules/@pallattu/charts/dist/gauge.es.js"
      }
    }
  </script>
</head>
<body>
  <h1>Modular Single-Chart Subpath Consumer</h1>
  <div id="mount-donut" class="mount"></div>
  <div id="mount-gauge" class="mount"></div>
  <div id="mount-unregistered" class="mount"></div>
  <pre id="metrics"></pre>
  <script type="module">
    import { createDonutChart } from '@pallattu/charts/pie';
    import { PallattuChartCore } from '@pallattu/charts/core';
    import { gaugeChartRenderers } from '@pallattu/charts/gauge';

    let selectedSlice = null;
    const donut = createDonutChart(document.getElementById('mount-donut'), {
      xField: 'segment',
      yField: 'revenue',
      valueFormat: 'currency',
      showLegend: true,
      data: [
        { segment: 'Enterprise', revenue: 420000 },
        { segment: 'Mid-Market', revenue: 260000 },
        { segment: 'Self-Serve', revenue: 145000 },
      ],
      onSelect: (ev) => {
        selectedSlice = String(ev.value);
        report();
      },
    });

    const gauge = new PallattuChartCore(
      document.getElementById('mount-gauge'),
      {
        type: 'gauge',
        gauge: { value: 84, max: 100, target: 80, subtext: 'SLA attainment' },
        data: [],
      },
      { renderers: gaugeChartRenderers }
    );

    const unregistered = new PallattuChartCore(document.getElementById('mount-unregistered'), {
      type: 'sankey',
      data: [{ source: 'A', target: 'B', value: 10 }],
    });

    function report() {
      const svg = donut.exportSvg();
      document.getElementById('metrics').textContent = JSON.stringify({
        product: 'charts-modular',
        selectedSlice,
        hasDonutSvgExport: Boolean(svg && svg.includes('<svg')),
        gaugeDataCount: gauge.getData().length,
        unregisteredHasData: unregistered.getData().length,
      });
    }
    report();
  </script>
</body>
</html>`
  );

  // 3. Full Studio consumer (packed @pallattu/deck + foundation packages + Web Component)
  writeFileSync(
    join(harnessDir, 'studio.html'),
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Packed Consumer: Full Studio</title>
  <link rel="stylesheet" href="/studio/node_modules/@pallattu/deck/dist/pallattu-deck.css" />
  <style>
    body { font-family: system-ui, sans-serif; margin: 16px; }
    .controls { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
    #wc-host { margin-top: 20px; border-top: 2px solid #cbd5e1; padding-top: 16px; }
  </style>
  <script type="importmap">
    {
      "imports": {
        "@pallattu/data": "/studio/node_modules/@pallattu/data/dist/index.es.js",
        "@pallattu/layout": "/studio/node_modules/@pallattu/layout/dist/index.es.js",
        "@pallattu/charts": "/studio/node_modules/@pallattu/charts/dist/index.es.js",
        "@pallattu/table": "/studio/node_modules/@pallattu/table/dist/index.es.js",
        "@pallattu/deck": "/studio/node_modules/@pallattu/deck/dist/index.es.js"
      }
    }
  </script>
</head>
<body>
  <h1>Studio Packed Consumer</h1>
  <div class="controls">
    <button id="btn-update-data" type="button">Update Dataset</button>
    <button id="btn-save-reload" type="button">Save & Reload JSON</button>
    <button id="btn-remount" type="button">Remount Cycle (2x)</button>
    <button id="btn-wc-reconnect" type="button">Reconnect Web Component</button>
  </div>
  <pre id="metrics"></pre>
  <div id="deck-mount"></div>
  <div id="wc-host">
    <h2>Web Component (&lt;pallattu-deck&gt;)</h2>
    <div id="wc-slot"></div>
  </div>
  <script type="module">
    import {
      PallattuDeck,
      createDefaultConfig,
      parseDeckConfig,
      registerPallattuDeckElement,
      serializeDeckConfig,
    } from '@pallattu/deck';

    registerPallattuDeckElement();

    const initialRows = [
      { id: '1', region: 'North', revenue: 40000, units: 10 },
      { id: '2', region: 'South', revenue: 28000, units: 8 },
    ];

    const customWidget = {
      type: 'custom-note',
      label: 'Custom Note',
      defaultSize: { w: 4, h: 2 },
      mount(ctx) {
        const el = document.createElement('div');
        el.className = 'custom-note-body';
        el.textContent = String(ctx.widget.options?.note ?? 'Custom widget mounted');
        ctx.container.appendChild(el);
        return {
          update(next) {
            el.textContent = String(next.options?.note ?? 'Custom widget updated');
          },
          destroy() {
            el.remove();
          },
        };
      },
    };

    const initialConfig = createDefaultConfig({
      id: 'packed-studio',
      title: 'Packed Studio Dashboard',
      widgets: [
        {
          id: 'kpi-rev',
          type: 'kpi',
          title: 'Revenue',
          position: { x: 0, y: 0, w: 4, h: 2 },
          query: { datasetId: 'sales', aggregations: [{ field: 'revenue', op: 'sum', as: 'rev' }] },
          options: { yField: 'rev', valueFormat: 'currency' },
        },
        {
          id: 'chart-reg',
          type: 'chart',
          title: 'By Region',
          position: { x: 4, y: 0, w: 4, h: 3 },
          query: { datasetId: 'sales', groupBy: ['region'], aggregations: [{ field: 'revenue', op: 'sum', as: 'rev' }] },
          options: { chartType: 'bar', xField: 'region', yField: 'rev', valueFormat: 'currency' },
        },
        {
          id: 'custom-1',
          type: 'custom-note',
          title: 'Custom Plugin',
          position: { x: 8, y: 0, w: 4, h: 2 },
          options: { note: 'Loaded from packed tarball' },
        },
      ],
    });

    const mountEl = document.getElementById('deck-mount');
    const metricsEl = document.getElementById('metrics');
    let changeEvents = 0;
    let savedEvents = 0;
    let remounts = 0;

    const t0 = performance.now();
    const deck = new PallattuDeck({
      config: initialConfig,
      datasets: [{ id: 'sales', rows: initialRows }],
      widgets: [customWidget],
      onSave: () => { savedEvents += 1; },
    });
    deck.on('change', () => { changeEvents += 1; report(); });
    deck.mount(mountEl);
    const initMs = +(performance.now() - t0).toFixed(2);

    // Mount Web Component
    const wcSlot = document.getElementById('wc-slot');
    const wc = document.createElement('pallattu-deck');
    wc.setAttribute('mode', 'view');
    wc.datasets = [{ id: 'sales', rows: initialRows }];
    wc.config = createDefaultConfig({
      id: 'wc-demo',
      title: 'WC Dashboard',
      widgets: [
        { id: 'wc-text', type: 'text', title: 'Initial WC Title', position: { x: 0, y: 0, w: 6, h: 2 }, options: { content: 'WC active' } },
      ],
    });
    wcSlot.appendChild(wc);

    let wcReconnectRestoredTitle = null;

    function report() {
      metricsEl.textContent = JSON.stringify({
        product: 'studio',
        initMs,
        changeEvents,
        savedEvents,
        remounts,
        widgetCount: deck.exportConfig().widgets.length,
        wcMounted: Boolean(wc.deck),
        wcReconnectRestoredTitle,
      });
    }
    report();

    document.getElementById('btn-update-data').addEventListener('click', () => {
      deck.updateDatasetRows('sales', [
        ...initialRows,
        { id: '3', region: 'West', revenue: 52000, units: 14 },
      ]);
      report();
    });

    document.getElementById('btn-save-reload').addEventListener('click', async () => {
      await deck.save();
      const json = serializeDeckConfig(deck.exportConfig());
      const restored = parseDeckConfig(json);
      deck.loadConfig(restored);
      report();
    });

    document.getElementById('btn-remount').addEventListener('click', () => {
      for (let i = 0; i < 2; i++) {
        deck.destroy();
        deck.mount(mountEl);
        remounts += 1;
      }
      report();
    });

    document.getElementById('btn-wc-reconnect').addEventListener('click', () => {
      wc.deck.updateWidget('wc-text', { title: 'Edited Before Reconnect' });
      wc.remove();
      wcSlot.appendChild(wc);
      wcReconnectRestoredTitle = wc.deck.exportConfig().widgets[0]?.title ?? null;
      report();
    });
  </script>
</body>
</html>`
  );

  // 4. Schedule-only consumer (NO studio imports, CSS, or globals)
  writeFileSync(
    join(harnessDir, 'schedule-only.html'),
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Packed Consumer: Schedule Only</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 16px; background: #fff; color: #0f172a; }
    body[data-theme="dark"] { background: #0f172a; color: #f8fafc; --pd-surface: #0f172a; --pd-surface-subtle: #1e293b; --pd-border: #334155; --pd-text: #f8fafc; --pd-text-muted: #cbd5e1; }
    .controls { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
    #mount { height: 340px; width: 920px; margin-top: 8px; }
  </style>
  <script type="importmap">
    { "imports": { "@pallattu/schedule": "/schedule-only/node_modules/@pallattu/schedule/dist/index.es.js" } }
  </script>
</head>
<body>
  <h1>Schedule-Only Packed Consumer</h1>
  <div class="controls">
    <button id="btn-theme" type="button">Toggle Theme</button>
    <button id="btn-rtl" type="button">Toggle RTL</button>
    <button id="btn-large" type="button">Load 200 Resources</button>
    <button id="btn-remount" type="button">Remount Cycle (3x)</button>
    <button id="btn-wc-reconnect" type="button">Reconnect &lt;pallattu-schedule&gt;</button>
  </div>
  <pre id="metrics"></pre>
  <div id="mount"></div>
  <div id="wc-slot" style="margin-top: 16px;">
    <pallattu-schedule id="schedule-wc" theme="light" zoom="day" style="height: 220px; width: 920px;">
      <script type="application/json">
        {
          "resources": [{ "id": "wr1", "label": "WC Team" }],
          "tasks": [{ "id": "wt1", "resourceId": "wr1", "title": "WC Task", "start": "2026-03-02T00:00:00Z", "end": "2026-03-04T00:00:00Z" }]
        }
      </script>
    </pallattu-schedule>
  </div>
  <pre id="wc-metrics"></pre>
  <script type="module">
    import { PallattuSchedule, registerPallattuScheduleElement } from '@pallattu/schedule';
    registerPallattuScheduleElement();

    const baseResources = [
      { id: 'r1', label: 'Platform Team', group: 'Engineering' },
      { id: 'r2', label: 'QA Team', group: 'Quality' },
      { id: 'r3', label: 'Release Ops', group: 'Ops' },
      { id: 'r4', label: 'Security Review', group: 'Security' },
    ];
    const baseTasks = [
      { id: 't1', resourceId: 'r1', title: 'API Schema', start: '2026-03-02T00:00:00Z', end: '2026-03-04T00:00:00Z', progress: 50 },
      { id: 't2', resourceId: 'r1', title: 'Auth Audit', start: '2026-03-03T00:00:00Z', end: '2026-03-05T00:00:00Z' },
      { id: 't3', resourceId: 'r2', title: 'Integration Suite', start: '2026-03-04T00:00:00Z', end: '2026-03-06T00:00:00Z' },
      { id: 't4', resourceId: 'r3', title: 'Locked Deploy Gate', start: '2026-03-06T00:00:00Z', end: '2026-03-07T00:00:00Z', locked: true },
      { id: 'm1', resourceId: 'r4', title: 'GA Signoff', start: '2026-03-07T00:00:00Z', end: '2026-03-07T00:00:00Z', milestone: true },
    ];
    const baseDeps = [
      { id: 'd1', fromTaskId: 't1', toTaskId: 't3', type: 'FS' },
      { id: 'd2', fromTaskId: 't3', toTaskId: 't4', type: 'FS' },
    ];

    const mountEl = document.getElementById('mount');
    const metricsEl = document.getElementById('metrics');
    let changeEvents = 0;
    let zoomEvents = 0;
    let remountCycles = 0;
    let lastAction = null;

    function createSchedule(resources = baseResources, tasks = baseTasks, deps = baseDeps) {
      const t0 = performance.now();
      const instance = new PallattuSchedule(mountEl, {
        resources,
        tasks,
        dependencies: deps,
        zoom: 'day',
        workingHours: { workDays: [1, 2, 3, 4, 5], holidays: ['2026-03-09'] },
        onTaskChange: (ev) => {
          changeEvents += 1;
          lastAction = ev.action;
          report();
        },
        onZoomChange: () => {
          zoomEvents += 1;
          report();
        },
      });
      const initMs = +(performance.now() - t0).toFixed(2);
      return { instance, initMs };
    }

    let { instance: schedule, initMs } = createSchedule();
    window.__pallattuSchedule = schedule;

    function report() {
      metricsEl.textContent = JSON.stringify({
        product: 'schedule-only',
        initMs,
        changeEvents,
        zoomEvents,
        remountCycles,
        lastAction,
        conflictCount: schedule.getConflicts().length,
        hasStudioCss: Boolean(document.querySelector('.pd-root')),
        tasks: schedule.getTasks().map((t) => ({ id: t.id, start: t.start, end: t.end })),
      });
    }
    report();

    document.getElementById('btn-theme').addEventListener('click', () => {
      const next = document.body.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.body.setAttribute('data-theme', next);
      schedule.setTheme(next);
    });

    document.getElementById('btn-rtl').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('dir') === 'rtl' ? 'ltr' : 'rtl';
      document.documentElement.setAttribute('dir', next);
      schedule.setDirection(next);
    });

    document.getElementById('btn-large').addEventListener('click', () => {
      const bigResources = Array.from({ length: 200 }, (_, i) => ({
        id: 'res-' + i,
        label: 'Team ' + (i + 1),
      }));
      const bigTasks = bigResources.map((r, i) => ({
        id: 'task-' + i,
        resourceId: r.id,
        title: 'Workstream ' + (i + 1),
        start: '2026-03-02T00:00:00Z',
        end: '2026-03-05T00:00:00Z',
      }));
      schedule.update({ resources: bigResources, tasks: bigTasks, dependencies: [] });
      report();
    });

    document.getElementById('btn-remount').addEventListener('click', () => {
      for (let i = 0; i < 3; i++) {
        schedule.destroy();
        const next = createSchedule();
        schedule = next.instance;
        window.__pallattuSchedule = schedule;
        initMs = next.initMs;
        remountCycles += 1;
      }
      report();
    });

    const wcEl = document.getElementById('schedule-wc');
    const wcMetricsEl = document.getElementById('wc-metrics');
    let wcEvents = 0;
    let wcReconnectZoom = null;
    let wcReconnectStart = null;
    function reportWc() {
      wcMetricsEl.textContent = JSON.stringify({
        wcMounted: Boolean(wcEl.schedule),
        wcEvents,
        wcReconnectZoom,
        wcReconnectStart,
      });
    }
    wcEl.addEventListener('ps-task-change', () => { wcEvents += 1; reportWc(); });
    wcEl.addEventListener('ps-zoom-change', () => { wcEvents += 1; reportWc(); });
    reportWc();

    document.getElementById('btn-wc-reconnect').addEventListener('click', () => {
      wcEl.schedule.setZoom('week');
      wcEl.schedule.moveTask('wt1', Date.UTC(2026, 2, 3), Date.UTC(2026, 2, 5));
      const slot = document.getElementById('wc-slot');
      wcEl.remove();
      slot.appendChild(wcEl);
      wcReconnectZoom = wcEl.schedule.getZoom();
      wcReconnectStart = wcEl.schedule.getTasks()[0]?.start ?? null;
      reportWc();
    });
  </script>
</body>
</html>`
  );

  // 5. Flow-only consumer (NO studio imports, CSS, or globals)
  writeFileSync(
    join(harnessDir, 'flow-only.html'),
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Packed Consumer: Flow Only</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 16px; background: #fff; color: #0f172a; }
    body[data-theme="dark"] { background: #0f172a; color: #f8fafc; --pd-surface: #0f172a; --pd-surface-subtle: #1e293b; --pd-border: #334155; --pd-text: #f8fafc; --pd-text-muted: #cbd5e1; }
    .controls { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
    #mount { height: 420px; width: 920px; margin-top: 8px; }
  </style>
  <script type="importmap">
    { "imports": { "@pallattu/flow": "/flow-only/node_modules/@pallattu/flow/dist/index.es.js" } }
  </script>
</head>
<body>
  <h1>Flow-Only Packed Consumer</h1>
  <div class="controls">
    <button id="btn-theme" type="button">Toggle Theme</button>
    <button id="btn-rtl" type="button">Toggle RTL</button>
    <button id="btn-export" type="button">Export SVG</button>
    <button id="btn-remount" type="button">Remount Cycle (3x)</button>
    <button id="btn-wc-reconnect" type="button">Reconnect &lt;pallattu-flow&gt;</button>
  </div>
  <pre id="metrics"></pre>
  <pre id="svg-preview" style="max-height: 80px; overflow: hidden;"></pre>
  <div id="mount"></div>
  <div id="wc-slot" style="margin-top: 16px;">
    <pallattu-flow id="flow-wc" theme="light" direction="LR" style="height: 220px; width: 920px;">
      <script type="application/json">
        {
          "nodes": [
            { "id": "wn1", "label": "WC Start", "x": 40, "y": 50, "ports": [{ "id": "o", "direction": "out" }] },
            { "id": "wn2", "label": "WC End", "x": 280, "y": 50, "ports": [{ "id": "i", "direction": "in" }] }
          ],
          "edges": [{ "id": "we1", "sourceNodeId": "wn1", "sourcePortId": "o", "targetNodeId": "wn2", "targetPortId": "i" }]
        }
      </script>
    </pallattu-flow>
  </div>
  <pre id="wc-metrics"></pre>
  <script type="module">
    import { PallattuFlow, registerPallattuFlowElement } from '@pallattu/flow';
    registerPallattuFlowElement();

    const baseGroups = [{ id: 'g1', label: 'Ingestion & Compute' }];
    const baseNodes = [
      {
        id: 'n1',
        label: 'CSV Source',
        type: 'source',
        groupId: 'g1',
        x: 40,
        y: 80,
        ports: [{ id: 'out-table', label: 'Rows', direction: 'out', dataType: 'table' }],
      },
      {
        id: 'n2',
        label: 'SQL Transform',
        type: 'transform',
        groupId: 'g1',
        x: 300,
        y: 80,
        ports: [
          { id: 'in-table', label: 'Rows In', direction: 'in', dataType: 'table' },
          { id: 'out-table', label: 'Rows Out', direction: 'out', dataType: 'table' },
          { id: 'out-metric', label: 'Metric', direction: 'out', dataType: 'number' },
        ],
      },
      {
        id: 'n3',
        label: 'Dashboard Export',
        type: 'sink',
        x: 580,
        y: 80,
        ports: [
          { id: 'in-table', label: 'Table Sink', direction: 'in', dataType: 'table' },
          { id: 'in-config', label: 'JSON Config', direction: 'in', dataType: 'json' },
        ],
      },
      {
        id: 'n4',
        label: 'Locked Audit',
        type: 'audit',
        locked: true,
        x: 300,
        y: 230,
        ports: [{ id: 'in-any', label: 'Log', direction: 'in', dataType: 'table' }],
      },
    ];
    const baseEdges = [
      {
        id: 'e1',
        sourceNodeId: 'n1',
        sourcePortId: 'out-table',
        targetNodeId: 'n2',
        targetPortId: 'in-table',
        label: 'rows',
        routing: 'bezier',
      },
    ];

    const mountEl = document.getElementById('mount');
    const metricsEl = document.getElementById('metrics');
    const svgPreviewEl = document.getElementById('svg-preview');
    let changeEvents = 0;
    let connectEvents = 0;
    let lastAction = null;
    let remountCycles = 0;

    function createFlow() {
      const t0 = performance.now();
      const instance = new PallattuFlow(mountEl, {
        nodes: baseNodes,
        edges: baseEdges,
        groups: baseGroups,
        direction: 'LR',
        snapToGrid: false,
        onChange: (ev) => {
          changeEvents += 1;
          lastAction = ev.action;
          report();
        },
        onConnect: () => {
          connectEvents += 1;
          report();
        },
        onSelect: () => report(),
        onViewportChange: () => report(),
      });
      const initMs = +(performance.now() - t0).toFixed(2);
      return { instance, initMs };
    }

    let { instance: flow, initMs } = createFlow();
    window.__pallattuFlow = flow;

    function report() {
      const s = flow.getState();
      metricsEl.textContent = JSON.stringify({
        product: 'flow-only',
        initMs,
        changeEvents,
        connectEvents,
        lastAction,
        remountCycles,
        hasStudioCss: Boolean(document.querySelector('.pd-root')),
        viewport: s.viewport,
        selectedNodeIds: s.selectedNodeIds,
        selectedEdgeIds: s.selectedEdgeIds,
        canUndo: s.canUndo,
        canRedo: s.canRedo,
        nodes: s.nodes.map((n) => ({ id: n.id, x: n.x, y: n.y })),
        edges: s.edges.map((e) => ({ id: e.id, src: e.sourceNodeId, tgt: e.targetNodeId })),
      });
    }
    report();

    document.getElementById('btn-theme').addEventListener('click', () => {
      const next = document.body.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.body.setAttribute('data-theme', next);
      flow.update({ theme: next });
    });

    document.getElementById('btn-rtl').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('dir') === 'rtl' ? 'ltr' : 'rtl';
      document.documentElement.setAttribute('dir', next);
      flow.update({ dir: next });
    });

    document.getElementById('btn-export').addEventListener('click', () => {
      svgPreviewEl.textContent = flow.exportSvg();
      report();
    });

    document.getElementById('btn-remount').addEventListener('click', () => {
      for (let i = 0; i < 3; i++) {
        flow.destroy();
        const next = createFlow();
        flow = next.instance;
        window.__pallattuFlow = flow;
        initMs = next.initMs;
        remountCycles += 1;
      }
      report();
    });

    const wcEl = document.getElementById('flow-wc');
    const wcMetricsEl = document.getElementById('wc-metrics');
    let wcEvents = 0;
    let wcReconnectX = null;
    function reportWc() {
      wcMetricsEl.textContent = JSON.stringify({
        wcMounted: Boolean(wcEl.flow),
        wcEvents,
        wcReconnectX,
      });
    }
    wcEl.addEventListener('pf-change', () => { wcEvents += 1; reportWc(); });
    wcEl.addEventListener('pf-connect', () => { wcEvents += 1; reportWc(); });
    wcEl.addEventListener('pf-viewport', () => { wcEvents += 1; reportWc(); });
    reportWc();

    document.getElementById('btn-wc-reconnect').addEventListener('click', () => {
      const parent = wcEl.parentElement;
      wcEl.remove();
      parent.appendChild(wcEl);
      wcReconnectX = wcEl.flow?.getState().nodes[0]?.x ?? null;
      reportWc();
    });
  </script>
</body>
</html>`
  );

  // 6. Query-only consumer (NO studio imports, CSS, or globals)
  writeFileSync(
    join(harnessDir, 'query-only.html'),
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Packed Consumer: Query Only</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 16px; background: #fff; color: #0f172a; }
    body[data-theme="dark"] { background: #0f172a; color: #f8fafc; --pd-surface: #0f172a; --pd-surface-subtle: #1e293b; --pd-border: #334155; --pd-text: #f8fafc; --pd-text-muted: #cbd5e1; }
    .controls { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
    #mount { width: 920px; margin-top: 8px; }
  </style>
  <script type="importmap">
    { "imports": { "@pallattu/query": "/query-only/node_modules/@pallattu/query/dist/index.es.js" } }
  </script>
</head>
<body>
  <h1>Query-Only Packed Consumer</h1>
  <div class="controls">
    <button id="btn-theme" type="button">Toggle Theme</button>
    <button id="btn-rtl" type="button">Toggle RTL</button>
    <button id="btn-remount" type="button">Remount Cycle (3x)</button>
    <button id="btn-wc-reconnect" type="button">Reconnect &lt;pallattu-query&gt;</button>
  </div>
  <pre id="metrics"></pre>
  <div id="mount"></div>
  <div id="wc-slot" style="margin-top: 16px;">
    <pallattu-query id="query-wc" theme="light">
      <script type="application/json">
        {
          "schema": [{ "name": "amount", "label": "Amount", "type": "number" }],
          "ast": {
            "schemaVersion": 1,
            "root": {
              "id": "wc-root",
              "kind": "group",
              "combinator": "and",
              "children": [{ "id": "wr1", "kind": "rule", "field": "amount", "operator": "gte", "value": 100 }]
            }
          }
        }
      </script>
    </pallattu-query>
  </div>
  <pre id="wc-metrics"></pre>
  <script type="module">
    import { PallattuQuery, QUERY_SCHEMA_VERSION, registerPallattuQueryElement } from '@pallattu/query';
    registerPallattuQueryElement();

    const schema = [
      { name: 'status', label: 'Status', type: 'enum', column: 'orders.status' },
      { name: 'amount', label: 'Amount', type: 'number', column: 'orders.amount' },
      { name: 'createdAt', label: 'Created At', type: 'date', column: 'orders.created_at' },
      { name: 'region', label: 'Region', type: 'string', column: 'orders.region' },
    ];

    const records = [
      { id: 1, status: 'open', amount: 1500, createdAt: '2026-03-10T00:00:00Z', region: 'North' },
      { id: 2, status: 'closed', amount: 400, createdAt: '2026-03-11T00:00:00Z', region: 'South' },
      { id: 3, status: 'pending', amount: 2200, createdAt: '2026-03-12T00:00:00Z', region: 'West' },
    ];

    const initialAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'and',
        children: [
          { id: 'r1', kind: 'rule', field: 'status', operator: 'eq', value: 'open' },
          { id: 'r2', kind: 'rule', field: 'amount', operator: 'gte', value: 1000 },
        ],
      },
    };

    const mountEl = document.getElementById('mount');
    const metricsEl = document.getElementById('metrics');
    let changeEvents = 0;
    let lastAction = null;
    let remountCycles = 0;

    function createQuery() {
      const t0 = performance.now();
      const instance = new PallattuQuery(mountEl, {
        schema,
        ast: initialAst,
        loadFieldOptions: async (field) => {
          await new Promise((r) => setTimeout(r, 25));
          if (field === 'status') {
            return [
              { value: 'open', label: 'Open' },
              { value: 'pending', label: 'Pending' },
              { value: 'closed', label: 'Closed' },
            ];
          }
          return [];
        },
        onChange: (ev) => {
          changeEvents += 1;
          lastAction = ev.action;
          report();
        },
      });
      const initMs = +(performance.now() - t0).toFixed(2);
      return { instance, initMs };
    }

    let { instance: query, initMs } = createQuery();
    window.__pallattuQuery = query;

    function report() {
      const s = query.getState();
      let sqlResult = { sql: '', params: [] };
      try {
        sqlResult = query.toSql({ dialect: 'postgres' });
      } catch {
        // ignore partial draft rule errors during editing
      }
      const matched = query.evaluate(records);
      metricsEl.textContent = JSON.stringify({
        product: 'query-only',
        initMs,
        changeEvents,
        lastAction,
        remountCycles,
        hasStudioCss: Boolean(document.querySelector('.pd-root')),
        viewMode: s.viewMode,
        valid: s.valid,
        canUndo: s.canUndo,
        canRedo: s.canRedo,
        summary: s.summary,
        sql: sqlResult,
        matchedIds: matched.map((r) => r.id),
        childIds: s.ast.root.children.map((c) => c.id),
        ast: s.ast,
      });
    }
    report();

    document.getElementById('btn-theme').addEventListener('click', () => {
      const next = document.body.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.body.setAttribute('data-theme', next);
      query.setTheme(next);
    });

    document.getElementById('btn-rtl').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('dir') === 'rtl' ? 'ltr' : 'rtl';
      document.documentElement.setAttribute('dir', next);
      query.setDirection(next);
    });

    document.getElementById('btn-remount').addEventListener('click', () => {
      for (let i = 0; i < 3; i++) {
        query.destroy();
        const next = createQuery();
        query = next.instance;
        window.__pallattuQuery = query;
        initMs = next.initMs;
        remountCycles += 1;
      }
      report();
    });

    const wcEl = document.getElementById('query-wc');
    const wcMetricsEl = document.getElementById('wc-metrics');
    let wcEvents = 0;
    let wcReconnectCount = null;
    function reportWc() {
      wcMetricsEl.textContent = JSON.stringify({
        wcMounted: Boolean(wcEl.query),
        wcEvents,
        wcReconnectCount,
      });
    }
    wcEl.addEventListener('pq-change', () => { wcEvents += 1; reportWc(); });
    reportWc();

    document.getElementById('btn-wc-reconnect').addEventListener('click', () => {
      const parent = wcEl.parentElement;
      wcEl.remove();
      parent.appendChild(wcEl);
      wcReconnectCount = wcEl.query?.getAst().root.children.length ?? null;
      reportWc();
    });
  </script>
</body>
</html>`
  );

  // 7. Diff-only consumer (NO studio imports, CSS, or globals)
  writeFileSync(
    join(harnessDir, 'diff-only.html'),
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Packed Consumer: Diff Only</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 16px; background: #fff; color: #0f172a; }
    body[data-theme="dark"] { background: #0f172a; color: #f8fafc; --pd-surface: #0f172a; --pd-surface-subtle: #1e293b; --pd-border: #334155; --pd-text: #f8fafc; --pd-text-muted: #cbd5e1; }
    .controls { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
    #mount { width: 920px; margin-top: 8px; }
  </style>
  <script type="importmap">
    { "imports": { "@pallattu/diff": "/diff-only/node_modules/@pallattu/diff/dist/index.es.js" } }
  </script>
</head>
<body>
  <h1>Diff-Only Packed Consumer</h1>
  <div class="controls">
    <button id="btn-kind-table" type="button">Table Diff</button>
    <button id="btn-kind-json" type="button">JSON Diff</button>
    <button id="btn-kind-text" type="button">Text Diff</button>
    <button id="btn-theme" type="button">Toggle Theme</button>
    <button id="btn-rtl" type="button">Toggle RTL</button>
    <button id="btn-remount" type="button">Remount Cycle (3x)</button>
    <button id="btn-wc-reconnect" type="button">Reconnect &lt;pallattu-diff&gt;</button>
  </div>
  <pre id="metrics"></pre>
  <div id="mount"></div>
  <div id="wc-slot" style="margin-top: 16px;">
    <pallattu-diff id="diff-wc" theme="light" layout="side-by-side" show-approvals="true"></pallattu-diff>
  </div>
  <pre id="wc-metrics"></pre>
  <script type="module">
    import { PallattuDiff, applyTableDiffDecisions, diffJson, diffTable, diffText, registerPallattuDiffElement } from '@pallattu/diff';
    registerPallattuDiffElement();

    const oldRows = [
      { id: 1, sku: 'A-1', price: 25, stock: 10 },
      { id: 2, sku: 'B-2', price: 40, stock: 5 },
      { id: 3, sku: 'C-3', price: 15, stock: 20 },
    ];
    const newRows = [
      { id: 1, sku: 'A-1', price: 32, stock: 10 },
      { id: 3, sku: 'C-3', price: 15, stock: 20 },
      { id: 4, sku: 'D-4', price: 50, stock: 12 },
    ];
    const tableDiff = diffTable(oldRows, newRows, { keyField: 'id' });
    const jsonDiff = diffJson({ theme: 'light', density: 'comfortable' }, { theme: 'dark', density: 'comfortable', audit: true });
    const textDiff = diffText('alpha\\nbeta\\ngamma', 'alpha\\nbeta-edited\\ngamma\\ndelta');

    const mountEl = document.getElementById('mount');
    const metricsEl = document.getElementById('metrics');
    let decisionEvents = 0;
    let remountCycles = 0;

    function createViewer(initialDiff = tableDiff) {
      const t0 = performance.now();
      const instance = new PallattuDiff(mountEl, {
        diff: initialDiff,
        layout: 'side-by-side',
        showApprovals: true,
        onDecisionChange: () => {
          decisionEvents += 1;
          report();
        },
        onLayoutChange: () => report(),
        onFilterChange: () => report(),
      });
      const initMs = +(performance.now() - t0).toFixed(2);
      return { instance, initMs };
    }

    let { instance: viewer, initMs } = createViewer();
    window.__pallattuDiff = viewer;

    function report() {
      const s = viewer.getState();
      const mergedRows = s.diff.kind === 'table' ? applyTableDiffDecisions(oldRows, s.diff, s.decisions) : [];
      metricsEl.textContent = JSON.stringify({
        product: 'diff-only',
        initMs,
        kind: s.diff.kind,
        layout: s.layout,
        filter: s.filter,
        decisionEvents,
        remountCycles,
        hasStudioCss: Boolean(document.querySelector('.pd-root')),
        focusedChangeId: s.focusedChangeId,
        acceptedCount: s.acceptedCount,
        rejectedCount: s.rejectedCount,
        pendingCount: s.pendingCount,
        canUndo: s.canUndo,
        canRedo: s.canRedo,
        mergedRowIds: mergedRows.map((r) => r.id),
      });
    }
    report();

    document.getElementById('btn-kind-table').addEventListener('click', () => { viewer.setDiff(tableDiff); report(); });
    document.getElementById('btn-kind-json').addEventListener('click', () => { viewer.setDiff(jsonDiff); report(); });
    document.getElementById('btn-kind-text').addEventListener('click', () => { viewer.setDiff(textDiff); report(); });

    document.getElementById('btn-theme').addEventListener('click', () => {
      const next = document.body.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.body.setAttribute('data-theme', next);
      viewer.setTheme(next);
    });

    document.getElementById('btn-rtl').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('dir') === 'rtl' ? 'ltr' : 'rtl';
      document.documentElement.setAttribute('dir', next);
      viewer.setDirection(next);
    });

    document.getElementById('btn-remount').addEventListener('click', () => {
      for (let i = 0; i < 3; i++) {
        viewer.destroy();
        const next = createViewer();
        viewer = next.instance;
        window.__pallattuDiff = viewer;
        initMs = next.initMs;
        remountCycles += 1;
      }
      report();
    });

    const wcEl = document.getElementById('diff-wc');
    wcEl.diff = jsonDiff;
    const wcMetricsEl = document.getElementById('wc-metrics');
    let wcEvents = 0;
    let wcReconnectAccepted = null;
    function reportWc() {
      wcMetricsEl.textContent = JSON.stringify({
        wcMounted: Boolean(wcEl.viewer),
        wcEvents,
        wcReconnectAccepted,
      });
    }
    wcEl.addEventListener('pdiff-decision', () => { wcEvents += 1; reportWc(); });
    reportWc();

    document.getElementById('btn-wc-reconnect').addEventListener('click', () => {
      const parent = wcEl.parentElement;
      wcEl.remove();
      parent.appendChild(wcEl);
      wcReconnectAccepted = wcEl.viewer?.getState().acceptedCount ?? null;
      reportWc();
    });
  </script>
</body>
</html>`
  );

  writeFileSync(
    join(harnessDir, 'forms-only.html'),
    `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <title>Forms Only Harness</title>
  <style>
    body { margin: 24px; font-family: system-ui, sans-serif; background: #ffffff; color: #0f172a; }
    body[data-theme="dark"] { background: #0f172a; color: #f8fafc; }
    .toolbar { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
    #mount { max-width: 820px; }
    #metrics { margin-top: 12px; font-family: monospace; font-size: 12px; white-space: pre-wrap; }
  </style>
  <script type="importmap">
    { "imports": { "@pallattu/forms": "/forms-only/node_modules/@pallattu/forms/dist/index.es.js" } }
  </script>
</head>
<body>
  <div class="toolbar">
    <button id="btn-theme" type="button">Toggle Theme</button>
    <button id="btn-dir" type="button">Toggle RTL</button>
    <button id="btn-remount" type="button">Remount</button>
    <button id="btn-wc-reconnect" type="button">Reconnect &lt;pallattu-form&gt;</button>
  </div>
  <div id="mount"></div>
  <pre id="metrics"></pre>
  <div id="wc-slot" style="margin-top: 16px;">
    <pallattu-form id="forms-wc" theme="light"></pallattu-form>
  </div>
  <pre id="wc-metrics"></pre>
  <script type="module">
    import { FORMS_SCHEMA_VERSION, PallattuForm, registerPallattuFormElement } from '@pallattu/forms';
    registerPallattuFormElement();

    const schema = {
      schemaVersion: FORMS_SCHEMA_VERSION,
      title: 'Workspace Onboarding',
      steps: [
        {
          id: 'account',
          title: 'Account Details',
          fields: [
            {
              name: 'accountType',
              label: 'Account Type',
              type: 'select',
              required: true,
              defaultValue: 'personal',
              options: [
                { value: 'personal', label: 'Personal' },
                { value: 'business', label: 'Business' },
              ],
            },
            {
              name: 'companyName',
              label: 'Company Name',
              type: 'text',
              required: true,
              visibleWhen: { field: 'accountType', op: 'eq', value: 'business' },
            },
            {
              name: 'username',
              label: 'Username',
              type: 'text',
              required: true,
              asyncValidate: async (val) => {
                await new Promise((r) => setTimeout(r, 10));
                return String(val).trim().toLowerCase() === 'taken'
                  ? 'That username is already taken.'
                  : null;
              },
            },
          ],
        },
        {
          id: 'team',
          title: 'Team & Budget',
          fields: [
            {
              name: 'budget',
              label: 'Monthly Budget',
              type: 'currency',
              currency: 'USD',
              defaultValue: 1500,
              min: 100,
            },
            {
              name: 'members',
              label: 'Team Members',
              type: 'array',
              minItems: 1,
              items: [
                { name: 'email', label: 'Member Email', type: 'email', required: true },
                { name: 'role', label: 'Role', type: 'text', defaultValue: 'Editor' },
              ],
            },
          ],
        },
      ],
    };

    const mount = document.getElementById('mount');
    const metricsEl = document.getElementById('metrics');
    let theme = 'light';
    let dir = 'ltr';
    let submitCount = 0;
    let draftSaveCount = 0;
    let lastSubmitted = null;
    let lastDraft = null;
    let remountCount = 0;

    function report() {
      const state = form.getState();
      metricsEl.textContent = JSON.stringify({
        hasStudioCss: Boolean(document.querySelector('[data-pallattu-studio-styles]')),
        stepIndex: state.stepIndex,
        totalSteps: state.totalSteps,
        dirty: state.dirty,
        errorCount: state.errors.length,
        validating: state.validating,
        submitCount,
        draftSaveCount,
        lastSubmitted,
        lastDraftStep: lastDraft?.stepIndex ?? null,
        remountCount,
        theme,
        dir,
        values: state.values,
      });
    }

    let form = null;
    function mountForm(initialValues) {
      form?.destroy();
      form = new PallattuForm(mount, {
        schema,
        initialValues,
        theme,
        dir,
        autosaveDebounceMs: 30,
        onChange: () => report(),
        onStepChange: () => report(),
        onDraftSave: (draft) => {
          draftSaveCount += 1;
          lastDraft = draft;
          report();
        },
        onSubmit: (evt) => {
          submitCount += 1;
          lastSubmitted = evt.values;
          report();
        },
      });
      report();
    }

    mountForm();

    document.getElementById('btn-theme').addEventListener('click', () => {
      theme = theme === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', theme);
      document.body.setAttribute('data-theme', theme);
      form.setTheme(theme);
      report();
    });

    document.getElementById('btn-dir').addEventListener('click', () => {
      dir = dir === 'ltr' ? 'rtl' : 'ltr';
      form.setDirection(dir);
      report();
    });

    document.getElementById('btn-remount').addEventListener('click', () => {
      remountCount += 1;
      mountForm(form.getValues());
    });

    const wcEl = document.getElementById('forms-wc');
    const wcMetricsEl = document.getElementById('wc-metrics');
    wcEl.schema = {
      schemaVersion: FORMS_SCHEMA_VERSION,
      title: 'Web Component Onboarding',
      steps: [
        {
          id: 'step-a',
          title: 'Identity',
          fields: [{ name: 'orgName', label: 'Organization', type: 'text', defaultValue: 'Acme' }],
        },
        {
          id: 'step-b',
          title: 'Confirm',
          fields: [{ name: 'agree', label: 'Confirm terms', type: 'checkbox' }],
        },
      ],
    };
    let wcEvents = 0;
    let wcReconnectOrg = null;
    function reportWc() {
      wcMetricsEl.textContent = JSON.stringify({
        wcMounted: Boolean(wcEl.form),
        wcEvents,
        wcOrg: wcEl.form?.getValues().orgName ?? null,
        wcReconnectOrg,
      });
    }
    wcEl.addEventListener('pfm-change', () => {
      wcEvents += 1;
      reportWc();
    });
    reportWc();

    document.getElementById('btn-wc-reconnect').addEventListener('click', () => {
      const parent = wcEl.parentElement;
      wcEl.remove();
      parent.appendChild(wcEl);
      wcReconnectOrg = wcEl.form?.getValues().orgName ?? null;
      reportWc();
    });
  </script>
</body>
</html>`
  );

  return harnessDir;
}

async function main() {
  const serveMode = process.argv.includes('--serve');
  const portIndex = process.argv.indexOf('--port');
  const port = portIndex !== -1 ? Number(process.argv[portIndex + 1]) || 4179 : 4179;

  const workDir = mkdtempSync(join(tmpdir(), 'pallattu-packed-consumer-'));
  const tarballsDir = join(workDir, 'tarballs');
  const consumersDir = join(workDir, 'consumers');
  mkdirSync(tarballsDir, { recursive: true });
  mkdirSync(consumersDir, { recursive: true });

  console.log(`\n[1/13] Packing all ${PACKAGES.length} workspaces into ${tarballsDir}`);
  const packed = {};
  const bundleBaseline = [];

  for (const pkg of PACKAGES) {
    const pkgDir = join(ROOT, pkg.dir);
    const manifest = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));

    if (pkg.foundation) {
      const deps = manifest.dependencies ?? {};
      assert(
        Object.keys(deps).length === 0,
        `${pkg.name} must keep empty runtime dependencies, found: ${JSON.stringify(deps)}`
      );
    }

    const esPath =
      pkg.name === '@pallattu/angular'
        ? join(pkgDir, 'dist', 'index.js')
        : join(pkgDir, 'dist', 'index.es.js');
    const umdPath =
      pkg.name === '@pallattu/react' ||
      pkg.name === '@pallattu/vue' ||
      pkg.name === '@pallattu/svelte' ||
      pkg.name === '@pallattu/export'
        ? join(pkgDir, 'dist', 'index.cjs')
        : pkg.name === '@pallattu/angular'
          ? null
          : join(pkgDir, 'dist', 'index.umd.cjs');
    const dtsPath = join(pkgDir, 'dist', 'index.d.ts');
    const licensePath = join(pkgDir, 'LICENSE');
    assert(existsSync(esPath), `${pkg.name} missing ESM entry bundle: ${esPath} (run npm run build first)`);
    if (umdPath) {
      assert(existsSync(umdPath), `${pkg.name} missing CJS/UMD bundle: ${umdPath}`);
    }
    assert(existsSync(dtsPath), `${pkg.name} missing dist/index.d.ts`);
    assert(existsSync(licensePath), `${pkg.name} missing bundled LICENSE file`);
    assert(
      typeof manifest.repository?.url === 'string' &&
        manifest.repository.url.includes('github.com/jacob-git/pallattu-deck'),
      `${pkg.name} missing valid repository.url required for npm provenance`
    );
    if (!pkg.foundation && pkg.name === '@pallattu/deck') {
      for (const depName of ['@pallattu/data', '@pallattu/layout', '@pallattu/charts', '@pallattu/table']) {
        assert(
          manifest.dependencies?.[depName] === manifest.version,
          `${pkg.name} internal dependency ${depName} (${manifest.dependencies?.[depName]}) must match version ${manifest.version}`
        );
      }
    }
    if (pkg.name === '@pallattu/charts') {
      for (const sub of [
        'geo-presets.es.js',
        'geo-presets.cjs',
        'geo-presets.d.ts',
        'canvas.es.js',
        'canvas.cjs',
        'canvas.d.ts',
      ]) {
        assert(existsSync(join(pkgDir, 'dist', sub)), `@pallattu/charts missing subpath build artifact dist/${sub}`);
      }
    }
    if (pkg.name === '@pallattu/table') {
      for (const sub of ['xlsx.es.js', 'xlsx.cjs', 'xlsx.d.ts']) {
        assert(existsSync(join(pkgDir, 'dist', sub)), `@pallattu/table missing subpath build artifact dist/${sub}`);
      }
    }
    if (pkg.name === '@pallattu/export') {
      for (const sub of [
        'pptx.es.js',
        'pptx.cjs',
        'pptx.d.ts',
        'pdf.es.js',
        'pdf.cjs',
        'pdf.d.ts',
      ]) {
        assert(existsSync(join(pkgDir, 'dist', sub)), `@pallattu/export missing subpath build artifact dist/${sub}`);
      }
      for (const browserBundle of ['index.es.js', 'pptx.es.js', 'pdf.es.js']) {
        const code = readFileSync(join(pkgDir, 'dist', browserBundle), 'utf8');
        assert(
          !code.includes('node:dns') &&
            !code.includes('node:child_process') &&
            !code.includes('node:fs') &&
            !code.includes('node:os') &&
            !code.includes('node:path') &&
            !code.includes('playwright-core'),
          `@pallattu/export browser bundle dist/${browserBundle} must not contain Node/Playwright code`
        );
      }
    }
    if (pkg.name === '@pallattu/react' || pkg.name === '@pallattu/vue' || pkg.name === '@pallattu/svelte') {
      assert(
        Object.keys(manifest.dependencies ?? {}).length === 0,
        `${pkg.name} must keep runtime dependencies empty so table/charts/deck can be installed independently`
      );
      const expectedSubs =
        pkg.name === '@pallattu/svelte'
          ? ['table.es.js', 'charts.es.js', 'ingest.es.js', 'export.es.js', 'schedule.es.js', 'deck.es.js', 'table.d.ts', 'charts.d.ts', 'ingest.d.ts', 'export.d.ts', 'schedule.d.ts', 'deck.d.ts']
          : ['table.es.js', 'charts.es.js', 'ingest.es.js', 'schedule.es.js', 'deck.es.js', 'table.d.ts', 'charts.d.ts', 'ingest.d.ts', 'schedule.d.ts', 'deck.d.ts'];
      for (const sub of expectedSubs) {
        assert(existsSync(join(pkgDir, 'dist', sub)), `${pkg.name} missing subpath build artifact dist/${sub}`);
      }
    }
    if (pkg.name === '@pallattu/angular') {
      assert(
        Object.keys(manifest.dependencies ?? {}).length === 0,
        '@pallattu/angular must keep runtime dependencies empty so table/charts/deck can be installed independently'
      );
      for (const sub of ['table.js', 'charts.js', 'ingest.js', 'schedule.js', 'deck.js', 'table.d.ts', 'charts.d.ts', 'ingest.d.ts', 'schedule.d.ts', 'deck.d.ts']) {
        assert(existsSync(join(pkgDir, 'dist', sub)), `@pallattu/angular missing subpath build artifact dist/${sub}`);
      }
    }

    const esSize = measureFile(esPath);
    const umdSize = umdPath ? measureFile(umdPath) : null;
    const cssPath = join(pkgDir, 'dist', 'pallattu-deck.css');
    const cssSize = existsSync(cssPath) ? measureFile(cssPath) : null;

    bundleBaseline.push({
      package: pkg.name,
      esm: `${formatKb(esSize.raw)} (${formatKb(esSize.gzip)} gzip)`,
      umd: umdSize ? `${formatKb(umdSize.raw)} (${formatKb(umdSize.gzip)} gzip)` : '-',
      css: cssSize ? `${formatKb(cssSize.raw)} (${formatKb(cssSize.gzip)} gzip)` : '-',
    });

    const filename = run('npm', ['pack', '--silent', '--pack-destination', tarballsDir], pkgDir)
      .split('\n')
      .pop()
      .trim();
    const tarballPath = join(tarballsDir, filename);
    assert(existsSync(tarballPath), `Tarball not created for ${pkg.name}: ${tarballPath}`);
    packed[pkg.name] = tarballPath;
  }

  console.log('\nBundle Size Baseline:');
  console.table(bundleBaseline);

  // 2. Transport-only isolated consumer
  console.log('[2/13] Verifying transport-only packed consumer...');
  const transportDir = join(consumersDir, 'transport-only');
  mkdirSync(transportDir, { recursive: true });
  writeFileSync(
    join(transportDir, 'package.json'),
    JSON.stringify({ name: 'consumer-transport-only', private: true, type: 'module' }, null, 2)
  );
  run('npm', ['install', '--no-audit', '--no-fund', packed['@pallattu/transport']], transportDir);
  for (const forbidden of ['data', 'layout', 'charts', 'table', 'deck']) {
    assert(
      !existsSync(join(transportDir, 'node_modules', '@pallattu', forbidden)),
      `transport-only consumer must not install @pallattu/${forbidden}`
    );
  }
  writeConsumerTsConfig(transportDir);
  writeFileSync(
    join(transportDir, 'consumer.ts'),
    `import {
  composeFetch,
  createTransport,
  createTransportCache,
  withBaseUrl,
  withCache,
  withHeaders,
  withDedupe,
  withConcurrencyLimit,
  withRetry,
  withTimeout,
  fetchJson,
  parseSseStream,
  streamSse,
  parseNdjsonStream,
  streamNdjson,
  createHttpRemoteRowSource,
  createHttpAsyncQueryAdapter,
  connectStreamToSink,
  TransportError,
  isTransportError,
  isAbortError,
  type FetchLike,
  type FetchMiddleware,
  type SseEvent,
} from '@pallattu/transport';

const cache = createTransportCache({ ttlMs: 5000 });
const client: FetchLike = createTransport({
  baseUrl: 'https://api.example.com',
  cache,
  dedupe: true,
  concurrency: { maxConcurrent: 4 },
  retry: { maxRetries: 2 },
  timeoutMs: 5000,
});
const check = [
  composeFetch,
  createTransportCache,
  withBaseUrl,
  withCache,
  withHeaders,
  withDedupe,
  withConcurrencyLimit,
  withRetry,
  withTimeout,
  fetchJson,
  parseSseStream,
  streamSse,
  parseNdjsonStream,
  streamNdjson,
  createHttpRemoteRowSource,
  createHttpAsyncQueryAdapter,
  connectStreamToSink,
  TransportError,
  isTransportError,
  isAbortError,
  client,
];
void check;
const checkTypes = (mw: FetchMiddleware, ev: SseEvent<string>) => [mw, ev];
void checkTypes;
`
  );
  run(TSC_BIN, ['-p', join(transportDir, 'tsconfig.json')], transportDir);
  writeFileSync(
    join(transportDir, 'consumer-esm.mjs'),
    `import {
  createTransport,
  createTransportCache,
  withCache,
  withDedupe,
  withRetry,
  withConcurrencyLimit,
  fetchJson,
  parseSseStream,
  parseNdjsonStream,
} from '@pallattu/transport';

let calls = 0;
const cache = createTransportCache({ ttlMs: 5000 });
const client = createTransport({
  cache,
  dedupe: true,
  concurrency: { maxConcurrent: 2 },
  retry: { maxRetries: 1, baseDelayMs: 1, jitter: false },
  fetch: async () => {
    calls += 1;
    return new Response(JSON.stringify({ ok: true, calls }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  },
});

const [a, b] = await Promise.all([
  fetchJson(client, '/items'),
  fetchJson(client, '/items'),
]);
const c = await fetchJson(client, '/items');
if (calls !== 1 || !a.ok || !b.ok || !c.ok) throw new Error('ESM transport cache/dedupe/fetchJson failed');
if (cache.invalidate('/items') !== 1 || typeof withCache !== 'function') {
  throw new Error('ESM cache invalidation or withCache export failed');
}

const enc = new TextEncoder();
const sseStream = new ReadableStream({
  start(c) {
    c.enqueue(enc.encode('event: tick\\ndata: hello\\n\\n'));
    c.close();
  },
});
const sseEvents = [];
for await (const ev of parseSseStream(sseStream)) sseEvents.push(ev);
if (sseEvents.length !== 1 || sseEvents[0].data !== 'hello') throw new Error('ESM parseSseStream failed');

const ndjsonStream = new ReadableStream({
  start(c) {
    c.enqueue(enc.encode('{"n":1}\\n{"n":2}\\n'));
    c.close();
  },
});
const rows = [];
for await (const row of parseNdjsonStream(ndjsonStream)) rows.push(row);
if (rows.length !== 2 || rows[1].n !== 2) throw new Error('ESM parseNdjsonStream failed');
if (typeof withDedupe !== 'function' || typeof withRetry !== 'function' || typeof withConcurrencyLimit !== 'function') {
  throw new Error('ESM middleware exports missing');
}
`
  );
  writeFileSync(
    join(transportDir, 'consumer-cjs.cjs'),
    `const { createTransport, fetchJson } = require('@pallattu/transport');
if (typeof createTransport !== 'function' || typeof fetchJson !== 'function') {
  throw new Error('CJS/UMD missing @pallattu/transport exports');
}
`
  );
  run(process.execPath, ['consumer-esm.mjs'], transportDir);
  run(process.execPath, ['consumer-cjs.cjs'], transportDir);

  // 3. Ingest-only isolated consumer
  console.log('[3/13] Verifying ingest-only packed consumer...');
  const ingestDir = join(consumersDir, 'ingest-only');
  mkdirSync(ingestDir, { recursive: true });
  writeFileSync(
    join(ingestDir, 'package.json'),
    JSON.stringify({ name: 'consumer-ingest-only', private: true, type: 'module' }, null, 2)
  );
  run('npm', ['install', '--no-audit', '--no-fund', packed['@pallattu/ingest']], ingestDir);
  for (const forbidden of ['data', 'layout', 'transport', 'charts', 'table', 'deck']) {
    assert(
      !existsSync(join(ingestDir, 'node_modules', '@pallattu', forbidden)),
      `ingest-only consumer must not install @pallattu/${forbidden}`
    );
  }
  writeConsumerTsConfig(ingestDir);
  writeFileSync(
    join(ingestDir, 'consumer.ts'),
    `import {
  detectDelimiter,
  normalizeHeaders,
  parseDelimitedText,
  parseDelimitedStream,
  parseDelimitedReadable,
  listXlsxSheets,
  parseXlsxBuffer,
  parseIngestSource,
  autoMapColumns,
  applyColumnMappingOverride,
  serializeMappingPreset,
  parseMappingPreset,
  validateIngestRows,
  applyIngestBulkFix,
  exportFailedRowsCsv,
  runBatchCommit,
  mergeServerRejections,
  IngestError,
  isIngestError,
  PallattuIngest,
  PallattuIngestElement,
  registerPallattuIngestElement,
  defaultIngestMessages,
  type DelimitedParseOptions,
  type IngestSchema,
  type PallattuIngestOptions,
  type ParsedIngestTable,
  type XlsxParseOptions,
} from '@pallattu/ingest';

const table: ParsedIngestTable = parseDelimitedText('a,b\\n1,2');
const delim = detectDelimiter('a;b\\n1;2');
const headers = normalizeHeaders(['A', '', 'A']);
const schema: IngestSchema = { fields: [{ key: 'a', type: 'string', required: true }] };
const mapping = autoMapColumns(table.headers, schema);
const check = [
  parseDelimitedStream,
  parseDelimitedReadable,
  listXlsxSheets,
  parseXlsxBuffer,
  parseIngestSource,
  applyColumnMappingOverride,
  serializeMappingPreset,
  parseMappingPreset,
  validateIngestRows,
  applyIngestBulkFix,
  exportFailedRowsCsv,
  runBatchCommit,
  mergeServerRejections,
  IngestError,
  isIngestError,
  PallattuIngest,
  PallattuIngestElement,
  registerPallattuIngestElement,
  defaultIngestMessages,
  table,
  delim,
  headers,
  mapping,
];
void check;
const checkTypes = (d: DelimitedParseOptions, x: XlsxParseOptions, o: PallattuIngestOptions | null) => [d, x, o];
void checkTypes;
`
  );
  run(TSC_BIN, ['-p', join(ingestDir, 'tsconfig.json')], ingestDir);
  writeFileSync(
    join(ingestDir, 'consumer-esm.mjs'),
    `import {
  parseDelimitedText,
  parseIngestSource,
  autoMapColumns,
  validateIngestRows,
  exportFailedRowsCsv,
  runBatchCommit,
  mergeServerRejections,
  PallattuIngest,
  PallattuIngestElement,
  registerPallattuIngestElement,
  defaultIngestMessages,
} from '@pallattu/ingest';
registerPallattuIngestElement();
if (typeof PallattuIngest !== 'function' || typeof PallattuIngestElement !== 'function' || !defaultIngestMessages.chooseFile) {
  throw new Error('ESM @pallattu/ingest UI exports missing or unsafe in Node SSR');
}
const t1 = parseDelimitedText('Order #;Total ($)\\nORD-1;$1,250.50\\n;bad');
if (t1.delimiter !== ';') {
  throw new Error('ESM parseDelimitedText failed');
}
const schema = {
  fields: [
    { key: 'orderId', type: 'string', required: true, aliases: ['Order #'] },
    { key: 'amount', type: 'number', required: true, aliases: ['Total ($)'] },
  ],
};
const mapping = autoMapColumns(t1.headers, schema);
const validation = await validateIngestRows(t1, mapping, schema);
if (validation.validCount !== 1 || validation.invalidCount !== 1) {
  throw new Error('ESM validateIngestRows failed');
}
const failedCsv = exportFailedRowsCsv(validation);
if (!failedCsv.includes('_import_errors')) {
  throw new Error('ESM exportFailedRowsCsv failed');
}
const commitRes = await runBatchCommit(validation.validRows, {
  onBatch: async ({ rowIndexes }) => ({ rejectedRows: { [rowIndexes[0]]: 'Server duplicate' } }),
});
const merged = mergeServerRejections(validation, commitRes);
if (merged.invalidCount !== 2) {
  throw new Error('ESM mergeServerRejections failed');
}
const t2 = await parseIngestSource('k,v\\nx,9');
if (t2.rows[0].record.v !== '9') {
  throw new Error('ESM parseIngestSource failed');
}
`
  );
  writeFileSync(
    join(ingestDir, 'consumer-cjs.cjs'),
    `const { parseDelimitedText, detectDelimiter, PallattuIngest, registerPallattuIngestElement } = require('@pallattu/ingest');
registerPallattuIngestElement();
if (typeof parseDelimitedText !== 'function' || detectDelimiter('a;b\\n1;2') !== ';' || typeof PallattuIngest !== 'function') {
  throw new Error('CJS/UMD missing @pallattu/ingest exports');
}
`
  );
  run(process.execPath, ['consumer-esm.mjs'], ingestDir);
  run(process.execPath, ['consumer-cjs.cjs'], ingestDir);

  // 4. Export-only isolated consumer
  console.log('[4/13] Verifying export-only packed consumer...');
  const exportDir = join(consumersDir, 'export-only');
  mkdirSync(exportDir, { recursive: true });
  writeFileSync(
    join(exportDir, 'package.json'),
    JSON.stringify({ name: 'consumer-export-only', private: true, type: 'module' }, null, 2)
  );
  run('npm', ['install', '--no-audit', '--no-fund', packed['@pallattu/export']], exportDir);
  for (const forbidden of ['data', 'layout', 'transport', 'ingest', 'charts', 'table', 'deck']) {
    assert(
      !existsSync(join(exportDir, 'node_modules', '@pallattu', forbidden)),
      `export-only consumer must not install @pallattu/${forbidden}`
    );
  }
  writeConsumerTsConfig(exportDir);
  writeFileSync(
    join(exportDir, 'consumer.ts'),
    `import {
  EXPORT_DOCUMENT_VERSION,
  ExportValidationError,
  PPTX_CAPABILITIES as ROOT_PPTX,
  PDF_CAPABILITIES as ROOT_PDF,
  createExportDocument,
  validateExportDocument,
  assertValidExportDocument,
  prepareSerializableExportDocument,
  serializeExportDocument,
  parseExportDocument,
  cloneExportDocument,
  encodeBytesToBase64,
  buildExportDocumentFromDeckSnapshot,
  PallattuExport,
  PallattuExportElement,
  registerPallattuExportElement,
  defaultExportMessages,
  renderExportTemplate,
  interpolateTemplateString,
  resolveTemplatePath,
  type DeckExportSnapshot,
  type PallattuExportOptions,
  type ExportDocument,
  type ExportDocumentTemplate,
  type ExportBlock,
} from '@pallattu/export';
import {
  PPTX_CAPABILITIES,
  downloadPptx,
  exportPptx,
  fillPptxTemplate,
  inspectPptxTemplate,
  validateExportDocument as validatePptxDoc,
  type ExportArtifact,
  type PptxExportOptions,
  type PptxTemplateFillOptions,
  type PptxTemplateInfo,
} from '@pallattu/export/pptx';
import {
  PDF_CAPABILITIES,
  buildExportPrintHtml,
  downloadPdf,
  downloadPdfAsync,
  exportPdf,
  exportPdfAsync,
  validateExportDocument as validatePdfDoc,
  type PdfExportOptions,
} from '@pallattu/export/pdf';

const doc: ExportDocument = createExportDocument({
  title: 'Packed Export Verification',
  sections: [
    {
      title: 'Summary',
      blocks: [
        { type: 'heading', level: 2, text: 'Quarterly Metrics' },
        { type: 'text', variant: 'paragraph', text: 'Revenue grew 14% year over year.' },
        { type: 'kpiRow', items: [{ label: 'Revenue', value: '$1.4M', delta: '+14%', tone: 'positive' }] },
        {
          type: 'table',
          columns: [
            { key: 'region', label: 'Region', align: 'left' },
            { key: 'rev', label: 'Revenue', align: 'right', format: 'currency' },
          ],
          rows: [{ region: 'North', rev: 1400000 }],
          totalsRow: { region: 'Total', rev: 1400000 },
        },
      ],
    },
  ],
});

const json = serializeExportDocument(doc, { encodeBinaryMedia: true });
const parsed = parseExportDocument(json);
const pptxArtifact: ExportArtifact = exportPptx(doc);
if (pptxArtifact.format !== 'pptx' || pptxArtifact.pageCount < 2 || pptxArtifact.bytes[0] !== 0x50 || pptxArtifact.bytes[1] !== 0x4b) {
  throw new Error('TS packed exportPptx produced invalid artifact');
}
const pdfArtifact: ExportArtifact = exportPdf(doc);
const printHtml: string = buildExportPrintHtml(doc);
if (
  pdfArtifact.format !== 'pdf' ||
  pdfArtifact.pageCount < 1 ||
  !new TextDecoder().decode(pdfArtifact.bytes.subarray(0, 8)).startsWith('%PDF-1.4') ||
  !printHtml.includes('@page')
) {
  throw new Error('TS packed exportPdf / buildExportPrintHtml produced invalid output');
}
const check = [
  EXPORT_DOCUMENT_VERSION,
  ExportValidationError,
  ROOT_PPTX,
  ROOT_PDF,
  PPTX_CAPABILITIES,
  PDF_CAPABILITIES,
  downloadPptx,
  exportPptx,
  downloadPdf,
  downloadPdfAsync,
  exportPdf,
  exportPdfAsync,
  buildExportPrintHtml,
  validateExportDocument(doc).valid,
  assertValidExportDocument(doc).title,
  validatePptxDoc(doc).valid,
  validatePdfDoc(doc).valid,
  prepareSerializableExportDocument(doc).version,
  cloneExportDocument(doc).title,
  encodeBytesToBase64(new Uint8Array([1, 2, 3])),
  buildExportDocumentFromDeckSnapshot,
  PallattuExport,
  PallattuExportElement,
  registerPallattuExportElement,
  defaultExportMessages,
  renderExportTemplate,
  interpolateTemplateString,
  resolveTemplatePath,
  fillPptxTemplate,
  inspectPptxTemplate,
  parsed.valid,
  pptxArtifact,
  pdfArtifact,
];
void check;
const checkTypes = (
  b: ExportBlock,
  p: PptxExportOptions,
  d: PdfExportOptions,
  s: DeckExportSnapshot,
  o: PallattuExportOptions,
  tpl: ExportDocumentTemplate | null,
  fillOpts: PptxTemplateFillOptions | null,
  tplInfo: PptxTemplateInfo | null
) => [b, p, d, s, o, tpl, fillOpts, tplInfo];
void checkTypes;
`
  );
  run(TSC_BIN, ['-p', join(exportDir, 'tsconfig.json')], exportDir);
  writeFileSync(
    join(exportDir, 'consumer-esm.mjs'),
    `import {
  createExportDocument,
  validateExportDocument,
  serializeExportDocument,
  parseExportDocument,
  PPTX_CAPABILITIES as ROOT_PPTX,
  PDF_CAPABILITIES as ROOT_PDF,
  buildExportDocumentFromDeckSnapshot,
  PallattuExport,
  PallattuExportElement,
  registerPallattuExportElement,
  defaultExportMessages,
  renderExportTemplate,
} from '@pallattu/export';
import { PPTX_CAPABILITIES, exportPptx, fillPptxTemplate, inspectPptxTemplate } from '@pallattu/export/pptx';
import { PDF_CAPABILITIES, buildExportPrintHtml, exportPdf, exportPdfAsync } from '@pallattu/export/pdf';

const doc = createExportDocument({
  title: 'ESM Export Test',
  sections: [{ title: 'Slide One', blocks: [{ type: 'text', text: 'Hello world' }] }],
});
if (!validateExportDocument(doc).valid) {
  throw new Error('ESM validateExportDocument failed');
}
const json = serializeExportDocument(doc);
const parsed = parseExportDocument(json);
if (!parsed.valid || parsed.document?.title !== 'ESM Export Test') {
  throw new Error('ESM parseExportDocument round-trip failed');
}
const pptx = exportPptx(doc);
if (
  pptx.format !== 'pptx' ||
  pptx.pageCount < 2 ||
  pptx.bytes[0] !== 0x50 ||
  pptx.bytes[1] !== 0x4b ||
  pptx.bytes[2] !== 0x03 ||
  pptx.bytes[3] !== 0x04
) {
  throw new Error('ESM exportPptx failed ZIP/artifact checks');
}
if (PPTX_CAPABILITIES.format !== 'pptx' || ROOT_PPTX.standard !== 'ECMA-376') {
  throw new Error('ESM @pallattu/export/pptx capabilities mismatch');
}
if (PDF_CAPABILITIES.format !== 'pdf' || ROOT_PDF.standard !== 'ISO-32000') {
  throw new Error('ESM @pallattu/export/pdf capabilities mismatch');
}
const pdf = exportPdf(doc);
const pdfAsync = await exportPdfAsync(doc);
const pdfHead = new TextDecoder().decode(pdf.bytes.subarray(0, 8));
const pdfTail = new TextDecoder().decode(pdf.bytes.subarray(pdf.bytes.length - 8));
if (pdf.format !== 'pdf' || !pdfHead.startsWith('%PDF-1.4') || !pdfTail.includes('%%EOF') || pdfAsync.pageCount < 1) {
  throw new Error('ESM exportPdf / exportPdfAsync failed PDF checks');
}
const html = buildExportPrintHtml(doc);
if (!html.includes('@page') || !html.includes('print-color-adjust: exact')) {
  throw new Error('ESM buildExportPrintHtml missing @page or print-color-adjust');
}
registerPallattuExportElement();
const adapted = buildExportDocumentFromDeckSnapshot({
  title: 'Adapted ESM',
  widgets: [{ id: 'k1', title: 'Rev', type: 'kpi', kpi: { value: '$100' } }],
});
if (typeof PallattuExport !== 'function' || typeof PallattuExportElement !== 'function' || !defaultExportMessages.exportButton || adapted.sections[0]?.blocks[0]?.type !== 'kpiRow') {
  throw new Error('ESM @pallattu/export UI/adapter verification failed');
}

const renderedTpl = renderExportTemplate(
  { title: 'Hello {{name}}', sections: [{ title: 'Intro', blocks: [{ type: 'text', text: 'Owner: {{name}}' }] }] },
  { name: 'Packed' }
);
const tplBase = exportPptx(renderedTpl);
const tplInfo = await inspectPptxTemplate(tplBase.bytes);
const tplFilled = await fillPptxTemplate(tplBase.bytes, {
  values: { name: 'Updated' },
  appendSlides: [{ title: 'Added Slide', blocks: [{ type: 'text', text: 'Branded continuation' }] }],
});
if (renderedTpl.title !== 'Hello Packed' || tplInfo.slideCount < 2 || tplFilled.pageCount !== tplInfo.slideCount + 1) {
  throw new Error('ESM template filling check failed');
}
`
  );
  writeFileSync(
    join(exportDir, 'consumer-cjs.cjs'),
    `const {
  createExportDocument,
  validateExportDocument,
  serializeExportDocument,
  parseExportDocument,
  buildExportDocumentFromDeckSnapshot,
  PallattuExport,
  registerPallattuExportElement,
  renderExportTemplate,
} = require('@pallattu/export');
const { PPTX_CAPABILITIES, exportPptx, fillPptxTemplate, inspectPptxTemplate } = require('@pallattu/export/pptx');
const { PDF_CAPABILITIES, buildExportPrintHtml, exportPdf } = require('@pallattu/export/pdf');
const exportedSchema = require('@pallattu/export/schema.json');

registerPallattuExportElement();
const doc = createExportDocument({
  title: 'CJS Export Test',
  sections: [{ title: 'Overview', blocks: [{ type: 'heading', level: 1, text: 'Title' }] }],
});
const res = parseExportDocument(serializeExportDocument(doc));
const adapted = buildExportDocumentFromDeckSnapshot({
  title: 'CJS Deck',
  widgets: [{ id: 'k1', title: 'ARR', type: 'kpi', kpi: { value: '$5M' } }],
});
const pptx = exportPptx(doc);
const pdf = exportPdf(doc);
const html = buildExportPrintHtml(doc);
if (
  !validateExportDocument(doc).valid ||
  !res.valid ||
  typeof PallattuExport !== 'function' ||
  adapted.sections[0]?.blocks[0]?.type !== 'kpiRow' ||
  PPTX_CAPABILITIES.format !== 'pptx' ||
  PDF_CAPABILITIES.format !== 'pdf' ||
  pptx.format !== 'pptx' ||
  pptx.pageCount < 2 ||
  pptx.bytes[0] !== 0x50 ||
  pptx.bytes[1] !== 0x4b ||
  pdf.format !== 'pdf' ||
  !Buffer.from(pdf.bytes.subarray(0, 8)).toString('ascii').startsWith('%PDF-1.4') ||
  !html.includes('@page') ||
  typeof renderExportTemplate !== 'function' ||
  typeof fillPptxTemplate !== 'function' ||
  typeof inspectPptxTemplate !== 'function' ||
  exportedSchema.properties?.version?.const !== 1
) {
  throw new Error('CJS @pallattu/export verification failed');
}
`
  );
  run(process.execPath, ['consumer-esm.mjs'], exportDir);
  run(process.execPath, ['consumer-cjs.cjs'], exportDir);

  console.log('[5/13] Verifying schedule-only packed consumer...');
  const scheduleDir = join(consumersDir, 'schedule-only');
  mkdirSync(scheduleDir, { recursive: true });
  writeFileSync(
    join(scheduleDir, 'package.json'),
    JSON.stringify({ name: 'consumer-schedule-only', private: true, type: 'module' }, null, 2)
  );
  run('npm', ['install', '--no-audit', '--no-fund', packed['@pallattu/schedule']], scheduleDir);
  for (const forbidden of ['data', 'layout', 'transport', 'ingest', 'export', 'charts', 'table', 'deck']) {
    assert(
      !existsSync(join(scheduleDir, 'node_modules', '@pallattu', forbidden)),
      `schedule-only consumer must not install @pallattu/${forbidden}`
    );
  }
  writeConsumerTsConfig(scheduleDir);
  writeFileSync(
    join(scheduleDir, 'consumer.ts'),
    `import {
  PallattuSchedule,
  PallattuScheduleElement,
  SCHEDULE_SCHEMA_VERSION,
  ScheduleHistoryStack,
  ZOOM_PRESETS,
  cascadeTaskMove,
  cloneScheduleConfig,
  computeCriticalPath,
  computeDependencyConnectors,
  computeNonWorkingRanges,
  computeScheduleLayout,
  defaultScheduleMessages,
  detectResourceConflicts,
  ensureScheduleStyles,
  generateTimeTicks,
  parseScheduleConfig,
  registerPallattuScheduleElement,
  serializeScheduleConfig,
  validateScheduleData,
  type PallattuScheduleElementAttributes,
  type PallattuScheduleOptions,
  type ScheduleConfig,
  type ScheduleLayoutResult,
} from '@pallattu/schedule';

const config: ScheduleConfig = {
  schemaVersion: SCHEDULE_SCHEMA_VERSION,
  zoom: 'day',
  resources: [{ id: 'r1', label: 'Platform' }],
  tasks: [
    { id: 't1', resourceId: 'r1', title: 'Spec', start: '2026-03-02T00:00:00Z', end: '2026-03-04T00:00:00Z' },
    { id: 't2', resourceId: 'r1', title: 'Build', start: '2026-03-04T00:00:00Z', end: '2026-03-07T00:00:00Z' },
  ],
  dependencies: [{ id: 'd1', fromTaskId: 't1', toTaskId: 't2', type: 'FS' }],
};

const validation = validateScheduleData(config);
const cpm = computeCriticalPath(config.tasks, config.dependencies ?? []);
const layout: ScheduleLayoutResult = computeScheduleLayout({
  resources: config.resources,
  tasks: config.tasks,
  zoom: config.zoom,
  criticalTaskIds: new Set(cpm.criticalTaskIds),
});
const ticks = generateTimeTicks(layout.range, 'day', layout.pxPerMs);
const nonWorking = computeNonWorkingRanges(layout.range, { workDays: [1, 2, 3, 4, 5] }, layout.pxPerMs);
const connectors = computeDependencyConnectors(config.dependencies ?? [], layout.barByTaskId);
const conflicts = detectResourceConflicts(config.tasks);
const cascaded = cascadeTaskMove(config.tasks, config.dependencies ?? [], 't1', Date.UTC(2026, 2, 3), Date.UTC(2026, 2, 5));
const restored = parseScheduleConfig(serializeScheduleConfig(cloneScheduleConfig(config)));
const history = new ScheduleHistoryStack(config.tasks);
const checkOpts = (o: PallattuScheduleOptions | null, a: PallattuScheduleElementAttributes | null) => [o, a];
void [
  PallattuSchedule,
  PallattuScheduleElement,
  ZOOM_PRESETS,
  defaultScheduleMessages,
  ensureScheduleStyles,
  registerPallattuScheduleElement,
  validation,
  ticks,
  nonWorking,
  connectors,
  conflicts,
  cascaded,
  restored,
  history,
  checkOpts,
];
`
  );
  run(TSC_BIN, ['-p', join(scheduleDir, 'tsconfig.json')], scheduleDir);
  writeFileSync(
    join(scheduleDir, 'consumer-esm.mjs'),
    `import {
  PallattuSchedule,
  PallattuScheduleElement,
  ScheduleHistoryStack,
  cascadeTaskMove,
  computeCriticalPath,
  computeDependencyConnectors,
  computeScheduleLayout,
  defaultScheduleMessages,
  ensureScheduleStyles,
  generateTimeTicks,
  parseScheduleConfig,
  registerPallattuScheduleElement,
  serializeScheduleConfig,
} from '@pallattu/schedule';
ensureScheduleStyles();
registerPallattuScheduleElement();
if (typeof PallattuSchedule !== 'function' || typeof PallattuScheduleElement !== 'function' || typeof ScheduleHistoryStack !== 'function' || defaultScheduleMessages.day !== 'Day') {
  throw new Error('ESM @pallattu/schedule UI exports missing or unsafe in Node SSR');
}
const config = {
  schemaVersion: 1,
  zoom: 'day',
  resources: [{ id: 'r1', label: 'Platform' }],
  tasks: [
    { id: 't1', resourceId: 'r1', title: 'Spec', start: '2026-03-02T00:00:00Z', end: '2026-03-04T00:00:00Z' },
    { id: 't2', resourceId: 'r1', title: 'Build', start: '2026-03-04T00:00:00Z', end: '2026-03-07T00:00:00Z' },
  ],
  dependencies: [{ id: 'd1', fromTaskId: 't1', toTaskId: 't2', type: 'FS' }],
};
const cpm = computeCriticalPath(config.tasks, config.dependencies);
if (cpm.criticalTaskIds.length !== 2) throw new Error('ESM critical path failed');
const layout = computeScheduleLayout({ resources: config.resources, tasks: config.tasks, zoom: 'day' });
const ticks = generateTimeTicks(layout.range, 'day', layout.pxPerMs);
const connectors = computeDependencyConnectors(config.dependencies, layout.barByTaskId);
if (ticks.minor.length === 0 || connectors.length !== 1) throw new Error('ESM schedule geometry failed');
const moved = cascadeTaskMove(config.tasks, config.dependencies, 't1', Date.UTC(2026, 2, 3), Date.UTC(2026, 2, 5));
if (moved.movedTaskIds.length !== 2) throw new Error('ESM cascadeTaskMove failed');
const restored = parseScheduleConfig(serializeScheduleConfig(config));
if (restored.tasks.length !== 2) throw new Error('ESM serializeScheduleConfig failed');
`
  );
  writeFileSync(
    join(scheduleDir, 'consumer-cjs.cjs'),
    `const { PallattuSchedule, PallattuScheduleElement, registerPallattuScheduleElement, computeCriticalPath, computeScheduleLayout, serializeScheduleConfig } = require('@pallattu/schedule');
registerPallattuScheduleElement();
const tasks = [{ id: 't1', resourceId: 'r1', title: 'A', start: 0, end: 86400000 }];
const layout = computeScheduleLayout({ resources: [{ id: 'r1', label: 'R1' }], tasks });
const cpm = computeCriticalPath(tasks, []);
const json = serializeScheduleConfig({ schemaVersion: 1, resources: [{ id: 'r1', label: 'R1' }], tasks });
if (typeof PallattuSchedule !== 'function' || typeof PallattuScheduleElement !== 'function' || layout.bars.length !== 1 || cpm.criticalTaskIds[0] !== 't1' || !json.includes('t1')) {
  throw new Error('CJS/UMD @pallattu/schedule verification failed');
}
`
  );
  run(process.execPath, ['consumer-esm.mjs'], scheduleDir);
  run(process.execPath, ['consumer-cjs.cjs'], scheduleDir);

  console.log('[6/13] Verifying flow-only packed consumer...');
  const flowDir = join(consumersDir, 'flow-only');
  mkdirSync(flowDir, { recursive: true });
  writeFileSync(
    join(flowDir, 'package.json'),
    JSON.stringify({ name: 'consumer-flow-only', private: true, type: 'module' }, null, 2)
  );
  run('npm', ['install', '--no-audit', '--no-fund', packed['@pallattu/flow']], flowDir);
  for (const forbidden of ['data', 'layout', 'transport', 'ingest', 'export', 'schedule', 'charts', 'table', 'deck']) {
    assert(
      !existsSync(join(flowDir, 'node_modules', '@pallattu', forbidden)),
      `flow-only consumer must not install @pallattu/${forbidden}`
    );
  }
  writeConsumerTsConfig(flowDir);
  writeFileSync(
    join(flowDir, 'consumer.ts'),
    `import {
  FLOW_SCHEMA_VERSION,
  FlowHistoryStack,
  PallattuFlow,
  PallattuFlowElement,
  autoLayoutFlowGraph,
  buildFlowSvgMarkup,
  buildGitGraphSvgMarkup,
  buildJourneySvgMarkup,
  buildSequenceSvgMarkup,
  buildTimelineSvgMarkup,
  canConnectPorts,
  cloneFlowConfig,
  computeAlignmentGuides,
  computeGraphBounds,
  detectFlowCycles,
  layoutGitGraph,
  layoutJourneyDiagram,
  layoutSequenceDiagram,
  layoutTimelineDiagram,
  parseFlowConfig,
  registerPallattuFlowElement,
  routeAllFlowEdges,
  serializeFlowConfig,
  validateFlowGraph,
  type FlowAutoLayoutResult,
  type FlowGitGraph,
  type FlowGraphConfig,
  type FlowJourneyDiagram,
  type FlowLayoutMode,
  type FlowSequenceDiagram,
  type FlowTimelineDiagram,
} from '@pallattu/flow';
import {
  FlowDslError,
  parseFlowDsl,
  serializeFlowDsl,
  type FlowDiagramKind,
} from '@pallattu/flow/dsl';
import {
  markdownItPallattuFlow,
  parseFlowBlock,
  remarkPallattuFlow,
  renderFlowBlockToHtml,
  renderFlowBlockToSvg,
  renderFlowBlocks,
  type RemarkMdastNode,
} from '@pallattu/flow/markdown';

const dslKind: FlowDiagramKind = 'sequence';
const seqLayoutMode: FlowLayoutMode = 'swimlane';
const dslParsed = parseFlowDsl('er LR\\nentity orders {\\n  PK id uuid\\n}');
const seqDslParsed = parseFlowDsl('sequence\\nparticipant a\\nparticipant b\\na ->> b: Ping');
const gitDslParsed = parseFlowDsl('gitgraph LR\\ncommit id: "init"\\nbranch feat\\ncommit id: "f1"');
const dslText = serializeFlowDsl(seqDslParsed.config, { kind: dslKind });
const seqData: FlowSequenceDiagram = seqDslParsed.config.sequence!;
const seqLayout = layoutSequenceDiagram(seqData);
const seqSvg = buildSequenceSvgMarkup(seqData, { theme: 'light' });
const gitData: FlowGitGraph = gitDslParsed.config.gitGraph!;
const gitGeo = layoutGitGraph(gitData);
const gitSvg = buildGitGraphSvgMarkup(gitData, { theme: 'light' });
const tlDslParsed = parseFlowDsl('timeline\\nsection Phase 1\\n  Q1 : Launch');
const tlData: FlowTimelineDiagram = tlDslParsed.config.timeline!;
const tlGeo = layoutTimelineDiagram(tlData);
const tlSvg = buildTimelineSvgMarkup(tlData, { theme: 'light' });
const jrDslParsed = parseFlowDsl('journey\\nsection Eval\\n  Check quota: 4: Buyer');
const jrData: FlowJourneyDiagram = jrDslParsed.config.journey!;
const jrGeo = layoutJourneyDiagram(jrData);
const jrSvg = buildJourneySvgMarkup(jrData, { theme: 'light' });
const mdParsed = parseFlowBlock('flow LR\\na([Start]) --> b[Done]');
const mdSvg = renderFlowBlockToSvg('flow LR\\na([Start]) --> b[Done]', { theme: 'light' });
const mdHtml = renderFlowBlockToHtml('{"schemaVersion":1,"nodes":[{"id":"a","label":"A","x":0,"y":0}],"edges":[]}', { mode: 'web-component' });
const mdSsr = renderFlowBlocks(null);
const mdTree: RemarkMdastNode = { type: 'root', children: [{ type: 'code', lang: 'pallattu-flow', value: 'flow LR\\na --> b' }] };
remarkPallattuFlow()(mdTree);
const mdIt = { renderer: { rules: {} as Record<string, (t: readonly { info?: string; content: string }[], i: number, o: Record<string, unknown>, e: unknown, s: { renderToken: () => string }) => string> } };
markdownItPallattuFlow(mdIt);
void [FlowDslError, dslParsed, dslText, seqLayoutMode, seqLayout, seqSvg, gitGeo, gitSvg, tlGeo, tlSvg, jrGeo, jrSvg, mdParsed, mdSvg, mdHtml, mdSsr, mdTree, mdIt];

const config: FlowGraphConfig = {
  schemaVersion: FLOW_SCHEMA_VERSION,
  direction: 'LR',
  nodes: [
    { id: 'n1', label: 'Source', x: 0, y: 0, ports: [{ id: 'out', direction: 'out', dataType: 'rows' }] },
    { id: 'n2', label: 'Target', x: 0, y: 0, ports: [{ id: 'in', direction: 'in', dataType: 'rows' }] },
  ],
  edges: [{ id: 'e1', sourceNodeId: 'n1', sourcePortId: 'out', targetNodeId: 'n2', targetPortId: 'in', routing: 'bezier' }],
};

const validation = validateFlowGraph(config);
const compat = canConnectPorts(config.nodes, [], 'n1', 'out', 'n2', 'in');
const layout: FlowAutoLayoutResult = autoLayoutFlowGraph(config.nodes, config.edges, { direction: 'LR' });
const routed = routeAllFlowEdges(layout.nodes, config.edges, { direction: 'LR' });
const bounds = computeGraphBounds(layout.nodes);
const cycles = detectFlowCycles(layout.nodes, config.edges);
const restored = parseFlowConfig(serializeFlowConfig(cloneFlowConfig({ ...config, nodes: layout.nodes })));
const history = new FlowHistoryStack(10);
const guides = computeAlignmentGuides(new Set(['n2']), layout.nodes, 6);
const svgMarkup = buildFlowSvgMarkup({ nodes: layout.nodes, edges: config.edges });
const _FlowCtor: typeof PallattuFlow = PallattuFlow;
const _FlowElCtor: typeof PallattuFlowElement = PallattuFlowElement;
registerPallattuFlowElement();
void [validation, compat, routed, bounds, cycles, restored, history, guides, svgMarkup, _FlowCtor, _FlowElCtor];
`
  );
  run(TSC_BIN, ['-p', join(flowDir, 'tsconfig.json')], flowDir);
  writeFileSync(
    join(flowDir, 'consumer-esm.mjs'),
    `import {
  autoLayoutFlowGraph,
  buildFlowSvgMarkup,
  buildGitGraphSvgMarkup,
  buildJourneySvgMarkup,
  buildPacketSvgMarkup,
  buildQuadrantSvgMarkup,
  buildSequenceSvgMarkup,
  buildTimelineSvgMarkup,
  canConnectPorts,
  layoutGitGraph,
  layoutJourneyDiagram,
  layoutPacketDiagram,
  layoutQuadrantDiagram,
  layoutSequenceDiagram,
  layoutTimelineDiagram,
  parseFlowConfig,
  routeAllFlowEdges,
  serializeFlowConfig,
  validateFlowGraph,
} from '@pallattu/flow';
import { parseFlowDsl, serializeFlowDsl } from '@pallattu/flow/dsl';
import {
  markdownItPallattuFlow,
  remarkPallattuFlow,
  renderFlowBlockToSvg,
} from '@pallattu/flow/markdown';
const config = {
  schemaVersion: 1,
  direction: 'LR',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, ports: [{ id: 'o', direction: 'out', dataType: 'json' }] },
    { id: 'b', label: 'B', x: 0, y: 0, ports: [{ id: 'i', direction: 'in', dataType: 'json' }] },
  ],
  edges: [{ id: 'e1', sourceNodeId: 'a', sourcePortId: 'o', targetNodeId: 'b', targetPortId: 'i', routing: 'orthogonal' }],
};
if (!validateFlowGraph(config).valid || !canConnectPorts(config.nodes, [], 'a', 'o', 'b', 'i').compatible) {
  throw new Error('ESM @pallattu/flow validation failed');
}
const laidOut = autoLayoutFlowGraph(config.nodes, config.edges);
const routed = routeAllFlowEdges(laidOut.nodes, config.edges);
const restored = parseFlowConfig(serializeFlowConfig({ ...config, nodes: laidOut.nodes }));
if (laidOut.layers.length !== 2 || routed.length !== 1 || restored.nodes.length !== 2) {
  throw new Error('ESM @pallattu/flow layout/routing failed');
}
const dslParsed = parseFlowDsl('flow LR\\na([Start]) --> b{Check}');
const dslOut = serializeFlowDsl(dslParsed.config);
const classParsed = parseFlowDsl('class LR\\nclass Svc <<service>> {\\n  + run(): void\\n}\\nclass Base {\\n}\\nSvc --|> Base');
const mindParsed = parseFlowDsl('mindmap LR\\nRoot\\n  Branch A\\n  Branch B');
const seqParsed = parseFlowDsl('sequence\\nactor user\\nservice api\\nuser ->>+ api: Call\\napi -->>- user: Reply');
const swimParsed = parseFlowDsl('swimlane LR\\nlane ops \"Ops\" {\\n  a([Step 1])\\n}\\na --> b([Step 2])');
const orgParsed = parseFlowDsl('orgchart\\nCEO | Board\\n  VP Eng | Platform');
const gitParsed = parseFlowDsl('gitgraph LR\\ncommit id: "init" tag: "v0.1"\\nbranch dev\\ncommit id: "d1"\\ncheckout main\\nmerge dev');
const tlParsed = parseFlowDsl('timeline\\nsection Roadmap\\n  Q1 : Alpha\\n  Q2 : GA');
const jrParsed = parseFlowDsl('journey\\nsection Eval\\n  Explore: 5: User');
const c4Parsed = parseFlowDsl('c4 TB\\nperson(u, "User")\\nsystem_boundary(core, "Core") {\\n  container_db(db, "Orders DB", "SQL")\\n}\\nrel(u, db, "Reads", "SQL")');
const c4Svg = buildFlowSvgMarkup(c4Parsed.config);
const c4DslOut = serializeFlowDsl(c4Parsed.config);
const deployParsed = parseFlowDsl('deploy LR\\nvpc(prod, "Prod VPC") {\\n  pod(api, "API Pod", "2 vCPU")\\n  db(rds, "RDS", "Postgres")\\n}\\nlink(api, rds, "SQL")');
const deploySvg = buildFlowSvgMarkup(deployParsed.config);
const deployDslOut = serializeFlowDsl(deployParsed.config);
const pktParsed = parseFlowDsl('packet\\ntitle TCP\\n0-15: "Source Port"\\n+16: "Dest Port"');
const pktGeo = layoutPacketDiagram(pktParsed.config.packet);
const pktSvg = buildPacketSvgMarkup(pktParsed.config.packet);
const pktDslOut = serializeFlowDsl(pktParsed.config);
const bpmnParsed = parseFlowDsl('bpmn LR\\nlane(intake, "Intake") {\\n  start_event(s, "Start")\\n  user_task(t, "Approve")\\n  end_event(e, "Done")\\n}\\nflow(s, t)\\nflow(t, e)');
const bpmnSvg = buildFlowSvgMarkup(bpmnParsed.config);
const bpmnDslOut = serializeFlowDsl(bpmnParsed.config);
const reqParsed = parseFlowDsl('req TB\\nrequirement r1 "Latency" {\\n  id: REQ-1\\n  risk: High\\n}\\nblock svc "API" {\\n  lang: TypeScript\\n}\\nsvc - satisfies -> r1');
const reqSvg = buildFlowSvgMarkup(reqParsed.config);
const reqDslOut = serializeFlowDsl(reqParsed.config);
const qdParsed = parseFlowDsl('quadrant\\ntitle Priority\\nx-axis Low --> High\\ny-axis Low --> High\\nquadrant-1 Do\\nquadrant-2 Plan\\nquadrant-3 Defer\\nquadrant-4 Drop\\nTask A: [0.3, 0.8]');
const qdGeo = layoutQuadrantDiagram(qdParsed.config.quadrant);
const qdSvg = buildQuadrantSvgMarkup(qdParsed.config.quadrant);
const qdDslOut = serializeFlowDsl(qdParsed.config);
const ucParsed = parseFlowDsl('usecase LR\\nactor(user, "User")\\nsystem(app, "App") {\\n  usecase(uc1, "Login")\\n}\\nuses(user, uc1)');
const ucSvg = buildFlowSvgMarkup(ucParsed.config);
const ucDslOut = serializeFlowDsl(ucParsed.config);
const seqGeo = layoutSequenceDiagram(seqParsed.config.sequence);
const seqSvg = buildSequenceSvgMarkup(seqParsed.config.sequence);
const gitGeo = layoutGitGraph(gitParsed.config.gitGraph);
const gitSvg = buildGitGraphSvgMarkup(gitParsed.config.gitGraph);
const tlGeo = layoutTimelineDiagram(tlParsed.config.timeline);
const tlSvg = buildTimelineSvgMarkup(tlParsed.config.timeline);
const jrGeo = layoutJourneyDiagram(jrParsed.config.journey);
const jrSvg = buildJourneySvgMarkup(jrParsed.config.journey);
if (
  dslParsed.config.nodes.length !== 2 ||
  !dslOut.includes('-->') ||
  classParsed.kind !== 'class' ||
  mindParsed.config.edges.length !== 2 ||
  seqParsed.kind !== 'sequence' ||
  seqGeo.messages.length !== 2 ||
  !seqSvg.includes('Call') ||
  swimParsed.config.layoutMode !== 'swimlane' ||
  orgParsed.config.direction !== 'TB' ||
  gitParsed.kind !== 'gitgraph' ||
  gitGeo.commits.length !== 3 ||
  !gitSvg.includes('v0.1') ||
  tlParsed.kind !== 'timeline' ||
  tlGeo.sections[0].periods.length !== 2 ||
  !tlSvg.includes('Alpha') ||
  jrParsed.kind !== 'journey' ||
  jrGeo.sections[0].tasks.length !== 1 ||
  !jrSvg.includes('Explore') ||
  c4Parsed.kind !== 'c4' ||
  c4Parsed.config.groups.length !== 1 ||
  !c4Svg.includes('Orders DB') ||
  !c4DslOut.includes('container_db(') ||
  deployParsed.kind !== 'deploy' ||
  !deploySvg.includes('data-icon="pod"') ||
  !deployDslOut.includes('pod(') ||
  pktParsed.kind !== 'packet' ||
  pktGeo.blocks.length !== 2 ||
  !pktSvg.includes('Source Port') ||
  !pktDslOut.includes('0-15:') ||
  bpmnParsed.kind !== 'bpmn' ||
  !bpmnSvg.includes('data-bpmn="end_event"') ||
  !bpmnDslOut.startsWith('bpmn LR') ||
  reqParsed.kind !== 'req' ||
  !reqSvg.includes('&lt;&lt;satisfies&gt;&gt;') ||
  !reqDslOut.startsWith('req TB') ||
  qdParsed.kind !== 'quadrant' ||
  qdGeo.points.length !== 1 ||
  !qdSvg.includes('Task A') ||
  !qdDslOut.includes('quadrant-1 Do') ||
  ucParsed.kind !== 'usecase' ||
  !ucSvg.includes('data-icon="actor"') ||
  !ucDslOut.startsWith('usecase LR')
) {
  throw new Error('ESM @pallattu/flow/dsl round-trip failed');
}
const mdEsmDslSvg = renderFlowBlockToSvg('flow LR\\na([In]) --> b[Out]', { theme: 'dark' });
const mdEsmJsonSvg = renderFlowBlockToSvg(JSON.stringify({
  schemaVersion: 1,
  direction: 'LR',
  nodes: [{ id: 'n1', label: 'JsonA', x: 0, y: 0 }, { id: 'n2', label: 'JsonB', x: 0, y: 0 }],
  edges: [{ id: 'e1', sourceNodeId: 'n1', targetNodeId: 'n2' }],
}));
const mdEsmTree = { type: 'root', children: [{ type: 'code', lang: 'pflow', value: 'flow LR\\nx --> y' }] };
remarkPallattuFlow()(mdEsmTree);
const mdEsmIt = { renderer: { rules: {} } };
markdownItPallattuFlow(mdEsmIt);
const mdEsmItOut = mdEsmIt.renderer.rules.fence([{ info: 'pallattu-flow', content: 'flow LR\\np --> q' }], 0, {}, {}, { renderToken: () => '' });
if (
  !mdEsmDslSvg.includes('Out') ||
  !mdEsmJsonSvg.includes('JsonB') ||
  mdEsmTree.children[0].type !== 'html' ||
  !mdEsmItOut.includes('<svg')
) {
  throw new Error('ESM @pallattu/flow/markdown verification failed');
}
`
  );
  writeFileSync(
    join(flowDir, 'consumer-cjs.cjs'),
    `const { autoLayoutFlowGraph, routeAllFlowEdges, serializeFlowConfig } = require('@pallattu/flow');
const { parseFlowDsl, serializeFlowDsl } = require('@pallattu/flow/dsl');
const { markdownItPallattuFlow, renderFlowBlockToSvg } = require('@pallattu/flow/markdown');
const nodes = [{ id: 'a', label: 'A', x: 0, y: 0 }, { id: 'b', label: 'B', x: 0, y: 0 }];
const edges = [{ id: 'e1', sourceNodeId: 'a', targetNodeId: 'b' }];
const laidOut = autoLayoutFlowGraph(nodes, edges);
const routed = routeAllFlowEdges(laidOut.nodes, edges);
const json = serializeFlowConfig({ schemaVersion: 1, nodes: laidOut.nodes, edges });
const dslRes = parseFlowDsl('er LR\\nentity users {\\n  PK id uuid\\n}');
const dslStr = serializeFlowDsl(dslRes.config);
const mdCjsSvg = renderFlowBlockToSvg('flow LR\\nsrc --> dst');
const mdCjsIt = { renderer: { rules: {} } };
markdownItPallattuFlow(mdCjsIt);
const mdCjsItOut = mdCjsIt.renderer.rules.fence([{ info: 'pflow', content: 'flow LR\\nu --> v' }], 0, {}, {}, { renderToken: () => '' });
if (laidOut.nodes.length !== 2 || routed.length !== 1 || !json.includes('e1') || !dslStr.includes('entity users') || !mdCjsSvg.includes('dst') || !mdCjsItOut.includes('<svg')) {
  throw new Error('CJS/UMD @pallattu/flow verification failed');
}
`
  );
  const flowRootBundle = readFileSync(join(flowDir, 'node_modules/@pallattu/flow/dist/index.es.js'), 'utf8');
  assert(!flowRootBundle.includes('parseFlowDsl'), '@pallattu/flow root ESM bundle must exclude @pallattu/flow/dsl parser');
  assert(!flowRootBundle.includes('renderFlowBlockToSvg'), '@pallattu/flow root ESM bundle must exclude @pallattu/flow/markdown');
  run(process.execPath, ['consumer-esm.mjs'], flowDir);
  run(process.execPath, ['consumer-cjs.cjs'], flowDir);

  console.log('[6b/13] Verifying query-only packed consumer...');
  const queryDir = join(consumersDir, 'query-only');
  mkdirSync(queryDir, { recursive: true });
  writeFileSync(
    join(queryDir, 'package.json'),
    JSON.stringify({ name: 'consumer-query-only', private: true, type: 'module' }, null, 2)
  );
  run('npm', ['install', '--no-audit', '--no-fund', packed['@pallattu/query']], queryDir);
  for (const forbidden of ['data', 'layout', 'transport', 'ingest', 'export', 'schedule', 'flow', 'charts', 'table', 'deck']) {
    assert(
      !existsSync(join(queryDir, 'node_modules', '@pallattu', forbidden)),
      `query-only consumer must not install @pallattu/${forbidden}`
    );
  }
  writeConsumerTsConfig(queryDir);
  writeFileSync(
    join(queryDir, 'consumer.ts'),
    `import {
  PallattuQuery,
  PallattuQueryElement,
  QUERY_SCHEMA_VERSION,
  QueryHistoryStack,
  compileToRestFilter,
  compileToSql,
  compileToUrlParams,
  createRowFilterPredicate,
  defaultQueryMessages,
  evaluateQueryAst,
  formatQuerySummary,
  parseQueryAst,
  parseUrlParamsToQuery,
  registerPallattuQueryElement,
  serializeQueryAst,
  toDataFilterRules,
  toTableColumnFilters,
  validateQueryAst,
  type PallattuQueryOptions,
  type QueryAst,
  type QueryFieldSchema,
} from '@pallattu/query';

const schema: QueryFieldSchema[] = [
  { name: 'status', label: 'Status', type: 'enum', column: 'orders.status' },
  { name: 'amount', label: 'Amount', type: 'number', column: 'orders.amount' },
];
const ast: QueryAst = {
  schemaVersion: QUERY_SCHEMA_VERSION,
  root: {
    id: 'root',
    kind: 'group',
    combinator: 'and',
    children: [
      { id: 'r1', kind: 'rule', field: 'status', operator: 'eq', value: 'open' },
      { id: 'r2', kind: 'rule', field: 'amount', operator: 'gte', value: 100 },
    ],
  },
};
const validation = validateQueryAst(ast, schema);
const matched = evaluateQueryAst(ast, [{ status: 'open', amount: 250 }], schema);
const sql = compileToSql(ast, schema, { dialect: 'postgres' });
const qs = compileToUrlParams(ast);
const parsedQs = parseUrlParamsToQuery(qs);
const rest = compileToRestFilter(ast);
const summary = formatQuerySummary(ast, schema);
const restored = parseQueryAst(serializeQueryAst(ast, schema), schema);
const dataRules = toDataFilterRules(ast);
const tableFilters = toTableColumnFilters(ast, schema);
const pred = createRowFilterPredicate(ast, schema);
const _QueryCtor: typeof PallattuQuery = PallattuQuery;
const _QueryElCtor: typeof PallattuQueryElement = PallattuQueryElement;
registerPallattuQueryElement();
const _hist = new QueryHistoryStack(10);
const _optsCheck: PallattuQueryOptions = { schema, ast };
void [validation, matched, sql, parsedQs, rest, summary, restored, dataRules, tableFilters, pred, _QueryCtor, _QueryElCtor, _hist, _optsCheck, defaultQueryMessages];
`
  );
  run(TSC_BIN, ['-p', join(queryDir, 'tsconfig.json')], queryDir);
  writeFileSync(
    join(queryDir, 'consumer-esm.mjs'),
    `import { compileToSql, evaluateQueryAst, serializeQueryAst, parseQueryAst } from '@pallattu/query';
const schema = [{ name: 'amount', label: 'Amount', type: 'number' }];
const ast = { schemaVersion: 1, root: { id: 'r', kind: 'group', combinator: 'and', children: [{ id: '1', kind: 'rule', field: 'amount', operator: 'gte', value: 100 }] } };
const rows = evaluateQueryAst(ast, [{ amount: 50 }, { amount: 200 }], schema);
const sql = compileToSql(ast, schema);
const restored = parseQueryAst(serializeQueryAst(ast, schema), schema);
if (rows.length !== 1 || sql.params[0] !== 100 || restored.root.children.length !== 1) {
  throw new Error('ESM @pallattu/query check failed');
}
`
  );
  writeFileSync(
    join(queryDir, 'consumer-cjs.cjs'),
    `const { evaluateQueryAst, compileToSql } = require('@pallattu/query');
const schema = [{ name: 'status', label: 'Status', type: 'string' }];
const ast = { schemaVersion: 1, root: { id: 'r', kind: 'group', combinator: 'and', children: [{ id: '1', kind: 'rule', field: 'status', operator: 'eq', value: 'open' }] } };
const rows = evaluateQueryAst(ast, [{ status: 'open' }], schema);
const sql = compileToSql(ast, schema);
if (rows.length !== 1 || sql.params[0] !== 'open') {
  throw new Error('CJS/UMD @pallattu/query verification failed');
}
`
  );
  run(process.execPath, ['consumer-esm.mjs'], queryDir);
  run(process.execPath, ['consumer-cjs.cjs'], queryDir);

  console.log('[6c/13] Verifying diff-only packed consumer...');
  const diffDir = join(consumersDir, 'diff-only');
  mkdirSync(diffDir, { recursive: true });
  writeFileSync(
    join(diffDir, 'package.json'),
    JSON.stringify({ name: 'consumer-diff-only', private: true, type: 'module' }, null, 2)
  );
  run('npm', ['install', '--no-audit', '--no-fund', packed['@pallattu/diff']], diffDir);
  for (const forbidden of ['data', 'layout', 'transport', 'ingest', 'export', 'schedule', 'flow', 'query', 'charts', 'table', 'deck']) {
    assert(
      !existsSync(join(diffDir, 'node_modules', '@pallattu', forbidden)),
      `diff-only consumer must not install @pallattu/${forbidden}`
    );
  }
  writeConsumerTsConfig(diffDir);
  writeFileSync(
    join(diffDir, 'consumer.ts'),
    `import {
  DIFF_SCHEMA_VERSION,
  DiffHistoryStack,
  PallattuDiff,
  PallattuDiffElement,
  applyJsonDiffDecisions,
  applyTableDiffDecisions,
  applyTextDiffDecisions,
  defaultDiffMessages,
  diffJson,
  diffTable,
  diffText,
  getDiffChangeIds,
  getVisibleDiffChangeIds,
  parseDiffResult,
  registerPallattuDiffElement,
  serializeDiffResult,
  type JsonDiffResult,
  type PallattuDiffOptions,
  type TableDiffResult,
  type TextDiffResult,
} from '@pallattu/diff';

const td: TextDiffResult = diffText('a\\nb', 'a\\nc');
const tm = applyTextDiffDecisions(td, { [td.hunks[0]!.id]: 'accepted' });
const jd: JsonDiffResult = diffJson({ a: 1 }, { a: 2 });
const jm = applyJsonDiffDecisions({ a: 1 }, jd, { [jd.entries[0]!.id]: 'accepted' });
const tabd: TableDiffResult = diffTable([{ id: 1, v: 'x' }], [{ id: 1, v: 'y' }], { keyField: 'id' });
const tabm = applyTableDiffDecisions([{ id: 1, v: 'x' }], tabd, { [tabd.rows[0]!.id]: 'accepted' });
const restored = parseDiffResult(serializeDiffResult(jd));
const _DiffCtor: typeof PallattuDiff = PallattuDiff;
const _DiffElCtor: typeof PallattuDiffElement = PallattuDiffElement;
registerPallattuDiffElement();
const _hist = new DiffHistoryStack(10);
const _opts: PallattuDiffOptions = { diff: jd };
const _vis = getVisibleDiffChangeIds(tabd, 'all');
void [DIFF_SCHEMA_VERSION, tm, jm, tabm, restored, _DiffCtor, _DiffElCtor, _hist, _opts, _vis, defaultDiffMessages, getDiffChangeIds(jd)];
`
  );
  run(TSC_BIN, ['-p', join(diffDir, 'tsconfig.json')], diffDir);
  writeFileSync(
    join(diffDir, 'consumer-esm.mjs'),
    `import { diffText, applyTextDiffDecisions, diffJson, diffTable, serializeDiffResult, parseDiffResult } from '@pallattu/diff';
const td = diffText('a\\nb', 'a\\nc');
if (applyTextDiffDecisions(td, { [td.hunks[0].id]: 'accepted' }) !== 'a\\nc') throw new Error('ESM text diff failed');
const jd = diffJson({ a: 1 }, { a: 2 });
const restored = parseDiffResult(serializeDiffResult(jd));
if (restored.summary.modified !== 1) throw new Error('ESM json diff serialize failed');
const tb = diffTable([{ id: 1, x: 1 }], [{ id: 1, x: 2 }], { keyField: 'id' });
if (tb.summary.modified !== 1) throw new Error('ESM table diff failed');
`
  );
  writeFileSync(
    join(diffDir, 'consumer-cjs.cjs'),
    `const { diffText, diffJson, diffTable } = require('@pallattu/diff');
if (diffText('a', 'b').summary.added !== 1 || diffJson({ x: 1 }, { x: 2 }).summary.modified !== 1 || diffTable([{ id: 1 }], [], { keyField: 'id' }).summary.removed !== 1) {
  throw new Error('CJS/UMD @pallattu/diff verification failed');
}
`
  );
  run(process.execPath, ['consumer-esm.mjs'], diffDir);
  run(process.execPath, ['consumer-cjs.cjs'], diffDir);

  console.log('[6d/13] Verifying forms-only packed consumer...');
  const formsDir = join(consumersDir, 'forms-only');
  mkdirSync(formsDir, { recursive: true });
  writeFileSync(
    join(formsDir, 'package.json'),
    JSON.stringify({ name: 'consumer-forms-only', private: true, type: 'module' }, null, 2)
  );
  run('npm', ['install', '--no-audit', '--no-fund', packed['@pallattu/forms']], formsDir);
  for (const forbidden of ['data', 'layout', 'transport', 'ingest', 'export', 'schedule', 'flow', 'query', 'diff', 'charts', 'table', 'deck']) {
    assert(
      !existsSync(join(formsDir, 'node_modules', '@pallattu', forbidden)),
      `forms-only consumer must not install @pallattu/${forbidden}`
    );
  }
  writeConsumerTsConfig(formsDir);
  writeFileSync(
    join(formsDir, 'consumer.ts'),
    `import {
  FORMS_SCHEMA_VERSION,
  PallattuForm,
  PallattuFormElement,
  addArrayItem,
  createInitialValues,
  defaultFormMessages,
  evaluateCondition,
  formatLocalizedCurrency,
  getDirtyFields,
  isFormDirty,
  parseFormDraft,
  parseLocalizedNumber,
  registerPallattuFormElement,
  resolveFieldStates,
  serializeFormDraft,
  validateFormSync,
  type FormSchema,
  type PallattuFormElementAttributes,
  type PallattuFormOptions,
} from '@pallattu/forms';

const schema: FormSchema = {
  schemaVersion: FORMS_SCHEMA_VERSION,
  fields: [
    { name: 'accountType', label: 'Account', type: 'select', defaultValue: 'personal' },
    { name: 'company', label: 'Company', type: 'text', required: true, visibleWhen: { field: 'accountType', op: 'eq', value: 'business' } },
    { name: 'members', label: 'Members', type: 'array', items: [{ name: 'email', label: 'Email', type: 'email' }] },
  ],
};
const init = createInitialValues(schema);
const next = addArrayItem({ ...init, accountType: 'business' }, 'members', [{ name: 'email', label: 'Email', type: 'email' }]);
const dirty = getDirtyFields(init, next);
const dirtyFlag = isFormDirty(init, next);
const states = resolveFieldStates(schema, next);
const cond = evaluateCondition({ field: 'accountType', op: 'eq', value: 'business' }, next);
const valRes = validateFormSync(schema, next);
const num = parseLocalizedNumber('1,234.50', 'en-US');
const cur = formatLocalizedCurrency(num, 'USD', 'en-US');
const restored = parseFormDraft(serializeFormDraft({ schemaVersion: 1, stepIndex: 0, values: next, updatedAt: Date.now() }));
const uiOpts: PallattuFormOptions = { schema, messages: defaultFormMessages };
const wcAttrs: PallattuFormElementAttributes = { theme: 'light', dir: 'ltr', locale: 'en-US' };
void [PallattuForm, PallattuFormElement, registerPallattuFormElement, wcAttrs, uiOpts, dirty, dirtyFlag, states, cond, valRes, cur, restored];
`
  );
  run(TSC_BIN, ['-p', join(formsDir, 'tsconfig.json')], formsDir);
  writeFileSync(
    join(formsDir, 'consumer-esm.mjs'),
    `import { FORMS_SCHEMA_VERSION, createInitialValues, validateFormSync, serializeFormDraft, parseFormDraft, registerPallattuFormElement } from '@pallattu/forms';
registerPallattuFormElement();
const schema = { schemaVersion: FORMS_SCHEMA_VERSION, fields: [{ name: 'name', label: 'Name', type: 'text', required: true }] };
const init = createInitialValues(schema);
if (validateFormSync(schema, init).valid) throw new Error('ESM required check failed');
const restored = parseFormDraft(serializeFormDraft({ schemaVersion: 1, stepIndex: 0, values: { name: 'Ada' }, updatedAt: 1 }));
if (restored.values.name !== 'Ada') throw new Error('ESM forms draft failed');
`
  );
  writeFileSync(
    join(formsDir, 'consumer-cjs.cjs'),
    `const { createInitialValues, validateFormSync } = require('@pallattu/forms');
const schema = { schemaVersion: 1, fields: [{ name: 'email', label: 'Email', type: 'email', required: true }] };
const init = createInitialValues(schema);
if (validateFormSync(schema, init).valid) throw new Error('CJS/UMD @pallattu/forms validation failed');
`
  );
  run(process.execPath, ['consumer-esm.mjs'], formsDir);
  run(process.execPath, ['consumer-cjs.cjs'], formsDir);

  // 6. Table-only isolated consumer
  console.log('[7/13] Verifying table-only packed consumer...');
  const tableDir = join(consumersDir, 'table-only');
  mkdirSync(tableDir, { recursive: true });
  writeFileSync(
    join(tableDir, 'package.json'),
    JSON.stringify({ name: 'consumer-table-only', private: true, type: 'module' }, null, 2)
  );
  run('npm', ['install', '--no-audit', '--no-fund', packed['@pallattu/table']], tableDir);
  assert(
    !existsSync(join(tableDir, 'node_modules', '@pallattu', 'deck')),
    'table-only consumer must not install @pallattu/deck'
  );
  writeConsumerTsConfig(tableDir);
  writeFileSync(
    join(tableDir, 'consumer.ts'),
    `import {
  PallattuTable,
  PallattuTableElement,
  registerPallattuTableElement,
  toCsv,
  formatTableCellValue,
  type PallattuTableElementAttributes,
  type TableOptions,
} from '@pallattu/table';
import {
  toMultiSheetXlsx,
  toXlsx,
  buildXlsxConditionalFormatting,
  type TableXlsxExportOptions,
  type TableXlsxSheetInput,
} from '@pallattu/table/xlsx';
const csv: string = toCsv([{ a: 1 }], [{ key: 'a', label: 'A' }]);
const xlsxBytes: Uint8Array = toXlsx([{ a: 1 }], [{ key: 'a', label: 'A' }]);
const multiBytes: Uint8Array = toMultiSheetXlsx([
  { name: 'Orders', rows: [{ a: 1 }], columns: [{ key: 'a', label: 'A' }] },
]);
const formatted: string = formatTableCellValue(42, 'currency');
const checkTag = (doc: Document): PallattuTableElement => {
  const el = doc.createElement('pallattu-table');
  el.rows = [{ a: 1 }];
  return el;
};
const checkType = (
  opts: TableOptions,
  attrs: PallattuTableElementAttributes,
  xlsxOpts: TableXlsxExportOptions,
  sheetInput: TableXlsxSheetInput
) => [
  PallattuTable,
  PallattuTableElement,
  registerPallattuTableElement,
  buildXlsxConditionalFormatting,
  checkTag,
  csv,
  xlsxBytes,
  multiBytes,
  formatted,
  opts,
  attrs,
  xlsxOpts,
  sheetInput,
];
void checkType;
`
  );
  run(TSC_BIN, ['-p', join(tableDir, 'tsconfig.json')], tableDir);
  writeFileSync(
    join(tableDir, 'consumer-esm.mjs'),
    `import { PallattuTable, toCsv } from '@pallattu/table';
import { toMultiSheetXlsx, toXlsx } from '@pallattu/table/xlsx';
if (typeof PallattuTable !== 'function') throw new Error('ESM missing PallattuTable');
if (!toCsv([{ a: 1 }], [{ key: 'a', label: 'A' }]).includes('A')) throw new Error('ESM toCsv failed');
const xlsx = toXlsx([{ a: 1 }], [{ key: 'a', label: 'A' }]);
if (xlsx[0] !== 0x50 || xlsx[1] !== 0x4b) throw new Error('Subpath table/xlsx invalid zip');
const multi = toMultiSheetXlsx([{ name: 'SheetA', rows: [{ a: 1 }], columns: [{ key: 'a', label: 'A' }] }]);
if (multi[0] !== 0x50 || multi[1] !== 0x4b) throw new Error('Subpath table/xlsx multi-sheet invalid zip');
`
  );
  writeFileSync(
    join(tableDir, 'consumer-cjs.cjs'),
    `const { PallattuTable } = require('@pallattu/table');
if (typeof PallattuTable !== 'function') throw new Error('CJS/UMD missing PallattuTable');
`
  );
  run(process.execPath, ['consumer-esm.mjs'], tableDir);
  run(process.execPath, ['consumer-cjs.cjs'], tableDir);

  // 5. Charts-only isolated consumer
  console.log('[8/13] Verifying charts-only packed consumer...');
  const chartsDir = join(consumersDir, 'charts-only');
  mkdirSync(chartsDir, { recursive: true });
  writeFileSync(
    join(chartsDir, 'package.json'),
    JSON.stringify({ name: 'consumer-charts-only', private: true, type: 'module' }, null, 2)
  );
  run('npm', ['install', '--no-audit', '--no-fund', packed['@pallattu/charts']], chartsDir);
  assert(
    !existsSync(join(chartsDir, 'node_modules', '@pallattu', 'deck')),
    'charts-only consumer must not install @pallattu/deck'
  );
  writeConsumerTsConfig(chartsDir);
  writeFileSync(
    join(chartsDir, 'consumer.ts'),
    `import {
  PallattuChart,
  PallattuChartElement,
  registerPallattuChartElement,
  CHART_PALETTES,
  computeLinearScale,
  formatChartValue,
  type ChartOptions,
  type PallattuChartElementAttributes,
} from '@pallattu/charts';
import { BUILTIN_US_STATES, BUILTIN_WORLD_COUNTRIES } from '@pallattu/charts/geo-presets';
import {
  buildSpatialIndex,
  selectCanvasPointsInLasso,
  shouldUseCanvasRenderer,
} from '@pallattu/charts/canvas';
import {
  PallattuChartCore,
  registerChartRenderers,
  isChartTypeRegistered,
  formatChartValue as formatCoreChartValue,
} from '@pallattu/charts/core';
import { createDonutChart, pieChartRenderers } from '@pallattu/charts/pie';
import { gaugeChartRenderers } from '@pallattu/charts/gauge';
import { cartesianChartRenderers } from '@pallattu/charts/cartesian';
import { facetsChartInterceptor } from '@pallattu/charts/facets';
const scale = computeLinearScale(0, 100, 4);
const val: string = formatChartValue(1500, 'currency');
const canvasEnabled: boolean = shouldUseCanvasRenderer('scatter', 10000, 'auto');
const checkTag = (doc: Document): PallattuChartElement => {
  const el = doc.createElement('pallattu-chart');
  el.data = [{ x: 'Q1', y: 10 }];
  return el;
};
const checkType = (opts: ChartOptions, attrs: PallattuChartElementAttributes) => [
  PallattuChart,
  PallattuChartCore,
  PallattuChartElement,
  registerPallattuChartElement,
  registerChartRenderers,
  isChartTypeRegistered,
  formatCoreChartValue,
  createDonutChart,
  pieChartRenderers,
  gaugeChartRenderers,
  cartesianChartRenderers,
  facetsChartInterceptor,
  BUILTIN_US_STATES,
  BUILTIN_WORLD_COUNTRIES,
  buildSpatialIndex,
  selectCanvasPointsInLasso,
  canvasEnabled,
  checkTag,
  CHART_PALETTES.ocean,
  scale,
  val,
  opts,
  attrs,
];
void checkType;
`
  );
  run(TSC_BIN, ['-p', join(chartsDir, 'tsconfig.json')], chartsDir);
  writeFileSync(
    join(chartsDir, 'consumer-esm.mjs'),
    `import {
  PallattuChart,
  PallattuChartCore,
  computeLinearScale,
  registerChartRenderers as registerRootRenderers,
  unregisterChartRenderers as unregisterRootRenderers,
} from '@pallattu/charts';
import {
  PallattuChartCore as CoreOnly,
  registerChartRenderers,
  isChartTypeRegistered,
  getRegisteredChartTypes,
  unregisterChartRenderers,
} from '@pallattu/charts/core';
import { createDonutChart, pieChartRenderers, PallattuChartCore as PieCore } from '@pallattu/charts/pie';
import { gaugeChartRenderers, PallattuChartCore as GaugeCore } from '@pallattu/charts/gauge';
import { BUILTIN_US_STATES, BUILTIN_WORLD_COUNTRIES } from '@pallattu/charts/geo-presets';
import { shouldUseCanvasRenderer, buildSpatialIndex, canvasPlotInterceptor } from '@pallattu/charts/canvas';
if (typeof PallattuChart !== 'function' || typeof PallattuChartCore !== 'function') throw new Error('ESM missing PallattuChart/PallattuChartCore');
if (typeof CoreOnly !== 'function' || PallattuChartCore !== CoreOnly || PieCore !== CoreOnly || GaugeCore !== CoreOnly) throw new Error('ESM root/core/subpath PallattuChartCore mismatch');
if (typeof createDonutChart !== 'function' || pieChartRenderers.length !== 2) throw new Error('ESM @pallattu/charts/pie invalid');
if (gaugeChartRenderers.length !== 1 || gaugeChartRenderers[0].type !== 'gauge') throw new Error('ESM @pallattu/charts/gauge invalid');
unregisterRootRenderers();
registerRootRenderers(pieChartRenderers);
if (!isChartTypeRegistered('pie') || !isChartTypeRegistered('donut') || !getRegisteredChartTypes().includes('pie')) {
  throw new Error('ESM root/core shared renderer registry mismatch');
}
unregisterChartRenderers();
registerChartRenderers(pieChartRenderers);
if (!isChartTypeRegistered('donut')) throw new Error('ESM registerChartRenderers failed');
if (computeLinearScale(0, 100, 4).ticks.length === 0) throw new Error('ESM scale helper failed');
if (BUILTIN_US_STATES.length < 50 || BUILTIN_WORLD_COUNTRIES.length < 50) throw new Error('Subpath geo-presets missing features');
if (typeof shouldUseCanvasRenderer !== 'function' || typeof buildSpatialIndex !== 'function' || !canvasPlotInterceptor) throw new Error('Subpath canvas missing helpers');
`
  );
  writeFileSync(
    join(chartsDir, 'consumer-cjs.cjs'),
    `const {
  PallattuChart,
  PallattuChartCore: RootCore,
  registerChartRenderers: registerRootRenderers,
  unregisterChartRenderers: unregisterRootRenderers,
} = require('@pallattu/charts');
const {
  PallattuChartCore,
  isChartTypeRegistered,
  getRegisteredChartTypes,
} = require('@pallattu/charts/core');
const { createDonutChart, pieChartRenderers } = require('@pallattu/charts/pie');
if (typeof PallattuChart !== 'function') throw new Error('CJS missing PallattuChart');
if (typeof PallattuChartCore !== 'function' || RootCore !== PallattuChartCore) throw new Error('CJS root/core PallattuChartCore mismatch');
unregisterRootRenderers();
registerRootRenderers(pieChartRenderers);
if (!isChartTypeRegistered('pie') || !getRegisteredChartTypes().includes('pie')) throw new Error('CJS root/core shared registry mismatch');
if (typeof createDonutChart !== 'function' || pieChartRenderers.length !== 2) throw new Error('CJS @pallattu/charts/pie invalid');
`
  );
  run(process.execPath, ['consumer-esm.mjs'], chartsDir);
  run(process.execPath, ['consumer-cjs.cjs'], chartsDir);

  // Verify ESM subpath bundle isolation & measure gzipped size for donut-only (@pallattu/charts/pie)
  {
    const chartsDistDir = join(chartsDir, 'node_modules', '@pallattu', 'charts', 'dist');
    const measureEsGraph = (entryRel) => {
      const seen = new Set();
      const stack = [entryRel];
      let combinedCode = '';
      let raw = 0;
      let gz = 0;
      while (stack.length > 0) {
        const rel = stack.pop();
        if (!rel || seen.has(rel)) continue;
        seen.add(rel);
        const buf = readFileSync(join(chartsDistDir, rel));
        const text = buf.toString('utf8');
        raw += buf.length;
        gz += gzipSync(buf).length;
        combinedCode += text;
        const depRe = /(?:import|export)[^;]*?from\s*["']\.\/([^"']+)["']|import\s*["']\.\/([^"']+)["']/g;
        for (const match of text.matchAll(depRe)) {
          const target = match[1] || match[2];
          if (target) stack.push(target);
        }
      }
      return { raw, gz, combinedCode, files: Array.from(seen) };
    };
    const { raw: pieRaw, gz: pieGz, combinedCode: combinedPieCode, files: pieFiles } = measureEsGraph('pie.es.js');
    const { raw: indexRaw, gz: indexGz } = measureEsGraph('index.es.js');
    assert(
      pieGz < indexGz * 0.35,
      `Donut subpath closure too large: ${pieGz} B gz vs full ${indexGz} B gz`
    );
    const forbiddenTokens = [
      'BUILTIN_US_STATES',
      'renderSankeyChart',
      'renderCandlestickChart',
      'renderGanttChart',
      'renderTreemapChart',
      'renderCanvasPlotChart',
      'renderFacetedChart',
      'renderCartesianChart',
      'renderRadarChart',
      'renderSunburstChart',
    ];
    for (const token of forbiddenTokens) {
      assert(
        !combinedPieCode.includes(token),
        `Donut subpath closure must not bundle unrelated chart symbol "${token}"`
      );
    }
    console.log(
      `  Subpath isolation OK: @pallattu/charts/pie closure ${(pieRaw / 1000).toFixed(2)} kB raw / ${(pieGz / 1000).toFixed(2)} kB gz vs full ${(indexRaw / 1000).toFixed(2)} kB raw / ${(indexGz / 1000).toFixed(2)} kB gz (${pieFiles.join(', ')})`
    );
  }

  // 6. Full Studio isolated consumer
  console.log('[9/13] Verifying full studio packed consumer...');
  const studioDir = join(consumersDir, 'studio');
  mkdirSync(studioDir, { recursive: true });
  writeFileSync(
    join(studioDir, 'package.json'),
    JSON.stringify({ name: 'consumer-studio', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      packed['@pallattu/data'],
      packed['@pallattu/layout'],
      packed['@pallattu/charts'],
      packed['@pallattu/table'],
      packed['@pallattu/deck'],
    ],
    studioDir
  );
  writeConsumerTsConfig(studioDir);
  writeFileSync(
    join(studioDir, 'consumer.ts'),
    `import {
  DECK_PATCH_JSON_SCHEMA,
  PallattuDeck,
  PallattuDeckElement,
  applyDeckPatch,
  createDefaultConfig,
  decodeConfigFromHash,
  encodeConfigToHash,
  exportDeckToXlsx,
  parseDeckConfig,
  previewDeckPatch,
  registerPallattuDeckElement,
  serializeDeckConfig,
  type DeckConfig,
  type WidgetDefinition,
} from '@pallattu/deck';

const cfg: DeckConfig = createDefaultConfig({ title: 'Consumer' });
const custom: WidgetDefinition = { type: 'x', label: 'X', mount: () => ({}) };
const xlsxBook: Uint8Array = exportDeckToXlsx({ config: cfg, queryWidget: () => [] });
const previewRes = previewDeckPatch(cfg, {
  version: 1,
  operations: [{ op: 'setMetadata', title: 'Preview' }],
});
const checkType = () => [
  DECK_PATCH_JSON_SCHEMA,
  applyDeckPatch,
  previewRes,
  PallattuDeck,
  PallattuDeckElement,
  cfg,
  custom,
  xlsxBook,
  serializeDeckConfig,
  parseDeckConfig,
  encodeConfigToHash,
  decodeConfigFromHash,
  registerPallattuDeckElement,
];
void checkType;
`
  );
  run(TSC_BIN, ['-p', join(studioDir, 'tsconfig.json')], studioDir);
  const studioReq = createRequire(join(studioDir, 'package.json'));
  const cssResolved = studioReq.resolve('@pallattu/deck/style.css');
  assert(statSync(cssResolved).size > 0, '@pallattu/deck/style.css must resolve to a non-empty file');

  writeFileSync(
    join(studioDir, 'consumer-cjs.cjs'),
    `const { PallattuDeck } = require('@pallattu/deck');
if (typeof PallattuDeck !== 'function') throw new Error('CJS/UMD missing PallattuDeck');
`
  );
  writeFileSync(
    join(studioDir, 'consumer-esm.mjs'),
    `import {
  DECK_PATCH_JSON_SCHEMA,
  PallattuDeck,
  PallattuDeckElement,
  createDefaultConfig,
  exportDeckToXlsx,
  parseDeckConfig,
  previewDeckPatch,
  serializeDeckConfig,
} from '@pallattu/deck';
const wb = exportDeckToXlsx({ config: createDefaultConfig({ title: 'ESM' }), queryWidget: () => [] });
if (wb[0] !== 0x50 || wb[1] !== 0x4b) throw new Error('exportDeckToXlsx failed in ESM consumer');
const patchRes = previewDeckPatch(createDefaultConfig({ title: 'ESM' }), {
  version: 1,
  operations: [{ op: 'setMetadata', title: 'Next' }],
});
if (!patchRes.valid || DECK_PATCH_JSON_SCHEMA.properties.version.const !== 1) {
  throw new Error('previewDeckPatch failed in ESM consumer');
}

if (typeof PallattuDeck !== 'function') throw new Error('ESM missing PallattuDeck');
if (typeof PallattuDeckElement !== 'function') throw new Error('ESM missing PallattuDeckElement');

let addCount = 0;
let saveCount = 0;
const deck = new PallattuDeck({
  config: createDefaultConfig({ id: 'packed-test', title: 'Packed Studio' }),
  datasets: [{ id: 'sales', rows: [{ region: 'North', revenue: 100 }] }],
  onSave: () => { saveCount += 1; },
});
deck.registerWidget({ type: 'custom-card', label: 'Custom Card', mount: () => ({}) });
deck.on('widgetAdd', () => { addCount += 1; });
deck.addWidget({
  id: 'w1',
  type: 'custom-card',
  title: 'Initial',
  position: { x: 0, y: 0, w: 4, h: 2 },
  options: { note: 'hello' },
});
deck.updateWidget('w1', { title: 'Updated' });
deck.updateDatasetRows('sales', [
  { region: 'North', revenue: 100 },
  { region: 'South', revenue: 250 },
]);
await deck.save();
const persisted = parseDeckConfig(serializeDeckConfig(deck.exportConfig()));
if (addCount !== 1) throw new Error('Expected 1 widgetAdd event, got ' + addCount);
if (saveCount !== 1) throw new Error('Expected 1 save call, got ' + saveCount);
if (persisted.widgets[0]?.title !== 'Updated') throw new Error('Persisted widget title mismatch');
if (deck.query({ datasetId: 'sales' }).totalRows !== 2) throw new Error('Dataset update did not take effect');
`
  );
  run(process.execPath, ['consumer-cjs.cjs'], studioDir);
  run(process.execPath, ['consumer-esm.mjs'], studioDir);

  // 7. Independent React adapter packed consumers (table-only, charts-only, ingest-only, and full studio)
  console.log('[10/13] Verifying independent @pallattu/react packed consumers (table-only, charts-only, ingest-only, studio)...');

  const linkReactPeers = (dir) => {
    for (const peer of ['react', 'react-dom']) {
      const dest = join(dir, 'node_modules', peer);
      if (!existsSync(dest)) {
        symlinkSync(join(ROOT, 'node_modules', peer), dest, 'dir');
      }
    }
  };

  // 5a. Table-only React consumer: ONLY @pallattu/table + @pallattu/react (NO deck, charts, data, layout)
  const reactTableDir = join(consumersDir, 'react-table-only');
  mkdirSync(reactTableDir, { recursive: true });
  writeFileSync(
    join(reactTableDir, 'package.json'),
    JSON.stringify({ name: 'react-table-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/table'], packed['@pallattu/react']],
    reactTableDir
  );
  for (const forbidden of ['deck', 'charts', 'data', 'layout']) {
    assert(
      !existsSync(join(reactTableDir, 'node_modules', '@pallattu', forbidden)),
      `Table-only React consumer must not install @pallattu/${forbidden}`
    );
  }
  linkReactPeers(reactTableDir);
  writeFileSync(
    join(reactTableDir, 'consumer.mjs'),
    `import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { PallattuTableView } from '@pallattu/react/table';
const html = renderToString(createElement(PallattuTableView, { rows: [{ id: '1' }], className: 'isolated-react-table' }));
if (!html.includes('isolated-react-table')) throw new Error('Isolated @pallattu/react/table SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], reactTableDir);

  // 5b. Charts-only React consumer: ONLY @pallattu/charts + @pallattu/react (NO deck, table, data, layout)
  const reactChartsDir = join(consumersDir, 'react-charts-only');
  mkdirSync(reactChartsDir, { recursive: true });
  writeFileSync(
    join(reactChartsDir, 'package.json'),
    JSON.stringify({ name: 'react-charts-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/charts'], packed['@pallattu/react']],
    reactChartsDir
  );
  for (const forbidden of ['deck', 'table', 'data', 'layout']) {
    assert(
      !existsSync(join(reactChartsDir, 'node_modules', '@pallattu', forbidden)),
      `Charts-only React consumer must not install @pallattu/${forbidden}`
    );
  }
  linkReactPeers(reactChartsDir);
  writeFileSync(
    join(reactChartsDir, 'consumer.mjs'),
    `import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { PallattuChartView } from '@pallattu/react/charts';
import { PallattuChartCoreView } from '@pallattu/react/charts/core';
import { DonutChartView } from '@pallattu/react/charts/pie';
const html = renderToString(createElement(PallattuChartView, { type: 'bar', xField: 'x', yField: 'y', data: [{ x: 'A', y: 1 }], className: 'isolated-react-chart' }));
if (!html.includes('isolated-react-chart')) throw new Error('Isolated @pallattu/react/charts SSR failed');
const coreHtml = renderToString(createElement(PallattuChartCoreView, { type: 'gauge', gauge: { value: 84, max: 100 }, data: [], className: 'isolated-react-chart-core' }));
if (!coreHtml.includes('isolated-react-chart-core')) throw new Error('Isolated @pallattu/react/charts/core SSR failed');
const pieHtml = renderToString(createElement(DonutChartView, { xField: 'segment', yField: 'revenue', data: [{ segment: 'A', revenue: 10 }], className: 'isolated-react-chart-pie' }));
if (!pieHtml.includes('isolated-react-chart-pie')) throw new Error('Isolated @pallattu/react/charts/pie SSR failed');
const pieBundle = readFileSync(new URL('./node_modules/@pallattu/react/dist/charts/pie.es.js', import.meta.url), 'utf8');
if (/from\\s+["']@pallattu\\/charts["']/.test(pieBundle)) throw new Error('Packed @pallattu/react/charts/pie must not import root @pallattu/charts');
`
  );
  run(process.execPath, ['consumer.mjs'], reactChartsDir);

  // 5b-2. Ingest-only React consumer: ONLY @pallattu/ingest + @pallattu/react
  const reactIngestDir = join(consumersDir, 'react-ingest-only');
  mkdirSync(reactIngestDir, { recursive: true });
  writeFileSync(
    join(reactIngestDir, 'package.json'),
    JSON.stringify({ name: 'react-ingest-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/ingest'], packed['@pallattu/react']],
    reactIngestDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport']) {
    assert(
      !existsSync(join(reactIngestDir, 'node_modules', '@pallattu', forbidden)),
      `Ingest-only React consumer must not install @pallattu/${forbidden}`
    );
  }
  linkReactPeers(reactIngestDir);
  writeFileSync(
    join(reactIngestDir, 'consumer.mjs'),
    `import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { PallattuIngestView } from '@pallattu/react/ingest';
const html = renderToString(createElement(PallattuIngestView, { schema: { fields: [{ key: 'id', type: 'string', required: true }] }, className: 'isolated-react-ingest' }));
if (!html.includes('isolated-react-ingest')) throw new Error('Isolated @pallattu/react/ingest SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], reactIngestDir);

  // 5b-3. Schedule-only React consumer: ONLY @pallattu/schedule + @pallattu/react
  const reactScheduleDir = join(consumersDir, 'react-schedule-only');
  mkdirSync(reactScheduleDir, { recursive: true });
  writeFileSync(
    join(reactScheduleDir, 'package.json'),
    JSON.stringify({ name: 'react-schedule-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/schedule'], packed['@pallattu/react']],
    reactScheduleDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest']) {
    assert(
      !existsSync(join(reactScheduleDir, 'node_modules', '@pallattu', forbidden)),
      `Schedule-only React consumer must not install @pallattu/${forbidden}`
    );
  }
  linkReactPeers(reactScheduleDir);
  writeFileSync(
    join(reactScheduleDir, 'consumer.mjs'),
    `import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { PallattuScheduleView } from '@pallattu/react/schedule';
const html = renderToString(createElement(PallattuScheduleView, { resources: [{ id: 'r1', label: 'Team' }], tasks: [], className: 'isolated-react-schedule' }));
if (!html.includes('isolated-react-schedule')) throw new Error('Isolated @pallattu/react/schedule SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], reactScheduleDir);

  // 5b-4. Flow-only React consumer: ONLY @pallattu/flow + @pallattu/react
  const reactFlowDir = join(consumersDir, 'react-flow-only');
  mkdirSync(reactFlowDir, { recursive: true });
  writeFileSync(
    join(reactFlowDir, 'package.json'),
    JSON.stringify({ name: 'react-flow-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/flow'], packed['@pallattu/react']],
    reactFlowDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'schedule']) {
    assert(
      !existsSync(join(reactFlowDir, 'node_modules', '@pallattu', forbidden)),
      `Flow-only React consumer must not install @pallattu/${forbidden}`
    );
  }
  linkReactPeers(reactFlowDir);
  writeFileSync(
    join(reactFlowDir, 'consumer.mjs'),
    `import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { PallattuFlowView } from '@pallattu/react/flow';
const html = renderToString(createElement(PallattuFlowView, { nodes: [{ id: 'n1', label: 'A', x: 0, y: 0 }], edges: [], className: 'isolated-react-flow' }));
if (!html.includes('isolated-react-flow')) throw new Error('Isolated @pallattu/react/flow SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], reactFlowDir);

  // 5b-5. Query-only React consumer: ONLY @pallattu/query + @pallattu/react
  const reactQueryDir = join(consumersDir, 'react-query-only');
  mkdirSync(reactQueryDir, { recursive: true });
  writeFileSync(
    join(reactQueryDir, 'package.json'),
    JSON.stringify({ name: 'react-query-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/query'], packed['@pallattu/react']],
    reactQueryDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'schedule', 'flow']) {
    assert(
      !existsSync(join(reactQueryDir, 'node_modules', '@pallattu', forbidden)),
      `Query-only React consumer must not install @pallattu/${forbidden}`
    );
  }
  linkReactPeers(reactQueryDir);
  writeFileSync(
    join(reactQueryDir, 'consumer.mjs'),
    `import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { PallattuQueryView } from '@pallattu/react/query';
const html = renderToString(createElement(PallattuQueryView, { schema: [{ name: 'amount', label: 'Amount', type: 'number' }], className: 'isolated-react-query' }));
if (!html.includes('isolated-react-query')) throw new Error('Isolated @pallattu/react/query SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], reactQueryDir);

  // 5b-6. Diff-only React consumer: ONLY @pallattu/diff + @pallattu/react
  const reactDiffDir = join(consumersDir, 'react-diff-only');
  mkdirSync(reactDiffDir, { recursive: true });
  writeFileSync(
    join(reactDiffDir, 'package.json'),
    JSON.stringify({ name: 'react-diff-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/diff'], packed['@pallattu/react']],
    reactDiffDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'schedule', 'flow', 'query']) {
    assert(
      !existsSync(join(reactDiffDir, 'node_modules', '@pallattu', forbidden)),
      `Diff-only React consumer must not install @pallattu/${forbidden}`
    );
  }
  linkReactPeers(reactDiffDir);
  writeFileSync(
    join(reactDiffDir, 'consumer.mjs'),
    `import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { PallattuDiffView } from '@pallattu/react/diff';
import { diffJson } from '@pallattu/diff';
const html = renderToString(createElement(PallattuDiffView, { diff: diffJson({ a: 1 }, { a: 2 }), className: 'isolated-react-diff' }));
if (!html.includes('isolated-react-diff')) throw new Error('Isolated @pallattu/react/diff SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], reactDiffDir);

  // 5b-7. Forms-only React consumer: ONLY @pallattu/forms + @pallattu/react
  const reactFormsDir = join(consumersDir, 'react-forms-only');
  mkdirSync(reactFormsDir, { recursive: true });
  writeFileSync(
    join(reactFormsDir, 'package.json'),
    JSON.stringify({ name: 'react-forms-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/forms'], packed['@pallattu/react']],
    reactFormsDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'schedule', 'flow', 'query', 'diff']) {
    assert(
      !existsSync(join(reactFormsDir, 'node_modules', '@pallattu', forbidden)),
      `Forms-only React consumer must not install @pallattu/${forbidden}`
    );
  }
  linkReactPeers(reactFormsDir);
  writeFileSync(
    join(reactFormsDir, 'consumer.mjs'),
    `import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { PallattuFormView } from '@pallattu/react/forms';
import { FORMS_SCHEMA_VERSION } from '@pallattu/forms';
const html = renderToString(createElement(PallattuFormView, { schema: { schemaVersion: FORMS_SCHEMA_VERSION, fields: [] }, className: 'isolated-react-forms' }));
if (!html.includes('isolated-react-forms')) throw new Error('Isolated @pallattu/react/forms SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], reactFormsDir);

  // 5c. Full Studio React consumer: verifies @pallattu/react/deck and root @pallattu/react imports
  const reactDir = join(consumersDir, 'react-consumer');
  mkdirSync(reactDir, { recursive: true });
  writeFileSync(
    join(reactDir, 'package.json'),
    JSON.stringify({ name: 'react-consumer', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      '--legacy-peer-deps',
      packed['@pallattu/data'],
      packed['@pallattu/layout'],
      packed['@pallattu/charts'],
      packed['@pallattu/table'],
      packed['@pallattu/ingest'],
      packed['@pallattu/schedule'],
      packed['@pallattu/flow'],
      packed['@pallattu/query'],
      packed['@pallattu/diff'],
      packed['@pallattu/forms'],
      packed['@pallattu/deck'],
      packed['@pallattu/react'],
    ],
    reactDir
  );
  linkReactPeers(reactDir);
  writeFileSync(
    join(reactDir, 'consumer-esm.mjs'),
    `import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { PallattuDeckView } from '@pallattu/react/deck';
import { PallattuTableView, PallattuChartView, PallattuIngestView, PallattuScheduleView, PallattuFlowView, PallattuQueryView, PallattuDiffView, PallattuFormView } from '@pallattu/react';
const html = renderToString(createElement(PallattuDeckView, { mode: 'view', theme: 'light', className: 'packed-react-deck' }));
if (!html.includes('packed-react-deck')) throw new Error('Packed @pallattu/react/deck SSR failed');
if (typeof PallattuTableView !== 'object' || typeof PallattuChartView !== 'object' || typeof PallattuIngestView !== 'object' || typeof PallattuScheduleView !== 'object' || typeof PallattuFlowView !== 'object' || typeof PallattuQueryView !== 'object' || typeof PallattuDiffView !== 'object' || typeof PallattuFormView !== 'object') {
  throw new Error('Root @pallattu/react exports missing');
}
`
  );
  run(process.execPath, ['consumer-esm.mjs'], reactDir);

  // 8. Independent @pallattu/vue and @pallattu/angular packed consumers
  console.log('[11/13] Verifying independent @pallattu/vue packed consumers (table-only, charts-only, ingest-only, studio)...');

  const linkVuePeers = (dir) => {
    for (const peer of ['vue', '@vue']) {
      const src = join(ROOT, 'node_modules', peer);
      const dest = join(dir, 'node_modules', peer);
      if (existsSync(src) && !existsSync(dest)) {
        symlinkSync(src, dest, 'dir');
      }
    }
  };

  const vueTableDir = join(consumersDir, 'vue-table-only');
  mkdirSync(vueTableDir, { recursive: true });
  writeFileSync(
    join(vueTableDir, 'package.json'),
    JSON.stringify({ name: 'vue-table-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/table'], packed['@pallattu/vue']],
    vueTableDir
  );
  for (const forbidden of ['deck', 'charts', 'data', 'layout']) {
    assert(
      !existsSync(join(vueTableDir, 'node_modules', '@pallattu', forbidden)),
      `Table-only Vue consumer must not install @pallattu/${forbidden}`
    );
  }
  linkVuePeers(vueTableDir);
  writeFileSync(
    join(vueTableDir, 'consumer.mjs'),
    `import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { PallattuTableView } from '@pallattu/vue/table';
const html = await renderToString(createSSRApp({ render: () => h(PallattuTableView, { options: { rows: [{ id: '1' }] }, className: 'isolated-vue-table' }) }));
if (!html.includes('isolated-vue-table')) throw new Error('Isolated @pallattu/vue/table SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], vueTableDir);

  const vueChartsDir = join(consumersDir, 'vue-charts-only');
  mkdirSync(vueChartsDir, { recursive: true });
  writeFileSync(
    join(vueChartsDir, 'package.json'),
    JSON.stringify({ name: 'vue-charts-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/charts'], packed['@pallattu/vue']],
    vueChartsDir
  );
  for (const forbidden of ['deck', 'table', 'data', 'layout']) {
    assert(
      !existsSync(join(vueChartsDir, 'node_modules', '@pallattu', forbidden)),
      `Charts-only Vue consumer must not install @pallattu/${forbidden}`
    );
  }
  linkVuePeers(vueChartsDir);
  writeFileSync(
    join(vueChartsDir, 'consumer.mjs'),
    `import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { PallattuChartView } from '@pallattu/vue/charts';
const html = await renderToString(createSSRApp({ render: () => h(PallattuChartView, { options: { type: 'bar', xField: 'x', yField: 'y', data: [{ x: 'A', y: 1 }] }, className: 'isolated-vue-chart' }) }));
if (!html.includes('isolated-vue-chart')) throw new Error('Isolated @pallattu/vue/charts SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], vueChartsDir);

  const vueIngestDir = join(consumersDir, 'vue-ingest-only');
  mkdirSync(vueIngestDir, { recursive: true });
  writeFileSync(
    join(vueIngestDir, 'package.json'),
    JSON.stringify({ name: 'vue-ingest-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/ingest'], packed['@pallattu/vue']],
    vueIngestDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport']) {
    assert(
      !existsSync(join(vueIngestDir, 'node_modules', '@pallattu', forbidden)),
      `Ingest-only Vue consumer must not install @pallattu/${forbidden}`
    );
  }
  linkVuePeers(vueIngestDir);
  writeFileSync(
    join(vueIngestDir, 'consumer.mjs'),
    `import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { PallattuIngestView } from '@pallattu/vue/ingest';
const html = await renderToString(createSSRApp({ render: () => h(PallattuIngestView, { options: { schema: { fields: [{ key: 'id', type: 'string', required: true }] } }, className: 'isolated-vue-ingest' }) }));
if (!html.includes('isolated-vue-ingest')) throw new Error('Isolated @pallattu/vue/ingest SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], vueIngestDir);

  const vueScheduleDir = join(consumersDir, 'vue-schedule-only');
  mkdirSync(vueScheduleDir, { recursive: true });
  writeFileSync(
    join(vueScheduleDir, 'package.json'),
    JSON.stringify({ name: 'vue-schedule-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/schedule'], packed['@pallattu/vue']],
    vueScheduleDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest']) {
    assert(
      !existsSync(join(vueScheduleDir, 'node_modules', '@pallattu', forbidden)),
      `Schedule-only Vue consumer must not install @pallattu/${forbidden}`
    );
  }
  linkVuePeers(vueScheduleDir);
  writeFileSync(
    join(vueScheduleDir, 'consumer.mjs'),
    `import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { PallattuScheduleView } from '@pallattu/vue/schedule';
const html = await renderToString(createSSRApp({ render: () => h(PallattuScheduleView, { options: { resources: [{ id: 'r1', label: 'Team' }], tasks: [] }, className: 'isolated-vue-schedule' }) }));
if (!html.includes('isolated-vue-schedule')) throw new Error('Isolated @pallattu/vue/schedule SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], vueScheduleDir);

  const vueFlowDir = join(consumersDir, 'vue-flow-only');
  mkdirSync(vueFlowDir, { recursive: true });
  writeFileSync(
    join(vueFlowDir, 'package.json'),
    JSON.stringify({ name: 'vue-flow-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/flow'], packed['@pallattu/vue']],
    vueFlowDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'schedule']) {
    assert(
      !existsSync(join(vueFlowDir, 'node_modules', '@pallattu', forbidden)),
      `Flow-only Vue consumer must not install @pallattu/${forbidden}`
    );
  }
  linkVuePeers(vueFlowDir);
  writeFileSync(
    join(vueFlowDir, 'consumer.mjs'),
    `import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { PallattuFlowView } from '@pallattu/vue/flow';
const html = await renderToString(createSSRApp({ render: () => h(PallattuFlowView, { options: { nodes: [{ id: 'n1', label: 'A', x: 0, y: 0 }], edges: [] }, className: 'isolated-vue-flow' }) }));
if (!html.includes('isolated-vue-flow')) throw new Error('Isolated @pallattu/vue/flow SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], vueFlowDir);

  const vueQueryDir = join(consumersDir, 'vue-query-only');
  mkdirSync(vueQueryDir, { recursive: true });
  writeFileSync(
    join(vueQueryDir, 'package.json'),
    JSON.stringify({ name: 'vue-query-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/query'], packed['@pallattu/vue']],
    vueQueryDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'schedule', 'flow']) {
    assert(
      !existsSync(join(vueQueryDir, 'node_modules', '@pallattu', forbidden)),
      `Query-only Vue consumer must not install @pallattu/${forbidden}`
    );
  }
  linkVuePeers(vueQueryDir);
  writeFileSync(
    join(vueQueryDir, 'consumer.mjs'),
    `import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { PallattuQueryView } from '@pallattu/vue/query';
const html = await renderToString(createSSRApp({ render: () => h(PallattuQueryView, { options: { schema: [{ name: 'amount', label: 'Amount', type: 'number' }] }, className: 'isolated-vue-query' }) }));
if (!html.includes('isolated-vue-query')) throw new Error('Isolated @pallattu/vue/query SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], vueQueryDir);

  const vueDiffDir = join(consumersDir, 'vue-diff-only');
  mkdirSync(vueDiffDir, { recursive: true });
  writeFileSync(
    join(vueDiffDir, 'package.json'),
    JSON.stringify({ name: 'vue-diff-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/diff'], packed['@pallattu/vue']],
    vueDiffDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'schedule', 'flow', 'query']) {
    assert(
      !existsSync(join(vueDiffDir, 'node_modules', '@pallattu', forbidden)),
      `Diff-only Vue consumer must not install @pallattu/${forbidden}`
    );
  }
  linkVuePeers(vueDiffDir);
  writeFileSync(
    join(vueDiffDir, 'consumer.mjs'),
    `import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { PallattuDiffView } from '@pallattu/vue/diff';
import { diffJson } from '@pallattu/diff';
const html = await renderToString(createSSRApp({ render: () => h(PallattuDiffView, { options: { diff: diffJson({ a: 1 }, { a: 2 }) }, className: 'isolated-vue-diff' }) }));
if (!html.includes('isolated-vue-diff')) throw new Error('Isolated @pallattu/vue/diff SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], vueDiffDir);

  const vueFormsDir = join(consumersDir, 'vue-forms-only');
  mkdirSync(vueFormsDir, { recursive: true });
  writeFileSync(
    join(vueFormsDir, 'package.json'),
    JSON.stringify({ name: 'vue-forms-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/forms'], packed['@pallattu/vue']],
    vueFormsDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'schedule', 'flow', 'query', 'diff']) {
    assert(
      !existsSync(join(vueFormsDir, 'node_modules', '@pallattu', forbidden)),
      `Forms-only Vue consumer must not install @pallattu/${forbidden}`
    );
  }
  linkVuePeers(vueFormsDir);
  writeFileSync(
    join(vueFormsDir, 'consumer.mjs'),
    `import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { PallattuFormView } from '@pallattu/vue/forms';
import { FORMS_SCHEMA_VERSION } from '@pallattu/forms';
const html = await renderToString(createSSRApp({ render: () => h(PallattuFormView, { options: { schema: { schemaVersion: FORMS_SCHEMA_VERSION, fields: [] } }, className: 'isolated-vue-forms' }) }));
if (!html.includes('isolated-vue-forms')) throw new Error('Isolated @pallattu/vue/forms SSR failed');
`
  );
  run(process.execPath, ['consumer.mjs'], vueFormsDir);

  const vueStudioDir = join(consumersDir, 'vue-consumer');
  mkdirSync(vueStudioDir, { recursive: true });
  writeFileSync(
    join(vueStudioDir, 'package.json'),
    JSON.stringify({ name: 'vue-consumer', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      '--legacy-peer-deps',
      packed['@pallattu/data'],
      packed['@pallattu/layout'],
      packed['@pallattu/charts'],
      packed['@pallattu/table'],
      packed['@pallattu/ingest'],
      packed['@pallattu/schedule'],
      packed['@pallattu/flow'],
      packed['@pallattu/query'],
      packed['@pallattu/diff'],
      packed['@pallattu/forms'],
      packed['@pallattu/deck'],
      packed['@pallattu/vue'],
    ],
    vueStudioDir
  );
  linkVuePeers(vueStudioDir);
  writeFileSync(
    join(vueStudioDir, 'consumer.mjs'),
    `import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { PallattuDeckView } from '@pallattu/vue/deck';
import { PallattuTableView, PallattuChartView, PallattuIngestView, PallattuScheduleView, PallattuFlowView, PallattuQueryView, PallattuDiffView, PallattuFormView } from '@pallattu/vue';
const html = await renderToString(createSSRApp({ render: () => h(PallattuDeckView, { mode: 'view', theme: 'light', className: 'packed-vue-deck' }) }));
if (!html.includes('packed-vue-deck')) throw new Error('Packed @pallattu/vue/deck SSR failed');
if (!PallattuTableView || !PallattuChartView || !PallattuIngestView || !PallattuScheduleView || !PallattuFlowView || !PallattuQueryView || !PallattuDiffView || !PallattuFormView) throw new Error('Root @pallattu/vue exports missing');
`
  );
  run(process.execPath, ['consumer.mjs'], vueStudioDir);

  console.log('[12/13] Verifying independent @pallattu/angular packed consumers (table-only, charts-only, ingest-only, studio)...');

  const linkAngularPeers = (dir) => {
    for (const peer of ['@angular', 'rxjs', 'zone.js']) {
      const src = join(ROOT, 'node_modules', peer);
      const dest = join(dir, 'node_modules', peer);
      if (existsSync(src) && !existsSync(dest)) {
        symlinkSync(src, dest, 'dir');
      }
    }
  };

  const ngTableDir = join(consumersDir, 'angular-table-only');
  mkdirSync(ngTableDir, { recursive: true });
  writeFileSync(
    join(ngTableDir, 'package.json'),
    JSON.stringify({ name: 'angular-table-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/table'], packed['@pallattu/angular']],
    ngTableDir
  );
  for (const forbidden of ['deck', 'charts', 'data', 'layout']) {
    assert(
      !existsSync(join(ngTableDir, 'node_modules', '@pallattu', forbidden)),
      `Table-only Angular consumer must not install @pallattu/${forbidden}`
    );
  }
  linkAngularPeers(ngTableDir);
  writeConsumerTsConfig(ngTableDir);
  writeFileSync(
    join(ngTableDir, 'consumer.ts'),
    `import { PallattuTableComponent } from '@pallattu/angular/table';
const check = PallattuTableComponent;
void check;
`
  );
  run(TSC_BIN, ['-p', join(ngTableDir, 'tsconfig.json')], ngTableDir);
  writeFileSync(
    join(ngTableDir, 'consumer.mjs'),
    `import '@angular/compiler';
import { PallattuTableComponent } from '@pallattu/angular/table';
if (!PallattuTableComponent || !('ɵcmp' in PallattuTableComponent)) {
  throw new Error('Isolated @pallattu/angular/table missing Ivy ɵcmp definition');
}
`
  );
  run(process.execPath, ['consumer.mjs'], ngTableDir);

  const ngChartsDir = join(consumersDir, 'angular-charts-only');
  mkdirSync(ngChartsDir, { recursive: true });
  writeFileSync(
    join(ngChartsDir, 'package.json'),
    JSON.stringify({ name: 'angular-charts-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/charts'], packed['@pallattu/angular']],
    ngChartsDir
  );
  for (const forbidden of ['deck', 'table', 'data', 'layout']) {
    assert(
      !existsSync(join(ngChartsDir, 'node_modules', '@pallattu', forbidden)),
      `Charts-only Angular consumer must not install @pallattu/${forbidden}`
    );
  }
  linkAngularPeers(ngChartsDir);
  writeConsumerTsConfig(ngChartsDir);
  writeFileSync(
    join(ngChartsDir, 'consumer.ts'),
    `import { PallattuChartComponent } from '@pallattu/angular/charts';
const check = PallattuChartComponent;
void check;
`
  );
  run(TSC_BIN, ['-p', join(ngChartsDir, 'tsconfig.json')], ngChartsDir);
  writeFileSync(
    join(ngChartsDir, 'consumer.mjs'),
    `import '@angular/compiler';
import { PallattuChartComponent } from '@pallattu/angular/charts';
if (!PallattuChartComponent || !('ɵcmp' in PallattuChartComponent)) {
  throw new Error('Isolated @pallattu/angular/charts missing Ivy ɵcmp definition');
}
`
  );
  run(process.execPath, ['consumer.mjs'], ngChartsDir);

  const ngIngestDir = join(consumersDir, 'angular-ingest-only');
  mkdirSync(ngIngestDir, { recursive: true });
  writeFileSync(
    join(ngIngestDir, 'package.json'),
    JSON.stringify({ name: 'angular-ingest-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/ingest'], packed['@pallattu/angular']],
    ngIngestDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport']) {
    assert(
      !existsSync(join(ngIngestDir, 'node_modules', '@pallattu', forbidden)),
      `Ingest-only Angular consumer must not install @pallattu/${forbidden}`
    );
  }
  linkAngularPeers(ngIngestDir);
  writeConsumerTsConfig(ngIngestDir);
  writeFileSync(
    join(ngIngestDir, 'consumer.ts'),
    `import { PallattuIngestComponent } from '@pallattu/angular/ingest';
const check = PallattuIngestComponent;
void check;
`
  );
  run(TSC_BIN, ['-p', join(ngIngestDir, 'tsconfig.json')], ngIngestDir);
  writeFileSync(
    join(ngIngestDir, 'consumer.mjs'),
    `import '@angular/compiler';
import { PallattuIngestComponent } from '@pallattu/angular/ingest';
if (!PallattuIngestComponent || !('ɵcmp' in PallattuIngestComponent)) {
  throw new Error('Isolated @pallattu/angular/ingest missing Ivy ɵcmp definition');
}
`
  );
  run(process.execPath, ['consumer.mjs'], ngIngestDir);

  const ngScheduleDir = join(consumersDir, 'angular-schedule-only');
  mkdirSync(ngScheduleDir, { recursive: true });
  writeFileSync(
    join(ngScheduleDir, 'package.json'),
    JSON.stringify({ name: 'angular-schedule-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/schedule'], packed['@pallattu/angular']],
    ngScheduleDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest']) {
    assert(
      !existsSync(join(ngScheduleDir, 'node_modules', '@pallattu', forbidden)),
      `Schedule-only Angular consumer must not install @pallattu/${forbidden}`
    );
  }
  linkAngularPeers(ngScheduleDir);
  writeConsumerTsConfig(ngScheduleDir);
  writeFileSync(
    join(ngScheduleDir, 'consumer.ts'),
    `import { PallattuScheduleComponent } from '@pallattu/angular/schedule';
const check = PallattuScheduleComponent;
void check;
`
  );
  run(TSC_BIN, ['-p', join(ngScheduleDir, 'tsconfig.json')], ngScheduleDir);
  writeFileSync(
    join(ngScheduleDir, 'consumer.mjs'),
    `import '@angular/compiler';
import { PallattuScheduleComponent } from '@pallattu/angular/schedule';
if (!PallattuScheduleComponent || !('ɵcmp' in PallattuScheduleComponent)) {
  throw new Error('Isolated @pallattu/angular/schedule missing Ivy ɵcmp definition');
}
`
  );
  run(process.execPath, ['consumer.mjs'], ngScheduleDir);

  const ngFlowDir = join(consumersDir, 'angular-flow-only');
  mkdirSync(ngFlowDir, { recursive: true });
  writeFileSync(
    join(ngFlowDir, 'package.json'),
    JSON.stringify({ name: 'angular-flow-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/flow'], packed['@pallattu/angular']],
    ngFlowDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'schedule']) {
    assert(
      !existsSync(join(ngFlowDir, 'node_modules', '@pallattu', forbidden)),
      `Flow-only Angular consumer must not install @pallattu/${forbidden}`
    );
  }
  linkAngularPeers(ngFlowDir);
  writeConsumerTsConfig(ngFlowDir);
  writeFileSync(
    join(ngFlowDir, 'consumer.ts'),
    `import { PallattuFlowComponent } from '@pallattu/angular/flow';
const check = PallattuFlowComponent;
void check;
`
  );
  run(TSC_BIN, ['-p', join(ngFlowDir, 'tsconfig.json')], ngFlowDir);
  writeFileSync(
    join(ngFlowDir, 'consumer.mjs'),
    `import '@angular/compiler';
import { PallattuFlowComponent } from '@pallattu/angular/flow';
if (!PallattuFlowComponent || !('ɵcmp' in PallattuFlowComponent)) {
  throw new Error('Isolated @pallattu/angular/flow missing Ivy ɵcmp definition');
}
`
  );
  run(process.execPath, ['consumer.mjs'], ngFlowDir);

  const ngQueryDir = join(consumersDir, 'angular-query-only');
  mkdirSync(ngQueryDir, { recursive: true });
  writeFileSync(
    join(ngQueryDir, 'package.json'),
    JSON.stringify({ name: 'angular-query-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/query'], packed['@pallattu/angular']],
    ngQueryDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'schedule', 'flow']) {
    assert(
      !existsSync(join(ngQueryDir, 'node_modules', '@pallattu', forbidden)),
      `Query-only Angular consumer must not install @pallattu/${forbidden}`
    );
  }
  linkAngularPeers(ngQueryDir);
  writeConsumerTsConfig(ngQueryDir);
  writeFileSync(
    join(ngQueryDir, 'consumer.ts'),
    `import { PallattuQueryComponent } from '@pallattu/angular/query';
const check = PallattuQueryComponent;
void check;
`
  );
  run(TSC_BIN, ['-p', join(ngQueryDir, 'tsconfig.json')], ngQueryDir);
  writeFileSync(
    join(ngQueryDir, 'consumer.mjs'),
    `import '@angular/compiler';
import { PallattuQueryComponent } from '@pallattu/angular/query';
if (!PallattuQueryComponent || !('ɵcmp' in PallattuQueryComponent)) {
  throw new Error('Isolated @pallattu/angular/query missing Ivy ɵcmp definition');
}
`
  );
  run(process.execPath, ['consumer.mjs'], ngQueryDir);

  const ngDiffDir = join(consumersDir, 'angular-diff-only');
  mkdirSync(ngDiffDir, { recursive: true });
  writeFileSync(
    join(ngDiffDir, 'package.json'),
    JSON.stringify({ name: 'angular-diff-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/diff'], packed['@pallattu/angular']],
    ngDiffDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'schedule', 'flow', 'query']) {
    assert(
      !existsSync(join(ngDiffDir, 'node_modules', '@pallattu', forbidden)),
      `Diff-only Angular consumer must not install @pallattu/${forbidden}`
    );
  }
  linkAngularPeers(ngDiffDir);
  writeConsumerTsConfig(ngDiffDir);
  writeFileSync(
    join(ngDiffDir, 'consumer.ts'),
    `import { PallattuDiffComponent } from '@pallattu/angular/diff';
const check = PallattuDiffComponent;
void check;
`
  );
  run(TSC_BIN, ['-p', join(ngDiffDir, 'tsconfig.json')], ngDiffDir);
  writeFileSync(
    join(ngDiffDir, 'consumer.mjs'),
    `import '@angular/compiler';
import { PallattuDiffComponent } from '@pallattu/angular/diff';
if (!PallattuDiffComponent || !('ɵcmp' in PallattuDiffComponent)) {
  throw new Error('Isolated @pallattu/angular/diff missing Ivy ɵcmp definition');
}
`
  );
  run(process.execPath, ['consumer.mjs'], ngDiffDir);

  const ngFormsDir = join(consumersDir, 'angular-forms-only');
  mkdirSync(ngFormsDir, { recursive: true });
  writeFileSync(
    join(ngFormsDir, 'package.json'),
    JSON.stringify({ name: 'angular-forms-only', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed['@pallattu/forms'], packed['@pallattu/angular']],
    ngFormsDir
  );
  for (const forbidden of ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'schedule', 'flow', 'query', 'diff']) {
    assert(
      !existsSync(join(ngFormsDir, 'node_modules', '@pallattu', forbidden)),
      `Forms-only Angular consumer must not install @pallattu/${forbidden}`
    );
  }
  linkAngularPeers(ngFormsDir);
  writeConsumerTsConfig(ngFormsDir);
  writeFileSync(
    join(ngFormsDir, 'consumer.ts'),
    `import { PallattuFormComponent } from '@pallattu/angular/forms';
const check = PallattuFormComponent;
void check;
`
  );
  run(TSC_BIN, ['-p', join(ngFormsDir, 'tsconfig.json')], ngFormsDir);
  writeFileSync(
    join(ngFormsDir, 'consumer.mjs'),
    `import '@angular/compiler';
import { PallattuFormComponent } from '@pallattu/angular/forms';
if (!PallattuFormComponent || !('ɵcmp' in PallattuFormComponent)) {
  throw new Error('Isolated @pallattu/angular/forms missing Ivy ɵcmp definition');
}
`
  );
  run(process.execPath, ['consumer.mjs'], ngFormsDir);

  const ngStudioDir = join(consumersDir, 'angular-consumer');
  mkdirSync(ngStudioDir, { recursive: true });
  writeFileSync(
    join(ngStudioDir, 'package.json'),
    JSON.stringify({ name: 'angular-consumer', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      '--legacy-peer-deps',
      packed['@pallattu/data'],
      packed['@pallattu/layout'],
      packed['@pallattu/charts'],
      packed['@pallattu/table'],
      packed['@pallattu/ingest'],
      packed['@pallattu/schedule'],
      packed['@pallattu/flow'],
      packed['@pallattu/query'],
      packed['@pallattu/diff'],
      packed['@pallattu/forms'],
      packed['@pallattu/deck'],
      packed['@pallattu/angular'],
    ],
    ngStudioDir
  );
  linkAngularPeers(ngStudioDir);
  writeConsumerTsConfig(ngStudioDir);
  writeFileSync(
    join(ngStudioDir, 'consumer.ts'),
    `import { PallattuDeckComponent } from '@pallattu/angular/deck';
import { PallattuTableComponent, PallattuChartComponent, PallattuIngestComponent, PallattuScheduleComponent, PallattuFlowComponent, PallattuQueryComponent, PallattuDiffComponent, PallattuFormComponent } from '@pallattu/angular';
void [PallattuDeckComponent, PallattuTableComponent, PallattuChartComponent, PallattuIngestComponent, PallattuScheduleComponent, PallattuFlowComponent, PallattuQueryComponent, PallattuDiffComponent, PallattuFormComponent];
`
  );
  run(TSC_BIN, ['-p', join(ngStudioDir, 'tsconfig.json')], ngStudioDir);
  writeFileSync(
    join(ngStudioDir, 'consumer.mjs'),
    `import '@angular/compiler';
import { PallattuDeckComponent } from '@pallattu/angular/deck';
import { PallattuTableComponent, PallattuChartComponent, PallattuIngestComponent, PallattuScheduleComponent, PallattuFlowComponent, PallattuQueryComponent, PallattuDiffComponent, PallattuFormComponent } from '@pallattu/angular';
for (const cmp of [PallattuDeckComponent, PallattuTableComponent, PallattuChartComponent, PallattuIngestComponent, PallattuScheduleComponent, PallattuFlowComponent, PallattuQueryComponent, PallattuDiffComponent, PallattuFormComponent]) {
  if (!cmp || !('ɵcmp' in cmp) || !('ɵfac' in cmp)) {
    throw new Error('Packed @pallattu/angular component missing Ivy metadata');
  }
}
`
  );
  run(process.execPath, ['consumer.mjs'], ngStudioDir);

  console.log('[13/13] Verifying independent @pallattu/svelte packed consumers (table-only, charts-only, ingest-only, export-only, studio)...');

  const svelteSubpathChecks = [
    {
      name: 'svelte-table-only',
      pkg: '@pallattu/table',
      subpath: '@pallattu/svelte/table',
      fn: 'pallattuTable',
      forbidden: ['deck', 'charts', 'data', 'layout', 'ingest', 'export'],
      typeSample: `const res = pallattuTable(null as unknown as HTMLElement, { rows: [{ id: '1' }] });`,
      runtimeCall: `pallattuTable({}, { rows: [{ id: '1' }] })`,
    },
    {
      name: 'svelte-charts-only',
      pkg: '@pallattu/charts',
      subpath: '@pallattu/svelte/charts',
      fn: 'pallattuChart',
      forbidden: ['deck', 'table', 'data', 'layout', 'ingest', 'export'],
      typeSample: `const res = pallattuChart(null as unknown as HTMLElement, { type: 'bar', xField: 'x', yField: 'y', data: [{ x: 'A', y: 1 }] });`,
      runtimeCall: `pallattuChart({}, { type: 'bar', xField: 'x', yField: 'y', data: [{ x: 'A', y: 1 }] })`,
    },
    {
      name: 'svelte-ingest-only',
      pkg: '@pallattu/ingest',
      subpath: '@pallattu/svelte/ingest',
      fn: 'pallattuIngest',
      forbidden: ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'export'],
      typeSample: `const res = pallattuIngest(null as unknown as HTMLElement, { schema: { fields: [{ key: 'id', type: 'string', required: true }] } });`,
      runtimeCall: `pallattuIngest({}, { schema: { fields: [{ key: 'id', type: 'string', required: true }] } })`,
    },
    {
      name: 'svelte-export-only',
      pkg: '@pallattu/export',
      subpath: '@pallattu/svelte/export',
      fn: 'pallattuExport',
      forbidden: ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest'],
      typeSample: `const res = pallattuExport(null as unknown as HTMLElement, { defaultFormat: 'pdf' });`,
      runtimeCall: `pallattuExport({}, { defaultFormat: 'pdf' })`,
    },
    {
      name: 'svelte-schedule-only',
      pkg: '@pallattu/schedule',
      subpath: '@pallattu/svelte/schedule',
      fn: 'pallattuSchedule',
      forbidden: ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'export', 'flow'],
      typeSample: `const res = pallattuSchedule(null as unknown as HTMLElement, { resources: [], tasks: [] });`,
      runtimeCall: `pallattuSchedule({}, { resources: [], tasks: [] })`,
    },
    {
      name: 'svelte-flow-only',
      pkg: '@pallattu/flow',
      subpath: '@pallattu/svelte/flow',
      fn: 'pallattuFlow',
      forbidden: ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'export', 'schedule', 'query'],
      typeSample: `const res = pallattuFlow(null as unknown as HTMLElement, { nodes: [], edges: [] });`,
      runtimeCall: `pallattuFlow({}, { nodes: [], edges: [] })`,
    },
    {
      name: 'svelte-query-only',
      pkg: '@pallattu/query',
      subpath: '@pallattu/svelte/query',
      fn: 'pallattuQuery',
      forbidden: ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'export', 'schedule', 'flow', 'diff'],
      typeSample: `const res = pallattuQuery(null as unknown as HTMLElement, { schema: [] });`,
      runtimeCall: `pallattuQuery({}, { schema: [] })`,
    },
    {
      name: 'svelte-diff-only',
      pkg: '@pallattu/diff',
      subpath: '@pallattu/svelte/diff',
      fn: 'pallattuDiff',
      forbidden: ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'export', 'schedule', 'flow', 'query'],
      typeSample: `const res = pallattuDiff(null as unknown as HTMLElement, { diff: { schemaVersion: 1, kind: 'text', oldText: '', newText: '', hunks: [], summary: { added: 0, removed: 0, modified: 0, unchanged: 0, totalChanges: 0 } } });`,
      runtimeCall: `pallattuDiff({}, { diff: { schemaVersion: 1, kind: 'text', oldText: '', newText: '', hunks: [], summary: { added: 0, removed: 0, modified: 0, unchanged: 0, totalChanges: 0 } } })`,
    },
    {
      name: 'svelte-forms-only',
      pkg: '@pallattu/forms',
      subpath: '@pallattu/svelte/forms',
      fn: 'pallattuForm',
      forbidden: ['deck', 'table', 'charts', 'data', 'layout', 'transport', 'ingest', 'export', 'schedule', 'flow', 'query', 'diff'],
      typeSample: `const res = pallattuForm(null as unknown as HTMLElement, { schema: { schemaVersion: 1, fields: [] } });`,
      runtimeCall: `pallattuForm({}, { schema: { schemaVersion: 1, fields: [] } })`,
    },
  ];

  for (const check of svelteSubpathChecks) {
    const dir = join(consumersDir, check.name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ name: check.name, private: true, type: 'module' }, null, 2)
    );
    run(
      'npm',
      ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', packed[check.pkg], packed['@pallattu/svelte']],
      dir
    );
    for (const forbidden of check.forbidden) {
      assert(
        !existsSync(join(dir, 'node_modules', '@pallattu', forbidden)),
        `${check.name} Svelte consumer must not install @pallattu/${forbidden}`
      );
    }
    writeConsumerTsConfig(dir);
    writeFileSync(
      join(dir, 'consumer.ts'),
      `import { ${check.fn} } from '${check.subpath}';
${check.typeSample}
void res;
`
    );
    run(TSC_BIN, ['-p', join(dir, 'tsconfig.json')], dir);
    writeFileSync(
      join(dir, 'consumer.mjs'),
      `import { ${check.fn} } from '${check.subpath}';
const hook = ${check.runtimeCall};
if (!hook || typeof hook !== 'object') {
  throw new Error('Isolated ${check.subpath} SSR check failed');
}
`
    );
    run(process.execPath, ['consumer.mjs'], dir);
  }

  const svelteStudioDir = join(consumersDir, 'svelte-studio');
  mkdirSync(svelteStudioDir, { recursive: true });
  writeFileSync(
    join(svelteStudioDir, 'package.json'),
    JSON.stringify({ name: 'svelte-studio', private: true, type: 'module' }, null, 2)
  );
  run(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      '--legacy-peer-deps',
      packed['@pallattu/data'],
      packed['@pallattu/layout'],
      packed['@pallattu/charts'],
      packed['@pallattu/table'],
      packed['@pallattu/ingest'],
      packed['@pallattu/export'],
      packed['@pallattu/schedule'],
      packed['@pallattu/flow'],
      packed['@pallattu/query'],
      packed['@pallattu/diff'],
      packed['@pallattu/forms'],
      packed['@pallattu/deck'],
      packed['@pallattu/svelte'],
    ],
    svelteStudioDir
  );
  writeConsumerTsConfig(svelteStudioDir);
  writeFileSync(
    join(svelteStudioDir, 'consumer.ts'),
    `import { pallattuDeck } from '@pallattu/svelte/deck';
import { pallattuTable, pallattuChart, pallattuIngest, pallattuExport, pallattuSchedule, pallattuFlow, pallattuQuery, pallattuDiff, pallattuForm } from '@pallattu/svelte';
void [pallattuDeck, pallattuTable, pallattuChart, pallattuIngest, pallattuExport, pallattuSchedule, pallattuFlow, pallattuQuery, pallattuDiff, pallattuForm];
`
  );
  run(TSC_BIN, ['-p', join(svelteStudioDir, 'tsconfig.json')], svelteStudioDir);
  writeFileSync(
    join(svelteStudioDir, 'consumer.mjs'),
    `import { pallattuDeck } from '@pallattu/svelte/deck';
import { pallattuTable, pallattuChart, pallattuIngest, pallattuExport, pallattuSchedule, pallattuFlow, pallattuQuery, pallattuDiff } from '@pallattu/svelte';
for (const fn of [pallattuDeck, pallattuTable, pallattuChart, pallattuIngest, pallattuExport, pallattuSchedule, pallattuFlow, pallattuQuery, pallattuDiff]) {
  if (typeof fn !== 'function') {
    throw new Error('Packed @pallattu/svelte export missing action function');
  }
}
const hook = pallattuDeck({}, { mode: 'view' });
if (!hook || typeof hook !== 'object') {
  throw new Error('Packed @pallattu/svelte/deck SSR check failed');
}
`
  );
  run(process.execPath, ['consumer.mjs'], svelteStudioDir);

  console.log('All packed-package consumer checks passed (transport, ingest, export, table, charts, studio, react, vue, angular, svelte)!');

  if (serveMode) {
    const harnessDir = buildBrowserHarness(consumersDir);
    const mimeTypes = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.cjs': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
    };

    const server = createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const target =
        urlPath === '/table-only.html' ||
        urlPath === '/charts-only.html' ||
        urlPath === '/charts-modular.html' ||
        urlPath === '/studio.html' ||
        urlPath === '/schedule-only.html' ||
        urlPath === '/flow-only.html' ||
        urlPath === '/query-only.html' ||
        urlPath === '/diff-only.html' ||
        urlPath === '/forms-only.html'
          ? join(harnessDir, urlPath.slice(1))
          : join(consumersDir, urlPath.slice(1));
      if (!target.startsWith(consumersDir) || !existsSync(target) || statSync(target).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': mimeTypes[extname(target)] ?? 'application/octet-stream' });
      res.end(readFileSync(target));
    });

    server.listen(port, '127.0.0.1', () => {
      console.log(`Serving isolated packed-consumer browser harness on http://127.0.0.1:${port}/`);
      console.log(`  - http://127.0.0.1:${port}/table-only.html`);
      console.log(`  - http://127.0.0.1:${port}/charts-only.html`);
      console.log(`  - http://127.0.0.1:${port}/charts-modular.html`);
      console.log(`  - http://127.0.0.1:${port}/studio.html`);
      console.log(`  - http://127.0.0.1:${port}/schedule-only.html`);
      console.log(`  - http://127.0.0.1:${port}/flow-only.html`);
      console.log(`  - http://127.0.0.1:${port}/query-only.html`);
      console.log(`  - http://127.0.0.1:${port}/diff-only.html`);
      console.log(`  - http://127.0.0.1:${port}/forms-only.html`);
    });

    const cleanup = () => {
      server.close();
      rmSync(workDir, { recursive: true, force: true });
      process.exit(0);
    };
    process.on('SIGINT', cleanup);
    process.on('SIGTERM', cleanup);
    return;
  }

  rmSync(workDir, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

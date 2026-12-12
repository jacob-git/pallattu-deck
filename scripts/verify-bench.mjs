import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chromium, firefox, webkit } from '@playwright/test';
import { createBenchServer, formatEvidenceMarkdown } from './bench-harness.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    write: false,
    out: join(ROOT, 'docs', 'release-evidence.md'),
    jsonPath: null,
    crossBrowser: process.env.PW_CROSS_BROWSER === '1',
    requireAllBrowsers: false,
    skipA11y: false,
    trials: 3,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--write') opts.write = true;
    else if (arg === '--out' && argv[i + 1]) opts.out = resolve(ROOT, argv[++i]);
    else if (arg === '--json' && argv[i + 1]) opts.jsonPath = resolve(ROOT, argv[++i]);
    else if (arg === '--cross-browser') opts.crossBrowser = true;
    else if (arg === '--require-all-browsers') opts.requireAllBrowsers = true;
    else if (arg === '--skip-a11y') opts.skipA11y = true;
    else if (arg === '--trials' && argv[i + 1]) {
      const n = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(n) && n >= 1) opts.trials = n;
    }
  }
  return opts;
}

function assert(condition, message) {
  if (!condition) throw new Error(`Benchmark verification failed: ${message}`);
}

function roundMs(value) {
  return Number(value.toFixed(1));
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  return roundMs(sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
}

function p95(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return roundMs(sorted[idx]);
}

function measurePaths(label, filePaths) {
  let raw = 0;
  let gzip = 0;
  for (const p of filePaths) {
    assert(existsSync(p), `Missing build artifact: ${p}. Run npm run build first.`);
    const buf = readFileSync(p);
    raw += buf.byteLength;
    gzip += gzipSync(buf).byteLength;
  }
  return {
    label,
    rawKb: (raw / 1024).toFixed(2),
    gzipKb: (gzip / 1024).toFixed(2),
  };
}

function resolveStaticEsGraph(distDir, entryFile) {
  const seen = new Set();
  const stack = [entryFile];
  const files = [];
  while (stack.length > 0) {
    const rel = stack.pop();
    if (!rel || seen.has(rel)) continue;
    seen.add(rel);
    const full = join(distDir, rel);
    assert(existsSync(full), `Missing static import chunk ${full}`);
    files.push(full);
    const text = readFileSync(full, 'utf8');
    const depRe = /(?:import|export)[^;]*?from\s*["']\.\/([^"']+)["']|import\s*["']\.\/([^"']+)["']/g;
    for (const match of text.matchAll(depRe)) {
      const target = match[1] || match[2];
      if (target) stack.push(target);
    }
  }
  return files;
}

function auditBundlesAndFoundations() {
  const foundations = [
    'data',
    'layout',
    'transport',
    'ingest',
    'export',
    'schedule',
    'flow',
    'query',
    'diff',
    'forms',
    'charts',
    'table',
  ].filter((dir) => existsSync(join(ROOT, 'packages', dir, 'package.json')));
  const foundationNames = [];
  for (const dir of foundations) {
    const pkgJson = JSON.parse(readFileSync(join(ROOT, 'packages', dir, 'package.json'), 'utf8'));
    const deps = pkgJson.dependencies ?? {};
    assert(Object.keys(deps).length === 0, `${pkgJson.name} must keep zero dependencies, found ${JSON.stringify(deps)}`);
    foundationNames.push(pkgJson.name);
  }

  const exportDist = join(ROOT, 'packages', 'export', 'dist');
  const exportFiles = existsSync(exportDist) ? readdirSync(exportDist) : [];
  const pptxChunk = exportFiles.find((f) => /^pptx-[^.]+\.js$/.test(f));
  const zipChunk = exportFiles.find((f) => /^zip-[^.]+\.js$/.test(f));

  const bundles = [
    measurePaths('@pallattu/data', [join(ROOT, 'packages/data/dist/index.es.js')]),
    measurePaths('@pallattu/layout', [join(ROOT, 'packages/layout/dist/index.es.js')]),
    measurePaths('@pallattu/transport', [join(ROOT, 'packages/transport/dist/index.es.js')]),
    measurePaths('@pallattu/ingest', [join(ROOT, 'packages/ingest/dist/index.es.js')]),
    measurePaths('@pallattu/export (root)', [join(exportDist, 'index.es.js')]),
    measurePaths('@pallattu/export/pdf', [join(exportDist, 'pdf.es.js')]),
    measurePaths(
      '@pallattu/export/pptx',
      [join(exportDist, 'pptx.es.js'), ...(pptxChunk ? [join(exportDist, pptxChunk)] : [])]
    ),
    ...(zipChunk ? [measurePaths('@pallattu/export (shared zip chunk)', [join(exportDist, zipChunk)])] : []),
    ...(existsSync(join(ROOT, 'packages/schedule/dist/index.es.js'))
      ? [measurePaths('@pallattu/schedule', [join(ROOT, 'packages/schedule/dist/index.es.js')])]
      : []),
    ...(existsSync(join(ROOT, 'packages/flow/dist/index.es.js'))
      ? [measurePaths('@pallattu/flow', [join(ROOT, 'packages/flow/dist/index.es.js')])]
      : []),
    ...(existsSync(join(ROOT, 'packages/query/dist/index.es.js'))
      ? [measurePaths('@pallattu/query', [join(ROOT, 'packages/query/dist/index.es.js')])]
      : []),
    ...(existsSync(join(ROOT, 'packages/diff/dist/index.es.js'))
      ? [measurePaths('@pallattu/diff', [join(ROOT, 'packages/diff/dist/index.es.js')])]
      : []),
    ...(existsSync(join(ROOT, 'packages/forms/dist/index.es.js'))
      ? [measurePaths('@pallattu/forms', [join(ROOT, 'packages/forms/dist/index.es.js')])]
      : []),
    measurePaths(
      '@pallattu/charts (root + chunks)',
      resolveStaticEsGraph(join(ROOT, 'packages/charts/dist'), 'index.es.js')
    ),
    ...[
      'core',
      'pie',
      'kpi',
      'cartesian',
      'horizontal-bar',
      'scatter',
      'analytical',
      'funnel',
      'treemap',
      'bullet',
      'gantt',
      'sankey',
      'geo',
      'gauge',
      'radar',
      'dumbbell',
      'calendar',
      'candlestick',
      'sunburst',
      'facets',
      'canvas',
      'geo-presets',
    ].map((sub) =>
      measurePaths(
        `@pallattu/charts/${sub} (+ chunks)`,
        resolveStaticEsGraph(join(ROOT, 'packages/charts/dist'), `${sub}.es.js`)
      )
    ),
    measurePaths('@pallattu/table', [join(ROOT, 'packages/table/dist/index.es.js')]),
    measurePaths('@pallattu/table/xlsx', [join(ROOT, 'packages/table/dist/xlsx.es.js')]),
    measurePaths('@pallattu/deck', [join(ROOT, 'packages/deck/dist/index.es.js')]),
    measurePaths('@pallattu/deck/style.css', [join(ROOT, 'packages/deck/dist/pallattu-deck.css')]),
    measurePaths('@pallattu/react', [join(ROOT, 'packages/react/dist/index.es.js')]),
    measurePaths('@pallattu/vue', [join(ROOT, 'packages/vue/dist/index.es.js')]),
    measurePaths('@pallattu/angular', [join(ROOT, 'packages/angular/dist/index.js')]),
    measurePaths('@pallattu/svelte', [join(ROOT, 'packages/svelte/dist/index.es.js')]),
  ];

  const demoAssetsDir = join(ROOT, 'dist-demo', 'assets');
  let demoBuild = { maxChunkName: 'not built', maxChunkKb: '0.00', maxChunkGzipKb: '0.00' };
  if (existsSync(demoAssetsDir)) {
    let maxBytes = 0;
    let maxName = '';
    let maxGzip = 0;
    for (const file of readdirSync(demoAssetsDir)) {
      if (!file.endsWith('.js')) continue;
      const buf = readFileSync(join(demoAssetsDir, file));
      if (buf.byteLength > maxBytes) {
        maxBytes = buf.byteLength;
        maxName = file;
        maxGzip = gzipSync(buf).byteLength;
      }
    }
    assert(maxBytes < 500 * 1024, `Demo JS chunk ${maxName} exceeds 500 kB (${(maxBytes / 1024).toFixed(2)} kB)`);
    demoBuild = {
      maxChunkName: maxName,
      maxChunkKb: (maxBytes / 1024).toFixed(2),
      maxChunkGzipKb: (maxGzip / 1024).toFixed(2),
    };
  }

  return { foundationNames, bundles, demoBuild };
}

async function runPerformanceSuite(url, trials) {
  const browser = await chromium.launch({ headless: true });
  const browserLabel = `Chromium ${browser.version()}`;
  const pageErrors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') pageErrors.push(msg.text());
    });

    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.__PALLATTU_BENCH__));

    const canvasRaw = await page.evaluate((t) => window.__PALLATTU_BENCH__.runCanvas100kBench({ trials: t }), trials);
    const tableRaw = await page.evaluate((t) => window.__PALLATTU_BENCH__.runTable100kBench({ trials: t }), trials);
    const wideRaw = await page.evaluate((t) => window.__PALLATTU_BENCH__.runWideTable120ColsBench({ trials: t }), trials);
    const studioRaw = await page.evaluate((t) => window.__PALLATTU_BENCH__.runStudioDashboardBench({ trials: t }), trials);

    const benchmarks = {
      canvas100k: {
        initMedianMs: median(canvasRaw.initMs),
        initP95Ms: p95(canvasRaw.initMs),
        hoverMedianMs: median(canvasRaw.hoverMs),
        hoverP95Ms: p95(canvasRaw.hoverMs),
        zoomMedianMs: median(canvasRaw.zoomMs),
        zoomP95Ms: p95(canvasRaw.zoomMs),
        canvasCount: canvasRaw.canvasCount,
        svgNodeCount: canvasRaw.svgNodeCount,
      },
      table100k: {
        initMedianMs: median(tableRaw.initMs),
        initP95Ms: p95(tableRaw.initMs),
        scrollMedianMs: median(tableRaw.scroll10JumpsMs),
        scrollP95Ms: p95(tableRaw.scroll10JumpsMs),
        sortMedianMs: median(tableRaw.sortMs),
        sortP95Ms: p95(tableRaw.sortMs),
        filterMedianMs: median(tableRaw.filterMs),
        filterP95Ms: p95(tableRaw.filterMs),
        maxRenderedRows: tableRaw.maxRenderedRows,
      },
      wide120: {
        initMedianMs: median(wideRaw.initMs),
        initP95Ms: p95(wideRaw.initMs),
        hScrollMedianMs: median(wideRaw.hScrollMs),
        hScrollP95Ms: p95(wideRaw.hScrollMs),
        maxRenderedHeaders: wideRaw.maxRenderedHeaders,
      },
      studio: {
        initMedianMs: median(studioRaw.initMs),
        initP95Ms: p95(studioRaw.initMs),
        crossFilterMedianMs: median(studioRaw.crossFilterMs),
        crossFilterP95Ms: p95(studioRaw.crossFilterMs),
        leakedRoots: studioRaw.leakedRoots,
      },
    };

    assert(pageErrors.length === 0, `Benchmark console/page errors: ${pageErrors.join(' | ')}`);
    assert(benchmarks.canvas100k.canvasCount >= 1, 'Expected at least 1 <canvas> plot layer');
    assert(benchmarks.canvas100k.initMedianMs < 2500, `Canvas 100K init too slow: ${benchmarks.canvas100k.initMedianMs}ms`);
    assert(
      benchmarks.table100k.maxRenderedRows > 5 && benchmarks.table100k.maxRenderedRows < 60,
      `Table 100K rendered DOM rows out of bounds: ${benchmarks.table100k.maxRenderedRows}`
    );
    assert(benchmarks.table100k.scrollMedianMs < 1500, `Table 100K scroll too slow: ${benchmarks.table100k.scrollMedianMs}ms`);
    assert(benchmarks.table100k.sortMedianMs < 3000, `Table 100K sort too slow: ${benchmarks.table100k.sortMedianMs}ms`);
    assert(benchmarks.table100k.filterMedianMs < 2500, `Table 100K filter too slow: ${benchmarks.table100k.filterMedianMs}ms`);
    assert(benchmarks.wide120.maxRenderedHeaders < 35, `Wide 120-col headers not virtualized: ${benchmarks.wide120.maxRenderedHeaders}`);
    assert(benchmarks.studio.leakedRoots === 0, `Detected leaked .pd-root nodes after remount: ${benchmarks.studio.leakedRoots}`);

    return { browserLabel, benchmarks };
  } finally {
    await browser.close();
  }
}

async function measureContrast(page, selector, assumedDark) {
  return page.evaluate(
    ({ sel, dark }) => {
      const el = document.querySelector(sel);
      if (!el) return 0;
      const parse = (raw) => {
        const m = raw.match(/rgba?\(([^)]+)\)/);
        if (!m) return [0, 0, 0, 0];
        const p = m[1].split(',').map((v) => Number.parseFloat(v.trim()));
        return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, p[3] ?? 1];
      };
      const blend = (fg, bg) => {
        const a = fg[3];
        return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a)];
      };
      const lum = (rgb) => {
        const c = rgb.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      };
      let bg = dark ? [15, 23, 42] : [255, 255, 255];
      const chain = [];
      for (let cur = el; cur; cur = cur.parentElement) chain.push(cur);
      chain.reverse();
      for (const node of chain) {
        const parsed = parse(getComputedStyle(node).backgroundColor);
        if (parsed[3] > 0) bg = blend(parsed, bg);
      }
      const fgRaw = parse(getComputedStyle(el).color);
      const fg = fgRaw[3] < 1 ? blend(fgRaw, bg) : fgRaw.slice(0, 3);
      const l1 = lum(fg);
      const l2 = lum(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    },
    { sel: selector, dark: assumedDark }
  );
}

async function verifyA11yBrowser(name, launcher, url, required) {
  let browser;
  try {
    browser = await launcher.launch({ headless: true });
  } catch (err) {
    if (name !== 'Chromium' && !required) {
      return {
        browser: name,
        version: 'not installed',
        status: 'Skipped (binary not installed)',
        table: '-',
        charts: '-',
        studio: '-',
        contrastLight: '-',
        contrastDark: '-',
        consoleErrors: 0,
      };
    }
    throw err;
  }

  const version = browser.version();
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(url, { waitUntil: 'load' });
    await page.evaluate(() => window.__PALLATTU_BENCH__.mountA11yFixtures());

    // 1. Standalone Table ARIA + keyboard sort + row selection
    const grid = page.locator('#a11y-table [role="grid"]');
    const rowCount = await grid.getAttribute('aria-rowcount');
    const colCount = await grid.getAttribute('aria-colcount');
    assert(rowCount === '21' && colCount === '5', `Unexpected table ARIA counts: ${rowCount}x${colCount}`);
    const revHeader = grid.locator('[role="columnheader"][data-pt-sort-key="revenue"]');
    await revHeader.focus();
    await page.keyboard.press('Enter');
    assert((await revHeader.getAttribute('aria-sort')) === 'ascending', 'Keyboard Enter did not sort revenue header');
    await grid.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    const firstRowSelected = await grid.locator('.pt-table-viewport [role="row"]').first().getAttribute('aria-selected');
    assert(firstRowSelected === 'true', 'Keyboard Space did not select focused table row');

    // 2. Standalone Chart ARIA + keyboard activation
    const chartSvg = page.locator('#a11y-chart svg[role="img"]');
    const chartTitle = (await chartSvg.locator('title').textContent())?.trim() ?? '';
    const chartDesc = (await chartSvg.locator('desc').textContent())?.trim() ?? '';
    assert(chartTitle.length > 0 && chartDesc.length > 0, 'Chart missing accessible title or desc');
    const firstBar = chartSvg.locator('rect[role="button"][tabindex="0"]').first();
    await firstBar.focus();
    await page.keyboard.press('Enter');
    const selectedCat = await page.evaluate(() => window.__CHART_SELECTED__);
    assert(selectedCat === 'North', `Keyboard Enter on chart bar expected North, got ${String(selectedCat)}`);

    // 3. Studio Edit mode focus/Escape + Light/Dark contrast
    const kpiCard = page.locator('#a11y-studio section.pd-widget[data-widget-id="a11y-kpi"]');
    await kpiCard.focus();
    await page.keyboard.press('Enter');
    assert(await page.locator('#a11y-studio .pd-inspector').isVisible(), 'Inspector did not open on Enter');
    await page.keyboard.press('Escape');
    assert(await page.locator('#a11y-studio .pd-inspector').isHidden(), 'Inspector did not close on Escape');
    const restoredWidgetFocus = await page.evaluate(
      () => document.activeElement?.getAttribute('data-widget-id') === 'a11y-kpi'
    );
    assert(restoredWidgetFocus, 'Escape from inspector did not restore focus to widget card');

    const ratioLight = await measureContrast(page, '#a11y-studio .pd-toolbar-title', false);
    assert(ratioLight >= 4.5, `Light mode contrast below 4.5: ${ratioLight.toFixed(2)}`);
    await page.evaluate(() => window.__PALLATTU_BENCH__.setStudioTheme('dark'));
    const ratioDark = await measureContrast(page, '#a11y-studio .pd-toolbar-title', true);
    assert(ratioDark >= 4.5, `Dark mode contrast below 4.5: ${ratioDark.toFixed(2)}`);

    assert(errors.length === 0, `A11y console errors in ${name}: ${errors.join(' | ')}`);
    return {
      browser: name,
      version,
      status: 'Passed',
      table: 'Passed (grid/sort/select)',
      charts: 'Passed (img/title/Enter)',
      studio: 'Passed (Escape focus)',
      contrastLight: `${ratioLight.toFixed(1)}:1`,
      contrastDark: `${ratioDark.toFixed(1)}:1`,
      consoleErrors: 0,
    };
  } finally {
    await browser.close();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { foundationNames, bundles, demoBuild } = auditBundlesAndFoundations();
  const server = await createBenchServer(ROOT);

  try {
    const { browserLabel, benchmarks } = await runPerformanceSuite(server.url, opts.trials);
    const accessibility = [];
    if (!opts.skipA11y) {
      const targets = [['Chromium', chromium]];
      if (opts.crossBrowser) {
        targets.push(['Firefox', firefox], ['WebKit', webkit]);
      }
      for (const [name, launcher] of targets) {
        accessibility.push(await verifyA11yBrowser(name, launcher, server.url, opts.requireAllBrowsers));
      }
    }

    let gitRevision = 'unknown';
    try {
      gitRevision = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    } catch {
      // ignore outside git checkouts
    }

    const report = {
      generatedAt: new Date().toISOString(),
      gitRevision,
      nodeVersion: process.version,
      platform: `${process.platform}-${process.arch}`,
      browserLabel,
      trials: opts.trials,
      foundationNames,
      bundles,
      demoBuild,
      benchmarks,
      accessibility,
    };

    const markdown = formatEvidenceMarkdown(report);
    if (opts.write) {
      mkdirSync(dirname(opts.out), { recursive: true });
      writeFileSync(opts.out, markdown, 'utf8');
      console.log(`Wrote release evidence report to ${opts.out}`);
    }
    if (opts.jsonPath) {
      mkdirSync(dirname(opts.jsonPath), { recursive: true });
      writeFileSync(opts.jsonPath, JSON.stringify(report, null, 2), 'utf8');
      console.log(`Wrote raw benchmark JSON to ${opts.jsonPath}`);
    }

    console.log(
      [
        `Pallattu Benchmark Summary (${browserLabel}, ${opts.trials} trials):`,
        `  100K Canvas Scatter -> init ${benchmarks.canvas100k.initMedianMs}ms, hover ${benchmarks.canvas100k.hoverMedianMs}ms, zoom ${benchmarks.canvas100k.zoomMedianMs}ms`,
        `  100K x 8 Table      -> init ${benchmarks.table100k.initMedianMs}ms, scroll ${benchmarks.table100k.scrollMedianMs}ms (${benchmarks.table100k.maxRenderedRows} DOM rows), sort ${benchmarks.table100k.sortMedianMs}ms, filter ${benchmarks.table100k.filterMedianMs}ms`,
        `  120-Col Virtual     -> init ${benchmarks.wide120.initMedianMs}ms (${benchmarks.wide120.maxRenderedHeaders} DOM headers), hScroll ${benchmarks.wide120.hScrollMedianMs}ms`,
        `  Studio 6-Widget     -> init ${benchmarks.studio.initMedianMs}ms, cross-filter ${benchmarks.studio.crossFilterMedianMs}ms, leakedRoots ${benchmarks.studio.leakedRoots}`,
        `  Demo max chunk      -> ${demoBuild.maxChunkName} (${demoBuild.maxChunkKb} kB raw / ${demoBuild.maxChunkGzipKb} kB gzip)`,
        ...accessibility.map((a) => `  A11y [${a.browser} ${a.version}]: ${a.status} (contrast ${a.contrastLight} light, ${a.contrastDark} dark)`),
      ].join('\n')
    );
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

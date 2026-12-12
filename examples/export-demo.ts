import {
  PallattuExport,
  buildExportDocumentFromDeckSnapshot,
  createExportDocument,
  registerPallattuExportElement,
  type DeckExportSnapshot,
  type ExportDocument,
  type PallattuExportElement,
} from '@pallattu/export';
import { exportPdfAsync, downloadPdfAsync, type PdfTrueTypeFontInput } from '@pallattu/export/pdf';
import { exportPptx, downloadPptx } from '@pallattu/export/pptx';
import type { ExportChartType } from '@pallattu/export';

let initialized = false;

function buildCanvasChartDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 180;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.clearRect(0, 0, 480, 180);
  const bars = [
    { label: 'Q1', val: 68 },
    { label: 'Q2', val: 92 },
    { label: 'Q3', val: 114 },
    { label: 'Q4', val: 138 },
  ];
  ctx.font = '12px system-ui, sans-serif';
  bars.forEach((b, idx) => {
    const x = 44 + idx * 105;
    const h = b.val;
    const y = 148 - h;
    ctx.fillStyle = idx === 3 ? '#2563eb' : '#60a5fa';
    ctx.fillRect(x, y, 56, h);
    ctx.fillStyle = '#475569';
    ctx.fillText(b.label, x + 18, 166);
  });
  return canvas.toDataURL('image/png');
}

const SAMPLE_VECTOR_SVG = `<svg width="520" height="170" viewBox="0 0 520 170">
  <rect x="0" y="0" width="520" height="170" rx="8" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1" />
  <path d="M 40 30 C 190 30, 290 70, 440 70 L 440 120 C 290 120, 190 80, 40 80 Z" fill="#2563eb" fill-opacity="0.38" />
  <rect x="24" y="26" width="16" height="92" rx="3" fill="#2563eb" />
  <rect x="440" y="64" width="16" height="62" rx="3" fill="#10b981" />
  <text x="50" y="58" font-size="11" font-weight="600" fill="#0f172a">Enterprise Pipeline ($2.4M)</text>
  <text x="432" y="99" text-anchor="end" font-size="11" font-weight="600" fill="#0f172a">Closed Won ($1.9M)</text>
</svg>`;

function createSampleExportDocument(): ExportDocument {
  const chartDataUrl = buildCanvasChartDataUrl();
  return createExportDocument({
    title: 'Quarterly Revenue & Margin Pack',
    subtitle: 'Q4 Operating Review',
    author: 'Pallattu Export Demo',
    createdAt: '2026-12-09T20:00:00Z',
    page: { pdfSize: 'letter', slideAspect: '16:9', showPageNumbers: true, footerText: 'Sample Financial Pack' },
    sections: [
      {
        title: 'Executive Highlights',
        subtitle: 'Consolidated revenue and margin performance',
        blocks: [
          {
            type: 'kpiRow',
            items: [
              { label: 'Net Revenue', value: '$4.2M', delta: '+14%', tone: 'positive' },
              { label: 'Gross Margin', value: '71.4%', delta: '+1.8 pts', tone: 'positive' },
              { label: 'Net Retention', value: '114%', delta: '+2.0 pts', tone: 'positive' },
            ],
          },
          {
            type: 'text',
            variant: 'callout',
            tone: 'positive',
            text: 'Enterprise expansion drove Q4 performance ahead of plan across all regions.',
          },
          {
            type: 'chart',
            chartType: 'column',
            title: 'Quarterly Revenue vs Target ($K)',
            categories: ['Q1', 'Q2', 'Q3', 'Q4'],
            series: [
              { name: 'Actual', values: [920, 1080, 1180, 1420], color: '#2563eb' },
              { name: 'Target', values: [880, 1000, 1120, 1300], color: '#10b981' },
            ],
            showDataLabels: true,
            valueFormat: '$#,##0',
            alt: 'Quarterly actual versus target revenue bar chart',
            caption: 'Native editable PowerPoint <c:chart> with embedded worksheet & vector PDF fallback',
          },
          {
            type: 'svg',
            markup: SAMPLE_VECTOR_SVG,
            widthPx: 520,
            heightPx: 170,
            alt: 'Enterprise pipeline conversion flow',
            caption: 'Native SVG vector flow rendered directly as PDF paths & DrawingML shapes',
          },
          ...(chartDataUrl
            ? [
                {
                  type: 'image' as const,
                  dataUrl: chartDataUrl,
                  mimeType: 'image/png' as const,
                  widthPx: 480,
                  heightPx: 180,
                  alt: 'Quarterly revenue bar chart',
                  caption: 'Canvas RGBA chart snapshot embedded directly into PPTX and PDF',
                },
              ]
            : []),
          {
            type: 'table',
            caption: 'Regional Breakdown',
            columns: [
              { key: 'region', label: 'Region', align: 'left', widthRatio: 2 },
              { key: 'revenue', label: 'Revenue', align: 'right', format: 'currency', widthRatio: 1 },
              { key: 'share', label: 'Share', align: 'right', format: 'percent', widthRatio: 1 },
            ],
            rows: [
              { region: 'North America', revenue: 2400000, share: 0.571 },
              { region: 'Europe', revenue: 1200000, share: 0.286 },
              { region: 'Asia-Pacific', revenue: 600000, share: 0.143 },
            ],
            totalsRow: { region: 'Total', revenue: 4200000, share: 1 },
          },
        ],
      },
    ],
  });
}

const SAMPLE_DECK_SNAPSHOT: DeckExportSnapshot = {
  id: 'sales-ops-deck',
  title: 'Sales Operations Overview',
  subtitle: 'Adapted from Dashboard Snapshot',
  activePageId: 'p-exec',
  activeFilters: [
    { field: 'region', label: 'Region', value: ['North America', 'EMEA'] },
    { field: 'segment', label: 'Segment', value: 'Enterprise' },
  ],
  pages: [{ id: 'p-exec', title: 'Executive View', subtitle: 'Reading-order layout' }],
  widgets: [
    {
      id: 'w-table',
      title: 'Top Accounts',
      type: 'table',
      pageId: 'p-exec',
      position: { x: 0, y: 2, w: 12, h: 4 },
      table: {
        columns: [
          { key: 'account', label: 'Account' },
          { key: 'arr', label: 'ARR', align: 'right', format: 'currency' },
        ],
        rows: [
          { account: 'Northwind Traders', arr: 420000 },
          { account: 'Contoso Enterprise', arr: 315000 },
        ],
        totalsRow: { account: 'Total', arr: 735000 },
      },
    },
    {
      id: 'w-kpi-1',
      title: 'Pipeline',
      type: 'kpi',
      pageId: 'p-exec',
      position: { x: 0, y: 0, w: 4, h: 2 },
      kpi: { value: '$14.8M', delta: '+18%', tone: 'positive' },
    },
    {
      id: 'w-kpi-2',
      title: 'Win Rate',
      type: 'kpi',
      pageId: 'p-exec',
      position: { x: 4, y: 0, w: 4, h: 2 },
      kpi: { value: '34.2%', delta: '+2.4 pts', tone: 'positive' },
    },
  ],
};

export function initStandaloneExport(): void {
  if (initialized) return;
  const panelMount = document.getElementById('export-panel-mount');
  const previewFrame = document.getElementById('export-print-preview-frame') as HTMLIFrameElement | null;
  const adapterMount = document.getElementById('export-adapter-mount');
  const wcMount = document.getElementById('export-wc-mount');
  if (!panelMount || !adapterMount || !wcMount) return;

  initialized = true;
  registerPallattuExportElement();

  const sampleDoc = createSampleExportDocument();

  new PallattuExport(panelMount, {
    document: sampleDoc,
    defaultFormat: 'pptx',
    onPrintPreview: (html) => {
      if (previewFrame) {
        previewFrame.hidden = false;
        previewFrame.srcdoc = html;
      }
    },
    onServerExport: async ({ format, signal }) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          resolve({ jobId: `job-${format}-demo`, message: `Server job job-${format}-demo ready.` });
        }, 900);
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            const err = new Error('Server export cancelled');
            err.name = 'AbortError';
            reject(err);
          },
          { once: true }
        );
      }),
  });

  // Card 2: Deck Snapshot Adapter preview + instant export checks
  const adapted = buildExportDocumentFromDeckSnapshot(SAMPLE_DECK_SNAPSHOT, { scope: 'activePage' });
  const adapterControls = document.createElement('div');
  adapterControls.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;';
  const btnPptx = document.createElement('button');
  btnPptx.type = 'button';
  btnPptx.className = 'btn btn-sm';
  btnPptx.id = 'btn-adapter-pptx';
  btnPptx.textContent = 'Build Adapted PPTX';
  const btnPdf = document.createElement('button');
  btnPdf.type = 'button';
  btnPdf.className = 'btn btn-sm';
  btnPdf.id = 'btn-adapter-pdf';
  btnPdf.textContent = 'Build Adapted PDF';
  const adapterStatus = document.createElement('span');
  adapterStatus.id = 'adapter-export-status';
  adapterStatus.style.cssText = 'font-size:12px;color:var(--pd-text-muted);align-self:center;';
  adapterStatus.setAttribute('role', 'status');
  adapterStatus.setAttribute('aria-live', 'polite');

  btnPptx.addEventListener('click', () => {
    const res = exportPptx(adapted);
    adapterStatus.textContent = `Adapted PPTX built: ${res.bytes.byteLength} bytes (${res.pageCount} slides).`;
  });
  btnPdf.addEventListener('click', async () => {
    const res = await exportPdfAsync(adapted);
    adapterStatus.textContent = `Adapted PDF built: ${res.bytes.byteLength} bytes (${res.pageCount} pages).`;
  });

  const pre = document.createElement('pre');
  pre.id = 'adapter-doc-preview';
  pre.style.cssText =
    'margin:0;padding:10px;border-radius:8px;background:var(--pd-surface-subtle);border:1px solid var(--pd-border);font-size:12px;overflow:auto;max-height:220px;';
  pre.textContent = JSON.stringify(
    {
      title: adapted.title,
      sections: adapted.sections.map((s) => ({
        title: s.title,
        blockTypes: s.blocks.map((b) => b.type),
      })),
    },
    null,
    2
  );

  adapterControls.append(btnPptx, btnPdf, adapterStatus);
  adapterMount.replaceChildren(adapterControls, pre);

  // Card 3: Declarative <pallattu-export> Web Component
  const el = document.createElement('pallattu-export') as PallattuExportElement;
  el.id = 'export-wc-demo';
  el.setAttribute('format', 'pdf');
  const script = document.createElement('script');
  script.type = 'application/json';
  script.textContent = JSON.stringify(adapted);
  el.appendChild(script);
  wcMount.replaceChildren(el);

  mountNativeChartExportDemo();
}

function mountNativeChartExportDemo(): void {
  const kindSel = document.getElementById('export-chart-kind') as HTMLSelectElement | null;
  const labelsChk = document.getElementById('export-chart-labels') as HTMLInputElement | null;
  const fontInput = document.getElementById('export-ttf-input') as HTMLInputElement | null;
  const statusEl = document.getElementById('export-native-chart-status');
  if (!kindSel || !statusEl) return;

  let uploadedFont: PdfTrueTypeFontInput | null = null;
  fontInput?.addEventListener('change', async () => {
    const file = fontInput.files?.[0];
    if (!file) {
      uploadedFont = null;
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    uploadedFont = { family: file.name.replace(/\.ttf$/i, '') || 'CustomTTF', data: bytes };
    statusEl.textContent = `Loaded TrueType font "${uploadedFont.family}" (${(bytes.byteLength / 1024).toFixed(1)} kB) for Unicode PDF subsetting.`;
  });

  const buildDoc = (): ExportDocument => {
    const chartType = (kindSel.value as ExportChartType) || 'column';
    const showDataLabels = labelsChk?.checked ?? true;
    const isScatter = chartType === 'scatter';
    const isSingleSeries = chartType === 'pie' || chartType === 'doughnut';

    return createExportDocument({
      title: 'Executive Chart & Unicode Brief',
      subtitle: 'Q1-Q4 Revenue & Plan Analysis (EUR / JPY / USD)',
      page: { slideAspect: '16:9', pdfSize: 'letter', showPageNumbers: true },
      sections: [
        {
          title: 'Native Chart Output',
          blocks: [
            {
              type: 'chart',
              chartType,
              title: 'Quarterly Bookings vs Plan ($K)',
              ...(isScatter ? {} : { categories: ['Q1', 'Q2', 'Q3', 'Q4'] }),
              series: [
                {
                  name: 'Bookings',
                  values: [420, 560, 690, 840],
                  ...(isScatter ? { xValues: [10, 20, 30, 40] } : {}),
                  color: '#2563eb',
                },
                ...(!isSingleSeries
                  ? [
                      {
                        name: 'Plan',
                        values: [400, 500, 620, 760],
                        ...(isScatter ? { xValues: [10, 20, 30, 40] } : {}),
                        color: '#10b981',
                      },
                    ]
                  : []),
              ],
              showDataLabels,
              valueFormat: '$#,##0',
              alt: 'Quarterly bookings versus plan chart',
            },
            {
              type: 'text',
              variant: 'callout',
              tone: 'info',
              text: 'Multi-region billing note: EUR / GBP / Tokyo / Zurich summaries support optional .ttf font embedding in PDF.',
            },
          ],
        },
      ],
    });
  };

  const pptxBtn = document.getElementById('btn-export-native-pptx') as HTMLButtonElement | null;
  if (pptxBtn) {
    pptxBtn.addEventListener('click', () => {
      const artifact = downloadPptx(buildDoc(), { slideAspect: '16:9', includeCoverSlide: true });
      statusEl.textContent = `Downloaded ${artifact.fileName} (${(artifact.bytes.byteLength / 1024).toFixed(1)} kB, ${artifact.pageCount} slides) with embedded <c:chart> XML + .xlsx sheet.`;
    });
    pptxBtn.disabled = false;
    delete pptxBtn.dataset.exportPending;
  }

  const pdfBtn = document.getElementById('btn-export-native-pdf') as HTMLButtonElement | null;
  if (pdfBtn) {
    pdfBtn.addEventListener('click', async () => {
      const artifact = await downloadPdfAsync(
        buildDoc(),
        uploadedFont ? { fonts: [uploadedFont] } : {}
      );
      const fontNote = uploadedFont ? `with embedded ${uploadedFont.family} TTF subset` : 'using standard Helvetica metrics';
      statusEl.textContent = `Downloaded ${artifact.fileName} (${(artifact.bytes.byteLength / 1024).toFixed(1)} kB, ${artifact.pageCount} pages) ${fontNote}.`;
    });
    pdfBtn.disabled = false;
    delete pdfBtn.dataset.exportPending;
  }
}

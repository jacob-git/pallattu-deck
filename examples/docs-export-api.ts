import type { DocPage } from './docs-types.js';

export const EXPORT_API_PAGES: DocPage[] = [
  {
    id: 'export-api',
    title: 'Export API (@pallattu/export)',
    category: 'API Reference',
    summary:
      'Zero-dependency isomorphic SDK for instant OpenXML .pptx and ISO 32000 .pdf generation, print-ready HTML output, ExportDocument v1 validation, PallattuExport UI, and <pallattu-export>.',
    keywords: [
      'export',
      'pptx',
      'pdf',
      'print',
      'ExportDocument',
      'createExportDocument',
      'validateExportDocument',
      'PallattuExport',
      'pallattu-export',
      'buildExportDocumentFromDeckSnapshot',
    ],
    sections: [
      {
        id: 'export-quickstart',
        heading: 'Quick Start (Instant PPTX, PDF & Print HTML)',
        paragraphs: [
          'Install @pallattu/export standalone with zero runtime dependencies and zero imports from sibling @pallattu/* packages. Use @pallattu/export/pptx or @pallattu/export/pdf subpaths to keep client bundles minimal.',
        ],
        codeTabs: [
          {
            label: 'PPTX & PDF',
            language: 'ts',
            content: `import { createExportDocument } from '@pallattu/export';
import { exportPptx, downloadPptx } from '@pallattu/export/pptx';
import { buildExportPrintHtml, exportPdfAsync, downloadPdfAsync } from '@pallattu/export/pdf';

const doc = createExportDocument({
  title: 'Quarterly Revenue Summary',
  page: { pdfSize: 'letter', slideAspect: '16:9', showPageNumbers: true },
  sections: [
    {
      title: 'Executive Highlights',
      blocks: [
        { type: 'kpiRow', items: [{ label: 'Revenue', value: '$4.2M', delta: '+14%', tone: 'positive' }] },
        { type: 'text', variant: 'paragraph', text: 'All operating units exceeded Q4 plan.' },
      ],
    },
  ],
});

const pptx = exportPptx(doc);
const pdf = await exportPdfAsync(doc);
const printHtml = buildExportPrintHtml(doc);
console.log(pptx.pageCount, pdf.pageCount, printHtml.length);`,
          },
          {
            label: 'Validation & JSON',
            language: 'ts',
            content: `import {
  parseExportDocument,
  serializeExportDocument,
  validateExportDocument,
} from '@pallattu/export';

const check = validateExportDocument(doc, { strictSerializable: true });
if (check.valid) {
  const json = serializeExportDocument(doc, { encodeBinaryMedia: true });
  const restored = parseExportDocument(json);
  console.log(restored.valid, restored.document?.title);
}`,
          },
        ],
      },
      {
        id: 'export-schema-table',
        heading: 'ExportDocument v1 Schema & Validation',
        table: {
          headers: ['Symbol', 'Kind', 'Purpose'],
          rows: [
            ['createExportDocument(input)', 'function', 'Applies version: 1, validates, and deep-clones an ExportDocument'],
            ['validateExportDocument(input, options?)', 'function', 'Validates schema paths, media serializability, and credential absence'],
            ['assertValidExportDocument(input, options?)', 'function', 'Returns validated ExportDocument or throws ExportValidationError'],
            ['prepareSerializableExportDocument(doc)', 'function', 'Encodes Uint8Array image buffers to base64 data URLs without mutating input'],
            ['serializeExportDocument(doc, options?)', 'function', 'Validates strict serializability and returns JSON string'],
            ['parseExportDocument(json, options?)', 'function', 'Safely parses JSON and validates the resulting ExportDocument'],
          ],
        },
      },
    ],
  },
  {
    id: 'export-pptx-pdf-api',
    title: 'PPTX & PDF Writers',
    category: 'API Reference',
    summary:
      'Direct ECMA-376 OpenXML .pptx and ISO 32000 .pdf generation in browsers and Node.js, plus @page print-ready HTML composition.',
    keywords: [
      'exportPptx',
      'downloadPptx',
      'exportPdf',
      'exportPdfAsync',
      'downloadPdf',
      'downloadPdfAsync',
      'buildExportPrintHtml',
      'SMask',
    ],
    sections: [
      {
        id: 'pptx-writer',
        heading: 'OpenXML Presentation Writer (@pallattu/export/pptx)',
        paragraphs: [
          'Builds native editable slides with headings, paragraphs, bullets, callouts, KPI cards, native <a:tbl> tables with continuation-slide splitting and repeated headers, embedded PNG/JPEG media with alt text, and speaker notes. Uses cross-platform font stacks and generous cell padding for PowerPoint, Keynote, LibreOffice Impress, and Google Slides.',
        ],
        table: {
          headers: ['Export', 'Signature', 'Behavior'],
          rows: [
            ['exportPptx', '(doc, options?) => ExportArtifact', 'Returns self-contained .pptx Uint8Array and slide count in Browser or Node'],
            ['downloadPptx', '(doc, options?) => ExportArtifact', 'Triggers instant browser .pptx download (throws clear error in Node)'],
            ['PPTX_CAPABILITIES', 'ExportFormatCapabilities', '{ format: "pptx", standard: "ECMA-376", runtime: "isomorphic" }'],
          ],
        },
      },
      {
        id: 'pdf-writer',
        heading: 'ISO 32000 PDF & Print HTML (@pallattu/export/pdf)',
        paragraphs: [
          'exportPdf() writes a binary PDF 1.4 document with exact byte-offset xref tables, /Outlines bookmarks, Letter/A4 sizing, multi-page tables, and JPEG/RGB/Indexed PNG images. exportPdfAsync() / downloadPdfAsync() also decode RGBA PNG alpha channels via DecompressionStream into PDF /SMask streams for transparent <canvas> charts.',
          'The direct PDF writer uses standard Helvetica (/WinAnsiEncoding) fonts for minimal bundle size. For CJK, Arabic, or RTL scripts, use buildExportPrintHtml() with browser Print-to-PDF or route to @pallattu/export/node Chromium rendering.',
        ],
        table: {
          headers: ['Export', 'Signature', 'Behavior'],
          rows: [
            ['exportPdf', '(doc, options?) => ExportArtifact', 'Synchronous ISO 32000 PDF byte generator'],
            ['exportPdfAsync', '(doc, options?) => Promise<ExportArtifact>', 'Async PDF generator supporting RGBA PNG /SMask transparency'],
            ['downloadPdf / downloadPdfAsync', '(doc, options?) => ExportArtifact | Promise<ExportArtifact>', 'Triggers instant browser .pdf download'],
            ['buildExportPrintHtml', '(doc, options?) => string', 'Emits accessible HTML5 with @page rules, print-color-adjust: exact, and sanitized SVGs'],
          ],
        },
      },
    ],
  },
  {
    id: 'export-ui-deck-api',
    title: 'Deck Adapter & Export UI',
    category: 'API Reference',
    summary:
      'Bridge dashboard snapshots via buildExportDocumentFromDeckSnapshot(), embed accessible PallattuExport controls, or drop in <pallattu-export>.',
    keywords: [
      'buildExportDocumentFromDeckSnapshot',
      'PallattuExport',
      'PallattuExportElement',
      'registerPallattuExportElement',
      'onServerExport',
      'aria-live',
    ],
    sections: [
      {
        id: 'deck-snapshot-adapter',
        heading: 'Structural @pallattu/deck Snapshot Adapter',
        paragraphs: [
          'buildExportDocumentFromDeckSnapshot(snapshot, options?) translates a dashboard config and live widget outputs into an ExportDocument without adding any dependency between @pallattu/export and @pallattu/deck. Widgets are sorted by grid reading order (y, then x), consecutive KPIs group into rows of up to 4 cards, and active filters emit a provenance callout.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { buildExportDocumentFromDeckSnapshot } from '@pallattu/export';

const doc = buildExportDocumentFromDeckSnapshot(
  {
    title: 'Sales Operations',
    activeFilters: [{ field: 'region', label: 'Region', value: 'North America' }],
    widgets: [
      { id: 'k1', title: 'ARR', type: 'kpi', position: { x: 0, y: 0, w: 4, h: 2 }, kpi: { value: '$14.2M', delta: '+18%', tone: 'positive' } },
      { id: 'c1', title: 'Trend', type: 'chart', position: { x: 4, y: 0, w: 8, h: 4 }, chart: { svgMarkup: '<svg viewBox="0 0 100 40"></svg>', alt: 'ARR trend' } },
    ],
  },
  { scope: 'activePage', slideAspect: '16:9' }
);`,
        },
      },
      {
        id: 'export-ui-component',
        heading: 'PallattuExport UI & <pallattu-export> Web Component',
        paragraphs: [
          'Both PallattuExport and <pallattu-export> provide keyboard-accessible format/layout controls, polite aria-live status announcements, focus restoration across rerenders, instant browser downloads, and AbortController cancellation for async onServerExport handlers.',
        ],
        code: {
          label: 'HTML & TypeScript',
          language: 'ts',
          content: `import { PallattuExport, registerPallattuExportElement } from '@pallattu/export';

registerPallattuExportElement();

const exporter = new PallattuExport(document.getElementById('export-host')!, {
  document: doc,
  defaultFormat: 'pdf',
  onPrintPreview: (html) => {
    document.getElementById('preview')!.setAttribute('srcdoc', html);
  },
});`,
        },
      },
      {
        id: 'export-node-subpath',
        heading: 'Node.js Chromium Rendering & PDF-to-PPTX (@pallattu/export/node)',
        paragraphs: [
          'Import @pallattu/export/node in your Node.js (>= 18) route handlers or workers for headless Chromium PDF rendering (renderHtmlToPdf, renderUrlToPdf, renderDocumentToPdf), SVG-to-PNG PPTX rasterization (renderDocumentToPptx), SSRF-safe URL fetching (validateSafeUrl), tenant-scoped async jobs (ExportJobRunner), and external PDF-to-PPTX conversion (convertPdfToPptx with visual or editable mode via Poppler, PyMuPDF, or a custom PdfConversionEngine).',
        ],
        code: {
          label: 'Node.js Worker',
          language: 'ts',
          content: `import {
  convertPdfToPptx,
  createChromiumPool,
  createPopplerConversionEngine,
  renderDocumentToPdf,
} from '@pallattu/export/node';

const pool = createChromiumPool({ maxConcurrency: 2, recycleAfterJobs: 50 });
const renderedPdf = await renderDocumentToPdf(pool, doc);

const pptxFromExternalPdf = await convertPdfToPptx(pdfBytes, {
  mode: 'visual',
  dpi: 150,
  maxPages: 100,
  engine: createPopplerConversionEngine(),
});
await pool.close();`,
        },
      },
    ],
  },
];

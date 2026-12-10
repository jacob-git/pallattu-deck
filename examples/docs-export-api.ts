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
      'renderExportTemplate',
      'fillPptxTemplate',
      'inspectPptxTemplate',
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
        heading: 'OpenXML Presentation Writer & Templates (@pallattu/export/pptx)',
        paragraphs: [
          'Builds native editable slides with headings, paragraphs, bullets, callouts, KPI cards, native <a:tbl> tables with continuation-slide splitting and repeated headers, embedded PNG/JPEG media with alt text, and speaker notes. Uses cross-platform font stacks and generous cell padding for PowerPoint, Keynote, LibreOffice Impress, and Google Slides.',
          'Also includes zero-dependency template authoring: renderExportTemplate() evaluates structured JSON templates for both .pptx and .pdf output, while inspectPptxTemplate() and fillPptxTemplate() fill uploaded corporate .pptx decks (split XML runs, tables, images, slide cloning/removal, and appending branded slides).',
        ],
        table: {
          headers: ['Export', 'Signature', 'Behavior'],
          rows: [
            ['exportPptx', '(doc, options?) => ExportArtifact', 'Returns self-contained .pptx Uint8Array and slide count in Browser or Node'],
            ['downloadPptx', '(doc, options?) => ExportArtifact', 'Triggers instant browser .pptx download (throws clear error in Node)'],
            ['renderExportTemplate', '(template, data, options?) => ExportDocument', 'Interpolates {{placeholders}}, evaluates when/repeatFor rules, and binds tables/KPIs/images'],
            ['inspectPptxTemplate', '(pptxBytes) => Promise<PptxTemplateInfo>', 'Lists slides, dimensions, layout count, split-run placeholders, tables, and image alts'],
            ['fillPptxTemplate', '(pptxBytes, options?) => Promise<ExportArtifact>', 'Fills placeholders/tables/images in existing .pptx decks, clones/removes slides, and appends branded slides'],
            ['PPTX_CAPABILITIES', 'ExportFormatCapabilities', '{ format: "pptx", standard: "ECMA-376", runtime: "isomorphic" }'],
          ],
        },
        code: {
          label: 'Templates & PPTX Filling',
          language: 'ts',
          content: `import { renderExportTemplate } from '@pallattu/export';
import { fillPptxTemplate, inspectPptxTemplate } from '@pallattu/export/pptx';

const doc = renderExportTemplate(brandTemplate, { quarter: 'Q4', regions });
const info = await inspectPptxTemplate(corporatePptxBytes);
const filled = await fillPptxTemplate(corporatePptxBytes, {
  values: { client: { name: 'Northwind' } },
  repeatSlides: [{ slide: 2, items: regions.map((r) => ({ values: { region: r } })) }],
  appendSlides: [{ title: 'Next Steps', blocks: [{ type: 'text', variant: 'bullets', items: ['Kickoff Q1'] }] }],
});
console.log(doc.sections.length, info.slideCount, filled.pageCount);`,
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
    ],
  },
  {
    id: 'export-node-api',
    title: 'Node.js & PDF-to-PPTX (@pallattu/export/node)',
    category: 'API Reference',
    summary:
      'Pure headless Node.js subpath for Chromium PDF rendering, 2x PNG SVG rasterization for PPTX, SSRF-safe URL validation, tenant-scoped job execution, and external PDF-to-PPTX conversion.',
    keywords: [
      'export/node',
      'createChromiumPool',
      'renderHtmlToPdf',
      'renderUrlToPdf',
      'renderDocumentToPdf',
      'renderDocumentToPptx',
      'rasterizeSvgToPng',
      'validateSafeUrl',
      'ExportJobRunner',
      'convertPdfToPptx',
      'createPopplerConversionEngine',
      'createPyMuPdfConversionEngine',
      'validateExternalPdfBytes',
      'Spring Boot',
      'Java',
      'Docker',
      'schema.json',
      'sidecar',
    ],
    sections: [
      {
        id: 'node-quickstart',
        heading: 'Quick Start (Headless Chromium, Jobs & PDF-to-PPTX)',
        paragraphs: [
          '@pallattu/export/node is a pure library subpath designed to run inside your own Express, Fastify, Hono, Next.js, or worker processes. Your host application keeps complete ownership of HTTP routes, authentication, tenant authorization, and storage.',
          'All node:* built-ins and Playwright imports live strictly under @pallattu/export/node so browser bundles (@pallattu/export, /pptx, /pdf) stay untouched.',
        ],
        codeTabs: [
          {
            label: 'Chromium & Jobs',
            language: 'ts',
            content: `import {
  ExportJobRunner,
  createChromiumPool,
  renderDocumentToPdf,
  renderDocumentToPptx,
} from '@pallattu/export/node';

const pool = createChromiumPool({ maxConcurrency: 2, recycleAfterJobs: 50 });
const runner = new ExportJobRunner({ pool });

const pdf = await renderDocumentToPdf(pool, doc);
const pptx = await renderDocumentToPptx(pool, doc); // rasterizes inline SVG blocks at 2x PNG DPI

const job = await runner.enqueue({
  kind: 'url',
  tenantId: 'acme',
  url: 'https://reports.example.com/quarterly',
});
const done = await runner.waitForJob(job.id, 'acme');
console.log(pdf.pageCount, pptx.pageCount, done.status);

await runner.shutdown();
await pool.close();`,
          },
          {
            label: 'PDF-to-PPTX',
            language: 'ts',
            content: `import {
  convertPdfToPptx,
  createPopplerConversionEngine,
  validateExternalPdfBytes,
} from '@pallattu/export/node';

validateExternalPdfBytes(pdfBytes, { maxPdfBytes: 25 * 1024 * 1024, maxPages: 100 });

const visualDeck = await convertPdfToPptx(pdfBytes, {
  mode: 'visual',
  dpi: 150,
  engine: createPopplerConversionEngine(),
});

const editableDeck = await convertPdfToPptx(pdfBytes, {
  mode: 'editable',
  engine: createPopplerConversionEngine(),
});
console.log(visualDeck.artifact.pageCount, editableDeck.warnings);`,
          },
          {
            label: 'Host Route Example',
            language: 'ts',
            content: `import express from 'express';
import { createChromiumPool, renderDocumentToPdf } from '@pallattu/export/node';

const app = express();
const pool = createChromiumPool({ maxConcurrency: 2 });

app.post('/api/reports/export', express.json({ limit: '5mb' }), async (req, res) => {
  const artifact = await renderDocumentToPdf(pool, req.body.document);
  res.setHeader('Content-Type', artifact.mimeType);
  res.setHeader('Content-Disposition', \`attachment; filename="\${artifact.fileName}"\`);
  res.send(Buffer.from(artifact.bytes));
});`,
          },
          {
            label: 'Spring Boot @Scheduled',
            language: 'ts',
            content: `// Spring Boot backend posts ExportDocument v1 JSON (@pallattu/export/schema.json)
// to a private stateless @pallattu/export/node worker container (see docs/export-worker-guide.md).
@Scheduled(cron = "0 0 8 * * MON", zone = "UTC")
public void sendWeeklyReports() {
  for (var job : scheduleRepo.findActive()) {
    var doc = Map.of("version", 1, "title", job.title(), "sections", job.sections());
    byte[] pdfBytes = workerClient.post()
        .uri("/render")
        .header("X-Internal-Token", workerToken)
        .body(Map.of("format", "pdf", "engine", "chromium", "document", doc))
        .retrieve()
        .body(byte[].class);
    mailService.sendAttachment(job.email(), "weekly-report.pdf", pdfBytes);
  }
}`,
          },
        ],
      },
      {
        id: 'node-render-table',
        heading: 'Chromium Rendering, SSRF Guard & Job Runner',
        table: {
          headers: ['Export', 'Purpose', 'Safety & Behavior'],
          rows: [
            ['createChromiumPool(options?)', 'Bounded Playwright browser context pool', 'Limits concurrency, isolates contexts, recycles after N jobs, cancels via AbortSignal'],
            ['renderHtmlToPdf(pool, html, opts?)', 'Render HTML/Print CSS via Chromium', 'Blocks external network requests and validates HTML payload size caps'],
            ['renderUrlToPdf(pool, url, opts?)', 'Print an authorized report URL to PDF', 'Validates target and subresource requests against SSRF allowlist/private IP policy'],
            ['renderDocumentToPdf(pool, doc, opts?)', 'Full Unicode/RTL PDF from ExportDocument', 'Builds print HTML and renders via Chromium fonts and CSS Grid'],
            ['renderDocumentToPptx(pool, doc, opts?)', 'PPTX with 2x PNG chart rasterization', 'Converts inline SVG blocks to high-DPI PNGs in Chromium before packing .pptx'],
            ['validateSafeUrl(url, ssrfPolicy?)', 'SSRF URL & DNS resolution guard', 'Blocks private/loopback/metadata IPs (IPv4 + IPv6), file:, and embedded credentials'],
            ['ExportJobRunner / InMemoryExportJobStore', 'Tenant-scoped async job orchestrator', 'Enforces tenantId ownership, timeouts, and cancellation cleanly'],
          ],
        },
      },
      {
        id: 'node-pdf-to-pptx-table',
        heading: 'External PDF-to-PPTX Conversion',
        paragraphs: [
          'Install Poppler (brew install poppler on macOS, apt install poppler-utils on Linux) or PyMuPDF (pip install pymupdf) on the host where Node runs. For reports your application constructs directly, keep using exportPptx(doc) or renderDocumentToPptx(pool, doc) so every slide starts with exact native text, KPIs, and tables.',
        ],
        table: {
          headers: ['Export', 'Purpose', 'Notes'],
          rows: [
            ['convertPdfToPptx(pdfBytes, opts?)', 'Convert external PDFs to .pptx', 'Supports visual mode (exact image + notes) and editable mode (shapes, tables, warnings)'],
            ['validateExternalPdfBytes(bytes, opts?)', 'Pre-flight external PDF check', 'Verifies %PDF- signature, rejects encrypted /Encrypt PDFs, enforces size & page limits'],
            ['createPopplerConversionEngine(opts?)', 'Poppler CLI engine adapter', 'Uses arg-array execFile on pdfinfo, pdftoppm, and pdftotext -bbox-layout'],
            ['createPyMuPdfConversionEngine(opts?)', 'Python 3 + PyMuPDF (fitz) adapter', 'Extracts raster images, styled text blocks, and vector graphics indicators'],
            ['reconstructEditablePage(page)', 'Pure layout reconstructor', 'Linearizes multi-column layouts, builds <a:tbl> from aligned grids, flags scanned pages'],
          ],
        },
      },
    ],
  },
];

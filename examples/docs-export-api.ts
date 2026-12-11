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
      'ExportChartBlock',
      'PdfFontOptions',
      'parseTrueTypeFont',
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
          'Builds native editable slides with headings, paragraphs, bullets, callouts, KPI cards, native <a:tbl> tables with continuation-slide splitting and repeated headers, native editable <c:chart> charts (column, bar, line, area, pie, doughnut, scatter) backed by embedded .xlsx worksheets, embedded PNG/JPEG media with alt text, native DrawingML vector shape groups (<p:grpSp> / <a:custGeom>) for svg blocks (toggleable with renderSvgAs: "raster"), and speaker notes. Uses cross-platform font stacks and generous cell padding for PowerPoint, Keynote, LibreOffice Impress, and Google Slides.',
          'Also includes zero-dependency template authoring: renderExportTemplate() evaluates structured JSON templates (including categoriesBinding / seriesBinding for native charts) for both .pptx and .pdf output, while inspectPptxTemplate() and fillPptxTemplate() fill uploaded corporate .pptx decks, clone slides, and append slides with tables or native charts.',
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
          'exportPdf() writes a binary PDF 1.4 document with exact byte-offset xref tables, /Outlines bookmarks, Letter/A4 sizing, multi-page tables, native vector SVG paths (for both svg blocks and chart blocks) and /ExtGState opacity streams, and JPEG/RGB/Indexed PNG images. exportPdfAsync() / downloadPdfAsync() also decode RGBA PNG alpha channels via DecompressionStream into PDF /SMask streams for transparent <canvas> charts.',
          'By default, the direct PDF writer uses standard Helvetica (/WinAnsiEncoding) for minimal bundle size. Supply optional TrueType (.ttf) buffers via options.fonts ({ regular, bold?, italic?, subset?: true }) to embed Type0 CIDFontType2 Unicode fonts with /ToUnicode CMap and composite-aware glyph subsetting (supporting Cyrillic, Greek, CJK, and supplementary Unicode). For RTL/BiDi glyph shaping (Arabic/Hebrew/Indic), use buildExportPrintHtml() with browser Print-to-PDF.',
        ],
        table: {
          headers: ['Export', 'Signature', 'Behavior'],
          rows: [
            ['exportPdf', '(doc, options?) => ExportArtifact', 'Synchronous ISO 32000 PDF byte generator with native vector SVG/chart rendering and optional TrueType Unicode font subsetting'],
            ['parseTrueTypeFont', '(bytes, nameOverride?) => ParsedTrueTypeFont', 'Zero-dependency .ttf table parser (cmap format 4/12, hmtx, loca, glyf) for custom Unicode fonts'],
            ['parseSvgToVectorScene', '(markup, theme?) => SvgVectorScene | null', 'Zero-dependency SVG parser turning paths, shapes, gradients, transforms, and labels into PDF/DrawingML vector primitives'],
            ['exportPdfAsync', '(doc, options?) => Promise<ExportArtifact>', 'Async PDF generator supporting RGBA PNG /SMask transparency and custom TrueType Unicode fonts'],
            ['downloadPdf / downloadPdfAsync', '(doc, options?) => ExportArtifact | Promise<ExportArtifact>', 'Triggers instant browser .pdf download'],
            ['buildExportPrintHtml', '(doc, options?) => string', 'Emits accessible HTML5 with @page rules, print-color-adjust: exact, and sanitized SVGs'],
          ],
        },
        code: {
          label: 'TrueType Unicode PDF & Native PPTX Chart',
          language: 'ts',
          content: `import { createExportDocument } from '@pallattu/export';
import { exportPptx } from '@pallattu/export/pptx';
import { exportPdfAsync } from '@pallattu/export/pdf';

const doc = createExportDocument({
  title: '売上報告 Q4 Summary',
  sections: [
    {
      title: 'Regional Mix',
      blocks: [
        {
          type: 'chart',
          chartType: 'column',
          categories: ['Q1', 'Q2', 'Q3', 'Q4'],
          series: [{ name: 'Revenue', values: [120, 150, 180, 220], color: '#2563eb' }],
          alt: 'Quarterly revenue column chart',
        },
      ],
    },
  ],
});

const pptx = exportPptx(doc); // Emits editable <c:chart> + embedded .xlsx
const pdf = await exportPdfAsync(doc, { fonts: { regular: notoSansTtfBytes, subset: true } });`,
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
];

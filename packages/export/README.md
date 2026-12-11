# @pallattu/export

Zero-dependency isomorphic document export SDK for PDF and PPTX workflows, built around the versioned `ExportDocument` v1 schema.

## Installation

```bash
npm install @pallattu/export
```

Subpath entry points are available so consumers can import only the format surface they need:

- `@pallattu/export`: Full SDK (`ExportDocument` creation, validation, serialization, `renderExportTemplate`, PPTX + PDF generation, `.pptx` corporate template filling, `@pallattu/deck` snapshot adapter, `PallattuExport` UI, and `<pallattu-export>`).
- `@pallattu/export/pptx`: Zero-dependency OpenXML `.pptx` generator (`exportPptx`, `downloadPptx`) plus existing `.pptx` template inspection and filling (`inspectPptxTemplate`, `fillPptxTemplate`).
- `@pallattu/export/pdf`: Zero-dependency ISO 32000 `.pdf` generator (`exportPdf`, `exportPdfAsync`, `downloadPdf`, `downloadPdfAsync`), `buildExportPrintHtml()`, and ISO-32000 capability metadata.
- `@pallattu/export/schema.json`: Draft 2020-12 JSON Schema for validating `ExportDocument` v1 payloads across backends.

## Quick Start

```ts
import { createExportDocument, serializeExportDocument, parseExportDocument } from '@pallattu/export';
import { exportPptx } from '@pallattu/export/pptx';
import { buildExportPrintHtml, exportPdf, exportPdfAsync } from '@pallattu/export/pdf';

const doc = createExportDocument({
  title: 'Quarterly Revenue Summary',
  subtitle: 'Q4 Operating Review',
  page: { pdfSize: 'letter', slideAspect: '16:9', showPageNumbers: true },
  sections: [
    {
      title: 'Executive Highlights',
      blocks: [
        {
          type: 'kpiRow',
          items: [
            { label: 'Net Revenue', value: '$4.2M', delta: '+14%', tone: 'positive' },
            { label: 'Gross Margin', value: '71.4%', delta: '+1.8 pts', tone: 'positive' },
          ],
        },
        {
          type: 'table',
          columns: [
            { key: 'region', label: 'Region', align: 'left' },
            { key: 'revenue', label: 'Revenue', align: 'right', format: 'currency' },
          ],
          rows: [
            { region: 'North America', revenue: 2400000 },
            { region: 'Europe', revenue: 1800000 },
          ],
          totalsRow: { region: 'Total', revenue: 4200000 },
        },
      ],
    },
  ],
});

const pptxArtifact = exportPptx(doc);
const pdfArtifact = exportPdf(doc);
const asyncPdfArtifact = await exportPdfAsync(doc);
const printHtml = buildExportPrintHtml(doc);

const json = serializeExportDocument(doc, { encodeBinaryMedia: true });
const parsed = parseExportDocument(json);
console.log(pptxArtifact.pageCount, pdfArtifact.pageCount, asyncPdfArtifact.bytes.byteLength, printHtml.length, parsed.valid);
```

## Embeddable UI, Web Component & Deck Adapter

```ts
import {
  PallattuExport,
  buildExportDocumentFromDeckSnapshot,
  registerPallattuExportElement,
} from '@pallattu/export';

const doc = buildExportDocumentFromDeckSnapshot({
  title: 'Executive Dashboard',
  activeFilters: [{ field: 'region', label: 'Region', value: 'North America' }],
  widgets: [
    { id: 'w1', title: 'Revenue', type: 'kpi', position: { x: 0, y: 0, w: 4, h: 2 }, kpi: { value: '$4.2M', delta: '+14%', tone: 'positive' } },
    { id: 'w2', title: 'Quarterly Table', type: 'table', position: { x: 0, y: 2, w: 12, h: 4 }, table: { columns: [{ key: 'q', label: 'Quarter' }], rows: [{ q: 'Q4' }] } },
  ],
});

// Mount accessible export controls
const exporter = new PallattuExport(document.getElementById('export-host')!, {
  document: doc,
  defaultFormat: 'pptx',
  onServerExport: async ({ document: payload, format, signal }) => {
    const res = await fetch('/v1/exports', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ document: payload, format }),
      signal,
    });
    return res.json();
  },
});

// Or register <pallattu-export> custom element
registerPallattuExportElement();
```

## Key Public Exports

| Export | Purpose |
| :--- | :--- |
| `EXPORT_DOCUMENT_VERSION` | Current schema version (`1`). |
| `createExportDocument(input)` | Applies `version: 1`, validates, and returns a cloned `ExportDocument`. |
| `validateExportDocument(input, options?)` | Validates structure, types, media rules, and credentials with field-level paths. |
| `assertValidExportDocument(input, options?)` | Returns a validated `ExportDocument` or throws `ExportValidationError`. |
| `exportPptx(doc, options?)` / `downloadPptx(doc, options?)` | Builds or downloads an ECMA-376 `.pptx` `ExportArtifact` in Browser or Node.js with native editable `<c:chart>` charts (with embedded `.xlsx` sheets) and DrawingML vector shape groups (`<p:grpSp>` / `<a:custGeom>`) for SVG diagrams. |
| `renderExportTemplate(template, data, opts?)` | Evaluates structured `ExportDocument` brand templates (`{{placeholders}}`, `when`, `repeatFor`, bindings) for `.pptx` and `.pdf`. |
| `inspectPptxTemplate(bytes)` / `fillPptxTemplate(bytes, opts?)` | Reads an existing `.pptx` ZIP archive, fills split-run `{{tokens}}`, tables, and images, clones/removes slides, and appends branded slides. |
| `exportPdf(doc, options?)` / `exportPdfAsync(doc, options?)` | Builds an ISO 32000 `.pdf` `ExportArtifact` synchronously or with RGBA PNG `/SMask` decoding, native vector chart/SVG rendering, and optional TrueType Unicode font subsetting (`fonts`). |
| `parseTrueTypeFont(bytes, nameOverride?)` | Zero-dependency `.ttf` table parser (`cmap`, `head`, `hhea`, `hmtx`, `loca`, `glyf`) for Unicode PDF font metrics and validation. |
| `parseSvgToVectorScene(markup, theme?)` | Zero-dependency parser converting SVG charts and diagrams into vector path/text primitives shared by the PDF and PPTX vector writers. |
| `downloadPdf(doc, options?)` / `downloadPdfAsync(doc, options?)` | Triggers an instant browser `.pdf` file download and returns the `ExportArtifact`. |
| `buildExportPrintHtml(doc, options?)` | Builds a self-contained HTML5 document with `@page` CSS, `print-color-adjust: exact`, and sanitized inline SVGs. |
| `buildExportDocumentFromDeckSnapshot(snapshot, options?)` | Structural adapter converting a dashboard snapshot (reading order, KPIs, charts, tables, active filters) into `ExportDocument`. |
| `PallattuExport` / `PallattuExportElement` / `registerPallattuExportElement()` | Accessible export control UI and `<pallattu-export>` Web Component with keyboard support and `aria-live` status updates. |
| `prepareSerializableExportDocument(doc)` / `serializeExportDocument(doc, options?)` / `parseExportDocument(json, options?)` | Portable JSON serialization and round-trip parsing. |
| `PPTX_CAPABILITIES` / `PDF_CAPABILITIES` | Format standard and runtime capability descriptors. |

## Structured & Corporate `.pptx` Templates

Use `renderExportTemplate()` to generate both `.pptx` and `.pdf` from reusable JSON brand templates, or pass an existing company `.pptx` deck into `fillPptxTemplate()` to fill split XML `{{placeholders}}`, expand table rows, swap charts, clone or remove slides, and append new branded slides:

```ts
import { renderExportTemplate } from '@pallattu/export';
import { exportPdfAsync } from '@pallattu/export/pdf';
import { exportPptx, fillPptxTemplate } from '@pallattu/export/pptx';

// 1. Structured JSON brand template -> .pptx or .pdf
const doc = renderExportTemplate(
  {
    title: '{{quarter}} Executive Pack',
    sections: [{ repeatFor: 'regions', itemAs: 'r', title: '{{r.name}}', blocks: [{ type: 'text', text: 'Owner: {{r.owner}}' }] }],
  },
  { quarter: 'Q4', regions: [{ name: 'North America', owner: 'Alice' }] }
);
const pptx = exportPptx(doc);
const pdf = await exportPdfAsync(doc);

// 2. Existing corporate .pptx template -> fill, repeat slide, and append branded slide
const filled = await fillPptxTemplate(templateBytes, {
  values: { client: { name: 'Northwind' } },
  repeatSlides: [{ slide: 2, items: [{ values: { region: 'EMEA' } }, { values: { region: 'APAC' } }] }],
  appendSlides: [{ title: 'Next Steps', blocks: [{ type: 'text', variant: 'bullets', items: ['Finalize rollout'] }] }],
});
console.log(pptx.pageCount, pdf.pageCount, filled.pageCount);
```

## Spring Boot, Python, Go & Docker Sidecar (`@pallattu/export/schema.json`)

Backends written in Java (Spring Boot), Python, Go, or .NET can validate or generate `ExportDocument` v1 payloads using `@pallattu/export/schema.json` and call a small zero-dependency Node.js worker running `@pallattu/export` (`exportPptx`, `exportPdfAsync`, `fillPptxTemplate`) from `@Scheduled` or batch jobs. See `docs/export-worker-guide.md` for complete `worker.mjs`, `Dockerfile`, and Spring Boot `RestClient` examples.

Java 17+ and Spring Boot backends can also generate `.pptx`, `.pdf`, print HTML, and filled corporate `.pptx` templates directly in-process with zero third-party runtime dependencies using the companion library [`pallattu-export-java` (`v0.1.0`)](https://github.com/jacob-git/pallattu-export-java) ([Javadocs](https://jacob-git.github.io/pallattu-export-java/)), which shares the exact `ExportDocument` v1 contract.

## Built-In PDF Fonts vs. TrueType Unicode Subsetting

By default, the direct ISO 32000 client PDF writer (`exportPdf` / `exportPdfAsync`) uses standard PDF Type 1 Helvetica fonts (`/WinAnsiEncoding`) to keep `@pallattu/export/pdf` small and dependency-free for English and Western European text.

When you need Cyrillic, Greek, CJK, accented extended Latin, or technical Unicode symbols inside direct `.pdf` files, pass any TrueType (`.ttf`) font buffers in `options.fonts` (`{ regular, bold?, italic?, subset?: true }`). `@pallattu/export/pdf` parses the `.ttf` tables (`cmap` format 4/12, `hmtx`, `loca`, `glyf`), embeds a valid Type0 / `CIDFontType2` font (`Identity-H`) with a `/ToUnicode` CMap and composite-aware glyph subsetting, and encodes UTF-16BE metadata/bookmarks. For complex BiDi/RTL glyph shaping (Arabic/Hebrew/Indic scripts), use `buildExportPrintHtml()` with browser Print-to-PDF.

```ts
import { readFileSync } from 'node:fs';
import { exportPdfAsync } from '@pallattu/export/pdf';

const pdf = await exportPdfAsync(doc, {
  fonts: {
    regular: { name: 'NotoSans', bytes: readFileSync('./fonts/NotoSans-Regular.ttf') },
    bold: readFileSync('./fonts/NotoSans-Bold.ttf'),
    subset: true,
  },
});
```

## Native Editable OOXML PPTX Charts (`<c:chart>`)

Use a `{ type: 'chart', chartType, categories, series, alt }` block to emit native editable PowerPoint charts (`column`, `bar`, `line`, `area`, `pie`, `doughnut`, and `scatter`) backed by an embedded `.xlsx` worksheet inside `.pptx`, with automatic vector SVG rendering in `.pdf` and print HTML:

```ts
{
  type: 'chart',
  chartType: 'column',
  grouping: 'stacked',
  title: 'Quarterly Revenue',
  categories: ['Q1', 'Q2', 'Q3', 'Q4'],
  series: [
    { name: 'Enterprise', values: [120, 150, 190, 240], color: '#2563eb' },
    { name: 'Mid-Market', values: [80, 95, 110, 130], color: '#10b981' },
  ],
  showDataLabels: true,
  valueFormat: '$#,##0',
  alt: 'Quarterly revenue stacked column chart',
}
```

## Host & Security Boundaries

- **No credentials in specs:** `validateExportDocument()` rejects credential keys (`apiKey`, `authorization`, `password`, `secret`, `cookie`, `privateKey`, etc.), `Bearer` tokens, and `user:pass@` URLs by default (`checkCredentials: true`).
- **Portable schedules vs. live media:** Use `serializeExportDocument(doc, { encodeBinaryMedia: true })` when persisting documents, or keep schedule definitions JSON-only and resolve ephemeral `blob:` URLs or binary buffers at execution time.
- **Zero runtime dependencies:** `@pallattu/export` keeps `"dependencies": {}` and has no imports from sibling `@pallattu/*` packages.

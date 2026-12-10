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
- `@pallattu/export/node`: Node.js headless Chromium rendering pool (`renderHtmlToPdf`, `renderUrlToPdf`, `renderDocumentToPdf`, `renderDocumentToPptx`, `rasterizeSvgToPng`), SSRF URL guard (`validateSafeUrl`), PDF-to-PPTX conversion (`convertPdfToPptx`, `createPopplerConversionEngine`, `createPyMuPdfConversionEngine`), and tenant-scoped `ExportJobRunner`.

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
| `exportPptx(doc, options?)` / `downloadPptx(doc, options?)` | Builds or downloads an ECMA-376 `.pptx` `ExportArtifact` in Browser or Node.js. |
| `renderExportTemplate(template, data, opts?)` | Evaluates structured `ExportDocument` brand templates (`{{placeholders}}`, `when`, `repeatFor`, bindings) for `.pptx` and `.pdf`. |
| `inspectPptxTemplate(bytes)` / `fillPptxTemplate(bytes, opts?)` | Reads an existing `.pptx` ZIP archive, fills split-run `{{tokens}}`, tables, and images, clones/removes slides, and appends branded slides. |
| `exportPdf(doc, options?)` / `exportPdfAsync(doc, options?)` | Builds an ISO 32000 `.pdf` `ExportArtifact` synchronously or with RGBA PNG `/SMask` decoding. |
| `downloadPdf(doc, options?)` / `downloadPdfAsync(doc, options?)` | Triggers an instant browser `.pdf` file download and returns the `ExportArtifact`. |
| `buildExportPrintHtml(doc, options?)` | Builds a self-contained HTML5 document with `@page` CSS, `print-color-adjust: exact`, and sanitized inline SVGs. |
| `buildExportDocumentFromDeckSnapshot(snapshot, options?)` | Structural adapter converting a dashboard snapshot (reading order, KPIs, charts, tables, active filters) into `ExportDocument`. |
| `PallattuExport` / `PallattuExportElement` / `registerPallattuExportElement()` | Accessible export control UI and `<pallattu-export>` Web Component with keyboard support and `aria-live` status updates. |
| `prepareSerializableExportDocument(doc)` / `serializeExportDocument(doc, options?)` / `parseExportDocument(json, options?)` | Portable JSON serialization and round-trip parsing. |
| `PPTX_CAPABILITIES` / `PDF_CAPABILITIES` | Format standard and runtime capability descriptors. |

## Node.js Headless Chromium, SSRF Guard & Async Jobs (`@pallattu/export/node`)

`@pallattu/export/node` runs in Node.js (`>= 18`) inside your own backend routes, workers, or CLIs without pulling any `node:*` modules into browser bundles. Install `playwright` (optional peer) or pass a custom `ChromiumLauncher`:

```ts
import { createExportDocument } from '@pallattu/export';
import {
  ExportJobRunner,
  createChromiumPool,
  renderDocumentToPdf,
  renderDocumentToPptx,
} from '@pallattu/export/node';

const pool = createChromiumPool({ maxConcurrency: 2, recycleAfterJobs: 50 });
const runner = new ExportJobRunner({ pool });

const doc = createExportDocument({
  title: 'Board Deck',
  sections: [{ title: 'Chart', blocks: [{ type: 'svg', markup: '<svg viewBox="0 0 120 40"><rect width="120" height="40"/></svg>', alt: 'Revenue' }] }],
});

const pdf = await renderDocumentToPdf(pool, doc);
const pptx = await renderDocumentToPptx(pool, doc);
const job = await runner.enqueue({ kind: 'url', tenantId: 'acme', url: 'https://app.example.com/report' });
const done = await runner.waitForJob(job.id, 'acme');
console.log(pdf.pageCount, pptx.pageCount, done.status);
await runner.shutdown();
await pool.close();
```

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

## External PDF-to-PPTX Conversion (`@pallattu/export/node`)

Convert third-party or uploaded PDF files to `.pptx` presentations inside Node.js using `convertPdfToPptx()` with Poppler (`pdftoppm` / `pdftotext` / `pdfinfo`) or PyMuPDF (`fitz`). For structured reports your application builds itself, prefer direct `exportPptx(doc)` / `renderDocumentToPptx(pool, doc)` for native editable slides instead of converting a PDF round-trip.

```ts
import { convertPdfToPptx, createPopplerConversionEngine } from '@pallattu/export/node';

// visual mode (default): high-DPI slide images + extracted speaker notes for exact layout fidelity
const visualResult = await convertPdfToPptx(pdfBytes, {
  mode: 'visual',
  dpi: 150,
  maxPdfBytes: 25 * 1024 * 1024,
  maxPages: 100,
  engine: createPopplerConversionEngine(),
});

// editable mode: extracts headings, paragraphs, bullets, aligned tables & images, falling back to visual slides for scanned pages
const editableResult = await convertPdfToPptx(pdfBytes, {
  mode: 'editable',
  engine: createPopplerConversionEngine(),
});
console.log(visualResult.artifact.pageCount, editableResult.warnings);
```

## Spring Boot, Python, Go & Docker Sidecar (`@pallattu/export/schema.json`)

Backends written in Java (Spring Boot), Python, Go, or .NET can validate or generate `ExportDocument` v1 payloads using `@pallattu/export/schema.json` and call a small stateless Node.js worker running `@pallattu/export/node` from `@Scheduled` or batch jobs. See `docs/export-worker-guide.md` for complete `worker.mjs`, `Dockerfile`, and Spring Boot `RestClient` examples.

Java 17+ and Spring Boot backends can also generate `.pptx`, `.pdf`, print HTML, and filled corporate `.pptx` templates directly in-process with zero third-party runtime dependencies using the companion library [`pallattu-export-java` (`v0.1.0`)](https://github.com/jacob-git/pallattu-export-java) ([Javadocs](https://jacob-git.github.io/pallattu-export-java/)), which shares the exact `ExportDocument` v1 contract.

## Built-In PDF Fonts vs. Full Unicode / RTL

The direct ISO 32000 client PDF writer (`exportPdf` / `exportPdfAsync`) uses standard PDF Type 1 Helvetica fonts (`/WinAnsiEncoding`) to keep `@pallattu/export/pdf` small and dependency-free. It handles English and Western European Latin text cleanly. For reports requiring CJK, Arabic, Cyrillic, or right-to-left text shaping, use `buildExportPrintHtml()` with browser Print-to-PDF or render via headless Chromium in `@pallattu/export/node`.

## Host & Security Boundaries

- **No credentials in specs:** `validateExportDocument()` rejects credential keys (`apiKey`, `authorization`, `password`, `secret`, `cookie`, `privateKey`, etc.), `Bearer` tokens, and `user:pass@` URLs by default (`checkCredentials: true`).
- **Portable schedules vs. live media:** Use `serializeExportDocument(doc, { encodeBinaryMedia: true })` when persisting documents, or keep schedule definitions JSON-only and resolve ephemeral `blob:` URLs or binary buffers at execution time.
- **Zero runtime dependencies:** `@pallattu/export` keeps `"dependencies": {}` and has no imports from sibling `@pallattu/*` packages.

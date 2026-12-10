# @pallattu/export

Zero-dependency isomorphic document export SDK for PDF and PPTX workflows, built around the versioned `ExportDocument` v1 schema.

## Installation

```bash
npm install @pallattu/export
```

Subpath entry points are available so consumers can import only the format surface they need:

- `@pallattu/export`: Full SDK (`ExportDocument` creation, validation, serialization, PPTX + PDF generation, and format capabilities).
- `@pallattu/export/pptx`: Zero-dependency OpenXML `.pptx` generator (`exportPptx`, `downloadPptx`) and ECMA-376 capability metadata.
- `@pallattu/export/pdf`: Zero-dependency ISO 32000 `.pdf` generator (`exportPdf`, `exportPdfAsync`, `downloadPdf`, `downloadPdfAsync`), `buildExportPrintHtml()`, and ISO-32000 capability metadata.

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

// Isomorphic PPTX and PDF bytes (works in Node.js and browsers)
const pptxArtifact = exportPptx(doc);
const pdfArtifact = exportPdf(doc);
// Use exportPdfAsync(doc) / downloadPdfAsync(doc) when embedding RGBA PNGs (such as <canvas> charts)
const asyncPdfArtifact = await exportPdfAsync(doc);
// Print-ready HTML with @page CSS and vector SVGs:
const printHtml = buildExportPrintHtml(doc);

// Portable JSON round-trip:
const json = serializeExportDocument(doc, { encodeBinaryMedia: true });
const parsed = parseExportDocument(json);
console.log(pptxArtifact.pageCount, pdfArtifact.pageCount, asyncPdfArtifact.bytes.byteLength, printHtml.length, parsed.valid);
```

## Key Public Exports

| Export | Purpose |
| :--- | :--- |
| `EXPORT_DOCUMENT_VERSION` | Current schema version (`1`). |
| `createExportDocument(input)` | Applies `version: 1`, validates, and returns a cloned `ExportDocument`. |
| `validateExportDocument(input, options?)` | Validates structure, types, media rules, and credentials with field-level paths. |
| `assertValidExportDocument(input, options?)` | Returns a validated `ExportDocument` or throws `ExportValidationError`. |
| `exportPptx(doc, options?)` | Builds a self-contained ECMA-376 `.pptx` `ExportArtifact` (`Uint8Array`) in Browser or Node.js. |
| `downloadPptx(doc, options?)` | Triggers an instant browser `.pptx` file download and returns the `ExportArtifact`. |
| `exportPdf(doc, options?)` | Builds a self-contained ISO 32000 `.pdf` `ExportArtifact` (`Uint8Array`) synchronously. |
| `exportPdfAsync(doc, options?)` | Builds a `.pdf` `ExportArtifact` asynchronously, decoding RGBA PNG transparency into PDF `/SMask` streams. |
| `downloadPdf(doc, options?)` / `downloadPdfAsync(doc, options?)` | Triggers an instant browser `.pdf` file download and returns the `ExportArtifact`. |
| `buildExportPrintHtml(doc, options?)` | Builds a self-contained HTML5 document with `@page` CSS, `print-color-adjust: exact`, and sanitized inline SVGs. |
| `prepareSerializableExportDocument(doc)` | Encodes in-memory image `Uint8Array` buffers into base64 data URLs for JSON persistence. |
| `serializeExportDocument(doc, options?)` | Validates serializability and outputs JSON string. |
| `parseExportDocument(json, options?)` | Safely parses JSON and validates the resulting `ExportDocument`. |
| `cloneExportDocument(doc)` | Deep-clones an `ExportDocument` including `Uint8Array` media buffers. |
| `encodeBytesToBase64(bytes)` | Pure JS base64 encoder safe in browsers, Node.js, and edge runtimes. |
| `PPTX_CAPABILITIES` / `PDF_CAPABILITIES` | Format standard and runtime capability descriptors. |

## Built-In PDF Fonts vs. Full Unicode / RTL

The direct ISO 32000 client PDF writer (`exportPdf` / `exportPdfAsync`) uses standard PDF Type 1 Helvetica fonts (`/WinAnsiEncoding`) to keep `@pallattu/export/pdf` small and dependency-free. It handles English and Western European Latin text cleanly. For reports requiring CJK, Arabic, Cyrillic, or right-to-left text shaping, use `buildExportPrintHtml()` with browser Print-to-PDF or route through the headless Chromium worker in `@pallattu/export-server`.

## Host & Security Boundaries

- **No credentials in specs:** `validateExportDocument()` rejects credential keys (`apiKey`, `authorization`, `password`, `secret`, `cookie`, `privateKey`, etc.), `Bearer` tokens, and `user:pass@` URLs by default (`checkCredentials: true`).
- **Portable schedules vs. live media:** Use `serializeExportDocument(doc, { encodeBinaryMedia: true })` when persisting documents, or keep schedule definitions JSON-only and resolve ephemeral `blob:` URLs or binary buffers at execution time.
- **Zero runtime dependencies:** `@pallattu/export` keeps `"dependencies": {}` and has no imports from sibling `@pallattu/*` packages.

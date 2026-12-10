# @pallattu/export

Zero-dependency isomorphic document export SDK for PDF and PPTX workflows, built around the versioned `ExportDocument` v1 schema.

## Installation

```bash
npm install @pallattu/export
```

Subpath entry points are available so consumers can import only the format surface they need:

- `@pallattu/export`: Full SDK (`ExportDocument` creation, validation, serialization, PPTX generation, and format capabilities).
- `@pallattu/export/pptx`: Zero-dependency OpenXML `.pptx` generator (`exportPptx`, `downloadPptx`) and ECMA-376 capability metadata.
- `@pallattu/export/pdf`: PDF contract, validation helpers, and ISO-32000 capability metadata.

## Quick Start

```ts
import { createExportDocument, serializeExportDocument, parseExportDocument } from '@pallattu/export';
import { exportPptx, downloadPptx } from '@pallattu/export/pptx';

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

// Isomorphic PPTX bytes (works in Node.js and browsers)
const pptxArtifact = exportPptx(doc);
console.log(pptxArtifact.fileName, pptxArtifact.pageCount, pptxArtifact.bytes.byteLength);

// Browser-only download helper:
// downloadPptx(doc);

// Portable JSON round-trip:
const json = serializeExportDocument(doc, { encodeBinaryMedia: true });
const parsed = parseExportDocument(json);
console.log(parsed.valid, parsed.document?.title);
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
| `prepareSerializableExportDocument(doc)` | Encodes in-memory image `Uint8Array` buffers into base64 data URLs for JSON persistence. |
| `serializeExportDocument(doc, options?)` | Validates serializability and outputs JSON string. |
| `parseExportDocument(json, options?)` | Safely parses JSON and validates the resulting `ExportDocument`. |
| `cloneExportDocument(doc)` | Deep-clones an `ExportDocument` including `Uint8Array` media buffers. |
| `encodeBytesToBase64(bytes)` | Pure JS base64 encoder safe in browsers, Node.js, and edge runtimes. |
| `PPTX_CAPABILITIES` / `PDF_CAPABILITIES` | Format standard and runtime capability descriptors. |

## Host & Security Boundaries

- **No credentials in specs:** `validateExportDocument()` rejects credential keys (`apiKey`, `authorization`, `password`, `secret`, `cookie`, `privateKey`, etc.), `Bearer` tokens, and `user:pass@` URLs by default (`checkCredentials: true`).
- **Portable schedules vs. live media:** Use `serializeExportDocument(doc, { encodeBinaryMedia: true })` when persisting documents, or keep schedule definitions JSON-only and resolve ephemeral `blob:` URLs or binary buffers at execution time.
- **Zero runtime dependencies:** `@pallattu/export` keeps `"dependencies": {}` and has no imports from sibling `@pallattu/*` packages.

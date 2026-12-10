# @pallattu/ingest

Zero-dependency client-side CSV, TSV, and native XLSX ingestion engine with schema column auto-mapping, locale-aware coercion and validation, failed-row CSV export, and chunked batch commit.

## Install

```bash
npm install @pallattu/ingest
```

Works in modern browsers, Node, Bun, and edge runtimes with zero runtime dependencies.

## Quick Start

```ts
import {
  autoMapColumns,
  exportFailedRowsCsv,
  parseIngestSource,
  runBatchCommit,
  validateIngestRows,
  type IngestSchema,
} from '@pallattu/ingest';

const schema: IngestSchema = {
  fields: [
    { key: 'orderId', label: 'Order ID', type: 'string', required: true, unique: true, aliases: ['Order #'] },
    { key: 'amount', label: 'Amount', type: 'number', required: true, min: 0, aliases: ['Total ($)'] },
    { key: 'orderDate', label: 'Order Date', type: 'date', required: true },
  ],
};

// 1. Parse CSV, TSV, or XLSX client-side
const table = await parseIngestSource(uploadedFile, { fileName: uploadedFile.name });

// 2. Auto-map incoming spreadsheet headers to your schema
const mapping = autoMapColumns(table.headers, schema);

// 3. Coerce and validate all rows
const validation = await validateIngestRows(table, mapping, schema);

// 4. Export failed rows (with _row_number and _import_errors) for user correction
if (validation.invalidCount > 0) {
  const errorCsv = exportFailedRowsCsv(validation);
  console.log(errorCsv);
}

// 5. Commit valid rows in batches with progress, retries, and partial rejection handling
const result = await runBatchCommit(validation.validRows, {
  batchSize: 200,
  maxConcurrent: 2,
  maxRetries: 1,
  onProgress: (p) => console.log(`${p.percent}% (${p.acceptedCount} accepted)`),
  onBatch: async ({ rows, signal }) => {
    const res = await fetch('/api/orders/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rows }),
      signal,
    });
    return res.json();
  },
});
```

## Embeddable Wizard UI & Web Component (`I5`)

Mount the accessible 4-step import wizard (`PallattuIngest`) using shared `--pd-*` theme tokens, or embed `<pallattu-ingest>` declaratively:

```ts
import { PallattuIngest, registerPallattuIngestElement } from '@pallattu/ingest';

const wizard = new PallattuIngest(document.getElementById('ingest-host')!, {
  schema,
  theme: 'light',
  dir: 'ltr',
  batchSize: 200,
  onCommit: ({ rows, signal }) =>
    fetch('/api/orders/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rows }),
      signal,
    }).then((r) => r.json()),
});

// Or register the Web Component:
registerPallattuIngestElement();
```

Both `PallattuIngest` and `<pallattu-ingest>` support custom `messages` dictionaries for localization, `dir: 'rtl'`, `theme="dark"`, focus restoration on cell edits, and polite live-region announcements. Thin framework subpaths are also available: `PallattuIngestView` from `@pallattu/react/ingest` or `@pallattu/vue/ingest`, and `PallattuIngestComponent` from `@pallattu/angular/ingest`.

## Key Exports

- **Parsing (`I1`)**: `parseIngestSource`, `parseDelimitedText`, `parseDelimitedStream`, `parseDelimitedReadable`, `detectDelimiter`, `normalizeHeaders`, `listXlsxSheets`, `parseXlsxBuffer`.
- **Column Mapping (`I2`)**: `autoMapColumns`, `applyColumnMappingOverride`, `computeHeaderSimilarity`, `serializeMappingPreset`, `parseMappingPreset`.
- **Coercion, Validation & Fixes (`I3`)**: `coerceIngestValue`, `validateIngestRows`, `applyIngestCellEdit`, `applyIngestBulkFix`, `exportFailedRowsCsv`.
- **Batch Upload (`I4`)**: `runBatchCommit`, `mergeServerRejections`.
- **Wizard UI & Custom Element (`I5`)**: `PallattuIngest`, `PallattuIngestElement`, `registerPallattuIngestElement`, `defaultIngestMessages`, `ensureIngestStyles`.

## Privacy & Security

All file parsing, column mapping, coercion, validation, and failed-row CSV generation run 100% client-side in the browser or host runtime with zero external servers, zero `eval()`, formula-injection escaping (`escapeFormulas: true` by default), and zero runtime dependencies.

import type { DocPage } from './docs-types.js';

export const INGEST_API_PAGES: DocPage[] = [
  {
    id: 'ingest-api',
    title: 'Ingest API (@pallattu/ingest)',
    category: 'API Reference',
    summary:
      'Zero-dependency client-side CSV, TSV, and native XLSX ingestion engine with column auto-mapping, locale-aware validation, failed-row CSV export, chunked upload, embeddable wizard UI, and <pallattu-ingest>.',
    keywords: [
      'ingest',
      'csv',
      'tsv',
      'xlsx',
      'import',
      'PallattuIngest',
      'pallattu-ingest',
      'parseIngestSource',
      'autoMapColumns',
      'validateIngestRows',
      'runBatchCommit',
    ],
    sections: [
      {
        id: 'ingest-quickstart',
        heading: 'Quick Start (Embeddable Wizard UI or Headless Pipeline)',
        paragraphs: [
          'Install @pallattu/ingest standalone with zero runtime dependencies and zero imports from sibling @pallattu/* packages. Use PallattuIngest for a drop-in accessible import wizard, or compose the headless functions directly inside custom UIs.',
        ],
        codeTabs: [
          {
            label: 'Embeddable UI',
            language: 'ts',
            content: `import { PallattuIngest, type IngestSchema } from '@pallattu/ingest';

const schema: IngestSchema = {
  fields: [
    { key: 'orderId', label: 'Order ID', type: 'string', required: true, unique: true, aliases: ['Order #'] },
    { key: 'amount', label: 'Amount', type: 'number', required: true, min: 0, aliases: ['Total ($)'] },
    { key: 'orderDate', label: 'Order Date', type: 'date', required: true },
  ],
};

const wizard = new PallattuIngest(document.getElementById('ingest-host')!, {
  schema,
  batchSize: 200,
  onCommit: async ({ rows, signal }) => {
    const res = await fetch('/api/orders/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rows }),
      signal,
    });
    return res.json();
  },
  onComplete: (result) => console.log('Accepted rows:', result.acceptedRowIndexes.length),
});`,
          },
          {
            label: 'Headless Pipeline',
            language: 'ts',
            content: `import {
  autoMapColumns,
  exportFailedRowsCsv,
  parseIngestSource,
  runBatchCommit,
  validateIngestRows,
} from '@pallattu/ingest';

const table = await parseIngestSource(file, { fileName: file.name });
const mapping = autoMapColumns(table.headers, schema);
const validation = await validateIngestRows(table, mapping, schema);

if (validation.invalidCount > 0) {
  const failedCsv = exportFailedRowsCsv(validation);
  console.log(failedCsv);
}

const result = await runBatchCommit(validation.validRows, {
  batchSize: 200,
  maxConcurrent: 2,
  onBatch: ({ rows, signal }) =>
    fetch('/api/orders/import', { method: 'POST', body: JSON.stringify({ rows }), signal }).then((r) => r.json()),
});`,
          },
        ],
      },
      {
        id: 'ingest-exports',
        heading: 'Package Guarantees & Exports',
        paragraphs: [
          'Every parsing, mapping, coercion, validation, and CSV export step runs 100% client-side with zero eval(), formula-injection protection enabled by default, and SSR-safe Node/browser imports.',
        ],
        apiTable: [
          { name: 'parseIngestSource()', type: 'Function', defaultVal: 'auto format', description: 'Detects CSV, TSV, or .xlsx from Blob, Uint8Array, ArrayBuffer, string, or ReadableStream and returns a ParsedIngestTable.' },
          { name: 'autoMapColumns()', type: 'Function', defaultVal: 'minFuzzyScore: 0.45', description: 'Performs 1-to-1 greedy exact, alias, fuzzy, and preset column mapping with confidence metadata.' },
          { name: 'validateIngestRows()', type: 'Function', defaultVal: 'async', description: 'Coerces currency, accounting negatives, percentages, European decimals, Excel dates, enums, uniqueness, and cross-column rules.' },
          { name: 'exportFailedRowsCsv()', type: 'Function', defaultVal: 'escapeFormulas: true', description: 'Exports only invalid rows with _row_number and _import_errors while neutralizing formula prefixes.' },
          { name: 'runBatchCommit()', type: 'Function', defaultVal: 'batchSize: 100', description: 'Uploads validated rows in batches with bounded concurrency, retries, progress tracking, AbortSignal cancellation, and server rejection reconciliation.' },
          { name: 'PallattuIngest', type: 'Class', defaultVal: '-', description: 'Embeddable 4-step import wizard UI using --pd-* theme tokens and WCAG 2.2 AA semantics.' },
          { name: 'PallattuIngestElement', type: 'CustomElement', defaultVal: '<pallattu-ingest>', description: 'Standalone Web Component supporting JSON <script> config slots and pi-* custom events.' },
        ],
      },
    ],
  },
  {
    id: 'ingest-parsing-api',
    title: 'CSV, TSV & XLSX Parsing',
    category: 'API Reference',
    summary:
      'Chunk-safe RFC-4180 CSV/TSV streaming parser, delimiter detection, header deduplication, and zero-dependency native ZIP + OpenXML .xlsx workbook reader.',
    keywords: [
      'parseIngestSource',
      'parseDelimitedText',
      'parseDelimitedStream',
      'parseDelimitedReadable',
      'detectDelimiter',
      'normalizeHeaders',
      'listXlsxSheets',
      'parseXlsxBuffer',
      'colRefToIndex',
      'excelSerialToIsoDate',
    ],
    sections: [
      {
        id: 'delimited-streaming',
        heading: 'Streaming CSV/TSV & Delimiter Detection',
        paragraphs: [
          'parseDelimitedStream() processes multi-megabyte ReadableStream<Uint8Array> files chunk-by-chunk with UTF-8 multi-byte safety and multiline RFC-4180 quote preservation. detectDelimiter() selects between comma, semicolon, tab, and pipe automatically.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { detectDelimiter, parseDelimitedStream, parseDelimitedText } from '@pallattu/ingest';

const delimiter = detectDelimiter(sampleChunk); // ',', ';', '\\t', or '|'
const table = parseDelimitedText(csvText, {
  delimiter,
  headerRowIndex: 0,
  skipEmptyRows: true,
});

// Stream directly from File.stream() without loading full text first
const streamed = await parseDelimitedStream(file.stream(), {
  maxRows: 50_000,
  signal: abortController.signal,
});`,
        },
      },
      {
        id: 'native-xlsx',
        heading: 'Native Multi-Sheet XLSX Reader',
        paragraphs: [
          'Reads .xlsx archives using native ZIP Central Directory parsing and browser/Node DecompressionStream("deflate-raw"). Lists worksheet names in workbook order and extracts shared strings, inline strings, booleans, and Excel serial dates without external libraries.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { listXlsxSheets, parseXlsxBuffer } from '@pallattu/ingest';

const bytes = new Uint8Array(await file.arrayBuffer());
const sheets = await listXlsxSheets(bytes); // [{ index: 0, name: 'Summary', path: ... }, ...]
const table = await parseXlsxBuffer(bytes, {
  sheet: 'Orders',
  headerRowIndex: 0,
});`,
        },
        apiTable: [
          { name: 'detectDelimiter(sample)', type: 'Function', defaultVal: "','", description: 'Scores comma, tab, semicolon, and pipe outside quotes on the first lines.' },
          { name: 'normalizeHeaders(raw)', type: 'Function', defaultVal: '-', description: 'Trims headers, names empty columns as column_N, and deduplicates repeats with _2, _3.' },
          { name: 'listXlsxSheets(bytes)', type: 'Promise<XlsxSheetInfo[]>', defaultVal: '-', description: 'Lists visible sheets in an .xlsx archive in workbook order.' },
          { name: 'parseXlsxBuffer(bytes, opts?)', type: 'Promise<ParsedIngestTable>', defaultVal: 'sheet: 0', description: 'Extracts typed worksheet cells from named or indexed sheets.' },
          { name: 'excelSerialToIsoDate(serial)', type: 'Function', defaultVal: '-', description: 'Converts Excel 1900 serial numbers (handling the 1900 leap-year bug) to YYYY-MM-DD.' },
        ],
      },
    ],
  },
  {
    id: 'ingest-mapping-validation-api',
    title: 'Column Mapping, Coercion & Validation',
    category: 'API Reference',
    summary:
      '1-to-1 greedy column auto-mapper with aliases and saved JSON presets, paired with locale-aware coercion, uniqueness checks, bulk fixes, and failed-row CSV export.',
    keywords: [
      'IngestSchema',
      'IngestFieldSpec',
      'autoMapColumns',
      'applyColumnMappingOverride',
      'serializeMappingPreset',
      'parseMappingPreset',
      'coerceIngestValue',
      'validateIngestRows',
      'applyIngestCellEdit',
      'applyIngestBulkFix',
      'exportFailedRowsCsv',
    ],
    sections: [
      {
        id: 'schema-mapping',
        heading: 'Schema Definition & 1-to-1 Auto-Mapping',
        paragraphs: [
          'autoMapColumns() prioritizes saved presets, exact key/label matches, configured aliases, and normalized token similarity (Jaccard/Dice) so mismatched spreadsheet exports map cleanly without assigning two columns to one field.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import {
  applyColumnMappingOverride,
  autoMapColumns,
  parseMappingPreset,
  serializeMappingPreset,
} from '@pallattu/ingest';

let mapping = autoMapColumns(table.headers, schema, {
  minFuzzyScore: 0.45,
  preset: savedPreset,
});

// Override a column manually in UI state
mapping = applyColumnMappingOverride(mapping, 'Client Name', 'customer', schema);

// Save or restore user presets as validated JSON
const json = serializeMappingPreset(mapping, 'erp-orders-v1');
const restored = parseMappingPreset(json);`,
        },
      },
      {
        id: 'coercion-validation',
        heading: 'Locale-Aware Coercion, Fixes & Failed-Row CSV',
        paragraphs: [
          'validateIngestRows() coerces currency strings ("$1,250.50"), accounting negatives ("(45.00)"), percentages, European decimals ("1.234,50"), booleans, calendar-validated dates, and Excel serial numbers. applyIngestCellEdit() and applyIngestBulkFix() edit parsed tables immutably.',
        ],
        apiTable: [
          { name: 'coerceIngestValue(raw, field)', type: 'Function', defaultVal: "decimalSeparator: 'auto'", description: 'Normalizes numbers, booleans, dates, strings, and enums with explicit failure reasons.' },
          { name: 'validateIngestRows(table, map, schema)', type: 'Promise<IngestValidationResult>', defaultVal: '-', description: 'Validates types, required, min/max, pattern, enum, unique duplicates, and async row hooks.' },
          { name: 'applyIngestCellEdit(table, rowIdx, hdr, val)', type: 'Function', defaultVal: '-', description: 'Returns an updated ParsedIngestTable after editing one cell by rowIndex and sourceHeader.' },
          { name: 'applyIngestBulkFix(table, hdr, fix)', type: 'Function', defaultVal: '-', description: 'Applies trim, fillBlank, or replace across an entire column immutably.' },
          { name: 'exportFailedRowsCsv(validation, opts?)', type: 'Function', defaultVal: 'escapeFormulas: true', description: 'Generates CSV containing only invalid rows with _row_number and _import_errors.' },
        ],
      },
    ],
  },
  {
    id: 'ingest-commit-ui-api',
    title: 'Batch Commit, Wizard UI & <pallattu-ingest>',
    category: 'API Reference',
    summary:
      'Chunked batch uploads with cancellation and partial server rejections, the PallattuIngest wizard controller, and the declarative <pallattu-ingest> Web Component.',
    keywords: [
      'runBatchCommit',
      'mergeServerRejections',
      'PallattuIngest',
      'PallattuIngestElement',
      'registerPallattuIngestElement',
      'PallattuIngestView',
      'PallattuIngestComponent',
      '@pallattu/react/ingest',
      '@pallattu/vue/ingest',
      '@pallattu/angular/ingest',
      'defaultIngestMessages',
      'PallattuIngestOptions',
    ],
    sections: [
      {
        id: 'batch-commit',
        heading: 'Chunked Batch Commit & Partial Server Rejections',
        paragraphs: [
          'runBatchCommit() splits valid rows into configurable batches with bounded concurrency, exponential retries, monotonic progress events, and AbortSignal cancellation that leaves previously accepted batches intact. mergeServerRejections() feeds backend per-row error reasons back into the Review grid for quick correction.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { mergeServerRejections, runBatchCommit } from '@pallattu/ingest';

const result = await runBatchCommit(validation.validRows, {
  batchSize: 200,
  maxConcurrent: 2,
  maxRetries: 2,
  signal: controller.signal,
  onProgress: (p) => console.log(\`\${p.percent}% (\${p.acceptedCount} accepted)\`),
  onBatch: async ({ rows, signal }) => {
    const res = await fetch('/api/orders/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rows }),
      signal,
    });
    return res.json(); // { acceptedRowIndexes, rejectedRows: { [rowIndex]: 'Duplicate SKU' } }
  },
});

if (Object.keys(result.rejectedRows).length > 0) {
  const retryView = mergeServerRejections(validation, result);
  console.log('Rows needing fix:', retryView.invalidCount);
}`,
        },
      },
      {
        id: 'wizard-and-wc',
        heading: 'PallattuIngest & <pallattu-ingest> Web Component',
        paragraphs: [
          'Register <pallattu-ingest> via registerPallattuIngestElement() for declarative HTML or framework templates. Both PallattuIngest and <pallattu-ingest> support theme="light" | "dark", dir="ltr" | "rtl", custom messages dictionaries, snapshot preservation on DOM reconnect, and bubbling pi-* custom events.',
        ],
        codeTabs: [
          {
            label: 'Web Component',
            language: 'html',
            content: `<pallattu-ingest id="importer" theme="light" dir="ltr" batch-size="200">
  <script type="application/json">
    {
      "schema": {
        "fields": [
          { "key": "orderId", "label": "Order ID", "type": "string", "required": true, "unique": true },
          { "key": "amount", "label": "Amount", "type": "number", "required": true, "min": 0 }
        ]
      }
    }
  </script>
</pallattu-ingest>

<script type="module">
  import { registerPallattuIngestElement } from '@pallattu/ingest';
  registerPallattuIngestElement();
  const el = document.getElementById('importer');
  el.onCommit = ({ rows }) => fetch('/api/import', { method: 'POST', body: JSON.stringify({ rows }) }).then((r) => r.json());
  el.addEventListener('pi-complete', (ev) => console.log(ev.detail.result));
</script>`,
          },
          {
            label: 'TypeScript Controller',
            language: 'ts',
            content: `import { PallattuIngest } from '@pallattu/ingest';

const wizard = new PallattuIngest(container, {
  schema,
  theme: 'dark',
  dir: 'ltr',
  onStepChange: (step) => console.log('Step:', step),
  onComplete: (result) => console.log('Finished:', result),
});

await wizard.loadText('Order #,Total ($)\\nORD-1,120.50');`,
          },
          {
            label: 'React',
            language: 'tsx',
            content: `// npm install @pallattu/ingest @pallattu/react
import { useRef } from 'react';
import { PallattuIngestView } from '@pallattu/react/ingest';
import type { PallattuIngest } from '@pallattu/ingest';

export function OrdersImporter({ schema }: { schema: Parameters<typeof PallattuIngestView>[0]['schema'] }) {
  const ref = useRef<PallattuIngest | null>(null);
  return <PallattuIngestView ref={ref} schema={schema} batchSize={200} />;
}`,
          },
          {
            label: 'Vue',
            language: 'html',
            content: `<!-- npm install @pallattu/ingest @pallattu/vue -->
<script setup lang="ts">
import { PallattuIngestView } from '@pallattu/vue/ingest';
</script>

<template>
  <PallattuIngestView :options="{ schema, batchSize: 200 }" />
</template>`,
          },
          {
            label: 'Angular',
            language: 'ts',
            content: `// npm install @pallattu/ingest @pallattu/angular
import { Component } from '@angular/core';
import { PallattuIngestComponent } from '@pallattu/angular/ingest';

@Component({
  selector: 'app-orders-importer',
  standalone: true,
  imports: [PallattuIngestComponent],
  template: '<pallattu-ingest-view [options]="ingestOptions" />',
})
export class OrdersImporterComponent {
  ingestOptions = { schema, batchSize: 200 };
}`,
          },
        ],
      },
    ],
  },
];

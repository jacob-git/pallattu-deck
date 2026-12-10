import { parseDelimitedReadable, parseDelimitedText } from './delimited.js';
import { IngestError, assertNotAborted } from './errors.js';
import type {
  IngestFormat,
  IngestSourceInput,
  ParseSourceOptions,
  ParsedIngestTable,
} from './types.js';
import { parseXlsxBuffer } from './xlsx-reader.js';

export function isXlsxBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function inferFormatFromFileName(fileName?: string): IngestFormat | undefined {
  if (!fileName) return undefined;
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) return 'xlsx';
  if (lower.endsWith('.tsv') || lower.endsWith('.tab')) return 'tsv';
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) return 'csv';
  return undefined;
}

function isBlobLike(value: unknown): value is Blob {
  return typeof Blob !== 'undefined' && value instanceof Blob;
}

function isReadableStreamLike(value: unknown): value is ReadableStream<Uint8Array> {
  return typeof ReadableStream !== 'undefined' && value instanceof ReadableStream;
}

export async function parseIngestSource(
  input: IngestSourceInput,
  options?: ParseSourceOptions
): Promise<ParsedIngestTable> {
  assertNotAborted(options?.signal);
  const hintedFormat = options?.format ?? inferFormatFromFileName(options?.fileName);

  if (typeof input === 'string') {
    if (hintedFormat === 'xlsx') {
      throw new IngestError('Cannot parse plain string input as binary XLSX.', 'format');
    }
    return parseDelimitedText(input, {
      delimiter: options?.delimiter ?? (hintedFormat === 'tsv' ? '\t' : undefined),
      quote: options?.quote,
      headerRowIndex: options?.headerRowIndex,
      skipEmptyRows: options?.skipEmptyRows,
      maxRows: options?.maxRows,
      signal: options?.signal,
    });
  }

  if (isReadableStreamLike(input)) {
    if (hintedFormat === 'xlsx') {
      const bytes = new Uint8Array(await new Response(input).arrayBuffer());
      assertNotAborted(options?.signal);
      return parseXlsxBuffer(bytes, options);
    }
    return parseDelimitedReadable(input, {
      delimiter: options?.delimiter ?? (hintedFormat === 'tsv' ? '\t' : undefined),
      quote: options?.quote,
      headerRowIndex: options?.headerRowIndex,
      skipEmptyRows: options?.skipEmptyRows,
      maxRows: options?.maxRows,
      signal: options?.signal,
    });
  }

  const bytes = isBlobLike(input)
    ? new Uint8Array(await input.arrayBuffer())
    : input instanceof Uint8Array
      ? input
      : new Uint8Array(input);

  assertNotAborted(options?.signal);

  if (hintedFormat === 'xlsx' || (!hintedFormat && isXlsxBytes(bytes))) {
    return parseXlsxBuffer(bytes, {
      sheet: options?.sheet,
      headerRowIndex: options?.headerRowIndex,
      skipEmptyRows: options?.skipEmptyRows,
      maxRows: options?.maxRows,
      signal: options?.signal,
    });
  }

  const text = new TextDecoder('utf-8').decode(bytes);
  return parseDelimitedText(text, {
    delimiter: options?.delimiter ?? (hintedFormat === 'tsv' ? '\t' : undefined),
    quote: options?.quote,
    headerRowIndex: options?.headerRowIndex,
    skipEmptyRows: options?.skipEmptyRows,
    maxRows: options?.maxRows,
    signal: options?.signal,
  });
}

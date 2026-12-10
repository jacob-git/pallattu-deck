export type IngestFormat = 'csv' | 'tsv' | 'xlsx';

export type IngestCellValue = string | number | boolean | null;

export type IngestErrorCode = 'aborted' | 'format' | 'parse' | 'xlsx' | 'zip';

export interface DelimitedParseOptions {
  delimiter?: string;
  quote?: string;
  headerRowIndex?: number;
  skipEmptyRows?: boolean;
  maxRows?: number;
  signal?: AbortSignal;
}

export interface XlsxSheetInfo {
  name: string;
  index: number;
  path: string;
}

export interface XlsxParseOptions {
  sheet?: string | number;
  headerRowIndex?: number;
  skipEmptyRows?: boolean;
  maxRows?: number;
  signal?: AbortSignal;
}

export interface ParsedIngestRow {
  rowIndex: number;
  cells: IngestCellValue[];
  record: Record<string, IngestCellValue>;
}

export interface ParsedIngestTable {
  format: IngestFormat;
  headers: string[];
  rows: ParsedIngestRow[];
  totalParsedRows: number;
  truncated: boolean;
  delimiter?: string;
  sheetName?: string;
  sheetNames?: string[];
  headerRowIndex: number;
}

export type IngestSourceInput =
  | string
  | ArrayBuffer
  | Uint8Array
  | Blob
  | ReadableStream<Uint8Array>;

export interface ParseSourceOptions {
  format?: IngestFormat;
  fileName?: string;
  delimiter?: string;
  quote?: string;
  sheet?: string | number;
  headerRowIndex?: number;
  skipEmptyRows?: boolean;
  maxRows?: number;
  signal?: AbortSignal;
}

export type IngestFieldType = 'string' | 'number' | 'boolean' | 'date' | 'enum';

export type IngestValidationErrorCode =
  | 'required'
  | 'type'
  | 'min'
  | 'max'
  | 'pattern'
  | 'enum'
  | 'unique'
  | 'custom'
  | 'server';

export interface IngestValidationIssue {
  rowIndex: number;
  fieldKey: string;
  code: IngestValidationErrorCode;
  message: string;
  value?: unknown;
}

export type IngestRowValidatorResult =
  | void
  | null
  | string
  | Array<{ fieldKey: string; message: string }>;

export interface IngestFieldSpec {
  key: string;
  label?: string;
  type: IngestFieldType;
  required?: boolean;
  aliases?: readonly string[];
  defaultValue?: unknown;
  enumValues?: readonly string[];
  caseInsensitiveEnum?: boolean;
  min?: number;
  max?: number;
  pattern?: RegExp;
  unique?: boolean;
  trim?: boolean;
  decimalSeparator?: '.' | ',' | 'auto';
  transform?: (raw: unknown, row: Record<string, IngestCellValue>) => unknown;
  validate?: (
    value: unknown,
    record: Record<string, unknown>,
    rowIndex: number
  ) => string | null | undefined | Promise<string | null | undefined>;
}

export interface IngestSchema {
  fields: readonly IngestFieldSpec[];
  validateRow?: (
    record: Record<string, unknown>,
    rowIndex: number
  ) => IngestRowValidatorResult | Promise<IngestRowValidatorResult>;
}

export type ColumnMappingConfidence = 'exact' | 'alias' | 'fuzzy' | 'manual' | 'unmapped';

export interface ColumnMappingEntry {
  sourceHeader: string;
  targetKey: string | null;
  confidence: ColumnMappingConfidence;
  score: number;
}

export interface ColumnMappingResult {
  entries: ColumnMappingEntry[];
  bySource: Record<string, string | null>;
  unmappedRequiredFields: string[];
  duplicateTargets: string[];
}

export interface ColumnMappingPreset {
  version: 1;
  name?: string;
  mappings: Record<string, string | null>;
}

export interface AutoMapOptions {
  minFuzzyScore?: number;
  preset?: Record<string, string | null> | ColumnMappingPreset;
}

export interface ValidatedIngestRow {
  rowIndex: number;
  raw: Record<string, IngestCellValue>;
  data: Record<string, unknown>;
  valid: boolean;
  issues: IngestValidationIssue[];
}

export interface IngestValidationResult {
  headers: string[];
  rows: ValidatedIngestRow[];
  validRows: ValidatedIngestRow[];
  invalidRows: ValidatedIngestRow[];
  totalRows: number;
  validCount: number;
  invalidCount: number;
  columnErrorCounts: Record<string, number>;
}

export type IngestBulkFix =
  | { type: 'trim' }
  | { type: 'fillBlank'; value: IngestCellValue }
  | { type: 'replace'; find: string; replaceWith: string };

export interface ExportFailedRowsOptions {
  delimiter?: string;
  includeRowNumber?: boolean;
  includeErrorColumn?: boolean;
  escapeFormulas?: boolean;
}

export interface IngestBatchPayload<TRow = Record<string, unknown>> {
  batchIndex: number;
  totalBatches: number;
  rowIndexes: number[];
  rows: TRow[];
  signal?: AbortSignal;
}

export interface IngestBatchCommitResponse {
  acceptedRowIndexes?: readonly number[];
  rejectedRows?: Record<number, string>;
}

export interface IngestCommitProgress {
  completedBatches: number;
  totalBatches: number;
  processedRows: number;
  totalRows: number;
  acceptedCount: number;
  rejectedCount: number;
  percent: number;
}

export interface IngestBatchCommitOptions<TRow = Record<string, unknown>> {
  batchSize?: number;
  maxConcurrent?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  stopOnBatchError?: boolean;
  signal?: AbortSignal;
  mapRow?: (row: ValidatedIngestRow) => TRow;
  onBatch: (
    payload: IngestBatchPayload<TRow>
  ) => void | IngestBatchCommitResponse | Promise<void | IngestBatchCommitResponse>;
  onProgress?: (progress: IngestCommitProgress) => void;
  onBatchError?: (error: unknown, info: { batchIndex: number; attempt: number }) => void;
}

export interface IngestCommitResult {
  totalRows: number;
  acceptedRowIndexes: number[];
  rejectedRows: Record<number, string>;
  completedBatches: number;
  failedBatches: number;
  totalBatches: number;
  aborted: boolean;
}

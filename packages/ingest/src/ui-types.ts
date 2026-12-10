import type {
  ColumnMappingPreset,
  ColumnMappingResult,
  IngestBatchCommitResponse,
  IngestBatchPayload,
  IngestCommitProgress,
  IngestCommitResult,
  IngestSchema,
  IngestValidationResult,
  ParsedIngestTable,
} from './types.js';

export type IngestWizardStep = 'upload' | 'map' | 'review' | 'commit' | 'complete';

export type IngestDirection = 'ltr' | 'rtl';

export interface IngestMessages {
  wizardLabel: string;
  stepUpload: string;
  stepMap: string;
  stepReview: string;
  stepCommit: string;
  uploadTitle: string;
  uploadHint: string;
  chooseFile: string;
  orPasteLabel: string;
  pastePlaceholder: string;
  parsePasteBtn: string;
  mapTitle: string;
  sheetLabel: string;
  headerRowLabel: string;
  applyParseBtn: string;
  sourceColumnHeader: string;
  sampleValuesHeader: string;
  confidenceHeader: string;
  targetFieldHeader: string;
  ignoreColumnOption: string;
  missingRequiredPrefix: string;
  duplicateTargetPrefix: string;
  copyPresetBtn: string;
  presetCopiedStatus: string;
  backBtn: string;
  continueReviewBtn: string;
  reviewTitle: string;
  totalRowsLabel: string;
  validRowsLabel: string;
  errorRowsLabel: string;
  showErrorsOnlyLabel: string;
  bulkFixFieldLabel: string;
  bulkFixActionLabel: string;
  bulkFixTrimOption: string;
  bulkFixFillOption: string;
  bulkFixValuePlaceholder: string;
  applyBulkFixBtn: string;
  rowNumberHeader: string;
  statusHeader: string;
  statusValid: string;
  downloadFailedBtn: string;
  importValidBtn: string;
  commitTitle: string;
  completeTitle: string;
  acceptedLabel: string;
  rejectedLabel: string;
  failedBatchesLabel: string;
  cancelCommitBtn: string;
  retryRejectedBtn: string;
  importAnotherBtn: string;
  truncationNotice: string;
  abortedNotice: string;
}

export const defaultIngestMessages: IngestMessages = {
  wizardLabel: 'Data import wizard',
  stepUpload: '1. Upload',
  stepMap: '2. Map Columns',
  stepReview: '3. Review & Fix',
  stepCommit: '4. Import',
  uploadTitle: 'Upload or paste spreadsheet data',
  uploadHint: 'Drop a .csv, .tsv, or .xlsx file here, or select one from your computer.',
  chooseFile: 'Choose file',
  orPasteLabel: 'Or paste CSV / TSV rows directly',
  pastePlaceholder: 'Order #,Client,Region,Total ($)\nORD-101,Acme,North,1250.50',
  parsePasteBtn: 'Parse Pasted Data',
  mapTitle: 'Map incoming columns to target fields',
  sheetLabel: 'Worksheet',
  headerRowLabel: 'Header row (0-based)',
  applyParseBtn: 'Apply',
  sourceColumnHeader: 'Source column',
  sampleValuesHeader: 'Sample values',
  confidenceHeader: 'Match',
  targetFieldHeader: 'Target field',
  ignoreColumnOption: 'Ignore column',
  missingRequiredPrefix: 'Missing required fields:',
  duplicateTargetPrefix: 'Duplicate target mappings:',
  copyPresetBtn: 'Copy Mapping Preset',
  presetCopiedStatus: 'Mapping preset JSON copied.',
  backBtn: 'Back',
  continueReviewBtn: 'Continue to Review',
  reviewTitle: 'Review validation results and fix issues',
  totalRowsLabel: 'Total rows',
  validRowsLabel: 'Valid',
  errorRowsLabel: 'With errors',
  showErrorsOnlyLabel: 'Show errors only',
  bulkFixFieldLabel: 'Bulk fix column',
  bulkFixActionLabel: 'Action',
  bulkFixTrimOption: 'Trim whitespace',
  bulkFixFillOption: 'Fill blank cells',
  bulkFixValuePlaceholder: 'Replacement value',
  applyBulkFixBtn: 'Apply Fix',
  rowNumberHeader: 'Row #',
  statusHeader: 'Status',
  statusValid: 'Valid',
  downloadFailedBtn: 'Download Failed CSV',
  importValidBtn: 'Import Valid Rows',
  commitTitle: 'Importing validated rows...',
  completeTitle: 'Import finished',
  acceptedLabel: 'Accepted',
  rejectedLabel: 'Rejected',
  failedBatchesLabel: 'Failed batches',
  cancelCommitBtn: 'Cancel Upload',
  retryRejectedBtn: 'Review & Retry Rejected Rows',
  importAnotherBtn: 'Import Another File',
  truncationNotice: 'Showing first rows of preview to keep editing responsive.',
  abortedNotice: 'Upload cancelled. Previously committed batches were kept.',
};

export interface IngestWizardSnapshot {
  step: IngestWizardStep;
  fileName?: string;
  sheetName?: string;
  sheetNames: string[];
  headerRowIndex: number;
  table: ParsedIngestTable | null;
  mapping: ColumnMappingResult | null;
  validation: IngestValidationResult | null;
  showErrorsOnly: boolean;
  commitResult: IngestCommitResult | null;
}

export interface PallattuIngestOptions {
  schema: IngestSchema;
  theme?: 'light' | 'dark' | (string & {});
  dir?: IngestDirection;
  messages?: Partial<IngestMessages>;
  initialPreset?: ColumnMappingPreset;
  batchSize?: number;
  maxConcurrent?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  allowPaste?: boolean;
  allowPresetExport?: boolean;
  maxPreviewRows?: number;
  onCommit?: (
    payload: IngestBatchPayload
  ) => Promise<IngestBatchCommitResponse | void> | IngestBatchCommitResponse | void;
  onStepChange?: (step: IngestWizardStep) => void;
  onParse?: (table: ParsedIngestTable) => void;
  onValidationChange?: (result: IngestValidationResult) => void;
  onProgress?: (progress: IngestCommitProgress) => void;
  onComplete?: (result: IngestCommitResult) => void;
  onError?: (error: Error) => void;
  onPresetSave?: (preset: ColumnMappingPreset, json: string) => void;
}

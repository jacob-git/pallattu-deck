export type DiffKind = 'text' | 'json' | 'table';

export type DiffChangeStatus = 'added' | 'removed' | 'modified' | 'unchanged';

export type DiffApprovalDecision = 'pending' | 'accepted' | 'rejected';

export interface DiffSummary {
  added: number;
  removed: number;
  modified: number;
  unchanged: number;
  totalChanges: number;
}

export interface TextDiffLine {
  type: 'context' | 'added' | 'removed';
  oldLineNumber: number | null;
  newLineNumber: number | null;
  text: string;
}

export interface TextDiffHunk {
  id: string;
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  header: string;
  lines: TextDiffLine[];
}

export interface TextDiffOptions {
  contextLines?: number;
  ignoreWhitespace?: boolean;
}

export interface TextDiffResult {
  schemaVersion: 1;
  kind: 'text';
  oldText: string;
  newText: string;
  hunks: TextDiffHunk[];
  summary: DiffSummary;
}

export interface JsonDiffEntry {
  id: string;
  path: string;
  segments: Array<string | number>;
  status: Exclude<DiffChangeStatus, 'unchanged'>;
  oldValue?: unknown;
  newValue?: unknown;
}

export interface JsonDiffOptions {
  ignoreKeys?: readonly string[];
  includeUnchanged?: boolean;
}

export interface JsonDiffResult {
  schemaVersion: 1;
  kind: 'json';
  entries: JsonDiffEntry[];
  summary: DiffSummary;
}

export interface TableDiffCellDelta {
  column: string;
  status: Exclude<DiffChangeStatus, 'unchanged'>;
  oldValue?: unknown;
  newValue?: unknown;
}

export interface TableDiffRow {
  id: string;
  key: string;
  status: DiffChangeStatus;
  oldRow?: Record<string, unknown>;
  newRow?: Record<string, unknown>;
  cells: TableDiffCellDelta[];
}

export interface TableDiffOptions {
  keyField?: string;
  keyFields?: readonly string[];
  columns?: readonly string[];
  ignoreColumns?: readonly string[];
  includeUnchanged?: boolean;
}

export interface TableDiffResult {
  schemaVersion: 1;
  kind: 'table';
  keyFields: string[];
  columns: string[];
  rows: TableDiffRow[];
  summary: DiffSummary;
}

export type AnyDiffResult = TextDiffResult | JsonDiffResult | TableDiffResult;

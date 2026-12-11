export type {
  AnyDiffResult,
  DiffApprovalDecision,
  DiffChangeStatus,
  DiffKind,
  DiffSummary,
  JsonDiffEntry,
  JsonDiffOptions,
  JsonDiffResult,
  TableDiffCellDelta,
  TableDiffOptions,
  TableDiffResult,
  TableDiffRow,
  TextDiffHunk,
  TextDiffLine,
  TextDiffOptions,
  TextDiffResult,
} from './types.js';

export { applyTextDiffDecisions, diffText } from './text-diff.js';
export { applyJsonDiffDecisions, diffJson, isDeepEqual } from './json-diff.js';
export { applyTableDiffDecisions, diffTable } from './table-diff.js';
export {
  DIFF_SCHEMA_VERSION,
  DiffConfigError,
  cloneDiffValue,
  parseDiffResult,
  serializeDiffResult,
} from './serialize.js';

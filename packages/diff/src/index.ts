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

export type {
  DiffDecisionEvent,
  DiffFilterKind,
  DiffLayoutMode,
  DiffMessages,
  DiffTextDirection,
  DiffTheme,
  PallattuDiffOptions,
  PallattuDiffState,
} from './ui-types.js';

export { defaultDiffMessages } from './ui-types.js';
export { DiffHistoryStack } from './history.js';
export { DIFF_STYLE_ID, ensureDiffStyles } from './ui-styles.js';
export { getDiffChangeIds, getVisibleDiffChangeIds } from './render-viewer.js';
export { PallattuDiff } from './diff.js';
export {
  PallattuDiffElement,
  registerPallattuDiffElement,
  type PallattuDiffElementAttributes,
} from './web-component.js';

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

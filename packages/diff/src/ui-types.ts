import type { AnyDiffResult, DiffApprovalDecision } from './types.js';

export type DiffTheme = 'light' | 'dark';

export type DiffTextDirection = 'ltr' | 'rtl';

export type DiffLayoutMode = 'side-by-side' | 'unified';

export type DiffFilterKind = 'all' | 'added' | 'removed' | 'modified';

export interface DiffDecisionEvent {
  decisions: Record<string, DiffApprovalDecision>;
  changedId: string | null;
  decision: DiffApprovalDecision | 'bulk';
  acceptedCount: number;
  rejectedCount: number;
  pendingCount: number;
}

export interface DiffMessages {
  regionLabel: string;
  toolbarLabel: string;
  sideBySide: string;
  unified: string;
  filterAll: string;
  filterAdded: string;
  filterRemoved: string;
  filterModified: string;
  prevChange: string;
  nextChange: string;
  acceptAll: string;
  rejectAll: string;
  acceptChange: string;
  rejectChange: string;
  undo: string;
  redo: string;
  emptyChanges: string;
  beforeLabel: string;
  afterLabel: string;
  statusAccepted: string;
  statusRejected: string;
  statusPending: string;
  movedFocusAnnouncement: string;
  decisionAnnouncement: string;
}

export const defaultDiffMessages: DiffMessages = {
  regionLabel: 'Structured diff and approval viewer',
  toolbarLabel: 'Diff viewer controls',
  sideBySide: 'Side by side',
  unified: 'Unified',
  filterAll: 'All',
  filterAdded: 'Added',
  filterRemoved: 'Removed',
  filterModified: 'Modified',
  prevChange: 'Prev',
  nextChange: 'Next',
  acceptAll: 'Accept all',
  rejectAll: 'Reject all',
  acceptChange: 'Accept',
  rejectChange: 'Reject',
  undo: 'Undo',
  redo: 'Redo',
  emptyChanges: 'No matching changes.',
  beforeLabel: 'Before',
  afterLabel: 'After',
  statusAccepted: 'Accepted',
  statusRejected: 'Rejected',
  statusPending: 'Pending',
  movedFocusAnnouncement: 'Focused change {index} of {total}',
  decisionAnnouncement: 'Marked {id} as {decision}',
};

export interface PallattuDiffOptions {
  diff: AnyDiffResult;
  layout?: DiffLayoutMode;
  filter?: DiffFilterKind;
  theme?: DiffTheme;
  dir?: DiffTextDirection;
  showApprovals?: boolean;
  decisions?: Readonly<Record<string, DiffApprovalDecision>>;
  messages?: Partial<DiffMessages>;
  onDecisionChange?: (event: DiffDecisionEvent) => void;
  onLayoutChange?: (layout: DiffLayoutMode) => void;
  onFilterChange?: (filter: DiffFilterKind) => void;
}

export interface PallattuDiffState {
  diff: AnyDiffResult;
  layout: DiffLayoutMode;
  filter: DiffFilterKind;
  decisions: Record<string, DiffApprovalDecision>;
  focusedChangeId: string | null;
  acceptedCount: number;
  rejectedCount: number;
  pendingCount: number;
  canUndo: boolean;
  canRedo: boolean;
}

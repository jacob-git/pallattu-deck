import type {
  QueryAst,
  QueryFieldOption,
  QueryFieldSchema,
  QueryValidationIssue,
} from './types.js';

export type QueryTheme = 'light' | 'dark';

export type QueryTextDirection = 'ltr' | 'rtl';

export type QueryViewMode = 'builder' | 'compact';

export type QueryChangeAction =
  | 'add-rule'
  | 'add-group'
  | 'update-node'
  | 'remove-node'
  | 'reorder'
  | 'undo'
  | 'redo'
  | 'clear'
  | 'api';

export interface QueryChangeEvent {
  ast: QueryAst;
  action: QueryChangeAction;
  valid: boolean;
  issues: QueryValidationIssue[];
  summary: string;
}

export type AsyncQueryOptionsLoader = (
  fieldName: string,
  search: string
) => Promise<readonly QueryFieldOption[]>;

export interface QueryMessages {
  regionLabel: string;
  toolbarLabel: string;
  andLabel: string;
  orLabel: string;
  notLabel: string;
  addRule: string;
  addGroup: string;
  removeNode: string;
  moveUp: string;
  moveDown: string;
  undo: string;
  redo: string;
  clearAll: string;
  compactMode: string;
  builderMode: string;
  fieldLabel: string;
  operatorLabel: string;
  valueLabel: string;
  minValueLabel: string;
  maxValueLabel: string;
  loadingOptions: string;
  optionsError: string;
  emptyRules: string;
  summaryPrefix: string;
  addedRuleAnnouncement: string;
  addedGroupAnnouncement: string;
  removedNodeAnnouncement: string;
  movedNodeAnnouncement: string;
  undidAnnouncement: string;
  redidAnnouncement: string;
  clearedAnnouncement: string;
}

export const defaultQueryMessages: QueryMessages = {
  regionLabel: 'Visual query rule builder',
  toolbarLabel: 'Query builder controls',
  andLabel: 'AND',
  orLabel: 'OR',
  notLabel: 'NOT',
  addRule: '+ Add rule',
  addGroup: '+ Add group',
  removeNode: 'Remove',
  moveUp: 'Move up',
  moveDown: 'Move down',
  undo: 'Undo',
  redo: 'Redo',
  clearAll: 'Clear',
  compactMode: 'Compact chips',
  builderMode: 'Full builder',
  fieldLabel: 'Field',
  operatorLabel: 'Operator',
  valueLabel: 'Value',
  minValueLabel: 'From',
  maxValueLabel: 'To',
  loadingOptions: 'Loading options...',
  optionsError: 'Failed to load options',
  emptyRules: 'No active filters. Add a rule to start filtering.',
  summaryPrefix: 'Summary:',
  addedRuleAnnouncement: 'Added query rule',
  addedGroupAnnouncement: 'Added nested query group',
  removedNodeAnnouncement: 'Removed query item',
  movedNodeAnnouncement: 'Reordered query item',
  undidAnnouncement: 'Undid query change',
  redidAnnouncement: 'Redid query change',
  clearedAnnouncement: 'Cleared all query rules',
};

export interface PallattuQueryOptions {
  schema: QueryFieldSchema[];
  ast?: QueryAst;
  theme?: QueryTheme;
  dir?: QueryTextDirection;
  viewMode?: QueryViewMode;
  editable?: boolean;
  showSummary?: boolean;
  maxDepth?: number;
  messages?: Partial<QueryMessages>;
  loadFieldOptions?: AsyncQueryOptionsLoader;
  onChange?: (event: QueryChangeEvent) => void;
  onError?: (error: Error) => void;
}

export interface PallattuQueryState {
  ast: QueryAst;
  viewMode: QueryViewMode;
  valid: boolean;
  issues: QueryValidationIssue[];
  summary: string;
  canUndo: boolean;
  canRedo: boolean;
}

import type {
  AggregationOp,
  AggregationSpec,
  AsyncQueryAdapter,
  AsyncQueryContext,
  CalculatedFieldDefinition,
  DatasetDefinition,
  DatasetRelationship,
  DatasetRow,
  DateGrain,
  ExplainMetricContext,
  ExplainRatioComponent,
  ExplainSplitRow,
  FieldRole,
  FieldSchema,
  FieldType,
  FilterOperator,
  FilterProvenance,
  FilterRule,
  FilterScope,
  MeasureDefinition,
  MetricExplanation,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  RelationshipCardinality,
  SavedMetricQuestion,
  SortSpec,
  WindowFieldSpec,
  WindowOp,
} from '@pallattu/data';
import type {
  DeckExplainDetailProvider,
  DeckOpenAnalysisEvent,
} from './explain.js';

export type {
  AggregationOp,
  AggregationSpec,
  AsyncQueryAdapter,
  AsyncQueryContext,
  CalculatedFieldDefinition,
  DatasetDefinition,
  DatasetRelationship,
  DatasetRow,
  DateGrain,
  ExplainMetricContext,
  ExplainRatioComponent,
  ExplainSplitRow,
  FieldRole,
  FieldSchema,
  FieldType,
  FilterOperator,
  FilterProvenance,
  FilterRule,
  FilterScope,
  MeasureDefinition,
  MetricExplanation,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  RelationshipCardinality,
  SavedMetricQuestion,
  SortSpec,
  WindowFieldSpec,
  WindowOp,
};

export interface AsyncDatasetDefinition {
  id: string;
  name?: string;
  schema?: FieldSchema[];
  /** Optional TTL in milliseconds for caching async query responses (0 = no cache). */
  cacheTtlMs?: number;
  query: AsyncQueryAdapter;
  getDistinctValues?: (field: string, filters: FilterRule[]) => Promise<unknown[]> | unknown[];
}

export type DeckMode = 'view' | 'edit';

export type DeckDensity = 'compact' | 'comfortable' | 'spacious';

export type DeckDirection = 'ltr' | 'rtl';

export interface DeckMessages {
  editDashboard?: string;
  doneEditing?: string;
  addWidget?: string;
  undo?: string;
  redo?: string;
  save?: string;
}

export interface DeckThemeTokens {
  fontFamily?: string;
  bg?: string;
  surface?: string;
  surfaceSubtle?: string;
  border?: string;
  text?: string;
  textMuted?: string;
  accent?: string;
  accentHover?: string;
  accentText?: string;
  radius?: string;
  shadow?: string;
  chartColors?: string[];
}

export interface DeckThemeDefinition {
  name: string;
  /** Built-in base appearance ('light' or 'dark'). Defaults to 'light'. */
  base?: 'light' | 'dark';
  density?: DeckDensity;
  tokens: DeckThemeTokens;
}

export type DeckTheme = 'light' | 'dark' | (string & {});

export interface GridPosition {
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
}

export type DeckParameterType = 'string' | 'number' | 'boolean' | 'date';

export type DeckParameterValue = string | number | boolean;

export interface DeckParameterOption {
  value: DeckParameterValue;
  label?: string;
}

export interface DeckParameterConfig {
  id: string;
  label: string;
  type: DeckParameterType;
  defaultValue: DeckParameterValue;
  allowedValues?: Array<DeckParameterValue | DeckParameterOption>;
  min?: number;
  max?: number;
  step?: number;
  description?: string;
}

export type DeckConditionOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'in'
  | 'notIn'
  | 'isTrue'
  | 'isFalse';

export interface DeckConditionRule {
  parameterId: string;
  operator: DeckConditionOperator;
  value?: DeckParameterValue | DeckParameterValue[];
}

export interface DeckConditionGroup {
  match?: 'and' | 'or';
  rules: DeckConditionRule[];
}

export type WidgetVisibilityRule = DeckConditionRule | DeckConditionGroup;

export type WidgetConditionalTone = 'default' | 'positive' | 'warning' | 'danger' | 'info';

export interface WidgetConditionalPresentation {
  id?: string;
  when: WidgetVisibilityRule;
  title?: string;
  options?: Record<string, unknown>;
  tone?: WidgetConditionalTone;
}

export interface DeckSectionConfig {
  id: string;
  title: string;
  description?: string;
  pageId?: string;
  order?: number;
  collapsible?: boolean;
  collapsed?: boolean;
  pageBreakBefore?: boolean;
  visibleWhen?: WidgetVisibilityRule;
}

export interface DeckNarrowLayoutItem {
  widgetId: string;
  order: number;
  h?: number;
  hidden?: boolean;
}

export type DeckLayoutViewport = 'auto' | 'desktop' | 'narrow';

export type DeckPageSize = 'letter' | 'a4';

export type DeckPageOrientation = 'portrait' | 'landscape';

export interface DeckPaginationConfig {
  pageSize?: DeckPageSize;
  orientation?: DeckPageOrientation;
  repeatHeader?: string;
  repeatFooter?: string;
  maxRowsPerPage?: number;
  showPageNumbers?: boolean;
}

export interface WidgetConfig {
  id: string;
  type: string;
  title: string;
  position: GridPosition;
  /** Optional page/tab ID when multi-page reports are used. */
  pageId?: string;
  /** Optional section ID when page sections are used. */
  sectionId?: string;
  /** Optional explicit page break before this widget in paginated output. */
  pageBreakBefore?: boolean;
  datasetId?: string;
  query?: QuerySpec;
  options?: Record<string, unknown>;
  visibleWhen?: WidgetVisibilityRule;
  conditionalPresentation?: WidgetConditionalPresentation[];
}

export interface DeckLayoutConfig {
  columns: number;
  rowHeight: number;
  gap: number;
}

export type FilterControlKind = 'select' | 'multiSelect' | 'range' | 'dateRange';

export interface FilterControlConfig {
  id: string;
  datasetId: string;
  field: string;
  label?: string;
  kind?: FilterControlKind;
}

export interface DeckPageConfig {
  id: string;
  title: string;
}

export interface DeckComment {
  id: string;
  widgetId: string;
  author: string;
  text: string;
  createdAt: string;
  resolved?: boolean;
}

export interface DeckCapabilities {
  /** UI affordance flag (not a security boundary; enforce authorization on the backend). */
  allowEdit?: boolean;
  allowExport?: boolean;
  allowShare?: boolean;
  allowedWidgetTypes?: string[];
}

export interface DeckSaveStatus {
  status: 'clean' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict';
  revision: number;
  error?: string;
  lastSavedAt?: number;
}

export interface DeckSaveResult {
  revision?: number;
  conflict?: boolean;
}

export type DeckActionTrigger = 'select' | 'drillThrough';

export type DeckActionKind = 'navigatePage' | 'filter' | 'resetFilters';

export type DeckActionResetBehavior =
  | 'restoreOrigin'
  | 'clearActionFilters'
  | 'keepFilters';

export interface DeckActionParameterMapping {
  /** Field on the selected datum/event, or '$value' / '$seriesKey'. */
  sourceField: string;
  /** Field filtered on the destination dataset or target widgets. */
  targetField: string;
  /** Filter operator applied to the mapped parameter (default 'eq'). */
  operator?: FilterOperator;
  /** Optional explicit target dataset ID for this mapped filter. */
  targetDatasetId?: string;
}

export interface DeckActionConfig {
  id: string;
  label?: string;
  /** Widget ID that triggers this action (or '*' for any widget). */
  sourceWidgetId: string;
  trigger: DeckActionTrigger;
  kind: DeckActionKind;
  /** Destination page ID when kind === 'navigatePage'. */
  targetPageId?: string;
  /** Mapped parameters copied from selected datum/event into FilterRules. */
  parameterMappings?: DeckActionParameterMapping[];
  /** Scope applied to generated FilterRules ('global' | 'dataset' | 'widget', default 'dataset'). */
  filterScope?: FilterScope;
  /** Explicit target dataset ID when filterScope === 'dataset'. */
  targetDatasetId?: string;
  /** Explicit target widget IDs when filterScope === 'widget'. */
  targetWidgetIds?: string[];
  /** Behavior when navigating back from a drill page (default 'restoreOrigin'). */
  resetBehavior?: DeckActionResetBehavior;
}

export interface DeckNavigationEntry {
  actionId: string;
  actionLabel: string;
  sourceWidgetId: string;
  fromPageId: string | null;
  toPageId: string | null;
  originFilters: FilterRule[];
  appliedFilterIds: string[];
  parameterSummary: string;
  resetBehavior: DeckActionResetBehavior;
}

export interface DeckActionExecutedEvent {
  action: DeckActionConfig;
  sourceWidgetId: string;
  fromPageId: string | null;
  toPageId: string | null;
  appliedFilters: FilterRule[];
  navigationDepth: number;
}

export interface DeckBookmarkScope {
  /** Include activePageId in this bookmark (default true). */
  includePage?: boolean;
  /** Include active filters (filter bar, cross-filters, drill filters) (default true). */
  includeFilters?: boolean;
  /** Include widget component states (chart viewport/hiddenSeries/selection, table search/sorts/column filters/visibility) (default true). */
  includeWidgetStates?: boolean;
  /** Include active dashboard parameter values in this bookmark (default true). */
  includeParameters?: boolean;
}

export interface DeckBookmarkConfig {
  id: string;
  name: string;
  description?: string;
  activePageId?: string | null;
  filters: FilterRule[];
  /** JSON-serializable widget state snapshots keyed by widget ID (ChartState, TableState, or custom widget state). */
  widgetStates?: Record<string, Record<string, unknown>>;
  /** Optional saved dashboard parameter values keyed by parameter ID. */
  parameterValues?: Record<string, DeckParameterValue>;
  scope?: DeckBookmarkScope;
  createdAt?: string;
  updatedAt?: string;
}

export interface DeckConfig {
  version: 1;
  id: string;
  title: string;
  revision?: number;
  pages?: DeckPageConfig[];
  activePageId?: string;
  layout: DeckLayoutConfig;
  widgets: WidgetConfig[];
  sections?: DeckSectionConfig[];
  narrowLayout?: DeckNarrowLayoutItem[];
  pagination?: DeckPaginationConfig;
  filters: FilterRule[];
  filterControls?: FilterControlConfig[];
  parameters?: DeckParameterConfig[];
  parameterValues?: Record<string, DeckParameterValue>;
  actions?: DeckActionConfig[];
  bookmarks?: DeckBookmarkConfig[];
  activeBookmarkId?: string;
  savedQuestions?: SavedMetricQuestion[];
  relationships?: DatasetRelationship[];
  comments?: DeckComment[];
  theme?: DeckTheme;
  themeTokens?: DeckThemeTokens;
  density?: DeckDensity;
  dir?: DeckDirection;
  locale?: string;
  messages?: DeckMessages;
}

export interface DeckDrillThroughEvent {
  widgetId: string;
  datasetId?: string;
  field: string;
  value: unknown;
  seriesKey?: string;
  datum?: DatasetRow;
  records?: DatasetRow[];
}

export interface WidgetContext {
  container: HTMLElement;
  widget: WidgetConfig;
  mode: DeckMode;
  filters: FilterRule[];
  getFilters: () => FilterRule[];
  parameters?: Record<string, DeckParameterValue>;
  getParameterValues?: () => Record<string, DeckParameterValue>;
  setParameterValue?: (id: string, value: DeckParameterValue) => void;
  getDataset: (datasetId: string) => RegisteredDataset | undefined;
  isAsyncDataset: (datasetId: string) => boolean;
  query: (spec: QuerySpec) => QueryResult;
  queryAsync: (spec: QuerySpec, signal?: AbortSignal) => Promise<QueryResult>;
  emitFilter: (rule: FilterRule | null) => void;
  emitSelect?: (event: Omit<DeckDrillThroughEvent, 'widgetId'>) => void;
  hasWidgetAction?: (trigger: DeckActionTrigger) => boolean;
  emitDrillThrough?: (event: Omit<DeckDrillThroughEvent, 'widgetId'>) => void;
  onExplainSubtotal?: (ctx: {
    groupField: string;
    groupValue: unknown;
    columnKey: string;
    value: unknown;
    rows: DatasetRow[];
  }) => void;
  attachChartSync?: (group: string, target: unknown, widgetId: string) => () => void;
  updateOptions: (patch: Record<string, unknown>) => void;
}

export interface WidgetInstance {
  update?: (widget: WidgetConfig, mode: DeckMode) => void;
  resize?: () => void;
  destroy?: () => void;
  getState?: () => Record<string, unknown> | undefined;
  setState?: (state: Record<string, unknown>) => void;
  resetState?: () => void;
}

export interface WidgetDefinition {
  type: string;
  label: string;
  version?: number;
  defaultSize?: { w: number; h: number };
  validateOptions?: (options: Record<string, unknown>) => string | null;
  mount: (ctx: WidgetContext) => WidgetInstance | void;
}

export interface DeckOptions {
  config?: DeckConfig | string;
  mode?: DeckMode;
  theme?: DeckTheme;
  themeTokens?: DeckThemeTokens;
  density?: DeckDensity;
  dir?: DeckDirection;
  locale?: string;
  messages?: DeckMessages;
  datasets?: DatasetDefinition[];
  asyncSources?: AsyncDatasetDefinition[];
  relationships?: DatasetRelationship[];
  measures?: MeasureDefinition[];
  widgets?: WidgetDefinition[];
  capabilities?: DeckCapabilities;
  autosaveDelayMs?: number;
  showToolbar?: boolean;
  showFormulaBar?: boolean;
  maxHistory?: number;
  enableExplain?: boolean;
  onExplainDetail?: DeckExplainDetailProvider;
  onOpenAnalysis?: (event: DeckOpenAnalysisEvent) => void;
  onSave?: (
    config: DeckConfig,
    meta: { revision: number }
  ) => void | DeckSaveResult | Promise<void | DeckSaveResult>;
  onDrillThrough?: (event: DeckDrillThroughEvent) => void;
  onActionExecuted?: (event: DeckActionExecutedEvent) => void;
  onBookmarkChange?: (event: {
    bookmarks: DeckBookmarkConfig[];
    activeBookmarkId: string | null;
  }) => void;
  onParameterChange?: (event: {
    parameterId?: string;
    values: Record<string, DeckParameterValue>;
  }) => void;
}

export interface DeckEventMap {
  change: { config: DeckConfig };
  modeChange: { mode: DeckMode };
  widgetAdd: { widget: WidgetConfig };
  widgetUpdate: { widget: WidgetConfig };
  widgetRemove: { widgetId: string };
  widgetSelect: { widgetId: string | null };
  filterChange: { filters: FilterRule[] };
  drillThrough: DeckDrillThroughEvent;
  actionExecuted: DeckActionExecutedEvent;
  navigationChange: { stack: DeckNavigationEntry[]; activePageId: string | null };
  bookmarkChange: { bookmarks: DeckBookmarkConfig[]; activeBookmarkId: string | null };
  parameterChange: { parameterId?: string; values: Record<string, DeckParameterValue> };
  layoutViewportChange: { viewport: DeckLayoutViewport; printPreview: boolean };
  explainMetric: { widgetId: string; explanation: MetricExplanation };
  openAnalysis: DeckOpenAnalysisEvent;
  save: { config: DeckConfig };
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

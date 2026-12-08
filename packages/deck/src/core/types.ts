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
  FieldRole,
  FieldSchema,
  FieldType,
  FilterOperator,
  FilterProvenance,
  FilterRule,
  FilterScope,
  MeasureDefinition,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  RelationshipCardinality,
  SortSpec,
  WindowFieldSpec,
  WindowOp,
} from '@pallattu/data';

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
  FieldRole,
  FieldSchema,
  FieldType,
  FilterOperator,
  FilterProvenance,
  FilterRule,
  FilterScope,
  MeasureDefinition,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  RelationshipCardinality,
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

export interface WidgetConfig {
  id: string;
  type: string;
  title: string;
  position: GridPosition;
  /** Optional page/tab ID when multi-page reports are used. */
  pageId?: string;
  datasetId?: string;
  query?: QuerySpec;
  options?: Record<string, unknown>;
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

export interface DeckConfig {
  version: 1;
  id: string;
  title: string;
  revision?: number;
  pages?: DeckPageConfig[];
  activePageId?: string;
  layout: DeckLayoutConfig;
  widgets: WidgetConfig[];
  filters: FilterRule[];
  filterControls?: FilterControlConfig[];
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
  getDataset: (datasetId: string) => RegisteredDataset | undefined;
  isAsyncDataset: (datasetId: string) => boolean;
  query: (spec: QuerySpec) => QueryResult;
  queryAsync: (spec: QuerySpec, signal?: AbortSignal) => Promise<QueryResult>;
  emitFilter: (rule: FilterRule | null) => void;
  emitDrillThrough?: (event: Omit<DeckDrillThroughEvent, 'widgetId'>) => void;
  updateOptions: (patch: Record<string, unknown>) => void;
}

export interface WidgetInstance {
  update?: (widget: WidgetConfig, mode: DeckMode) => void;
  resize?: () => void;
  destroy?: () => void;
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
  maxHistory?: number;
  onSave?: (
    config: DeckConfig,
    meta: { revision: number }
  ) => void | DeckSaveResult | Promise<void | DeckSaveResult>;
  onDrillThrough?: (event: DeckDrillThroughEvent) => void;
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
  save: { config: DeckConfig };
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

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

export type DeckTheme = 'light' | 'dark';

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

export interface DeckConfig {
  version: 1;
  id: string;
  title: string;
  layout: DeckLayoutConfig;
  widgets: WidgetConfig[];
  filters: FilterRule[];
  filterControls?: FilterControlConfig[];
  theme?: DeckTheme;
}

export interface DeckDrillThroughEvent {
  widgetId: string;
  datasetId?: string;
  field: string;
  value: unknown;
  seriesKey?: string;
  datum?: DatasetRow;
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
  defaultSize?: { w: number; h: number };
  mount: (ctx: WidgetContext) => WidgetInstance | void;
}

export interface DeckOptions {
  config?: DeckConfig | string;
  mode?: DeckMode;
  theme?: DeckTheme;
  datasets?: DatasetDefinition[];
  asyncSources?: AsyncDatasetDefinition[];
  relationships?: DatasetRelationship[];
  measures?: MeasureDefinition[];
  widgets?: WidgetDefinition[];
  showToolbar?: boolean;
  maxHistory?: number;
  onSave?: (config: DeckConfig) => void | Promise<void>;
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

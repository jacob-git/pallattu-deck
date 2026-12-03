import type {
  AggregationOp,
  AggregationSpec,
  AsyncQueryAdapter,
  AsyncQueryContext,
  DatasetDefinition,
  DatasetRow,
  FieldRole,
  FieldSchema,
  FieldType,
  FilterOperator,
  FilterRule,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  SortSpec,
} from '@pallattu/data';

export type {
  AggregationOp,
  AggregationSpec,
  AsyncQueryAdapter,
  AsyncQueryContext,
  DatasetDefinition,
  DatasetRow,
  FieldRole,
  FieldSchema,
  FieldType,
  FilterOperator,
  FilterRule,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  SortSpec,
};

export interface AsyncDatasetDefinition {
  id: string;
  name?: string;
  schema?: FieldSchema[];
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
  widgets?: WidgetDefinition[];
  showToolbar?: boolean;
  maxHistory?: number;
  onSave?: (config: DeckConfig) => void | Promise<void>;
}

export interface DeckEventMap {
  change: { config: DeckConfig };
  modeChange: { mode: DeckMode };
  widgetAdd: { widget: WidgetConfig };
  widgetUpdate: { widget: WidgetConfig };
  widgetRemove: { widgetId: string };
  widgetSelect: { widgetId: string | null };
  filterChange: { filters: FilterRule[] };
  save: { config: DeckConfig };
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

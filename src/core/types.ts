export type DeckMode = 'view' | 'edit';

export type DeckTheme = 'light' | 'dark';

export type DatasetRow = Record<string, unknown>;

export type FieldType = 'string' | 'number' | 'date' | 'boolean';

export interface FieldSchema {
  name: string;
  type: FieldType;
  label?: string;
}

export interface DatasetDefinition {
  id: string;
  name?: string;
  rows: DatasetRow[];
  schema?: FieldSchema[];
}

export type FilterOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'in'
  | 'notIn'
  | 'contains'
  | 'between';

export interface FilterRule {
  id?: string;
  field: string;
  operator: FilterOperator;
  value: unknown;
  datasetId?: string;
}

export type AggregationOp =
  | 'sum'
  | 'avg'
  | 'min'
  | 'max'
  | 'count'
  | 'countDistinct';

export interface AggregationSpec {
  field: string;
  op: AggregationOp;
  as?: string;
}

export interface SortSpec {
  field: string;
  direction: 'asc' | 'desc';
}

export interface QuerySpec {
  datasetId: string;
  filters?: FilterRule[];
  groupBy?: string[];
  aggregations?: AggregationSpec[];
  sort?: SortSpec[];
  limit?: number;
}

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

export interface DeckConfig {
  version: 1;
  id: string;
  title: string;
  layout: DeckLayoutConfig;
  widgets: WidgetConfig[];
  filters: FilterRule[];
  theme?: DeckTheme;
}

export interface WidgetContext {
  container: HTMLElement;
  widget: WidgetConfig;
  mode: DeckMode;
  getDataset: (datasetId: string) => DatasetDefinition | undefined;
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

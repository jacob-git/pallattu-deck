import './styles/pallattu-deck.css';

export { PallattuDeck } from './core/deck.js';
export {
  DECK_CONFIG_VERSION,
  DEFAULT_LAYOUT,
  cloneConfig,
  createDefaultConfig,
  decodeConfigFromHash,
  encodeConfigToHash,
  parseDeckConfig,
  serializeDeckConfig,
  validateDeckConfig,
} from './core/config.js';
export { EventEmitter } from './core/events.js';
export { DeckStore } from './core/store.js';
export {
  DASHBOARD_TEMPLATES,
  createConfigFromTemplate,
  type DashboardTemplateId,
  type DashboardTemplateSummary,
} from './core/templates.js';
export {
  PallattuDeckElement,
  registerPallattuDeckElement,
} from './web-component.js';
export { WidgetRegistry, textWidgetDefinition } from './widgets/registry.js';

export type {
  AggregationOp,
  AggregationSpec,
  AsyncDatasetDefinition,
  AsyncQueryAdapter,
  AsyncQueryContext,
  CalculatedFieldDefinition,
  DatasetDefinition,
  DatasetRelationship,
  DatasetRow,
  DateGrain,
  DeckCapabilities,
  DeckConfig,
  DeckDrillThroughEvent,
  DeckEventMap,
  DeckLayoutConfig,
  DeckMode,
  DeckOptions,
  DeckPageConfig,
  DeckSaveResult,
  DeckSaveStatus,
  DeckTheme,
  FieldRole,
  FieldSchema,
  FieldType,
  FilterControlConfig,
  FilterControlKind,
  FilterOperator,
  FilterProvenance,
  FilterRule,
  FilterScope,
  GridPosition,
  MeasureDefinition,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  RelationshipCardinality,
  SortSpec,
  ValidationResult,
  WidgetConfig,
  WidgetContext,
  WidgetDefinition,
  WidgetInstance,
} from './core/types.js';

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
  DatasetDefinition,
  DatasetRow,
  DeckConfig,
  DeckEventMap,
  DeckLayoutConfig,
  DeckMode,
  DeckOptions,
  DeckTheme,
  FieldRole,
  FieldSchema,
  FieldType,
  FilterControlConfig,
  FilterOperator,
  FilterRule,
  GridPosition,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  SortSpec,
  ValidationResult,
  WidgetConfig,
  WidgetContext,
  WidgetDefinition,
  WidgetInstance,
} from './core/types.js';

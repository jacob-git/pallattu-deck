import './styles/pallattu-deck.css';

export { PallattuDeck } from './core/deck.js';
export {
  DECK_CONFIG_VERSION,
  DEFAULT_LAYOUT,
  cloneConfig,
  createDefaultConfig,
  parseDeckConfig,
  serializeDeckConfig,
  validateDeckConfig,
} from './core/config.js';
export { EventEmitter } from './core/events.js';
export { DeckStore } from './core/store.js';
export { WidgetRegistry, textWidgetDefinition } from './widgets/registry.js';

export type {
  AggregationOp,
  AggregationSpec,
  DatasetDefinition,
  DatasetRow,
  DeckConfig,
  DeckEventMap,
  DeckLayoutConfig,
  DeckMode,
  DeckOptions,
  DeckTheme,
  FieldSchema,
  FieldType,
  FilterOperator,
  FilterRule,
  GridPosition,
  QuerySpec,
  SortSpec,
  ValidationResult,
  WidgetConfig,
  WidgetContext,
  WidgetDefinition,
  WidgetInstance,
} from './core/types.js';

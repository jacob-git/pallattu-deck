import './styles/pallattu-deck.css';

export { PallattuDeck } from './core/deck.js';
export {
  applyBackResetBehavior,
  buildActionFilters,
  mergeActionFilters,
  resolveActionParameterValue,
  resolveMatchingActions,
} from './core/actions.js';
export {
  captureBookmarkSnapshot,
  computeBookmarkApplication,
  deleteBookmark,
  resolveBookmarkScope,
  sanitizeWidgetState,
  upsertBookmark,
} from './core/bookmarks.js';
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
export {
  diagnoseDeckConfig,
  type DeckDiagnostic,
  type DiagnoseDeckOptions,
} from './core/diagnostics.js';
export {
  createNaturalLanguageAuthoringAdapter,
  summarizeConfigDiff,
  type NaturalLanguageAuthoringAdapterOptions,
  type NaturalLanguageAuthoringContext,
  type NaturalLanguagePreviewResult,
  type NaturalLanguageProposal,
  type NaturalLanguageTargetDeck,
} from './core/nl-authoring.js';
export { DeckStore } from './core/store.js';
export {
  DASHBOARD_TEMPLATES,
  createConfigFromTemplate,
  type DashboardTemplateId,
  type DashboardTemplateSummary,
} from './core/templates.js';
export {
  applyThemeTokensToElement,
  getRegisteredTheme,
  listRegisteredThemes,
  registerTheme,
  resolveThemeAppearance,
  unregisterTheme,
  type ResolvedThemeAppearance,
} from './core/themes.js';
export {
  PallattuDeckElement,
  registerPallattuDeckElement,
  type PallattuDeckElementAttributes,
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
  DeckActionConfig,
  DeckActionExecutedEvent,
  DeckActionKind,
  DeckActionParameterMapping,
  DeckActionResetBehavior,
  DeckActionTrigger,
  DeckBookmarkConfig,
  DeckBookmarkScope,
  DeckComment,
  DeckConfig,
  DeckDensity,
  DeckDirection,
  DeckDrillThroughEvent,
  DeckEventMap,
  DeckLayoutConfig,
  DeckMessages,
  DeckMode,
  DeckNavigationEntry,
  DeckOptions,
  DeckPageConfig,
  DeckSaveResult,
  DeckSaveStatus,
  DeckTheme,
  DeckThemeDefinition,
  DeckThemeTokens,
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
  WindowFieldSpec,
  WindowOp,
} from './core/types.js';

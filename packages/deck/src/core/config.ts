import { DECK_CONFIG_VERSION, validateDeckConfig } from './config-validation.js';
import type { DeckConfig, DeckLayoutConfig } from './types.js';

export { DECK_CONFIG_VERSION, validateDeckConfig };

export const DEFAULT_LAYOUT: DeckLayoutConfig = {
  columns: 12,
  rowHeight: 72,
  gap: 12,
};

/**
 * Deep-clones a DeckConfig for in-memory use, preserving function references
 * (such as custom formatters or compute callbacks) and cloning Date instances.
 * Unlike JSON serialization, this is not intended for durable storage.
 */
export function cloneConfig<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return new Date(value.getTime()) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => cloneConfig(item)) as unknown as T;
  }
  const copy: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    copy[key] = cloneConfig(val);
  }
  return copy as T;
}

export function createDefaultConfig(overrides?: Partial<DeckConfig>): DeckConfig {
  const base: DeckConfig = {
    version: DECK_CONFIG_VERSION,
    id: overrides?.id ?? `deck-${Date.now().toString(36)}`,
    title: overrides?.title ?? 'Untitled Dashboard',
    layout: {
      ...DEFAULT_LAYOUT,
      ...(overrides?.layout ?? {}),
    },
    widgets: overrides?.widgets ? cloneConfig(overrides.widgets) : [],
    filters: overrides?.filters ? cloneConfig(overrides.filters) : [],
    ...(overrides?.pages ? { pages: cloneConfig(overrides.pages) } : {}),
    ...(overrides?.activePageId ? { activePageId: overrides.activePageId } : {}),
    ...(overrides?.sections ? { sections: cloneConfig(overrides.sections) } : {}),
    ...(overrides?.narrowLayout ? { narrowLayout: cloneConfig(overrides.narrowLayout) } : {}),
    ...(overrides?.pagination ? { pagination: cloneConfig(overrides.pagination) } : {}),
    ...(typeof overrides?.revision === 'number' ? { revision: overrides.revision } : {}),
    ...(overrides?.filterControls
      ? { filterControls: cloneConfig(overrides.filterControls) }
      : {}),
    ...(overrides?.parameters ? { parameters: cloneConfig(overrides.parameters) } : {}),
    ...(overrides?.parameterValues
      ? { parameterValues: cloneConfig(overrides.parameterValues) }
      : {}),
    ...(overrides?.actions ? { actions: cloneConfig(overrides.actions) } : {}),
    ...(overrides?.bookmarks ? { bookmarks: cloneConfig(overrides.bookmarks) } : {}),
    ...(overrides?.activeBookmarkId ? { activeBookmarkId: overrides.activeBookmarkId } : {}),
    ...(overrides?.savedQuestions ? { savedQuestions: cloneConfig(overrides.savedQuestions) } : {}),
    ...(overrides?.relationships
      ? { relationships: cloneConfig(overrides.relationships) }
      : {}),
    ...(overrides?.comments ? { comments: cloneConfig(overrides.comments) } : {}),
    theme: overrides?.theme ?? 'light',
    ...(overrides?.themeTokens ? { themeTokens: cloneConfig(overrides.themeTokens) } : {}),
    ...(overrides?.density ? { density: overrides.density } : {}),
  };
  return base;
}

/**
 * Serializes a validated DeckConfig to JSON.
 *
 * Persistence contract:
 * - Supported values: strings, finite numbers, booleans, null, plain objects, and arrays.
 * - Functions (such as custom formatValue or computed field callbacks) are omitted by JSON.
 *   Use declarative valueFormat presets and declarative computed field operators for persistence.
 * - Date instances serialize to ISO 8601 strings.
 * - Invalid configs or non-finite geometry/option numbers throw before serialization.
 */
export function serializeDeckConfig(config: DeckConfig, pretty = true): string {
  const result = validateDeckConfig(config);
  if (!result.valid) {
    throw new Error(`Invalid DeckConfig: ${result.errors.join(' ')}`);
  }
  return JSON.stringify(config, null, pretty ? 2 : 0);
}

/**
 * Parses and validates a JSON-serialized DeckConfig.
 * Rejects malformed JSON, unsupported schema versions, and invalid nested structures.
 */
export function parseDeckConfig(raw: string): DeckConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid DeckConfig JSON: ${message}`);
  }

  const result = validateDeckConfig(parsed);
  if (!result.valid) {
    throw new Error(`Invalid DeckConfig: ${result.errors.join(' ')}`);
  }

  return cloneConfig(parsed as DeckConfig);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const mod = padded.length % 4;
  const full = mod === 0 ? padded : padded + '='.repeat(4 - mod);
  const binary = atob(full);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encodes a validated DeckConfig into a URL hash fragment.
 * Note: shared hashes carry only the dashboard configuration, not registered datasets.
 */
export function encodeConfigToHash(config: DeckConfig, prefix = 'deck='): string {
  const json = serializeDeckConfig(config, false);
  const bytes = new TextEncoder().encode(json);
  return `#${prefix}${bytesToBase64Url(bytes)}`;
}

/**
 * Decodes and validates a DeckConfig from a URL hash fragment.
 * Returns null if the hash does not match the prefix or fails decoding/validation.
 */
export function decodeConfigFromHash(hash: string, prefix = 'deck='): DeckConfig | null {
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!cleaned.startsWith(prefix)) return null;
  const payload = cleaned.slice(prefix.length);
  if (!payload) return null;

  try {
    const bytes = base64UrlToBytes(payload);
    const json = new TextDecoder().decode(bytes);
    return parseDeckConfig(json);
  } catch {
    return null;
  }
}

import type { DeckConfig, DeckLayoutConfig, ValidationResult } from './types.js';

export const DECK_CONFIG_VERSION = 1 as const;

export const DEFAULT_LAYOUT: DeckLayoutConfig = {
  columns: 12,
  rowHeight: 72,
  gap: 12,
};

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
    ...(overrides?.filterControls
      ? { filterControls: cloneConfig(overrides.filterControls) }
      : {}),
    theme: overrides?.theme ?? 'light',
  };
  return base;
}

export function validateDeckConfig(input: unknown): ValidationResult {
  const errors: string[] = [];

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['Config must be a non-null object.'] };
  }

  const obj = input as Record<string, unknown>;

  if (obj.version !== DECK_CONFIG_VERSION) {
    errors.push(`Unsupported config version: expected ${DECK_CONFIG_VERSION}.`);
  }

  if (typeof obj.id !== 'string' || obj.id.trim() === '') {
    errors.push('Config "id" must be a non-empty string.');
  }

  if (typeof obj.title !== 'string') {
    errors.push('Config "title" must be a string.');
  }

  if (!obj.layout || typeof obj.layout !== 'object' || Array.isArray(obj.layout)) {
    errors.push('Config "layout" must be an object.');
  } else {
    const layout = obj.layout as Record<string, unknown>;
    if (typeof layout.columns !== 'number' || layout.columns < 1 || !Number.isInteger(layout.columns)) {
      errors.push('Config "layout.columns" must be a positive integer.');
    }
    if (typeof layout.rowHeight !== 'number' || layout.rowHeight <= 0) {
      errors.push('Config "layout.rowHeight" must be a positive number.');
    }
    if (typeof layout.gap !== 'number' || layout.gap < 0) {
      errors.push('Config "layout.gap" must be a non-negative number.');
    }
  }

  if (!Array.isArray(obj.widgets)) {
    errors.push('Config "widgets" must be an array.');
  } else {
    const seenIds = new Set<string>();
    obj.widgets.forEach((widget, idx) => {
      if (!widget || typeof widget !== 'object' || Array.isArray(widget)) {
        errors.push(`Widget at index ${idx} must be an object.`);
        return;
      }
      const w = widget as Record<string, unknown>;
      if (typeof w.id !== 'string' || w.id.trim() === '') {
        errors.push(`Widget at index ${idx} must have a non-empty string "id".`);
      } else if (seenIds.has(w.id)) {
        errors.push(`Duplicate widget id "${w.id}".`);
      } else {
        seenIds.add(w.id);
      }

      if (typeof w.type !== 'string' || w.type.trim() === '') {
        errors.push(`Widget "${String(w.id ?? idx)}" must have a non-empty string "type".`);
      }

      if (!w.position || typeof w.position !== 'object' || Array.isArray(w.position)) {
        errors.push(`Widget "${String(w.id ?? idx)}" must have a "position" object.`);
      } else {
        const pos = w.position as Record<string, unknown>;
        if (typeof pos.x !== 'number' || pos.x < 0) {
          errors.push(`Widget "${String(w.id ?? idx)}" position.x must be >= 0.`);
        }
        if (typeof pos.y !== 'number' || pos.y < 0) {
          errors.push(`Widget "${String(w.id ?? idx)}" position.y must be >= 0.`);
        }
        if (typeof pos.w !== 'number' || pos.w <= 0) {
          errors.push(`Widget "${String(w.id ?? idx)}" position.w must be > 0.`);
        }
        if (typeof pos.h !== 'number' || pos.h <= 0) {
          errors.push(`Widget "${String(w.id ?? idx)}" position.h must be > 0.`);
        }
      }
    });
  }

  if (!Array.isArray(obj.filters)) {
    errors.push('Config "filters" must be an array.');
  }

  if (obj.theme !== undefined && obj.theme !== 'light' && obj.theme !== 'dark') {
    errors.push('Config "theme" must be "light" or "dark" if provided.');
  }

  return { valid: errors.length === 0, errors };
}

export function serializeDeckConfig(config: DeckConfig, pretty = true): string {
  return JSON.stringify(config, null, pretty ? 2 : 0);
}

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

export function encodeConfigToHash(config: DeckConfig, prefix = 'deck='): string {
  const json = serializeDeckConfig(config, false);
  const bytes = new TextEncoder().encode(json);
  return `#${prefix}${bytesToBase64Url(bytes)}`;
}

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

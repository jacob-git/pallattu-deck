import { describe, expect, it } from 'vitest';
import {
  DECK_CONFIG_VERSION,
  createDefaultConfig,
  decodeConfigFromHash,
  encodeConfigToHash,
  parseDeckConfig,
  serializeDeckConfig,
  validateDeckConfig,
} from '../src/core/config.js';

describe('DeckConfig utilities', () => {
  it('creates a valid default config', () => {
    const config = createDefaultConfig({ title: 'Sales' });
    expect(config.version).toBe(DECK_CONFIG_VERSION);
    expect(config.title).toBe('Sales');
    expect(config.layout.columns).toBe(12);
    expect(validateDeckConfig(config)).toEqual({ valid: true, errors: [] });
  });

  it('round-trips through serialize and parse', () => {
    const original = createDefaultConfig({
      id: 'sales-v1',
      title: 'Quarterly Sales',
      widgets: [
        {
          id: 'w1',
          type: 'text',
          title: 'Notes',
          position: { x: 0, y: 0, w: 6, h: 2 },
          options: { content: 'Hello' },
        },
      ],
    });

    const json = serializeDeckConfig(original);
    const parsed = parseDeckConfig(json);
    expect(parsed).toEqual(original);
  });

  it('rejects duplicate widget IDs and invalid geometry', () => {
    const invalid = {
      version: 1,
      id: 'bad',
      title: 'Bad',
      layout: { columns: 12, rowHeight: 72, gap: 12 },
      widgets: [
        { id: 'dup', type: 'text', title: 'A', position: { x: 0, y: 0, w: 4, h: 2 } },
        { id: 'dup', type: 'text', title: 'B', position: { x: -1, y: 0, w: 0, h: 2 } },
      ],
      filters: [],
    };

    const result = validateDeckConfig(invalid);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('Duplicate widget id'))).toBe(true);
    expect(result.errors.some((e) => e.includes('position.x'))).toBe(true);
    expect(result.errors.some((e) => e.includes('position.w'))).toBe(true);
  });

  it('throws on malformed JSON in parseDeckConfig', () => {
    expect(() => parseDeckConfig('{not-json')).toThrow(/Invalid DeckConfig JSON/);
  });

  it('clones configs safely even when widget options contain formatter functions', () => {
    const formatter = (v: number) => `$${v}`;
    const original = createDefaultConfig({
      id: 'fn-test',
      widgets: [
        {
          id: 'w1',
          type: 'kpi',
          title: 'Revenue',
          position: { x: 0, y: 0, w: 4, h: 2 },
          options: { formatValue: formatter },
        },
      ],
    });
    expect(original.widgets[0]?.options?.formatValue).toBe(formatter);
  });

  it('encodes and decodes DeckConfig cleanly via URL hash', () => {
    const config = createDefaultConfig({
      id: 'shared-1',
      title: 'Shared Dashboard — Q4',
      widgets: [
        {
          id: 'w1',
          type: 'text',
          title: 'Summary',
          position: { x: 0, y: 0, w: 6, h: 2 },
          options: { content: 'Unicode test: €100' },
        },
      ],
    });
    const hash = encodeConfigToHash(config);
    expect(hash.startsWith('#deck=')).toBe(true);
    expect(decodeConfigFromHash(hash)).toEqual(config);
    expect(decodeConfigFromHash('#invalid')).toBeNull();
  });
});

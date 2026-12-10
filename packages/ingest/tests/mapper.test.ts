import { describe, expect, it } from 'vitest';
import {
  applyColumnMappingOverride,
  autoMapColumns,
  computeHeaderSimilarity,
  isIngestError,
  parseMappingPreset,
  serializeMappingPreset,
  type IngestSchema,
} from '../src/index.js';

const ORDER_SCHEMA: IngestSchema = {
  fields: [
    { key: 'orderId', label: 'Order ID', type: 'string', required: true, aliases: ['Order #', 'ID'] },
    { key: 'customerEmail', label: 'Customer Email', type: 'string', required: true, aliases: ['Cust Email', 'E-mail'] },
    { key: 'amount', label: 'Amount', type: 'number', required: true, aliases: ['Total ($)', 'Revenue'] },
    { key: 'region', label: 'Region', type: 'string', required: false },
  ],
};

describe('column mapping & presets (I2)', () => {
  it('computes header similarity across normalization, tokens, and edit distance', () => {
    expect(computeHeaderSimilarity('Order ID', 'order_id')).toBe(1);
    expect(computeHeaderSimilarity('Customer Email', 'Cust Email')).toBeGreaterThan(0.5);
    expect(computeHeaderSimilarity('Region', 'Zebra')).toBeLessThan(0.4);
  });

  it('auto-maps exact, alias, and fuzzy headers 1-to-1 and flags missing required fields', () => {
    const res = autoMapColumns(
      ['Order #', 'Cust Email', 'Total ($)', 'Regon', 'Unknown Col'],
      ORDER_SCHEMA
    );

    expect(res.bySource).toEqual({
      'Order #': 'orderId',
      'Cust Email': 'customerEmail',
      'Total ($)': 'amount',
      Regon: 'region',
      'Unknown Col': null,
    });
    expect(res.entries[0]?.confidence).toBe('alias');
    expect(res.entries[3]?.confidence).toBe('fuzzy');
    expect(res.entries[4]?.confidence).toBe('unmapped');
    expect(res.unmappedRequiredFields).toEqual([]);
    expect(res.duplicateTargets).toEqual([]);

    const missing = autoMapColumns(['Order ID', 'Notes'], ORDER_SCHEMA);
    expect(missing.unmappedRequiredFields).toEqual(['customerEmail', 'amount']);
  });

  it('supports manual overrides, duplicate target detection, and JSON preset round trips', () => {
    const initial = autoMapColumns(['Col A', 'Col B'], ORDER_SCHEMA);
    const step1 = applyColumnMappingOverride(initial, 'Col A', 'orderId', ORDER_SCHEMA);
    const step2 = applyColumnMappingOverride(step1, 'Col B', 'orderId', ORDER_SCHEMA);

    expect(step2.duplicateTargets).toEqual(['orderId']);
    expect(step2.unmappedRequiredFields).toEqual(['customerEmail', 'amount']);

    const fixed = applyColumnMappingOverride(step2, 'Col B', 'amount', ORDER_SCHEMA);
    expect(fixed.duplicateTargets).toEqual([]);

    const json = serializeMappingPreset(fixed, 'Monthly Orders');
    const parsed = parseMappingPreset(json);
    expect(parsed.name).toBe('Monthly Orders');
    expect(parsed.mappings).toEqual({ 'Col A': 'orderId', 'Col B': 'amount' });

    const reapplied = autoMapColumns(['Col A', 'Col B'], ORDER_SCHEMA, { preset: parsed });
    expect(reapplied.bySource).toEqual({ 'Col A': 'orderId', 'Col B': 'amount' });
    expect(reapplied.entries[0]?.confidence).toBe('manual');

    expect(() => parseMappingPreset('{bad')).toThrow();
    try {
      parseMappingPreset(JSON.stringify({ version: 2, mappings: {} }));
    } catch (err) {
      expect(isIngestError(err) && err.code === 'parse').toBe(true);
    }
  });
});

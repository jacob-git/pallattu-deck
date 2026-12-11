import { describe, expect, it } from 'vitest';
import {
  collectDistinctColumnValues,
  matchesColumnFilter,
  type TableColumn,
  type TableRow,
} from '../src/index.js';

describe('advanced column filters and distinct value collection', () => {
  it('supports extended text operators (notContains, notEquals, blank, notBlank)', () => {
    expect(matchesColumnFilter('North America', { type: 'text', operator: 'notContains', value: 'south' })).toBe(true);
    expect(matchesColumnFilter('South America', { type: 'text', operator: 'notContains', value: 'south' })).toBe(false);
    expect(matchesColumnFilter(null, { type: 'text', operator: 'notContains', value: 'south' })).toBe(true);

    expect(matchesColumnFilter('Enterprise', { type: 'text', operator: 'notEquals', value: 'smb' })).toBe(true);
    expect(matchesColumnFilter('SMB', { type: 'text', operator: 'notEquals', value: 'smb' })).toBe(false);

    expect(matchesColumnFilter('', { type: 'text', operator: 'blank' })).toBe(true);
    expect(matchesColumnFilter(null, { type: 'text', operator: 'blank' })).toBe(true);
    expect(matchesColumnFilter('North', { type: 'text', operator: 'blank' })).toBe(false);
    expect(matchesColumnFilter('North', { type: 'text', operator: 'notBlank' })).toBe(true);
    expect(matchesColumnFilter('  ', { type: 'text', operator: 'notBlank' })).toBe(false);
  });

  it('supports extended number and date operators (neq, blank, notBlank)', () => {
    expect(matchesColumnFilter(42, { type: 'number', operator: 'neq', value: 10 })).toBe(true);
    expect(matchesColumnFilter(10, { type: 'number', operator: 'neq', value: 10 })).toBe(false);
    expect(matchesColumnFilter(null, { type: 'number', operator: 'neq', value: 10 })).toBe(true);
    expect(matchesColumnFilter(null, { type: 'number', operator: 'blank' })).toBe(true);
    expect(matchesColumnFilter(0, { type: 'number', operator: 'notBlank' })).toBe(true);

    expect(matchesColumnFilter('2026-03-10', { type: 'date', operator: 'neq', value: '2026-03-11' })).toBe(true);
    expect(matchesColumnFilter('2026-03-10', { type: 'date', operator: 'neq', value: '2026-03-10' })).toBe(false);
    expect(matchesColumnFilter('', { type: 'date', operator: 'blank' })).toBe(true);
    expect(matchesColumnFilter('2026-03-10', { type: 'date', operator: 'notBlank' })).toBe(true);
  });

  it('handles set filters with includeBlank and empty explicit exclusions', () => {
    expect(matchesColumnFilter(null, { type: 'set', values: ['North'], includeBlank: true })).toBe(true);
    expect(matchesColumnFilter(null, { type: 'set', values: ['North'], includeBlank: false })).toBe(false);
    expect(matchesColumnFilter('North', { type: 'set', values: [], includeBlank: false })).toBe(false);
    expect(matchesColumnFilter(null, { type: 'set', values: [], includeBlank: true })).toBe(true);
    expect(matchesColumnFilter('North', { type: 'set', values: [], includeBlank: true })).toBe(false);
    // Backwards compatibility: empty values with undefined includeBlank matches all
    expect(matchesColumnFilter('North', { type: 'set', values: [] })).toBe(true);
  });

  it('collects distinct values with counts and blank counts using valueGetter', () => {
    const rows: TableRow[] = [
      { id: '1', region: 'West', amount: 10 },
      { id: '2', region: 'East', amount: 20 },
      { id: '3', region: 'West', amount: 30 },
      { id: '4', region: '', amount: 40 },
      { id: '5', region: null, amount: 50 },
    ];
    const col: TableColumn = { key: 'region' };
    const result = collectDistinctColumnValues(rows, col);
    expect(result.blankCount).toBe(2);
    expect(result.values).toEqual([
      { value: 'East', label: 'East', count: 1 },
      { value: 'West', label: 'West', count: 2 },
    ]);
  });
});

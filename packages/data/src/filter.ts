import { isDateLike } from './schema.js';
import type { DatasetRow, FilterRule } from './types.js';

function toComparable(value: unknown): number | string | boolean | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return Number.isNaN(value) ? null : value;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (isDateLike(value)) {
      return Date.parse(value);
    }
    return value;
  }
  return String(value);
}

function areEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  const ca = toComparable(a);
  const cb = toComparable(b);
  return ca !== null && cb !== null && ca === cb;
}

export function matchesFilter(row: DatasetRow, rule: FilterRule): boolean {
  const cell = row[rule.field];

  switch (rule.operator) {
    case 'eq':
      return areEqual(cell, rule.value);

    case 'neq':
      return !areEqual(cell, rule.value);

    case 'gt': {
      const a = toComparable(cell);
      const b = toComparable(rule.value);
      return a !== null && b !== null && typeof a === typeof b && a > b;
    }

    case 'gte': {
      const a = toComparable(cell);
      const b = toComparable(rule.value);
      return a !== null && b !== null && typeof a === typeof b && a >= b;
    }

    case 'lt': {
      const a = toComparable(cell);
      const b = toComparable(rule.value);
      return a !== null && b !== null && typeof a === typeof b && a < b;
    }

    case 'lte': {
      const a = toComparable(cell);
      const b = toComparable(rule.value);
      return a !== null && b !== null && typeof a === typeof b && a <= b;
    }

    case 'in': {
      if (!Array.isArray(rule.value)) return false;
      return rule.value.some((item) => areEqual(cell, item));
    }

    case 'notIn': {
      if (!Array.isArray(rule.value)) return true;
      return !rule.value.some((item) => areEqual(cell, item));
    }

    case 'contains': {
      if (cell === null || cell === undefined || rule.value === null || rule.value === undefined) {
        return false;
      }
      return String(cell).toLowerCase().includes(String(rule.value).toLowerCase());
    }

    case 'between': {
      if (!Array.isArray(rule.value) || rule.value.length < 2) return false;
      const a = toComparable(cell);
      const min = toComparable(rule.value[0]);
      const max = toComparable(rule.value[1]);
      if (a === null || min === null || max === null) return false;
      if (typeof a !== typeof min || typeof a !== typeof max) return false;
      return a >= min && a <= max;
    }

    default:
      return true;
  }
}

export function applyFilters(rows: DatasetRow[], filters: FilterRule[]): DatasetRow[] {
  if (filters.length === 0) return rows;
  return rows.filter((row) => filters.every((rule) => matchesFilter(row, rule)));
}

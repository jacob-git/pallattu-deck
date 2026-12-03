import type { DatasetRow, FieldRole, FieldSchema, FieldType } from './types.js';

const ISO_DATE_PATTERN =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export function isDateLike(value: unknown): boolean {
  if (value instanceof Date) {
    return !Number.isNaN(value.getTime());
  }
  if (typeof value === 'string' && ISO_DATE_PATTERN.test(value.trim())) {
    const parsed = Date.parse(value);
    return !Number.isNaN(parsed);
  }
  return false;
}

export function formatFieldLabel(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function defaultRoleForType(type: FieldType): FieldRole {
  return type === 'number' ? 'measure' : 'dimension';
}

function classifyValue(value: unknown): FieldType {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number' && !Number.isNaN(value)) return 'number';
  if (isDateLike(value)) return 'date';
  return 'string';
}

export function inferSchema(rows: DatasetRow[], sampleSize = 500): FieldSchema[] {
  if (rows.length === 0) return [];

  const limit = Math.min(rows.length, Math.max(1, sampleSize));
  const fieldOrder: string[] = [];
  const typeCounts = new Map<string, Map<FieldType, number>>();
  const nullableFields = new Set<string>();

  for (let i = 0; i < limit; i++) {
    const row = rows[i];
    if (!row) continue;

    for (const key of Object.keys(row)) {
      if (!typeCounts.has(key)) {
        fieldOrder.push(key);
        typeCounts.set(key, new Map());
      }
      const value = row[key];
      if (value === null || value === undefined || value === '') {
        nullableFields.add(key);
        continue;
      }
      const detected = classifyValue(value);
      const counts = typeCounts.get(key)!;
      counts.set(detected, (counts.get(detected) ?? 0) + 1);
    }
  }

  for (let i = 0; i < limit; i++) {
    const row = rows[i];
    if (!row) continue;
    for (const key of fieldOrder) {
      if (!(key in row)) {
        nullableFields.add(key);
      }
    }
  }

  return fieldOrder.map((name) => {
    const counts = typeCounts.get(name)!;
    let resolvedType: FieldType = 'string';

    if (counts.size === 1) {
      resolvedType = counts.keys().next().value as FieldType;
    } else if (counts.size > 1) {
      // Mixed types default to string for safe display and comparisons
      resolvedType = 'string';
    }

    return {
      name,
      type: resolvedType,
      role: defaultRoleForType(resolvedType),
      label: formatFieldLabel(name),
      nullable: nullableFields.has(name),
    };
  });
}

export function normalizeSchema(
  rows: DatasetRow[],
  provided?: FieldSchema[]
): FieldSchema[] {
  if (!provided || provided.length === 0) {
    return inferSchema(rows);
  }
  return provided.map((field) => ({
    ...field,
    role: field.role ?? defaultRoleForType(field.type),
    label: field.label ?? formatFieldLabel(field.name),
  }));
}

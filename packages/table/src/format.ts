import type { TableValueFormat } from './types.js';

export function withTableLocale(spec?: TableValueFormat, locale?: string): TableValueFormat | undefined {
  if (!spec || !locale) return spec;
  const normalized = typeof spec === 'string' ? { type: spec } : spec;
  return normalized.locale ? spec : { ...normalized, locale };
}

export function formatTableCellValue(value: unknown, spec?: TableValueFormat): string {
  if (value === null || value === undefined) return '';
  if (!spec) return String(value);

  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return String(value);

  const normalized = typeof spec === 'string' ? { type: spec } : spec;

  switch (normalized.type) {
    case 'currency':
      return new Intl.NumberFormat(normalized.locale, {
        style: 'currency',
        currency: normalized.currency ?? 'USD',
        maximumFractionDigits: normalized.decimals ?? 0,
        minimumFractionDigits: normalized.decimals ?? 0,
      }).format(num);
    case 'percent':
      return new Intl.NumberFormat(normalized.locale, {
        style: 'percent',
        maximumFractionDigits: normalized.decimals ?? 1,
      }).format(num);
    case 'number':
      return new Intl.NumberFormat(normalized.locale, {
        maximumFractionDigits: normalized.decimals ?? 2,
      }).format(num);
    default:
      return String(value);
  }
}

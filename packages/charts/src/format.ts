import { formatCompactNumber } from './scales.js';
import type { ValueFormatSpec } from './types.js';

export function formatChartValue(value: number, spec?: ValueFormatSpec): string {
  if (!Number.isFinite(value)) return '0';
  if (!spec || spec === 'compact') {
    return formatCompactNumber(value);
  }

  const normalized = typeof spec === 'string' ? { type: spec } : spec;
  const locale = normalized.locale;

  switch (normalized.type) {
    case 'currency':
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: normalized.currency ?? 'USD',
        maximumFractionDigits: normalized.decimals ?? 0,
        minimumFractionDigits: normalized.decimals ?? 0,
      }).format(value);

    case 'percent':
      return new Intl.NumberFormat(locale, {
        style: 'percent',
        maximumFractionDigits: normalized.decimals ?? 1,
      }).format(value);

    case 'number':
      return new Intl.NumberFormat(locale, {
        maximumFractionDigits: normalized.decimals ?? 2,
      }).format(value);

    case 'compact':
    default:
      return formatCompactNumber(value);
  }
}

export function parseLocalizedNumber(raw: string, locale = 'en-US'): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let groupSep = ',';
  let decimalSep = '.';
  try {
    const parts = new Intl.NumberFormat(locale).formatToParts(1234.5);
    groupSep = parts.find((p) => p.type === 'group')?.value ?? ',';
    decimalSep = parts.find((p) => p.type === 'decimal')?.value ?? '.';
  } catch {
    // Fallback to standard US decimal formatting
  }

  let normalized = trimmed.replace(/[^0-9.,\-\s\u00A0\u202F']/g, '');
  if (groupSep) {
    normalized = normalized.split(groupSep).join('');
  }
  normalized = normalized.replace(/[\s\u00A0\u202F']/g, '');
  if (decimalSep && decimalSep !== '.') {
    normalized = normalized.replace(decimalSep, '.');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatLocalizedNumber(value: unknown, locale = 'en-US'): string {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return '';
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(num);
  } catch {
    return String(num);
  }
}

export function formatLocalizedCurrency(
  value: unknown,
  currency = 'USD',
  locale = 'en-US'
): string {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return '';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}

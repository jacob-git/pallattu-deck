import type { ExportTableCellValue, ExportTableFormat, ExportTheme } from './types.js';

export interface ResolvedExportTheme {
  mode: 'light' | 'dark';
  fontFamily: string;
  accent: string;
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  mutedText: string;
  border: string;
  positive: string;
  negative: string;
  info: string;
  warning: string;
  headerBg: string;
  headerText: string;
}

const HEX3_RE = /^#?([0-9a-f]{3})$/i;
const HEX6_RE = /^#?([0-9a-f]{6})$/i;

export function normalizeHexColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  const six = HEX6_RE.exec(trimmed);
  if (six) return six[1]!.toUpperCase();
  const three = HEX3_RE.exec(trimmed);
  if (three) {
    const [r, g, b] = three[1]!.toUpperCase().split('');
    return `${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function resolveFontFamily(fontFamily?: string): string {
  if (!fontFamily) return 'Arial';
  const first = fontFamily.split(',')[0]?.replace(/['"]/g, '').trim();
  if (!first || /^(system-ui|sans-serif|serif|monospace|-apple-system)$/i.test(first)) {
    return 'Arial';
  }
  return first;
}

export function resolveExportTheme(theme?: ExportTheme): ResolvedExportTheme {
  const isDark = theme?.mode === 'dark';
  const accent = normalizeHexColor(theme?.accentColor, isDark ? '3B82F6' : '2563EB');
  const background = normalizeHexColor(theme?.backgroundColor, isDark ? '0F172A' : 'FFFFFF');
  const text = normalizeHexColor(theme?.textColor, isDark ? 'F8FAFC' : '0F172A');
  const mutedText = normalizeHexColor(theme?.mutedTextColor, isDark ? '94A3B8' : '475569');
  const border = normalizeHexColor(theme?.borderColor, isDark ? '334155' : 'CBD5E1');

  return {
    mode: isDark ? 'dark' : 'light',
    fontFamily: resolveFontFamily(theme?.fontFamily),
    accent,
    background,
    surface: isDark ? '1E293B' : 'F8FAFC',
    surfaceAlt: isDark ? '172033' : 'F1F5F9',
    text,
    mutedText,
    border,
    positive: isDark ? '34D399' : '059669',
    negative: isDark ? 'F87171' : 'DC2626',
    info: accent,
    warning: isDark ? 'FBBF24' : 'D97706',
    headerBg: isDark ? '1E293B' : '0F172A',
    headerText: 'FFFFFF',
  };
}

export function formatTableCellValue(
  value: ExportTableCellValue,
  format?: ExportTableFormat,
  locale = 'en-US'
): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    try {
      if (format === 'currency') {
        return new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: 'USD',
          maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 2,
        }).format(value);
      }
      if (format === 'percent') {
        const pct = Math.abs(value) <= 1 ? value : value / 100;
        return new Intl.NumberFormat(locale, {
          style: 'percent',
          maximumFractionDigits: 1,
        }).format(pct);
      }
      if (format === 'number') {
        return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
      }
    } catch {
      return String(value);
    }
    return String(value);
  }
  return String(value);
}

export function defaultExportFileName(title: string, ext: 'pptx' | 'pdf', override?: string): string {
  const trimmed = override?.trim();
  if (trimmed) {
    const suffix = `.${ext}`;
    return trimmed.toLowerCase().endsWith(suffix) ? trimmed : `${trimmed}${suffix}`;
  }
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'export'}.${ext}`;
}

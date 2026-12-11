import { getTableCellValue } from './row-model.js';
import type {
  TableColumn,
  TableConditionalColorScaleRule,
  TableConditionalFormatRule,
  TableConditionalHighlightRule,
  TableConditionalIconSet,
  TableConditionalIconSetRule,
  TableRow,
} from './types.js';

export interface ConditionalFormatColumnStats {
  min: number;
  max: number;
  median: number;
  sortedAsc: number[];
}

export interface ConditionalFormatContext {
  columnsByKey: Map<string, TableColumn>;
  statsByColumn: Map<string, ConditionalFormatColumnStats>;
}

export interface EvaluatedIconBadge {
  set: TableConditionalIconSet;
  tier: 'low' | 'mid' | 'high';
  symbol: string;
  label: string;
  backgroundColor: string;
  textColor: string;
}

export interface EvaluatedCellFormat {
  matchedRuleIds: string[];
  backgroundColor?: string;
  textColor?: string;
  bold?: boolean;
  italic?: boolean;
  icon?: EvaluatedIconBadge;
}

function parseHexRgb(color: string): [number, number, number] | null {
  const clean = color.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0]! + clean[0]!, 16),
      parseInt(clean[1]! + clean[1]!, 16),
      parseInt(clean[2]! + clean[2]!, 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function relativeLuminance(rgb: [number, number, number]): number {
  const linearize = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(rgb[0]) + 0.7152 * linearize(rgb[1]) + 0.0722 * linearize(rgb[2]);
}

/** Returns #0f172a or #f8fafc based on whichever achieves higher WCAG contrast against bgHex. */
export function contrastTextForHex(bgHex: string): string {
  const rgb = parseHexRgb(bgHex);
  if (!rgb) return '#0f172a';
  const lum = relativeLuminance(rgb);
  const darkContrast = (lum + 0.05) / (0.008 + 0.05);
  const lightContrast = (0.955 + 0.05) / (lum + 0.05);
  return darkContrast >= lightContrast ? '#0f172a' : '#f8fafc';
}

function interpolateHex(aHex: string, bHex: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const a = parseHexRgb(aHex) ?? [255, 255, 255];
  const b = parseHexRgb(bHex) ?? [37, 99, 235];
  return rgbToHex(
    a[0] + (b[0] - a[0]) * clamped,
    a[1] + (b[1] - a[1]) * clamped,
    a[2] + (b[2] - a[2]) * clamped
  );
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function prepareConditionalFormatContext(
  rows: TableRow[],
  columns: TableColumn[],
  rules: TableConditionalFormatRule[]
): ConditionalFormatContext {
  const columnsByKey = new Map(columns.map((c) => [c.key, c]));
  const statsByColumn = new Map<string, ConditionalFormatColumnStats>();
  if (!rules.length) {
    return { columnsByKey, statsByColumn };
  }

  const neededCols = new Set<string>();
  for (const rule of rules) {
    if (
      rule.kind === 'colorScale' ||
      rule.kind === 'iconSet' ||
      rule.operator === 'topN' ||
      rule.operator === 'bottomN'
    ) {
      neededCols.add(rule.columnKey);
    }
  }

  for (const key of neededCols) {
    const col = columnsByKey.get(key);
    if (!col) continue;
    const nums: number[] = [];
    for (const row of rows) {
      const n = toFiniteNumber(getTableCellValue(row, col));
      if (n !== null) nums.push(n);
    }
    if (!nums.length) continue;
    nums.sort((a, b) => a - b);
    const min = nums[0]!;
    const max = nums[nums.length - 1]!;
    const midIdx = Math.floor(nums.length / 2);
    const median =
      nums.length % 2 === 1 ? nums[midIdx]! : (nums[midIdx - 1]! + nums[midIdx]!) / 2;
    statsByColumn.set(key, { min, max, median, sortedAsc: nums });
  }

  return { columnsByKey, statsByColumn };
}

function matchesHighlightRule(
  rawValue: unknown,
  rule: TableConditionalHighlightRule,
  stats: ConditionalFormatColumnStats | undefined
): boolean {
  const numVal = toFiniteNumber(rawValue);
  const strVal = rawValue === null || rawValue === undefined ? '' : String(rawValue);

  switch (rule.operator) {
    case 'contains': {
      const needle = rule.value === undefined ? '' : String(rule.value).toLowerCase();
      return needle.length > 0 && strVal.toLowerCase().includes(needle);
    }
    case 'notContains': {
      const needle = rule.value === undefined ? '' : String(rule.value).toLowerCase();
      return needle.length > 0 && !strVal.toLowerCase().includes(needle);
    }
    case 'eq': {
      if (typeof rule.value === 'number' && numVal !== null) return numVal === rule.value;
      return strVal === String(rule.value ?? '');
    }
    case 'neq': {
      if (typeof rule.value === 'number' && numVal !== null) return numVal !== rule.value;
      return strVal !== String(rule.value ?? '');
    }
    case 'gt': {
      const target = toFiniteNumber(rule.value);
      return numVal !== null && target !== null && numVal > target;
    }
    case 'gte': {
      const target = toFiniteNumber(rule.value);
      return numVal !== null && target !== null && numVal >= target;
    }
    case 'lt': {
      const target = toFiniteNumber(rule.value);
      return numVal !== null && target !== null && numVal < target;
    }
    case 'lte': {
      const target = toFiniteNumber(rule.value);
      return numVal !== null && target !== null && numVal <= target;
    }
    case 'between': {
      if (numVal === null) return false;
      const lo = Array.isArray(rule.value) ? rule.value[0] : toFiniteNumber(rule.value);
      const hi = Array.isArray(rule.value) ? rule.value[1] : toFiniteNumber(rule.valueEnd);
      if (lo === null || hi === null) return false;
      const minB = Math.min(lo, hi);
      const maxB = Math.max(lo, hi);
      return numVal >= minB && numVal <= maxB;
    }
    case 'topN': {
      if (numVal === null || !stats || stats.sortedAsc.length === 0) return false;
      const n = Math.max(1, Math.floor(toFiniteNumber(rule.value) ?? 5));
      const cutoffIdx = Math.max(0, stats.sortedAsc.length - n);
      return numVal >= stats.sortedAsc[cutoffIdx]!;
    }
    case 'bottomN': {
      if (numVal === null || !stats || stats.sortedAsc.length === 0) return false;
      const n = Math.max(1, Math.floor(toFiniteNumber(rule.value) ?? 5));
      const cutoffIdx = Math.min(stats.sortedAsc.length - 1, n - 1);
      return numVal <= stats.sortedAsc[cutoffIdx]!;
    }
  }
}

function evaluateColorScale(
  rawValue: unknown,
  rule: TableConditionalColorScaleRule,
  stats: ConditionalFormatColumnStats | undefined
): string | null {
  const numVal = toFiniteNumber(rawValue);
  if (numVal === null || !stats) return null;
  const min = rule.min ?? stats.min;
  const max = rule.max ?? stats.max;
  if (max <= min) return rule.colors[rule.colors.length - 1] ?? null;

  if (rule.colors.length === 3) {
    const mid = rule.mid ?? (min + max) / 2;
    if (numVal <= mid) {
      const span = mid - min || 1;
      return interpolateHex(rule.colors[0], rule.colors[1], (numVal - min) / span);
    }
    const span = max - mid || 1;
    return interpolateHex(rule.colors[1], rule.colors[2], (numVal - mid) / span);
  }

  return interpolateHex(rule.colors[0], rule.colors[1], (numVal - min) / (max - min));
}

const ICON_BADGES: Record<
  TableConditionalIconSet,
  Record<'low' | 'mid' | 'high', { symbol: string; label: string; bg: string; fg: string }>
> = {
  arrows: {
    high: { symbol: '▲', label: 'High', bg: '#dcfce7', fg: '#14532d' },
    mid: { symbol: '▶', label: 'Mid', bg: '#fef3c7', fg: '#78350f' },
    low: { symbol: '▼', label: 'Low', bg: '#fee2e2', fg: '#7f1d1d' },
  },
  traffic: {
    high: { symbol: '●', label: 'On track', bg: '#dcfce7', fg: '#14532d' },
    mid: { symbol: '◐', label: 'Watch', bg: '#fef3c7', fg: '#78350f' },
    low: { symbol: '○', label: 'Alert', bg: '#fee2e2', fg: '#7f1d1d' },
  },
  flags: {
    high: { symbol: '⚑', label: 'Strong', bg: '#dcfce7', fg: '#14532d' },
    mid: { symbol: '⚐', label: 'Moderate', bg: '#fef3c7', fg: '#78350f' },
    low: { symbol: '⚠', label: 'At risk', bg: '#fee2e2', fg: '#7f1d1d' },
  },
  check: {
    high: { symbol: '✓', label: 'Pass', bg: '#dcfce7', fg: '#14532d' },
    mid: { symbol: '!', label: 'Warn', bg: '#fef3c7', fg: '#78350f' },
    low: { symbol: '✕', label: 'Fail', bg: '#fee2e2', fg: '#7f1d1d' },
  },
};

function evaluateIconSet(
  rawValue: unknown,
  rule: TableConditionalIconSetRule,
  stats: ConditionalFormatColumnStats | undefined
): EvaluatedIconBadge | null {
  const numVal = toFiniteNumber(rawValue);
  if (numVal === null || !stats) return null;

  const tLow = rule.thresholds
    ? Math.min(rule.thresholds[0], rule.thresholds[1])
    : stats.min + (stats.max - stats.min) * 0.3333;
  const tHigh = rule.thresholds
    ? Math.max(rule.thresholds[0], rule.thresholds[1])
    : stats.min + (stats.max - stats.min) * 0.6667;

  let tier: 'low' | 'mid' | 'high' = numVal >= tHigh ? 'high' : numVal >= tLow ? 'mid' : 'low';
  if (rule.reverse) {
    tier = tier === 'high' ? 'low' : tier === 'low' ? 'high' : 'mid';
  }
  const spec = ICON_BADGES[rule.iconSet][tier];
  return {
    set: rule.iconSet,
    tier,
    symbol: spec.symbol,
    label: spec.label,
    backgroundColor: spec.bg,
    textColor: spec.fg,
  };
}

export function evaluateCellConditionalFormat(
  row: TableRow,
  col: TableColumn,
  rawValue: unknown,
  rules: TableConditionalFormatRule[] | undefined,
  ctx: ConditionalFormatContext | null | undefined
): EvaluatedCellFormat | null {
  if (!rules || rules.length === 0) return null;

  const out: EvaluatedCellFormat = { matchedRuleIds: [] };

  for (const rule of rules) {
    if (rule.kind === 'highlight') {
      const appliesHere = rule.columnKey === col.key || rule.applyToRow === true;
      if (!appliesHere) continue;
      const ruleCol = rule.columnKey === col.key ? col : ctx?.columnsByKey.get(rule.columnKey);
      const inspectVal = rule.columnKey === col.key ? rawValue : ruleCol ? getTableCellValue(row, ruleCol) : row[rule.columnKey];
      const stats = ctx?.statsByColumn.get(rule.columnKey);
      if (!matchesHighlightRule(inspectVal, rule, stats)) continue;

      out.matchedRuleIds.push(rule.id);
      if (rule.style.backgroundColor !== undefined) {
        out.backgroundColor = rule.style.backgroundColor;
        if (rule.style.textColor === undefined && parseHexRgb(rule.style.backgroundColor)) {
          out.textColor = contrastTextForHex(rule.style.backgroundColor);
        }
      }
      if (rule.style.textColor !== undefined) out.textColor = rule.style.textColor;
      if (rule.style.bold !== undefined) out.bold = rule.style.bold;
      if (rule.style.italic !== undefined) out.italic = rule.style.italic;
      if (rule.stopIfTrue) break;
      continue;
    }

    if (rule.columnKey !== col.key) continue;
    const stats = ctx?.statsByColumn.get(col.key);

    if (rule.kind === 'colorScale') {
      const bg = evaluateColorScale(rawValue, rule, stats);
      if (bg) {
        out.matchedRuleIds.push(rule.id);
        out.backgroundColor = bg;
        out.textColor = contrastTextForHex(bg);
      }
      continue;
    }

    if (rule.kind === 'iconSet') {
      const badge = evaluateIconSet(rawValue, rule, stats);
      if (badge) {
        out.matchedRuleIds.push(rule.id);
        out.icon = badge;
      }
    }
  }

  return out.matchedRuleIds.length > 0 ? out : null;
}

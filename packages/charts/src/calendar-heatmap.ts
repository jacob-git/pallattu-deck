import { parseNumericOrNull, parseTimestampOrNull } from './scales.js';
import { getTreemapColorStops, resolveTreemapColor } from './treemap.js';
import type { ChartDatum, ChartOptions, TreemapColorScale } from './types.js';

const DAY_MS = 86_400_000;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface CalendarDayCell {
  dateKey: string;
  ms: number;
  weekIndex: number;
  rowIndex: number;
  value: number | null;
  color: string;
  count: number;
  records: ChartDatum[];
}

export interface CalendarMonthLabel {
  weekIndex: number;
  label: string;
}

export interface CalendarHeatmapLayoutResult {
  cells: CalendarDayCell[];
  weekCount: number;
  weekdayLabels: string[];
  monthLabels: CalendarMonthLabel[];
  domain: [number, number];
  colorStops: string[];
  colorScale: TreemapColorScale;
  activeDays: number;
  totalValue: number;
}

function formatUtcDateKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Parses YYYY-MM-DD, ISO date strings, Date objects, or numeric timestamps into UTC midnight. */
export function parseCalendarDateKey(raw: unknown): { key: string; ms: number } | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const hasExplicitTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
    if (!hasExplicitTz) {
      const m = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(trimmed);
      if (m) {
        const year = Number(m[1]);
        const month = Number(m[2]);
        const day = Number(m[3]);
        const ms = Date.UTC(year, month - 1, day);
        const dt = new Date(ms);
        if (
          dt.getUTCFullYear() === year &&
          dt.getUTCMonth() === month - 1 &&
          dt.getUTCDate() === day
        ) {
          return { key: `${m[1]}-${m[2]}-${m[3]}`, ms };
        }
        return null;
      }
    }
  }
  const ts = parseTimestampOrNull(raw);
  if (ts === null) return null;
  const dt = new Date(ts);
  const ms = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
  return { key: formatUtcDateKey(ms), ms };
}

/**
 * Computes zero-DOM UTC calendar grid cells, weekday/month headers, and continuous color mapping.
 */
export function computeCalendarHeatmapLayout(
  data: readonly ChartDatum[],
  options: ChartOptions
): CalendarHeatmapLayoutResult {
  const cfg = options.calendarHeatmap;
  const dateField = cfg?.dateField ?? options.xField ?? 'date';
  const valueField = cfg?.valueField ?? options.valueField ?? options.yField ?? 'value';
  const weekStart: 0 | 1 = cfg?.weekStart === 1 ? 1 : 0;
  const colorScale: TreemapColorScale = cfg?.colorScale ?? 'sequential';
  const emptyColor = cfg?.emptyColor ?? 'var(--pd-surface-subtle, #f1f5f9)';

  const weekdayLabels = Array.from({ length: 7 }, (_, i) => WEEKDAY_NAMES[(weekStart + i) % 7]!);
  const colorStops = getTreemapColorStops(colorScale);

  const buckets = new Map<string, { ms: number; sum: number; count: number; records: ChartDatum[] }>();
  let minMs = Infinity;
  let maxMs = -Infinity;

  for (const row of data) {
    const parsedDate = parseCalendarDateKey(row[dateField]);
    if (!parsedDate) continue;
    const val = parseNumericOrNull(row[valueField]);
    if (val === null) continue;

    if (parsedDate.ms < minMs) minMs = parsedDate.ms;
    if (parsedDate.ms > maxMs) maxMs = parsedDate.ms;

    const existing = buckets.get(parsedDate.key);
    if (existing) {
      existing.sum += val;
      existing.count += 1;
      existing.records.push(row);
    } else {
      buckets.set(parsedDate.key, {
        ms: parsedDate.ms,
        sum: val,
        count: 1,
        records: [row],
      });
    }
  }

  if (buckets.size === 0 || !Number.isFinite(minMs) || !Number.isFinite(maxMs)) {
    return {
      cells: [],
      weekCount: 0,
      weekdayLabels,
      monthLabels: [],
      domain: [0, 1],
      colorStops,
      colorScale,
      activeDays: 0,
      totalValue: 0,
    };
  }

  let dataMin = Infinity;
  let dataMax = -Infinity;
  let totalValue = 0;
  for (const b of buckets.values()) {
    if (b.sum < dataMin) dataMin = b.sum;
    if (b.sum > dataMax) dataMax = b.sum;
    totalValue += b.sum;
  }

  const domain: [number, number] = cfg?.colorDomain
    ? [cfg.colorDomain[0], cfg.colorDomain[1]]
    : dataMin === dataMax
      ? [Math.min(0, dataMin), dataMax === 0 ? 1 : dataMax]
      : [Math.min(0, dataMin), dataMax];

  const startDow = new Date(minMs).getUTCDay();
  const endDow = new Date(maxMs).getUTCDay();
  const startOffset = (startDow - weekStart + 7) % 7;
  const endPadding = 6 - ((endDow - weekStart + 7) % 7);
  const gridStartMs = minMs - startOffset * DAY_MS;
  const gridEndMs = maxMs + endPadding * DAY_MS;
  const totalDays = Math.round((gridEndMs - gridStartMs) / DAY_MS) + 1;
  const weekCount = Math.max(1, Math.ceil(totalDays / 7));

  const cells: CalendarDayCell[] = new Array(totalDays);
  const monthLabels: CalendarMonthLabel[] = [];
  let lastMonthWeek = -2;

  for (let d = 0; d < totalDays; d++) {
    const ms = gridStartMs + d * DAY_MS;
    const dateKey = formatUtcDateKey(ms);
    const weekIndex = Math.floor(d / 7);
    const rowIndex = d % 7;
    const dt = new Date(ms);
    const dayOfMonth = dt.getUTCDate();
    const monthIndex = dt.getUTCMonth();

    if ((dayOfMonth === 1 || (d === 0 && dayOfMonth <= 15)) && weekIndex - lastMonthWeek >= 2) {
      monthLabels.push({ weekIndex, label: MONTH_NAMES[monthIndex]! });
      lastMonthWeek = weekIndex;
    }

    const bucket = buckets.get(dateKey);
    const value = bucket ? bucket.sum : null;
    cells[d] = {
      dateKey,
      ms,
      weekIndex,
      rowIndex,
      value,
      color: value !== null ? resolveTreemapColor(value, domain, colorScale) : emptyColor,
      count: bucket ? bucket.count : 0,
      records: bucket ? bucket.records : [],
    };
  }

  return {
    cells,
    weekCount,
    weekdayLabels,
    monthLabels,
    domain,
    colorStops,
    colorScale,
    activeDays: buckets.size,
    totalValue,
  };
}

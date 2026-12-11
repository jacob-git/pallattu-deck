import type {
  ScheduleNonWorkingRange,
  ScheduleTask,
  ScheduleTick,
  ScheduleTimeInput,
  ScheduleTimeRange,
  ScheduleWorkingHours,
  ScheduleZoomLevel,
  ScheduleZoomPreset,
} from './types.js';

export const MS_PER_HOUR = 3_600_000;
export const MS_PER_DAY = 86_400_000;
export const MS_PER_WEEK = 7 * MS_PER_DAY;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export const ZOOM_PRESETS: Record<ScheduleZoomLevel, ScheduleZoomPreset> = {
  hour: { level: 'hour', unitMs: MS_PER_HOUR, defaultPxPerUnit: 48, snapMs: 15 * 60_000 },
  day: { level: 'day', unitMs: MS_PER_DAY, defaultPxPerUnit: 48, snapMs: MS_PER_HOUR },
  week: { level: 'week', unitMs: MS_PER_WEEK, defaultPxPerUnit: 120, snapMs: MS_PER_DAY },
  month: { level: 'month', unitMs: 30 * MS_PER_DAY, defaultPxPerUnit: 140, snapMs: MS_PER_DAY },
  quarter: { level: 'quarter', unitMs: 90 * MS_PER_DAY, defaultPxPerUnit: 160, snapMs: MS_PER_DAY },
};

export function toTimestampMs(value: ScheduleTimeInput): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : Number.NaN;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : Number.NaN;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return Number.NaN;
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? ms : Number.NaN;
  }
  return Number.NaN;
}

export function formatUtcDateKey(timeMs: number): string {
  const d = new Date(timeMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function computeTimeRange(
  tasks: readonly ScheduleTask[],
  zoom: ScheduleZoomLevel = 'day',
  paddingUnits = 1
): ScheduleTimeRange {
  const preset = ZOOM_PRESETS[zoom];
  const padMs = Math.max(0, paddingUnits) * preset.unitMs;
  let minStart = Number.POSITIVE_INFINITY;
  let maxEnd = Number.NEGATIVE_INFINITY;

  for (const task of tasks) {
    const startMs = toTimestampMs(task.start);
    const endMs = toTimestampMs(task.end);
    if (Number.isFinite(startMs) && startMs < minStart) minStart = startMs;
    if (Number.isFinite(endMs) && endMs > maxEnd) maxEnd = endMs;
  }

  if (!Number.isFinite(minStart) || !Number.isFinite(maxEnd)) {
    const startMs = Date.UTC(2026, 0, 1);
    return { startMs, endMs: startMs + 7 * MS_PER_DAY };
  }

  const startMs = Math.floor((minStart - padMs) / preset.snapMs) * preset.snapMs;
  const rawEnd = Math.ceil((maxEnd + padMs) / preset.snapMs) * preset.snapMs;
  const endMs = rawEnd > startMs ? rawEnd : startMs + preset.unitMs;
  return { startMs, endMs };
}

export function getPxPerMs(zoom: ScheduleZoomLevel, pxPerUnit?: number): number {
  const preset = ZOOM_PRESETS[zoom];
  const unitPx = pxPerUnit !== undefined && Number.isFinite(pxPerUnit) && pxPerUnit > 0
    ? pxPerUnit
    : preset.defaultPxPerUnit;
  return unitPx / preset.unitMs;
}

export function timeToX(timeMs: number, rangeStartMs: number, pxPerMs: number): number {
  return (timeMs - rangeStartMs) * pxPerMs;
}

export function xToTime(x: number, rangeStartMs: number, pxPerMs: number): number {
  if (pxPerMs <= 0 || !Number.isFinite(pxPerMs)) return rangeStartMs;
  return rangeStartMs + x / pxPerMs;
}

export function snapTime(
  timeMs: number,
  snapMs: number,
  mode: 'nearest' | 'floor' | 'ceil' = 'nearest'
): number {
  if (!Number.isFinite(timeMs) || !Number.isFinite(snapMs) || snapMs <= 0) return timeMs;
  const ratio = timeMs / snapMs;
  if (mode === 'floor') return Math.floor(ratio) * snapMs;
  if (mode === 'ceil') return Math.ceil(ratio) * snapMs;
  return Math.round(ratio) * snapMs;
}

function utcDayStart(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function utcMonthStart(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

function utcYearStart(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), 0, 1);
}

function utcWeekStartMonday(ms: number): number {
  const dayStart = utcDayStart(ms);
  const dow = new Date(dayStart).getUTCDay();
  const offset = dow === 0 ? 6 : dow - 1;
  return dayStart - offset * MS_PER_DAY;
}

function addUtcMonths(ms: number, count: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + count, 1);
}

function addUtcYears(ms: number, count: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear() + count, 0, 1);
}

function buildClippedTick(
  startMs: number,
  endMs: number,
  range: ScheduleTimeRange,
  pxPerMs: number,
  label: string,
  tier: 'major' | 'minor'
): ScheduleTick | null {
  const visStart = Math.max(startMs, range.startMs);
  const visEnd = Math.min(endMs, range.endMs);
  if (visEnd <= visStart) return null;
  return {
    timeMs: visStart,
    endMs: visEnd,
    x: timeToX(visStart, range.startMs, pxPerMs),
    width: (visEnd - visStart) * pxPerMs,
    label,
    tier,
  };
}

function generateStepTicks(
  range: ScheduleTimeRange,
  pxPerMs: number,
  tier: 'major' | 'minor',
  initCursor: (startMs: number) => number,
  stepNext: (cursor: number) => number,
  formatLabel: (cursor: number) => string
): ScheduleTick[] {
  const ticks: ScheduleTick[] = [];
  let cursor = initCursor(range.startMs);
  while (cursor < range.endMs) {
    const next = stepNext(cursor);
    if (next <= cursor) break;
    const tick = buildClippedTick(cursor, next, range, pxPerMs, formatLabel(cursor), tier);
    if (tick) ticks.push(tick);
    cursor = next;
  }
  return ticks;
}

export function generateTimeTicks(
  range: ScheduleTimeRange,
  zoom: ScheduleZoomLevel,
  pxPerMs: number
): { major: ScheduleTick[]; minor: ScheduleTick[] } {
  if (!Number.isFinite(range.startMs) || !Number.isFinite(range.endMs) || range.endMs <= range.startMs || pxPerMs <= 0) {
    return { major: [], minor: [] };
  }

  const fmtMonthYear = (ms: number): string => {
    const d = new Date(ms);
    return `${MONTH_NAMES[d.getUTCMonth()] ?? ''} ${d.getUTCFullYear()}`;
  };

  if (zoom === 'hour') {
    const major = generateStepTicks(range, pxPerMs, 'major', utcDayStart, (t) => t + MS_PER_DAY, formatUtcDateKey);
    const minor = generateStepTicks(
      range,
      pxPerMs,
      'minor',
      (t) => Math.floor(t / MS_PER_HOUR) * MS_PER_HOUR,
      (t) => t + MS_PER_HOUR,
      (t) => `${String(new Date(t).getUTCHours()).padStart(2, '0')}:00`
    );
    return { major, minor };
  }

  if (zoom === 'day') {
    const major = generateStepTicks(range, pxPerMs, 'major', utcMonthStart, (t) => addUtcMonths(t, 1), fmtMonthYear);
    const minor = generateStepTicks(
      range,
      pxPerMs,
      'minor',
      utcDayStart,
      (t) => t + MS_PER_DAY,
      (t) => String(new Date(t).getUTCDate()).padStart(2, '0')
    );
    return { major, minor };
  }

  if (zoom === 'week') {
    const major = generateStepTicks(range, pxPerMs, 'major', utcMonthStart, (t) => addUtcMonths(t, 1), fmtMonthYear);
    const minor = generateStepTicks(
      range,
      pxPerMs,
      'minor',
      utcWeekStartMonday,
      (t) => t + MS_PER_WEEK,
      (t) => {
        const d = new Date(t);
        return `${MONTH_NAMES[d.getUTCMonth()] ?? ''} ${String(d.getUTCDate()).padStart(2, '0')}`;
      }
    );
    return { major, minor };
  }

  if (zoom === 'month') {
    const major = generateStepTicks(range, pxPerMs, 'major', utcYearStart, (t) => addUtcYears(t, 1), (t) =>
      String(new Date(t).getUTCFullYear())
    );
    const minor = generateStepTicks(
      range,
      pxPerMs,
      'minor',
      utcMonthStart,
      (t) => addUtcMonths(t, 1),
      (t) => MONTH_NAMES[new Date(t).getUTCMonth()] ?? ''
    );
    return { major, minor };
  }

  const major = generateStepTicks(range, pxPerMs, 'major', utcYearStart, (t) => addUtcYears(t, 1), (t) =>
    String(new Date(t).getUTCFullYear())
  );
  const minor = generateStepTicks(
    range,
    pxPerMs,
    'minor',
    (t) => {
      const d = new Date(t);
      const qMonth = Math.floor(d.getUTCMonth() / 3) * 3;
      return Date.UTC(d.getUTCFullYear(), qMonth, 1);
    },
    (t) => addUtcMonths(t, 3),
    (t) => `Q${Math.floor(new Date(t).getUTCMonth() / 3) + 1}`
  );
  return { major, minor };
}

function pushCoalescedRange(
  out: ScheduleNonWorkingRange[],
  rawStartMs: number,
  rawEndMs: number,
  range: ScheduleTimeRange,
  pxPerMs: number,
  reason: ScheduleNonWorkingRange['reason']
): void {
  const startMs = Math.max(rawStartMs, range.startMs);
  const endMs = Math.min(rawEndMs, range.endMs);
  if (endMs <= startMs) return;

  const prev = out[out.length - 1];
  if (prev && prev.reason === reason && prev.endMs === startMs) {
    prev.endMs = endMs;
    prev.width = (prev.endMs - prev.startMs) * pxPerMs;
    return;
  }

  out.push({
    startMs,
    endMs,
    x: timeToX(startMs, range.startMs, pxPerMs),
    width: (endMs - startMs) * pxPerMs,
    reason,
  });
}

export function computeNonWorkingRanges(
  range: ScheduleTimeRange,
  workingHours: ScheduleWorkingHours,
  pxPerMs: number,
  zoom: ScheduleZoomLevel = 'day'
): ScheduleNonWorkingRange[] {
  if (
    !Number.isFinite(range.startMs) ||
    !Number.isFinite(range.endMs) ||
    range.endMs <= range.startMs ||
    pxPerMs <= 0
  ) {
    return [];
  }

  const workDays = new Set(workingHours.workDays ?? [1, 2, 3, 4, 5]);
  const holidays = new Set(workingHours.holidays ?? []);
  const startHour = Math.max(0, Math.min(24, workingHours.startHour ?? 9));
  const endHour = Math.max(0, Math.min(24, workingHours.endHour ?? 17));
  const out: ScheduleNonWorkingRange[] = [];

  let dayCursor = utcDayStart(range.startMs);
  while (dayCursor < range.endMs) {
    const nextDay = dayCursor + MS_PER_DAY;
    const dateKey = formatUtcDateKey(dayCursor);
    const dow = new Date(dayCursor).getUTCDay();

    if (holidays.has(dateKey)) {
      pushCoalescedRange(out, dayCursor, nextDay, range, pxPerMs, 'holiday');
    } else if (!workDays.has(dow)) {
      pushCoalescedRange(out, dayCursor, nextDay, range, pxPerMs, 'weekend');
    } else if (zoom === 'hour') {
      if (startHour >= endHour) {
        pushCoalescedRange(out, dayCursor, nextDay, range, pxPerMs, 'off-hours');
      } else {
        if (startHour > 0) {
          pushCoalescedRange(out, dayCursor, dayCursor + startHour * MS_PER_HOUR, range, pxPerMs, 'off-hours');
        }
        if (endHour < 24) {
          pushCoalescedRange(out, dayCursor + endHour * MS_PER_HOUR, nextDay, range, pxPerMs, 'off-hours');
        }
      }
    }

    dayCursor = nextDay;
  }

  return out;
}

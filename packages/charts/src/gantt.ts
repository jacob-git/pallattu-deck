import type { ChartDatum, ChartGanttOptions } from './types.js';

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export interface GanttBarItem {
  index: number;
  label: string;
  group: string | null;
  startMs: number;
  endMs: number;
  durationMs: number;
  progress: number | null;
  milestone: boolean;
  color: string;
  datum: ChartDatum;
}

export interface GanttAxisTick {
  ms: number;
  label: string;
}

export interface GanttLayoutSummary {
  items: GanttBarItem[];
  minMs: number;
  maxMs: number;
  ticks: GanttAxisTick[];
  todayMs: number | null;
  legendGroups: Array<{ label: string; color: string }>;
  milestoneCount: number;
}

export function parseGanttTimeMs(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (raw instanceof Date) {
    const ms = raw.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

export function formatGanttDuration(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return '0d';
  if (durationMs < MS_PER_DAY) {
    const hours = durationMs / MS_PER_HOUR;
    return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
  }
  const days = durationMs / MS_PER_DAY;
  return Number.isInteger(days) ? `${days}d` : `${days.toFixed(1)}d`;
}

function formatUtcTickLabel(ms: number, spanMs: number): string {
  const d = new Date(ms);
  const mon = MONTH_NAMES[d.getUTCMonth()] ?? '';
  if (spanMs > 180 * MS_PER_DAY) {
    return `${mon} ${d.getUTCFullYear()}`;
  }
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${mon} ${day}`;
}

export function formatUtcDateIso(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeGanttLayout(
  data: readonly ChartDatum[],
  xField: string,
  options: ChartGanttOptions | undefined,
  palette: readonly string[]
): GanttLayoutSummary {
  const startField = options?.startField ?? 'start';
  const endField = options?.endField ?? 'end';
  const progressField = options?.progressField;
  const groupField = options?.groupField;
  const milestoneField = options?.milestoneField;
  const colorField = options?.colorField;

  const fallbackColors = palette.length > 0 ? palette : ['#2563eb', '#0d9488', '#d97706', '#7c3aed'];
  const groupColors = new Map<string, string>();
  const legendGroups: Array<{ label: string; color: string }> = [];
  const items: GanttBarItem[] = [];

  let minMs = Number.POSITIVE_INFINITY;
  let maxMs = Number.NEGATIVE_INFINITY;
  let milestoneCount = 0;

  for (let i = 0; i < data.length; i++) {
    const datum = data[i];
    if (!datum) continue;

    const rawStart = parseGanttTimeMs(datum[startField]);
    const rawEnd = parseGanttTimeMs(datum[endField]);
    if (rawStart === null && rawEnd === null) continue;

    const s0 = rawStart ?? rawEnd!;
    const e0 = rawEnd ?? rawStart!;
    const startMs = Math.min(s0, e0);
    const endMs = Math.max(s0, e0);
    const milestone = Boolean(milestoneField && datum[milestoneField]) || startMs === endMs;
    if (milestone) milestoneCount += 1;

    const label = xField && datum[xField] !== undefined && datum[xField] !== null
      ? String(datum[xField])
      : `Task ${i + 1}`;
    const rawGroup = groupField ? datum[groupField] : undefined;
    const group =
      rawGroup !== undefined && rawGroup !== null && String(rawGroup).trim() !== ''
        ? String(rawGroup)
        : null;

    let color: string;
    const customColor = colorField ? datum[colorField] : undefined;
    if (typeof customColor === 'string' && customColor.trim()) {
      color = customColor.trim();
    } else if (group !== null) {
      const existing = groupColors.get(group);
      if (existing) {
        color = existing;
      } else {
        color = fallbackColors[groupColors.size % fallbackColors.length]!;
        groupColors.set(group, color);
        legendGroups.push({ label: group, color });
      }
    } else {
      color = fallbackColors[items.length % fallbackColors.length]!;
    }

    let progress: number | null = null;
    if (progressField) {
      const rawProg = datum[progressField];
      const numProg = typeof rawProg === 'number' ? rawProg : Number(rawProg);
      if (Number.isFinite(numProg)) {
        progress = Math.max(0, Math.min(100, numProg));
      }
    }

    if (startMs < minMs) minMs = startMs;
    if (endMs > maxMs) maxMs = endMs;

    items.push({
      index: i,
      label,
      group,
      startMs,
      endMs,
      durationMs: milestone ? 0 : endMs - startMs,
      progress,
      milestone,
      color,
      datum,
    });
  }

  if (items.length === 0) {
    return {
      items: [],
      minMs: 0,
      maxMs: MS_PER_DAY,
      ticks: [],
      todayMs: null,
      legendGroups: [],
      milestoneCount: 0,
    };
  }

  const rawSpan = Math.max(MS_PER_DAY, maxMs - minMs);
  const padMs = Math.round(rawSpan * 0.06);
  const paddedMin = minMs - padMs;
  const paddedMax = maxMs + padMs;
  const span = Math.max(MS_PER_DAY, paddedMax - paddedMin);

  const tickCount = 5;
  const ticks: GanttAxisTick[] = [];
  for (let t = 0; t < tickCount; t++) {
    const ms = Math.round(paddedMin + (span * t) / (tickCount - 1));
    ticks.push({ ms, label: formatUtcTickLabel(ms, span) });
  }

  let todayMs: number | null = null;
  if (options?.todayLine === true) {
    todayMs = Date.now();
  } else if (options?.todayLine !== undefined && options.todayLine !== false) {
    todayMs = parseGanttTimeMs(options.todayLine);
  }

  return {
    items,
    minMs: paddedMin,
    maxMs: paddedMax,
    ticks,
    todayMs,
    legendGroups,
    milestoneCount,
  };
}

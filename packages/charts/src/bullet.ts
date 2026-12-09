import { computeLinearScale, parseNumericOrNull } from './scales.js';
import type { AxisConfig, BulletBandSpec, ChartBulletOptions, ChartDatum } from './types.js';

export const DEFAULT_BULLET_BAND_COLORS = [
  'rgba(148, 163, 184, 0.42)',
  'rgba(148, 163, 184, 0.26)',
  'rgba(148, 163, 184, 0.15)',
  'rgba(148, 163, 184, 0.08)',
] as const;

const FALLBACK_BAND_LABELS = ['Below Plan', 'On Track', 'Strong', 'Peak'] as const;

export interface ResolvedBulletBand {
  label: string;
  from: number;
  to: number;
  color: string;
  index: number;
}

export interface BulletRow {
  index: number;
  label: string;
  subtitle?: string;
  actual: number;
  target: number | null;
  variance: number | null;
  varianceRatio: number | null;
  status: 'above' | 'below' | 'none';
  bandLabel: string | null;
  bands: ResolvedBulletBand[];
  datum: ChartDatum;
}

export interface BulletScaleSummary {
  rows: BulletRow[];
  min: number;
  max: number;
  ticks: number[];
  legendBands: Array<{ label: string; color: string; from: number; to: number }>;
  sharedBands: boolean;
  aboveTargetCount: number;
  belowTargetCount: number;
}

function getBandColor(index: number, explicit?: string): string {
  if (explicit) return explicit;
  return DEFAULT_BULLET_BAND_COLORS[Math.min(index, DEFAULT_BULLET_BAND_COLORS.length - 1)]!;
}

function normalizeBandSpecs(
  rawBands: unknown,
  fallbackSpecs?: BulletBandSpec[]
): BulletBandSpec[] {
  if (!Array.isArray(rawBands) || rawBands.length === 0) return [];

  const parsed: BulletBandSpec[] = [];
  rawBands.forEach((item, idx) => {
    if (typeof item === 'number' && Number.isFinite(item)) {
      const ref = fallbackSpecs?.[idx];
      parsed.push({
        label: ref?.label ?? FALLBACK_BAND_LABELS[idx] ?? `Band ${idx + 1}`,
        max: item,
        color: ref?.color,
      });
    } else if (item && typeof item === 'object') {
      const spec = item as Partial<BulletBandSpec>;
      const maxVal = parseNumericOrNull(spec.max);
      if (maxVal === null) return;
      const ref = fallbackSpecs?.[idx];
      const rawLabel = typeof spec.label === 'string' && spec.label.trim() ? spec.label.trim() : undefined;
      parsed.push({
        label: rawLabel ?? ref?.label ?? FALLBACK_BAND_LABELS[idx] ?? `Band ${idx + 1}`,
        max: maxVal,
        color: typeof spec.color === 'string' && spec.color.trim() ? spec.color : ref?.color,
      });
    }
  });

  return parsed.sort((a, b) => a.max - b.max);
}

/**
 * Computes a shared linear scale, contiguous performance bands, and actual-vs-target
 * variance metrics across all bullet chart rows. Zero-DOM so it works in unit tests and SSR.
 */
export function computeBulletLayout(
  data: ChartDatum[],
  xField: string,
  yField: string,
  options?: ChartBulletOptions,
  xAxis?: AxisConfig
): BulletScaleSummary {
  if (data.length === 0) {
    return {
      rows: [],
      min: 0,
      max: 1,
      ticks: [0, 1],
      legendBands: [],
      sharedBands: true,
      aboveTargetCount: 0,
      belowTargetCount: 0,
    };
  }

  const targetField = options?.targetField ?? 'target';
  const subtitleField = options?.subtitleField;
  const rangesField = options?.rangesField;

  const sharedInputBands = normalizeBandSpecs(options?.bands);

  const parsedEntries = data.map((datum, index) => {
    const label = xField ? String(datum[xField] ?? `Row ${index + 1}`) : `Row ${index + 1}`;
    const rawSub = subtitleField ? datum[subtitleField] : undefined;
    const subtitle =
      rawSub !== undefined && rawSub !== null && String(rawSub).trim() !== ''
        ? String(rawSub)
        : undefined;
    const actual = parseNumericOrNull(datum[yField]) ?? 0;
    const target = parseNumericOrNull(datum[targetField]);
    const rowSpecs = rangesField
      ? normalizeBandSpecs(datum[rangesField], sharedInputBands.length > 0 ? sharedInputBands : undefined)
      : [];
    return {
      index,
      label,
      subtitle,
      actual,
      target,
      rowSpecs,
      datum,
    };
  });

  const allValues: number[] = [];
  for (const entry of parsedEntries) {
    allValues.push(entry.actual);
    if (entry.target !== null) allValues.push(entry.target);
    for (const b of entry.rowSpecs) allValues.push(b.max);
  }
  for (const b of sharedInputBands) allValues.push(b.max);

  const explicitMin =
    options?.min !== undefined && Number.isFinite(options.min)
      ? options.min
      : xAxis?.min !== undefined && Number.isFinite(xAxis.min)
        ? xAxis.min
        : undefined;
  const explicitMax =
    options?.max !== undefined && Number.isFinite(options.max)
      ? options.max
      : xAxis?.max !== undefined && Number.isFinite(xAxis.max)
        ? xAxis.max
        : undefined;

  const rawMin = explicitMin ?? Math.min(0, ...allValues);
  const rawMax = explicitMax ?? Math.max(...allValues, rawMin + 1);

  const scale = computeLinearScale(rawMin, rawMax, xAxis?.ticks ?? 5, {
    min: explicitMin,
    max: explicitMax,
  });
  const [scaleMin, scaleMax] = scale.domain;

  const defaultSharedSpecs: BulletBandSpec[] =
    sharedInputBands.length > 0
      ? sharedInputBands
      : [
          { label: 'Below Plan', max: scaleMin + (scaleMax - scaleMin) * 0.6 },
          { label: 'On Track', max: scaleMin + (scaleMax - scaleMin) * 0.85 },
          { label: 'Strong', max: scaleMax },
        ];

  const hasPerRowBands = parsedEntries.some((entry) => entry.rowSpecs.length > 0);
  let aboveTargetCount = 0;
  let belowTargetCount = 0;

  const rows: BulletRow[] = parsedEntries.map((entry) => {
    const specs = entry.rowSpecs.length > 0 ? entry.rowSpecs : defaultSharedSpecs;
    const resolvedBands: ResolvedBulletBand[] = [];
    let cursor = scaleMin;

    specs.forEach((spec, bIdx) => {
      const clampedTo = Math.max(cursor, Math.min(scaleMax, spec.max));
      resolvedBands.push({
        label: spec.label,
        from: cursor,
        to: clampedTo,
        color: getBandColor(bIdx, spec.color),
        index: bIdx,
      });
      cursor = clampedTo;
    });

    // Ensure the top band spans through scaleMax if caller did not extend bands all the way
    const lastBand = resolvedBands[resolvedBands.length - 1];
    if (lastBand && lastBand.to < scaleMax - 1e-9 && entry.rowSpecs.length === 0 && sharedInputBands.length === 0) {
      lastBand.to = scaleMax;
    }

    let bandLabel: string | null = null;
    if (resolvedBands.length > 0) {
      const matched = resolvedBands.find((band) => entry.actual <= band.to + 1e-9);
      bandLabel = (matched ?? resolvedBands[resolvedBands.length - 1]!).label;
    }

    let status: 'above' | 'below' | 'none' = 'none';
    let variance: number | null = null;
    let varianceRatio: number | null = null;
    if (entry.target !== null) {
      variance = entry.actual - entry.target;
      status = entry.actual >= entry.target ? 'above' : 'below';
      if (entry.target !== 0) {
        varianceRatio = variance / Math.abs(entry.target);
      }
      if (status === 'above') aboveTargetCount += 1;
      else belowTargetCount += 1;
    }

    return {
      index: entry.index,
      label: entry.label,
      subtitle: entry.subtitle,
      actual: entry.actual,
      target: entry.target,
      variance,
      varianceRatio,
      status,
      bandLabel,
      bands: resolvedBands,
      datum: entry.datum,
    };
  });

  const sharedBands = !hasPerRowBands;
  const legendSourceBands = rows[0]?.bands ?? [];
  const legendBands = legendSourceBands.map((b) => ({
    label: b.label,
    color: b.color,
    from: b.from,
    to: b.to,
  }));

  return {
    rows,
    min: scaleMin,
    max: scaleMax,
    ticks: scale.ticks,
    legendBands,
    sharedBands,
    aboveTargetCount,
    belowTargetCount,
  };
}

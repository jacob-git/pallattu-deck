import { parseNumericOrNull } from './scales.js';
import type { ChartDatum, ChartOptions } from './types.js';

export const DEFAULT_GAUGE_BAND_COLORS = ['#ef4444', '#f59e0b', '#10b981'];

export interface GaugePoint {
  x: number;
  y: number;
}

export interface ResolvedGaugeBand {
  label: string;
  from: number;
  to: number;
  startAngle: number;
  endAngle: number;
  color: string;
}

export interface GaugeLayoutSummary {
  hasValue: boolean;
  value: number;
  clampedValue: number;
  target: number | null;
  min: number;
  max: number;
  percent: number;
  startAngle: number;
  endAngle: number;
  valueAngle: number;
  targetAngle: number | null;
  activeColor: string;
  bands: ResolvedGaugeBand[];
  label: string;
  subtext: string;
  datum: ChartDatum;
}

/** Converts polar coordinates (radius + degrees clockwise from +X axis) into SVG Cartesian points. */
export function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number
): GaugePoint {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

/** Builds a closed SVG annular sector path between startAngle and endAngle (in degrees). */
export function describeArcRingPath(
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number
): string {
  if (
    !Number.isFinite(cx) ||
    !Number.isFinite(cy) ||
    !Number.isFinite(innerRadius) ||
    !Number.isFinite(outerRadius) ||
    outerRadius <= 0 ||
    endAngle <= startAngle
  ) {
    return '';
  }
  const safeInner = Math.max(0, Math.min(innerRadius, outerRadius));
  const clampedEnd = endAngle - startAngle >= 359.99 ? startAngle + 359.99 : endAngle;
  const largeArc = clampedEnd - startAngle > 180 ? 1 : 0;

  const outerStart = polarToCartesian(cx, cy, outerRadius, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerRadius, clampedEnd);
  const innerEnd = polarToCartesian(cx, cy, safeInner, clampedEnd);
  const innerStart = polarToCartesian(cx, cy, safeInner, startAngle);

  const f = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000));

  return [
    `M ${f(outerStart.x)} ${f(outerStart.y)}`,
    `A ${f(outerRadius)} ${f(outerRadius)} 0 ${largeArc} 1 ${f(outerEnd.x)} ${f(outerEnd.y)}`,
    `L ${f(innerEnd.x)} ${f(innerEnd.y)}`,
    `A ${f(safeInner)} ${f(safeInner)} 0 ${largeArc} 0 ${f(innerStart.x)} ${f(innerStart.y)}`,
    'Z',
  ].join(' ');
}

function isPercentFormat(options: ChartOptions): boolean {
  if (options.valueFormat === 'percent') return true;
  return (
    typeof options.valueFormat === 'object' &&
    options.valueFormat !== null &&
    options.valueFormat.type === 'percent'
  );
}

/** Computes zero-DOM gauge geometry, angles, normalized percentage, and threshold bands. */
export function computeGaugeLayout(
  data: readonly ChartDatum[],
  options: ChartOptions,
  palette: readonly string[]
): GaugeLayoutSummary {
  const gaugeCfg = options.gauge;
  const firstRow: ChartDatum = data[0] ?? {};
  const valueKey = options.yField ?? options.valueField ?? 'value';
  const targetKey = gaugeCfg?.targetField ?? 'target';

  const rawValue =
    typeof gaugeCfg?.value === 'number' && Number.isFinite(gaugeCfg.value)
      ? gaugeCfg.value
      : parseNumericOrNull(firstRow[valueKey]);

  const rawTarget =
    typeof gaugeCfg?.target === 'number' && Number.isFinite(gaugeCfg.target)
      ? gaugeCfg.target
      : parseNumericOrNull(firstRow[targetKey]);

  const rawLabel =
    gaugeCfg?.label ??
    options.kpiLabel ??
    (options.xField && firstRow[options.xField] !== undefined
      ? String(firstRow[options.xField])
      : '');
  const subtext = gaugeCfg?.subtext ?? options.kpiSubtext ?? '';

  const startAngle =
    typeof gaugeCfg?.startAngle === 'number' && Number.isFinite(gaugeCfg.startAngle)
      ? gaugeCfg.startAngle
      : -180;
  const endAngle =
    typeof gaugeCfg?.endAngle === 'number' &&
    Number.isFinite(gaugeCfg.endAngle) &&
    gaugeCfg.endAngle > startAngle
      ? gaugeCfg.endAngle
      : startAngle + 180;

  if (rawValue === null) {
    return {
      hasValue: false,
      value: 0,
      clampedValue: 0,
      target: null,
      min: 0,
      max: 100,
      percent: 0,
      startAngle,
      endAngle,
      valueAngle: startAngle,
      targetAngle: null,
      activeColor: gaugeCfg?.valueColor ?? palette[0] ?? '#2563eb',
      bands: [],
      label: rawLabel,
      subtext,
      datum: firstRow,
    };
  }

  const min =
    typeof gaugeCfg?.min === 'number' && Number.isFinite(gaugeCfg.min) ? gaugeCfg.min : 0;
  const rawBands = Array.isArray(gaugeCfg?.bands)
    ? [...gaugeCfg.bands]
        .filter((b) => typeof b.max === 'number' && Number.isFinite(b.max))
        .sort((a, b) => a.max - b.max)
    : [];
  const maxBand = rawBands.length > 0 ? rawBands[rawBands.length - 1]!.max : -Infinity;

  let max: number;
  if (typeof gaugeCfg?.max === 'number' && Number.isFinite(gaugeCfg.max) && gaugeCfg.max > min) {
    max = gaugeCfg.max;
  } else if (
    isPercentFormat(options) &&
    min === 0 &&
    rawValue <= 1 &&
    (rawTarget === null || rawTarget <= 1) &&
    maxBand <= 1
  ) {
    max = 1;
  } else {
    max = Math.max(100, min + 1, rawValue, rawTarget ?? min, maxBand);
  }

  const span = Math.max(1e-9, max - min);
  const sweep = endAngle - startAngle;
  const toPercent = (v: number): number => Math.max(0, Math.min(1, (v - min) / span));
  const toAngle = (v: number): number => startAngle + toPercent(v) * sweep;

  const clampedValue = Math.max(min, Math.min(max, rawValue));
  const percent = toPercent(clampedValue);
  const valueAngle = startAngle + percent * sweep;
  const targetAngle = rawTarget !== null ? toAngle(rawTarget) : null;

  const bands: ResolvedGaugeBand[] = [];
  let cursor = min;
  rawBands.forEach((b, idx) => {
    const to = Math.max(cursor, Math.min(max, b.max));
    if (to <= cursor) return;
    bands.push({
      label: b.label ?? `Band ${idx + 1}`,
      from: cursor,
      to,
      startAngle: toAngle(cursor),
      endAngle: toAngle(to),
      color:
        b.color ??
        DEFAULT_GAUGE_BAND_COLORS[idx % DEFAULT_GAUGE_BAND_COLORS.length]!,
    });
    cursor = to;
  });

  let bandColor: string | undefined;
  for (const band of bands) {
    if (clampedValue <= band.to + 1e-9) {
      bandColor = band.color;
      break;
    }
  }
  if (!bandColor && bands.length > 0) {
    bandColor = bands[bands.length - 1]!.color;
  }

  const activeColor = gaugeCfg?.valueColor ?? bandColor ?? palette[0] ?? '#2563eb';

  return {
    hasValue: true,
    value: rawValue,
    clampedValue,
    target: rawTarget,
    min,
    max,
    percent,
    startAngle,
    endAngle,
    valueAngle,
    targetAngle,
    activeColor,
    bands,
    label: rawLabel,
    subtext,
    datum: firstRow,
  };
}

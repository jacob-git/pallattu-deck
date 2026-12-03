export interface LinearScale {
  domain: [number, number];
  ticks: number[];
  map: (value: number, rangeMin: number, rangeMax: number) => number;
}

export function parseNumericOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseTimestampOrNull(value: unknown): number | null {
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

export function niceStep(range: number, targetTicks = 5): number {
  if (range <= 0 || !Number.isFinite(range)) return 1;
  const roughStep = range / Math.max(1, targetTicks);
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const normalized = roughStep / magnitude;

  let niceNormalized: number;
  if (normalized <= 1) niceNormalized = 1;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 5) niceNormalized = 5;
  else niceNormalized = 10;

  return niceNormalized * magnitude;
}

export function computeLinearScale(
  rawMin: number,
  rawMax: number,
  targetTicks = 5,
  bounds?: { min?: number; max?: number }
): LinearScale {
  let min =
    bounds?.min !== undefined && Number.isFinite(bounds.min)
      ? bounds.min
      : Number.isFinite(rawMin)
        ? rawMin
        : 0;
  let max =
    bounds?.max !== undefined && Number.isFinite(bounds.max)
      ? bounds.max
      : Number.isFinite(rawMax)
        ? rawMax
        : 1;

  if (bounds?.min === undefined && min > 0) min = 0;
  if (bounds?.max === undefined && max < 0) max = 0;
  if (min === max) {
    max = min === 0 ? 10 : min * 1.2;
  }
  if (min > max) {
    const tmp = min;
    min = max;
    max = tmp;
  }

  const step = niceStep(max - min, targetTicks);
  const niceMin =
    bounds?.min !== undefined && Number.isFinite(bounds.min)
      ? bounds.min
      : Math.floor(min / step) * step;
  const niceMax =
    bounds?.max !== undefined && Number.isFinite(bounds.max)
      ? bounds.max
      : Math.ceil(max / step) * step;

  const ticks: number[] = [];
  const count = Math.min(20, Math.max(1, Math.round((niceMax - niceMin) / step)));
  for (let i = 0; i <= count; i++) {
    const val = Number((niceMin + i * step).toPrecision(12));
    if (val <= niceMax + step * 1e-6) {
      ticks.push(val);
    }
  }
  if (ticks.length === 0) ticks.push(niceMin, niceMax);

  const span = niceMax - niceMin || 1;
  return {
    domain: [niceMin, niceMax],
    ticks,
    map(value: number, rangeMin: number, rangeMax: number): number {
      const ratio = (value - niceMin) / span;
      return rangeMin + ratio * (rangeMax - rangeMin);
    },
  };
}

export function computeLogScale(
  rawMin: number,
  rawMax: number,
  bounds?: { min?: number; max?: number }
): LinearScale {
  const safeMin =
    bounds?.min !== undefined && bounds.min > 0
      ? bounds.min
      : rawMin > 0 && Number.isFinite(rawMin)
        ? rawMin
        : 1;
  const safeMax =
    bounds?.max !== undefined && bounds.max > 0
      ? bounds.max
      : rawMax > 0 && Number.isFinite(rawMax)
        ? rawMax
        : Math.max(10, safeMin * 10);

  const minExp = Math.floor(Math.log10(Math.min(safeMin, safeMax)));
  const maxExp = Math.max(minExp + 1, Math.ceil(Math.log10(Math.max(safeMin, safeMax))));
  const domainMin = Math.pow(10, minExp);
  const domainMax = Math.pow(10, maxExp);

  const ticks: number[] = [];
  for (let exp = minExp; exp <= maxExp; exp++) {
    ticks.push(Number(Math.pow(10, exp).toPrecision(12)));
  }

  const logMin = Math.log10(domainMin);
  const logSpan = Math.log10(domainMax) - logMin || 1;
  return {
    domain: [domainMin, domainMax],
    ticks,
    map(value: number, rangeMin: number, rangeMax: number): number {
      const clamped = Math.max(domainMin, value > 0 && Number.isFinite(value) ? value : domainMin);
      const ratio = (Math.log10(clamped) - logMin) / logSpan;
      return rangeMin + ratio * (rangeMax - rangeMin);
    },
  };
}

export function computeTimeScale(
  timestamps: number[],
  targetTicks = 5,
  bounds?: { min?: number; max?: number }
): LinearScale {
  const valid = timestamps.filter((t) => Number.isFinite(t));
  let min =
    bounds?.min !== undefined && Number.isFinite(bounds.min)
      ? bounds.min
      : valid.length > 0
        ? Math.min(...valid)
        : 0;
  let max =
    bounds?.max !== undefined && Number.isFinite(bounds.max)
      ? bounds.max
      : valid.length > 0
        ? Math.max(...valid)
        : 86_400_000;

  if (min === max) {
    max = min + 86_400_000;
  }

  const span = max - min;
  const count = Math.max(2, Math.min(8, targetTicks));
  const ticks: number[] = [];
  for (let i = 0; i < count; i++) {
    ticks.push(Math.round(min + (span * i) / (count - 1)));
  }

  return {
    domain: [min, max],
    ticks,
    map(value: number, rangeMin: number, rangeMax: number): number {
      const ratio = (value - min) / (span || 1);
      return rangeMin + ratio * (rangeMax - rangeMin);
    },
  };
}

export function formatTimeTick(timestamp: number, timeZone = 'UTC'): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone,
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toISOString().slice(0, 10);
  }
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  if (Number.isInteger(value)) return value.toLocaleString();
  return value.toFixed(2).replace(/\.?0+$/, '');
}

export interface LinearRegressionResult {
  slope: number;
  intercept: number;
  predict: (x: number) => number;
}

export function computeLinearRegression(
  points: Array<[number, number]>
): LinearRegressionResult | null {
  const n = points.length;
  if (n < 2) return null;

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (const [x, y] of points) {
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
  }

  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return null;

  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  return {
    slope,
    intercept,
    predict: (x: number) => slope * x + intercept,
  };
}

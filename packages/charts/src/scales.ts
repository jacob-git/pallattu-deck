export interface LinearScale {
  domain: [number, number];
  ticks: number[];
  map: (value: number, rangeMin: number, rangeMax: number) => number;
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
  targetTicks = 5
): LinearScale {
  let min = Number.isFinite(rawMin) ? rawMin : 0;
  let max = Number.isFinite(rawMax) ? rawMax : 1;

  if (min > 0) min = 0;
  if (max < 0) max = 0;
  if (min === max) {
    max = min === 0 ? 10 : min * 1.2;
  }

  const step = niceStep(max - min, targetTicks);
  const niceMin = Math.floor(min / step) * step;
  const niceMax = Math.ceil(max / step) * step;

  const ticks: number[] = [];
  const count = Math.min(20, Math.round((niceMax - niceMin) / step));
  for (let i = 0; i <= count; i++) {
    const val = Number((niceMin + i * step).toPrecision(12));
    ticks.push(val);
  }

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

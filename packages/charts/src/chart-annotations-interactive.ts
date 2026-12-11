import type { ChartAnnotation, ChartInteractiveAnnotationsOptions } from './types.js';

export interface ResolvedInteractiveAnnotationsConfig {
  enabled: boolean;
  mode: 'line' | 'point';
  axis: 'x' | 'y';
  color: string;
  requireModifier: boolean;
  formatLabel?: ChartInteractiveAnnotationsOptions['formatLabel'];
}

export function resolveInteractiveAnnotationConfig(
  opt?: boolean | ChartInteractiveAnnotationsOptions,
  hasOnSelect = false
): ResolvedInteractiveAnnotationsConfig {
  if (!opt) {
    return {
      enabled: false,
      mode: 'line',
      axis: 'x',
      color: '#f59e0b',
      requireModifier: hasOnSelect,
    };
  }
  if (opt === true) {
    return {
      enabled: true,
      mode: 'line',
      axis: 'x',
      color: '#f59e0b',
      requireModifier: hasOnSelect,
    };
  }
  return {
    enabled: opt.enabled !== false,
    mode: opt.mode === 'point' ? 'point' : 'line',
    axis: opt.axis === 'y' ? 'y' : 'x',
    color: opt.color?.trim() ? opt.color.trim() : '#f59e0b',
    requireModifier:
      typeof opt.requireModifier === 'boolean' ? opt.requireModifier : hasOnSelect,
    formatLabel: opt.formatLabel,
  };
}

function nextAnnotationId(existing: ChartAnnotation[]): string {
  const used = new Set(existing.map((a) => a.id).filter((id): id is string => Boolean(id)));
  let idx = existing.length + 1;
  while (used.has(`ann-${idx}`)) idx += 1;
  return `ann-${idx}`;
}

export function createAnnotationFromPlotClick(params: {
  config: ResolvedInteractiveAnnotationsConfig;
  xValue: number | string;
  yValue: number;
  existing: ChartAnnotation[];
}): ChartAnnotation {
  const { config, xValue, yValue, existing } = params;
  const roundedY = Number(yValue.toFixed(2));
  const id = nextAnnotationId(existing);

  if (config.mode === 'point') {
    const label = config.formatLabel
      ? config.formatLabel({ axis: 'x', value: xValue, yValue: roundedY })
      : `${String(xValue)}: ${roundedY}`;
    return {
      id,
      type: 'point',
      axis: 'y',
      value: xValue,
      yValue: roundedY,
      label,
      color: config.color,
    };
  }

  const targetAxis = config.axis;
  const lineValue = targetAxis === 'y' ? roundedY : xValue;
  const label = config.formatLabel
    ? config.formatLabel({ axis: targetAxis, value: lineValue, yValue: roundedY })
    : String(lineValue);

  return {
    id,
    type: 'line',
    axis: targetAxis,
    value: lineValue,
    label,
    color: config.color,
  };
}

export function appendOrUpdateAnnotation(
  existing: ChartAnnotation[],
  next: ChartAnnotation
): ChartAnnotation[] {
  const id = next.id && next.id.trim() !== '' ? next.id : nextAnnotationId(existing);
  const normalized: ChartAnnotation = { ...next, id };
  const idx = existing.findIndex((item) => item.id === id);
  if (idx === -1) return [...existing, normalized];
  const copy = [...existing];
  copy[idx] = normalized;
  return copy;
}

export function removeAnnotationById(
  existing: ChartAnnotation[],
  id: string
): ChartAnnotation[] {
  return existing.filter((item) => item.id !== id);
}

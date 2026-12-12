import { validateGeoMapOption, validateSankeyOption } from './geo-sankey-validation.js';
import { isParamToken } from './parameters.js';
import { isFiniteNumber, isNonEmptyString, isPlainObject } from './query-validation.js';

export const CHART_TYPES = new Set([
  'bar',
  'stackedBar',
  'normalizedStackedBar',
  'horizontalBar',
  'horizontalStackedBar',
  'horizontalNormalizedStackedBar',
  'divergingBar',
  'line',
  'area',
  'stackedArea',
  'normalizedStackedArea',
  'combo',
  'pie',
  'donut',
  'scatter',
  'histogram',
  'bubble',
  'heatmap',
  'waterfall',
  'boxPlot',
  'funnel',
  'treemap',
  'bullet',
  'gantt',
  'sankey',
  'geoMap',
  'gauge',
  'radar',
  'dumbbell',
  'calendarHeatmap',
  'candlestick',
  'sunburst',
  'kpi',
]);

const VALUE_FORMAT_STYLES = new Set(['compact', 'currency', 'number', 'percent']);
const LINE_STYLES = new Set(['solid', 'dashed', 'dotted']);
const CURVE_TYPES = new Set(['linear', 'smooth', 'stepBefore', 'stepAfter', 'step']);
const RADAR_GRID_SHAPES = new Set(['polygon', 'circle']);
const DUMBBELL_VARIANTS = new Set(['dumbbell', 'rangeBar']);
const DUMBBELL_SORTS = new Set(['none', 'delta', 'end', 'start']);
const CANDLESTICK_VARIANTS = new Set(['candlestick', 'ohlc']);
const MARKER_SHAPES = new Set(['circle', 'square', 'diamond', 'triangle', 'cross', 'none']);
const DATA_LABEL_MODES = new Set([
  'none',
  'all',
  'last',
  'first',
  'firstAndLast',
  'minMax',
  'selected',
]);
const DATA_LABEL_POSITIONS = new Set(['auto', 'top', 'bottom', 'right', 'center']);
const FACET_SCALE_MODES = new Set(['shared', 'independent']);
const INTERVAL_STYLES = new Set(['band', 'errorBar', 'both']);
const POINT_SELECTION_MODES = new Set(['click', 'lasso', 'both']);
const STREAMING_VIEWPORT_POLICIES = new Set(['follow', 'freeze']);
const TREEMAP_COLOR_SCALES = new Set(['diverging', 'sequential']);

function validateFunnelOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  if (raw.stageOrder !== undefined) {
    if (!Array.isArray(raw.stageOrder) || raw.stageOrder.some((s) => !isNonEmptyString(s))) {
      errors.push(`${path}.stageOrder: must be an array of non-empty strings.`);
    }
  }
  if (raw.recordsField !== undefined && !isNonEmptyString(raw.recordsField)) {
    errors.push(`${path}.recordsField: must be a non-empty string if provided.`);
  }
  for (const key of ['showConnectors', 'showConversion', 'showOverallConversion']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }
}

function validateTreemapOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  if (raw.hierarchyFields !== undefined) {
    if (
      !Array.isArray(raw.hierarchyFields) ||
      raw.hierarchyFields.some((f) => !isNonEmptyString(f))
    ) {
      errors.push(`${path}.hierarchyFields: must be an array of non-empty strings.`);
    }
  }
  if (raw.sizeField !== undefined && !isNonEmptyString(raw.sizeField)) {
    errors.push(`${path}.sizeField: must be a non-empty string if provided.`);
  }
  if (raw.colorField !== undefined && !isNonEmptyString(raw.colorField)) {
    errors.push(`${path}.colorField: must be a non-empty string if provided.`);
  }
  if (raw.colorScale !== undefined) {
    if (typeof raw.colorScale === 'string') {
      if (!TREEMAP_COLOR_SCALES.has(raw.colorScale)) {
        errors.push(`${path}.colorScale: must be "diverging", "sequential", or hex stops.`);
      }
    } else if (
      !Array.isArray(raw.colorScale) ||
      (raw.colorScale.length !== 2 && raw.colorScale.length !== 3) ||
      raw.colorScale.some((c) => !isNonEmptyString(c))
    ) {
      errors.push(`${path}.colorScale: must be "diverging", "sequential", or a 2-3 color tuple.`);
    }
  }
  if (raw.colorDomain !== undefined) {
    if (
      !Array.isArray(raw.colorDomain) ||
      raw.colorDomain.length !== 2 ||
      !isFiniteNumber(raw.colorDomain[0]) ||
      !isFiniteNumber(raw.colorDomain[1]) ||
      raw.colorDomain[1] <= raw.colorDomain[0]
    ) {
      errors.push(`${path}.colorDomain: must be a [min, max] tuple with max > min.`);
    }
  }
  for (const key of ['showGroupHeaders', 'showColorLegend']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }
  if (
    raw.tilePadding !== undefined &&
    (!isFiniteNumber(raw.tilePadding) || raw.tilePadding < 0 || raw.tilePadding > 24)
  ) {
    errors.push(`${path}.tilePadding: must be a finite number between 0 and 24.`);
  }
}

function validateBulletOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  for (const key of [
    'targetField',
    'subtitleField',
    'rangesField',
    'aboveTargetColor',
    'belowTargetColor',
    'targetColor',
  ]) {
    if (raw[key] !== undefined && !isNonEmptyString(raw[key])) {
      errors.push(`${path}.${key}: must be a non-empty string if provided.`);
    }
  }
  if (raw.min !== undefined && !isFiniteNumber(raw.min) && !isParamToken(raw.min)) {
    errors.push(`${path}.min: must be a finite number.`);
  }
  if (raw.max !== undefined && !isFiniteNumber(raw.max) && !isParamToken(raw.max)) {
    errors.push(`${path}.max: must be a finite number.`);
  }
  if (isFiniteNumber(raw.min) && isFiniteNumber(raw.max) && raw.max <= raw.min) {
    errors.push(`${path}.max: must be greater than min.`);
  }
  for (const key of ['showBandLegend', 'showValueLabels']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }
  if (raw.bands !== undefined) {
    if (!Array.isArray(raw.bands)) {
      errors.push(`${path}.bands: must be an array.`);
    } else {
      raw.bands.forEach((band, idx) => {
        const bPath = `${path}.bands[${idx}]`;
        if (!isPlainObject(band)) {
          errors.push(`${bPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(band.label)) {
          errors.push(`${bPath}.label: must be a non-empty string.`);
        }
        if (!isFiniteNumber(band.max) && !isParamToken(band.max)) {
          errors.push(`${bPath}.max: must be a finite number.`);
        }
        if (band.color !== undefined && !isNonEmptyString(band.color)) {
          errors.push(`${bPath}.color: must be a non-empty string if provided.`);
        }
      });
    }
  }
}

function validateGanttOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  for (const key of ['startField', 'endField', 'progressField', 'groupField', 'milestoneField', 'colorField']) {
    if (raw[key] !== undefined && !isNonEmptyString(raw[key])) {
      errors.push(`${path}.${key}: must be a non-empty string if provided.`);
    }
  }
  for (const key of ['showProgress', 'showDurationLabels', 'showLegend']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }
  if (raw.todayLine !== undefined && typeof raw.todayLine !== 'boolean') {
    if (!isFiniteNumber(raw.todayLine) && !isNonEmptyString(raw.todayLine)) {
      errors.push(`${path}.todayLine: must be a boolean, timestamp number, or non-empty date string.`);
    }
  }
}

function validateDivergingBarOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  for (const key of ['leftSeries', 'rightSeries']) {
    if (raw[key] !== undefined) {
      if (!Array.isArray(raw[key]) || (raw[key] as unknown[]).some((s) => !isNonEmptyString(s))) {
        errors.push(`${path}.${key}: must be an array of non-empty strings.`);
      }
    }
  }
  for (const key of ['symmetricAxis', 'showCenterAxis', 'showValueLabels', 'formatLeftAbsolute']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }
}

function validateGaugeOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  for (const key of ['targetField', 'label', 'subtext', 'valueColor']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'string') {
      errors.push(`${path}.${key}: must be a string.`);
    }
  }
  for (const key of ['value', 'target', 'min', 'max', 'startAngle', 'endAngle']) {
    if (raw[key] !== undefined && !isFiniteNumber(raw[key]) && !isParamToken(raw[key])) {
      errors.push(`${path}.${key}: must be a finite number.`);
    }
  }
  if (isFiniteNumber(raw.min) && isFiniteNumber(raw.max) && raw.max <= raw.min) {
    errors.push(`${path}.max: must be greater than min.`);
  }
  if (
    isFiniteNumber(raw.startAngle) &&
    isFiniteNumber(raw.endAngle) &&
    raw.endAngle <= raw.startAngle
  ) {
    errors.push(`${path}.endAngle: must be greater than startAngle.`);
  }
  for (const key of ['showNeedle', 'showTicks', 'showBandLegend']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }
  if (raw.bands !== undefined) {
    if (!Array.isArray(raw.bands)) {
      errors.push(`${path}.bands: must be an array.`);
    } else {
      raw.bands.forEach((band, idx) => {
        const bPath = `${path}.bands[${idx}]`;
        if (!isPlainObject(band)) {
          errors.push(`${bPath}: must be an object.`);
          return;
        }
        if (band.label !== undefined && typeof band.label !== 'string') {
          errors.push(`${bPath}.label: must be a string.`);
        }
        if (!isFiniteNumber(band.max) && !isParamToken(band.max)) {
          errors.push(`${bPath}.max: must be a finite number.`);
        }
        if (band.color !== undefined && !isNonEmptyString(band.color)) {
          errors.push(`${bPath}.color: must be a non-empty string if provided.`);
        }
      });
    }
  }
}

function validateRadarOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  if (
    raw.gridShape !== undefined &&
    (typeof raw.gridShape !== 'string' || !RADAR_GRID_SHAPES.has(raw.gridShape))
  ) {
    errors.push(`${path}.gridShape: must be "polygon" or "circle".`);
  }
  if (
    raw.levels !== undefined &&
    (!isFiniteNumber(raw.levels) || !Number.isInteger(raw.levels) || raw.levels < 2 || raw.levels > 12)
  ) {
    errors.push(`${path}.levels: must be an integer between 2 and 12.`);
  }
  if (raw.min !== undefined && !isFiniteNumber(raw.min) && !isParamToken(raw.min)) {
    errors.push(`${path}.min: must be a finite number.`);
  }
  if (raw.max !== undefined && !isFiniteNumber(raw.max) && !isParamToken(raw.max)) {
    errors.push(`${path}.max: must be a finite number.`);
  }
  if (isFiniteNumber(raw.min) && isFiniteNumber(raw.max) && raw.max <= raw.min) {
    errors.push(`${path}.max: must be greater than min.`);
  }
  if (
    raw.fillOpacity !== undefined &&
    (!isFiniteNumber(raw.fillOpacity) || raw.fillOpacity < 0 || raw.fillOpacity > 1)
  ) {
    errors.push(`${path}.fillOpacity: must be between 0 and 1.`);
  }
  for (const key of ['showMarkers', 'showLevelLabels']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }
}

function validateDumbbellOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  for (const key of [
    'startField',
    'endField',
    'startLabel',
    'endLabel',
    'startColor',
    'endColor',
    'connectorColor',
  ]) {
    if (raw[key] !== undefined && !isNonEmptyString(raw[key])) {
      errors.push(`${path}.${key}: must be a non-empty string if provided.`);
    }
  }
  if (
    raw.variant !== undefined &&
    (typeof raw.variant !== 'string' || !DUMBBELL_VARIANTS.has(raw.variant))
  ) {
    errors.push(`${path}.variant: must be "dumbbell" or "rangeBar".`);
  }
  if (
    raw.sortBy !== undefined &&
    (typeof raw.sortBy !== 'string' || !DUMBBELL_SORTS.has(raw.sortBy))
  ) {
    errors.push(`${path}.sortBy: must be "none", "delta", "end", or "start".`);
  }
  if (raw.dotRadius !== undefined && (!isFiniteNumber(raw.dotRadius) || raw.dotRadius <= 0)) {
    errors.push(`${path}.dotRadius: must be a positive finite number.`);
  }
  for (const key of ['colorByDirection', 'showDeltaLabels']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }
}

function validateCalendarHeatmapOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  for (const key of ['dateField', 'valueField', 'emptyColor']) {
    if (raw[key] !== undefined && !isNonEmptyString(raw[key])) {
      errors.push(`${path}.${key}: must be a non-empty string if provided.`);
    }
  }
  if (raw.weekStart !== undefined && raw.weekStart !== 0 && raw.weekStart !== 1) {
    errors.push(`${path}.weekStart: must be 0 (Sunday) or 1 (Monday).`);
  }
  if (raw.colorScale !== undefined) {
    if (typeof raw.colorScale === 'string') {
      if (!TREEMAP_COLOR_SCALES.has(raw.colorScale)) {
        errors.push(`${path}.colorScale: must be "diverging", "sequential", or hex stops.`);
      }
    } else if (
      !Array.isArray(raw.colorScale) ||
      (raw.colorScale.length !== 2 && raw.colorScale.length !== 3) ||
      raw.colorScale.some((c) => !isNonEmptyString(c))
    ) {
      errors.push(`${path}.colorScale: must be "diverging", "sequential", or a 2-3 color tuple.`);
    }
  }
  if (raw.colorDomain !== undefined) {
    if (
      !Array.isArray(raw.colorDomain) ||
      raw.colorDomain.length !== 2 ||
      !isFiniteNumber(raw.colorDomain[0]) ||
      !isFiniteNumber(raw.colorDomain[1]) ||
      raw.colorDomain[1] <= raw.colorDomain[0]
    ) {
      errors.push(`${path}.colorDomain: must be a [min, max] tuple with max > min.`);
    }
  }
  if (
    raw.cellGap !== undefined &&
    (!isFiniteNumber(raw.cellGap) || raw.cellGap < 0 || raw.cellGap > 16)
  ) {
    errors.push(`${path}.cellGap: must be a finite number between 0 and 16.`);
  }
  for (const key of ['showWeekdayLabels', 'showMonthLabels', 'showLegend']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }
}

function validateCandlestickOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  for (const key of ['openField', 'highField', 'lowField', 'closeField', 'upColor', 'downColor']) {
    if (raw[key] !== undefined && !isNonEmptyString(raw[key])) {
      errors.push(`${path}.${key}: must be a non-empty string if provided.`);
    }
  }
  if (
    raw.variant !== undefined &&
    (typeof raw.variant !== 'string' || !CANDLESTICK_VARIANTS.has(raw.variant))
  ) {
    errors.push(`${path}.variant: must be "candlestick" or "ohlc".`);
  }
  for (const key of ['hollowUp', 'showLegend']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }
}

function validateSunburstOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  if (raw.hierarchyFields !== undefined) {
    if (
      !Array.isArray(raw.hierarchyFields) ||
      raw.hierarchyFields.some((f) => !isNonEmptyString(f))
    ) {
      errors.push(`${path}.hierarchyFields: must be an array of non-empty strings.`);
    }
  }
  if (raw.sizeField !== undefined && !isNonEmptyString(raw.sizeField)) {
    errors.push(`${path}.sizeField: must be a non-empty string if provided.`);
  }
  if (
    raw.innerRadiusRatio !== undefined &&
    (!isFiniteNumber(raw.innerRadiusRatio) || raw.innerRadiusRatio < 0 || raw.innerRadiusRatio > 0.5)
  ) {
    errors.push(`${path}.innerRadiusRatio: must be a finite number between 0 and 0.5.`);
  }
  if (
    raw.padAngle !== undefined &&
    (!isFiniteNumber(raw.padAngle) || raw.padAngle < 0 || raw.padAngle > 15)
  ) {
    errors.push(`${path}.padAngle: must be a finite number between 0 and 15.`);
  }
  if (
    raw.ringPadding !== undefined &&
    (!isFiniteNumber(raw.ringPadding) || raw.ringPadding < 0 || raw.ringPadding > 20)
  ) {
    errors.push(`${path}.ringPadding: must be a finite number between 0 and 20.`);
  }
  for (const key of ['showLabels', 'showCenterTotal']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }
}

function validateStreamingOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  if (
    raw.maxPoints !== undefined &&
    (!isFiniteNumber(raw.maxPoints) || !Number.isInteger(raw.maxPoints) || raw.maxPoints < 1)
  ) {
    errors.push(`${path}.maxPoints: must be a positive integer.`);
  }
  if (
    raw.viewportPolicy !== undefined &&
    (typeof raw.viewportPolicy !== 'string' || !STREAMING_VIEWPORT_POLICIES.has(raw.viewportPolicy))
  ) {
    errors.push(`${path}.viewportPolicy: must be "follow" or "freeze".`);
  }
  if (raw.keyField !== undefined && !isNonEmptyString(raw.keyField)) {
    errors.push(`${path}.keyField: must be a non-empty string if provided.`);
  }
}

function validatePointSelectionOption(raw: unknown, path: string, errors: string[]): void {
  if (typeof raw === 'boolean') return;
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a boolean or configuration object.`);
    return;
  }
  if (raw.enabled !== undefined && typeof raw.enabled !== 'boolean') {
    errors.push(`${path}.enabled: must be a boolean.`);
  }
  if (
    raw.mode !== undefined &&
    (typeof raw.mode !== 'string' || !POINT_SELECTION_MODES.has(raw.mode))
  ) {
    errors.push(`${path}.mode: must be "click", "lasso", or "both".`);
  }
  if (raw.keyField !== undefined && !isNonEmptyString(raw.keyField)) {
    errors.push(`${path}.keyField: must be a non-empty string if provided.`);
  }
}

function validateSeriesIntervalOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be an object.`);
    return;
  }
  if (!isNonEmptyString(raw.lowerField)) {
    errors.push(`${path}.lowerField: must be a non-empty string.`);
  }
  if (!isNonEmptyString(raw.upperField)) {
    errors.push(`${path}.upperField: must be a non-empty string.`);
  }
  if (
    raw.style !== undefined &&
    (typeof raw.style !== 'string' || !INTERVAL_STYLES.has(raw.style))
  ) {
    errors.push(`${path}.style: must be "band", "errorBar", or "both".`);
  }
  if (raw.color !== undefined && typeof raw.color !== 'string') {
    errors.push(`${path}.color: must be a string.`);
  }
  if (
    raw.opacity !== undefined &&
    (!isFiniteNumber(raw.opacity) || raw.opacity < 0 || raw.opacity > 1)
  ) {
    errors.push(`${path}.opacity: must be between 0 and 1.`);
  }
  if (
    raw.strokeWidth !== undefined &&
    (!isFiniteNumber(raw.strokeWidth) || raw.strokeWidth <= 0)
  ) {
    errors.push(`${path}.strokeWidth: must be a positive finite number.`);
  }
  if (raw.capWidth !== undefined && (!isFiniteNumber(raw.capWidth) || raw.capWidth <= 0)) {
    errors.push(`${path}.capWidth: must be a positive finite number.`);
  }
  if (raw.connectNulls !== undefined && typeof raw.connectNulls !== 'boolean') {
    errors.push(`${path}.connectNulls: must be a boolean.`);
  }
  if (raw.label !== undefined && typeof raw.label !== 'string') {
    errors.push(`${path}.label: must be a string.`);
  }
}

function validateFacetOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be an object.`);
    return;
  }
  if (!isNonEmptyString(raw.field)) {
    errors.push(`${path}.field: must be a non-empty string.`);
  }
  if (raw.values !== undefined) {
    if (!Array.isArray(raw.values) || raw.values.some((v) => typeof v !== 'string')) {
      errors.push(`${path}.values: must be an array of strings.`);
    }
  }
  if (
    raw.columns !== undefined &&
    (!isFiniteNumber(raw.columns) || !Number.isInteger(raw.columns) || raw.columns < 1)
  ) {
    errors.push(`${path}.columns: must be a positive integer.`);
  }
  if (
    raw.yScale !== undefined &&
    (typeof raw.yScale !== 'string' || !FACET_SCALE_MODES.has(raw.yScale))
  ) {
    errors.push(`${path}.yScale: must be "shared" or "independent".`);
  }
  if (
    raw.xScale !== undefined &&
    (typeof raw.xScale !== 'string' || !FACET_SCALE_MODES.has(raw.xScale))
  ) {
    errors.push(`${path}.xScale: must be "shared" or "independent".`);
  }
  if (raw.gap !== undefined && (!isFiniteNumber(raw.gap) || raw.gap < 0)) {
    errors.push(`${path}.gap: must be a non-negative finite number.`);
  }
  if (raw.emptyMessage !== undefined && typeof raw.emptyMessage !== 'string') {
    errors.push(`${path}.emptyMessage: must be a string.`);
  }
  if (raw.formatTitle !== undefined && typeof raw.formatTitle !== 'function') {
    errors.push(`${path}.formatTitle: must be a function.`);
  }
}

function validateDataLabelsOption(raw: unknown, path: string, errors: string[]): void {
  if (typeof raw === 'string') {
    if (!DATA_LABEL_MODES.has(raw)) {
      errors.push(`${path}: must be a supported data label mode.`);
    }
    return;
  }
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a data label mode string or object.`);
    return;
  }
  if (raw.show !== undefined) {
    if (typeof raw.show === 'string') {
      if (!DATA_LABEL_MODES.has(raw.show)) {
        errors.push(`${path}.show: must be a supported data label mode.`);
      }
    } else if (Array.isArray(raw.show)) {
      if (raw.show.some((v) => typeof v !== 'string' && !isFiniteNumber(v))) {
        errors.push(`${path}.show: array items must be strings or finite numbers.`);
      }
    } else {
      errors.push(`${path}.show: must be a data label mode or array of indices/categories.`);
    }
  }
  if (
    raw.position !== undefined &&
    (typeof raw.position !== 'string' || !DATA_LABEL_POSITIONS.has(raw.position))
  ) {
    errors.push(`${path}.position: must be auto, top, bottom, right, or center.`);
  }
  if (raw.avoidOverlap !== undefined && typeof raw.avoidOverlap !== 'boolean') {
    errors.push(`${path}.avoidOverlap: must be a boolean.`);
  }
  if (raw.offset !== undefined && (!isFiniteNumber(raw.offset) || raw.offset < 0)) {
    errors.push(`${path}.offset: must be a non-negative finite number.`);
  }
  if (raw.showSeriesName !== undefined && typeof raw.showSeriesName !== 'boolean') {
    errors.push(`${path}.showSeriesName: must be a boolean.`);
  }
  if (raw.color !== undefined && typeof raw.color !== 'string') {
    errors.push(`${path}.color: must be a string.`);
  }
  if (raw.format !== undefined && typeof raw.format !== 'function') {
    errors.push(`${path}.format: must be a function.`);
  }
}

/** Validates options on chart and KPI Studio widgets. */
export function validateChartWidgetOptions(
  type: 'chart' | 'kpi',
  options: Record<string, unknown>,
  path: string,
  errors: string[]
): void {
  if (
    type === 'chart' &&
    options.chartType !== undefined &&
    (typeof options.chartType !== 'string' || !CHART_TYPES.has(options.chartType))
  ) {
    errors.push(`${path}.chartType: must be a supported chart type.`);
  }

  for (const key of ['xField', 'yField', 'seriesField', 'palette', 'kpiLabel', 'kpiSubtext']) {
    if (options[key] !== undefined && typeof options[key] !== 'string') {
      errors.push(`${path}.${key}: must be a string.`);
    }
  }

  for (const key of ['showLegend', 'showGrid', 'showTrendline', 'crossFilter']) {
    if (options[key] !== undefined && typeof options[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }

  if (options.colors !== undefined) {
    if (!Array.isArray(options.colors) || options.colors.some((c) => typeof c !== 'string')) {
      errors.push(`${path}.colors: must be an array of strings.`);
    }
  }

  if (options.series !== undefined) {
    if (!Array.isArray(options.series)) {
      errors.push(`${path}.series: must be an array.`);
    } else {
      options.series.forEach((entry, idx) => {
        const entryPath = `${path}.series[${idx}]`;
        if (!isPlainObject(entry)) {
          errors.push(`${entryPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(entry.key)) {
          errors.push(`${entryPath}.key: must be a non-empty string.`);
        }
        if (entry.label !== undefined && typeof entry.label !== 'string') {
          errors.push(`${entryPath}.label: must be a string.`);
        }
        if (entry.color !== undefined && typeof entry.color !== 'string') {
          errors.push(`${entryPath}.color: must be a string.`);
        }
        if (
          entry.lineStyle !== undefined &&
          (typeof entry.lineStyle !== 'string' || !LINE_STYLES.has(entry.lineStyle))
        ) {
          errors.push(`${entryPath}.lineStyle: must be solid, dashed, or dotted.`);
        }
        if (
          entry.curve !== undefined &&
          (typeof entry.curve !== 'string' || !CURVE_TYPES.has(entry.curve))
        ) {
          errors.push(`${entryPath}.curve: must be linear, smooth, stepBefore, stepAfter, or step.`);
        }
        if (entry.strokeDasharray !== undefined && typeof entry.strokeDasharray !== 'string') {
          errors.push(`${entryPath}.strokeDasharray: must be a string.`);
        }
        if (
          entry.strokeWidth !== undefined &&
          (!isFiniteNumber(entry.strokeWidth) || entry.strokeWidth <= 0)
        ) {
          errors.push(`${entryPath}.strokeWidth: must be a positive finite number.`);
        }
        if (
          entry.areaOpacity !== undefined &&
          (!isFiniteNumber(entry.areaOpacity) || entry.areaOpacity < 0 || entry.areaOpacity > 1)
        ) {
          errors.push(`${entryPath}.areaOpacity: must be between 0 and 1.`);
        }
        if (
          entry.opacity !== undefined &&
          (!isFiniteNumber(entry.opacity) || entry.opacity < 0 || entry.opacity > 1)
        ) {
          errors.push(`${entryPath}.opacity: must be between 0 and 1.`);
        }
        if (entry.marker !== undefined) {
          if (typeof entry.marker === 'string') {
            if (!MARKER_SHAPES.has(entry.marker)) {
              errors.push(`${entryPath}.marker: must be a supported marker shape.`);
            }
          } else if (isPlainObject(entry.marker)) {
            if (
              entry.marker.shape !== undefined &&
              (typeof entry.marker.shape !== 'string' || !MARKER_SHAPES.has(entry.marker.shape))
            ) {
              errors.push(`${entryPath}.marker.shape: must be a supported marker shape.`);
            }
            if (
              entry.marker.size !== undefined &&
              (!isFiniteNumber(entry.marker.size) || entry.marker.size <= 0)
            ) {
              errors.push(`${entryPath}.marker.size: must be a positive finite number.`);
            }
            if (entry.marker.visible !== undefined && typeof entry.marker.visible !== 'boolean') {
              errors.push(`${entryPath}.marker.visible: must be a boolean.`);
            }
            if (entry.marker.hollow !== undefined && typeof entry.marker.hollow !== 'boolean') {
              errors.push(`${entryPath}.marker.hollow: must be a boolean.`);
            }
          } else {
            errors.push(`${entryPath}.marker: must be a marker shape or configuration object.`);
          }
        }
        if (entry.dataLabels !== undefined) {
          validateDataLabelsOption(entry.dataLabels, `${entryPath}.dataLabels`, errors);
        }
        if (entry.interval !== undefined) {
          validateSeriesIntervalOption(entry.interval, `${entryPath}.interval`, errors);
        }
      });
    }
  }

  if (options.dataLabels !== undefined) {
    validateDataLabelsOption(options.dataLabels, `${path}.dataLabels`, errors);
  }
  if (type === 'chart' && options.facet !== undefined) {
    validateFacetOption(options.facet, `${path}.facet`, errors);
  }
  if (type === 'chart' && options.pointSelection !== undefined) {
    validatePointSelectionOption(options.pointSelection, `${path}.pointSelection`, errors);
  }
  if (type === 'chart' && options.streaming !== undefined) {
    validateStreamingOption(options.streaming, `${path}.streaming`, errors);
  }
  if (type === 'chart' && options.funnel !== undefined) {
    validateFunnelOption(options.funnel, `${path}.funnel`, errors);
  }
  if (type === 'chart' && options.treemap !== undefined) {
    validateTreemapOption(options.treemap, `${path}.treemap`, errors);
  }
  if (type === 'chart' && options.bullet !== undefined) {
    validateBulletOption(options.bullet, `${path}.bullet`, errors);
  }
  if (type === 'chart' && options.gantt !== undefined) {
    validateGanttOption(options.gantt, `${path}.gantt`, errors);
  }
  if (type === 'chart' && options.divergingBar !== undefined) {
    validateDivergingBarOption(options.divergingBar, `${path}.divergingBar`, errors);
  }
  if (type === 'chart' && options.gauge !== undefined) {
    validateGaugeOption(options.gauge, `${path}.gauge`, errors);
  }
  if (type === 'chart' && options.radar !== undefined) {
    validateRadarOption(options.radar, `${path}.radar`, errors);
  }
  if (type === 'chart' && options.dumbbell !== undefined) {
    validateDumbbellOption(options.dumbbell, `${path}.dumbbell`, errors);
  }
  if (type === 'chart' && options.calendarHeatmap !== undefined) {
    validateCalendarHeatmapOption(options.calendarHeatmap, `${path}.calendarHeatmap`, errors);
  }
  if (type === 'chart' && options.candlestick !== undefined) {
    validateCandlestickOption(options.candlestick, `${path}.candlestick`, errors);
  }
  if (type === 'chart' && options.sunburst !== undefined) {
    validateSunburstOption(options.sunburst, `${path}.sunburst`, errors);
  }
  if (
    type === 'chart' &&
    options.curve !== undefined &&
    (typeof options.curve !== 'string' || !CURVE_TYPES.has(options.curve))
  ) {
    errors.push(`${path}.curve: must be linear, smooth, stepBefore, stepAfter, or step.`);
  }
  if (type === 'chart' && options.sankey !== undefined) {
    validateSankeyOption(options.sankey, `${path}.sankey`, errors);
  }
  if (type === 'chart' && options.geoMap !== undefined) {
    validateGeoMapOption(options.geoMap, `${path}.geoMap`, errors);
  }
  if (
    type === 'chart' &&
    options.renderer !== undefined &&
    options.renderer !== 'svg' &&
    options.renderer !== 'canvas' &&
    options.renderer !== 'auto'
  ) {
    errors.push(`${path}.renderer: must be "svg", "canvas", or "auto".`);
  }
  if (
    type === 'chart' &&
    options.canvasThreshold !== undefined &&
    (!isFiniteNumber(options.canvasThreshold) || options.canvasThreshold <= 0)
  ) {
    errors.push(`${path}.canvasThreshold: must be a positive finite number.`);
  }

  if (options.referenceLine !== undefined) {
    if (!isPlainObject(options.referenceLine)) {
      errors.push(`${path}.referenceLine: must be an object.`);
    } else {
      if (
        !isFiniteNumber(options.referenceLine.value) &&
        !isParamToken(options.referenceLine.value)
      ) {
        errors.push(`${path}.referenceLine.value: must be a finite number.`);
      }
      if (
        options.referenceLine.label !== undefined &&
        typeof options.referenceLine.label !== 'string'
      ) {
        errors.push(`${path}.referenceLine.label: must be a string.`);
      }
      if (
        options.referenceLine.color !== undefined &&
        typeof options.referenceLine.color !== 'string'
      ) {
        errors.push(`${path}.referenceLine.color: must be a string.`);
      }
    }
  }

  if (options.valueFormat !== undefined) {
    if (typeof options.valueFormat === 'string') {
      if (!VALUE_FORMAT_STYLES.has(options.valueFormat) && !isParamToken(options.valueFormat)) {
        errors.push(`${path}.valueFormat: must be one of compact, currency, number, percent.`);
      }
    } else if (isPlainObject(options.valueFormat)) {
      if (
        typeof options.valueFormat.style !== 'string' ||
        (!VALUE_FORMAT_STYLES.has(options.valueFormat.style) &&
          !isParamToken(options.valueFormat.style))
      ) {
        errors.push(`${path}.valueFormat.style: must be one of compact, currency, number, percent.`);
      }
    } else {
      errors.push(`${path}.valueFormat: must be a format preset string or format object.`);
    }
  }

  if (options.formatValue !== undefined && typeof options.formatValue !== 'function') {
    errors.push(`${path}.formatValue: must be a function.`);
  }
}

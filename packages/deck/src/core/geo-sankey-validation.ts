import { isFiniteNumber, isNonEmptyString, isPlainObject } from './query-validation.js';

const GEO_MODES = new Set(['choropleth', 'points']);
const GEO_MAPS = new Set(['world', 'world-countries', 'us-regions', 'us-states', 'custom']);
const GEO_PROJECTIONS = new Set(['equirectangular', 'mercator']);
const GEO_COLOR_SCALES = new Set(['diverging', 'sequential']);

/** Validates Sankey flow configuration options on Studio chart widgets. */
export function validateSankeyOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  for (const key of ['sourceField', 'targetField', 'valueField']) {
    if (raw[key] !== undefined && !isNonEmptyString(raw[key])) {
      errors.push(`${path}.${key}: must be a non-empty string if provided.`);
    }
  }
  if (raw.nodeWidth !== undefined && (!isFiniteNumber(raw.nodeWidth) || raw.nodeWidth <= 0)) {
    errors.push(`${path}.nodeWidth: must be a positive finite number.`);
  }
  if (raw.nodePadding !== undefined && (!isFiniteNumber(raw.nodePadding) || raw.nodePadding < 0)) {
    errors.push(`${path}.nodePadding: must be a non-negative finite number.`);
  }
  if (
    raw.linkOpacity !== undefined &&
    (!isFiniteNumber(raw.linkOpacity) || raw.linkOpacity < 0 || raw.linkOpacity > 1)
  ) {
    errors.push(`${path}.linkOpacity: must be between 0 and 1.`);
  }
  if (raw.showValues !== undefined && typeof raw.showValues !== 'boolean') {
    errors.push(`${path}.showValues: must be a boolean.`);
  }
  if (raw.stageOrder !== undefined) {
    if (!Array.isArray(raw.stageOrder) || raw.stageOrder.some((s) => !isNonEmptyString(s))) {
      errors.push(`${path}.stageOrder: must be an array of non-empty strings.`);
    }
  }
}

/** Validates Geographic Map configuration options on Studio chart widgets. */
export function validateGeoMapOption(raw: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(raw)) {
    errors.push(`${path}: must be a configuration object.`);
    return;
  }
  if (raw.mode !== undefined && (typeof raw.mode !== 'string' || !GEO_MODES.has(raw.mode))) {
    errors.push(`${path}.mode: must be "choropleth" or "points".`);
  }
  if (raw.map !== undefined && (typeof raw.map !== 'string' || !GEO_MAPS.has(raw.map))) {
    errors.push(`${path}.map: must be "world", "world-countries", "us-regions", "us-states", or "custom".`);
  }
  if (
    raw.projection !== undefined &&
    (typeof raw.projection !== 'string' || !GEO_PROJECTIONS.has(raw.projection))
  ) {
    errors.push(`${path}.projection: must be "equirectangular" or "mercator".`);
  }
  for (const key of ['regionField', 'latField', 'lonField', 'valueField', 'sizeField', 'labelField', 'emptyColor', 'zoomToRegion']) {
    if (raw[key] !== undefined && !isNonEmptyString(raw[key])) {
      errors.push(`${path}.${key}: must be a non-empty string if provided.`);
    }
  }
  if (raw.colorScale !== undefined) {
    if (typeof raw.colorScale === 'string') {
      if (!GEO_COLOR_SCALES.has(raw.colorScale)) {
        errors.push(`${path}.colorScale: must be "sequential", "diverging", or a 2-3 color tuple.`);
      }
    } else if (
      !Array.isArray(raw.colorScale) ||
      (raw.colorScale.length !== 2 && raw.colorScale.length !== 3) ||
      raw.colorScale.some((c) => !isNonEmptyString(c))
    ) {
      errors.push(`${path}.colorScale: must be "sequential", "diverging", or a 2-3 color tuple.`);
    }
  }
  for (const key of ['showLegend', 'showLabels', 'showDiagnostics', 'interactiveZoom', 'zoomOnSelect']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }
  if (raw.minZoom !== undefined && (!isFiniteNumber(raw.minZoom) || raw.minZoom < 1)) {
    errors.push(`${path}.minZoom: must be a finite number >= 1.`);
  }
  if (raw.maxZoom !== undefined && (!isFiniteNumber(raw.maxZoom) || raw.maxZoom < 1)) {
    errors.push(`${path}.maxZoom: must be a finite number >= 1.`);
  }
  if (
    isFiniteNumber(raw.minZoom) &&
    isFiniteNumber(raw.maxZoom) &&
    raw.maxZoom < raw.minZoom
  ) {
    errors.push(`${path}.maxZoom: must be >= minZoom.`);
  }
  if (raw.minPointRadius !== undefined && (!isFiniteNumber(raw.minPointRadius) || raw.minPointRadius <= 0)) {
    errors.push(`${path}.minPointRadius: must be a positive finite number.`);
  }
  if (raw.maxPointRadius !== undefined && (!isFiniteNumber(raw.maxPointRadius) || raw.maxPointRadius <= 0)) {
    errors.push(`${path}.maxPointRadius: must be a positive finite number.`);
  }
  if (raw.regions !== undefined) {
    if (!Array.isArray(raw.regions)) {
      errors.push(`${path}.regions: must be an array of GeoMapRegionFeature objects.`);
    } else {
      raw.regions.forEach((feat, idx) => {
        const fPath = `${path}.regions[${idx}]`;
        if (!isPlainObject(feat)) {
          errors.push(`${fPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(feat.id)) errors.push(`${fPath}.id: must be a non-empty string.`);
        if (!isNonEmptyString(feat.name)) errors.push(`${fPath}.name: must be a non-empty string.`);
        if (!Array.isArray(feat.polygons)) errors.push(`${fPath}.polygons: must be an array.`);
      });
    }
  }
}

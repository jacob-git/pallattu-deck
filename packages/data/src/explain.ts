import { computeAggregation, getAggregationAlias, groupAndAggregate } from './aggregate.js';
import { applyComputedFields } from './computed.js';
import { DataEngine } from './engine.js';
import { applyFilters } from './filter.js';
import { applyCalculatedFields, applyDateGrains, joinDatasets } from './modeling.js';
import type {
  AggregationSpec,
  DatasetRow,
  FilterRule,
  QuerySpec,
} from './types.js';

export interface ExplainRatioComponent {
  key: string;
  label: string;
  op: AggregationSpec['op'];
  field: string;
  whereField?: string;
  value: number | null;
  distinctCount?: number;
  rawRowCount: number;
  duplicateCount: number;
  rows: DatasetRow[];
}

export interface ExplainMetricContext {
  title?: string;
  datasetId: string;
  measureField: string;
  measureLabel?: string;
  aggregation?: string;
  expression?: string;
  groupValues?: Record<string, unknown>;
  dateRange?: { field: string; start?: string; end?: string };
  filters: FilterRule[];
  sourceWidgetId?: string;
  sourceKind?: 'kpi' | 'chart' | 'table';
}

export interface ExplainSplitRow {
  key: string;
  value: number | null;
  numerator?: number;
  denominator?: number;
  rowCount: number;
}

export interface MetricExplanation {
  title: string;
  datasetId: string;
  measureField: string;
  measureLabel: string;
  value: number | null;
  aggregationSummary: string;
  expression?: string;
  grouping: Array<{ field: string; value: unknown }>;
  dateRange?: { field: string; start?: string; end?: string };
  activeFilters: FilterRule[];
  matchedRowCount: number;
  rows: DatasetRow[];
  ratio?: {
    numerator: ExplainRatioComponent;
    denominator: ExplainRatioComponent;
    isZeroDenominator: boolean;
    deduplicationNote?: string;
  };
  splitByField?: string;
  splitBreakdown?: ExplainSplitRow[];
  reconciledTotal?: {
    value: number | null;
    numerator?: number;
    denominator?: number;
    naiveAverage?: number | null;
  };
  sourceMode: 'live' | 'host-detail' | 'host-snapshot';
  snapshotTimestamp?: string;
}

export interface SavedMetricQuestion {
  version: 1;
  id: string;
  title: string;
  datasetId: string;
  query: QuerySpec;
  measureField: string;
  measureLabel?: string;
  selection?: Record<string, unknown>;
  splitByField?: string;
  filters: FilterRule[];
  freshnessMode: 'live' | 'snapshot';
  snapshot?: {
    capturedAt: string;
    value: number | null;
    numeratorValue?: number | null;
    denominatorValue?: number | null;
    matchedRowCount?: number;
    note?: string;
  };
}

function toFiniteNumberOrNull(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  return null;
}

function filterComponentRows(rows: DatasetRow[], agg: AggregationSpec): DatasetRow[] {
  if (!agg.whereField) return rows;
  const wf = agg.whereField;
  return rows.filter((row) => {
    const val = row[wf];
    return val !== null && val !== undefined && val !== '';
  });
}

function buildRatioComponent(
  rows: DatasetRow[],
  agg: AggregationSpec,
  value: number | null
): ExplainRatioComponent {
  const compRows = filterComponentRows(rows, agg);
  const rawRowCount = compRows.length;
  let distinctCount: number | undefined;
  let duplicateCount = 0;

  if (agg.op === 'countDistinct') {
    const seen = new Set<unknown>();
    for (const r of compRows) {
      const val = r[agg.field];
      if (val !== null && val !== undefined && val !== '') {
        seen.add(val instanceof Date ? val.getTime() : val);
      }
    }
    distinctCount = seen.size;
    duplicateCount = Math.max(0, rawRowCount - distinctCount);
  }

  const label = agg.whereField
    ? `${agg.op}(${agg.field} where ${agg.whereField})`
    : `${agg.op}(${agg.field})`;

  return {
    key: getAggregationAlias(agg),
    label,
    op: agg.op,
    field: agg.field,
    ...(agg.whereField ? { whereField: agg.whereField } : {}),
    value,
    ...(distinctCount !== undefined ? { distinctCount } : {}),
    rawRowCount,
    duplicateCount,
    rows: compRows.map((r) => ({ ...r })),
  };
}

function resolveAggregations(engine: DataEngine, spec: QuerySpec): AggregationSpec[] {
  const measures = new Map(engine.getMeasures().map((m) => [m.id, m]));
  return (spec.aggregations ?? []).map((agg) => {
    if (agg.measureId) {
      const m = measures.get(agg.measureId);
      if (m) {
        return {
          field: m.field,
          op: m.op,
          as: agg.as ?? m.id,
          measureId: m.id,
          ...(agg.whereField ? { whereField: agg.whereField } : {}),
        };
      }
    }
    return { ...agg };
  });
}

function scopeFiltersForDataset(
  engine: DataEngine,
  datasetId: string,
  filters: FilterRule[]
): FilterRule[] {
  const ds = engine.getDataset(datasetId);
  if (!ds) return filters;
  const fieldSet = new Set(ds.schema.map((f) => f.name));
  return filters.filter((f) => {
    if (f.datasetId && f.datasetId !== datasetId) return false;
    return fieldSet.has(f.field) || !f.datasetId;
  });
}

function prepareMatchedRows(
  engine: DataEngine,
  spec: QuerySpec,
  globalFilters: FilterRule[],
  groupValues?: Record<string, unknown>
): { matchedRows: DatasetRow[]; activeFilters: FilterRule[] } {
  const dataset = engine.getDataset(spec.datasetId);
  if (!dataset) {
    throw new Error(`Dataset "${spec.datasetId}" not found.`);
  }

  let rows: DatasetRow[] = dataset.rows;
  if (spec.joinRelationshipIds && spec.joinRelationshipIds.length > 0) {
    const rels = new Map(engine.getRelationships().map((r) => [r.id, r]));
    for (const relId of spec.joinRelationshipIds) {
      const rel = rels.get(relId);
      if (!rel) throw new Error(`Relationship "${relId}" not found.`);
      const rightDs = engine.getDataset(rel.toDataset);
      if (!rightDs) throw new Error(`Related dataset "${rel.toDataset}" not found.`);
      rows = joinDatasets(rows, rightDs.rows, rel);
    }
  }

  rows = applyComputedFields(rows, spec.computedFields);
  rows = applyCalculatedFields(rows, spec.calculatedFields);
  rows = applyDateGrains(rows, spec.dateGrains);

  const selectionFilters: FilterRule[] = [];
  if (groupValues) {
    for (const [field, value] of Object.entries(groupValues)) {
      if (value === undefined) continue;
      selectionFilters.push({
        field,
        operator: 'eq',
        value,
        provenance: { source: 'drill-down', label: field },
      });
    }
  }

  const scopedGlobal = scopeFiltersForDataset(engine, spec.datasetId, globalFilters);
  const combinedFilters = [...scopedGlobal, ...(spec.filters ?? []), ...selectionFilters];
  const matchedRows = applyFilters(rows, combinedFilters);

  return { matchedRows, activeFilters: combinedFilters };
}

function computeAggregateRow(
  rows: DatasetRow[],
  resolvedAggs: AggregationSpec[],
  spec: QuerySpec
): DatasetRow {
  let summary =
    resolvedAggs.length > 0
      ? (groupAndAggregate(rows, [], resolvedAggs)[0] ?? {})
      : { ...rows[0] };
  if (spec.postCalculatedFields && spec.postCalculatedFields.length > 0) {
    const evaluated = applyCalculatedFields([summary], spec.postCalculatedFields);
    summary = evaluated[0] ?? summary;
  }
  return summary;
}

export function explainQueryMetric(
  engine: DataEngine,
  spec: QuerySpec,
  options: {
    measureField: string;
    measureLabel?: string;
    groupValues?: Record<string, unknown>;
    globalFilters?: FilterRule[];
    title?: string;
    splitByField?: string;
    dateField?: string;
  }
): MetricExplanation {
  const { matchedRows, activeFilters } = prepareMatchedRows(
    engine,
    spec,
    options.globalFilters ?? [],
    options.groupValues
  );

  const resolvedAggs = resolveAggregations(engine, spec);
  const summaryRow = computeAggregateRow(matchedRows, resolvedAggs, spec);
  const value = toFiniteNumberOrNull(summaryRow[options.measureField]);

  const postCalc = spec.postCalculatedFields?.find((cf) => cf.as === options.measureField);
  const directAgg = resolvedAggs.find(
    (agg) => getAggregationAlias(agg) === options.measureField || agg.field === options.measureField
  );

  let expression: string | undefined = postCalc?.expression;
  let aggregationSummary = '';
  let ratio: MetricExplanation['ratio'];

  if (postCalc) {
    const ratioMatch = /^\s*([A-Za-z0-9_.]+)\s*\/\s*([A-Za-z0-9_.]+)\s*$/.exec(
      postCalc.expression
    );
    if (ratioMatch) {
      const numAlias = ratioMatch[1]!;
      const denAlias = ratioMatch[2]!;
      const numAgg = resolvedAggs.find((a) => getAggregationAlias(a) === numAlias);
      const denAgg = resolvedAggs.find((a) => getAggregationAlias(a) === denAlias);
      if (numAgg && denAgg) {
        const numVal = toFiniteNumberOrNull(summaryRow[numAlias]);
        const denVal = toFiniteNumberOrNull(summaryRow[denAlias]);
        const numerator = buildRatioComponent(matchedRows, numAgg, numVal);
        const denominator = buildRatioComponent(matchedRows, denAgg, denVal);
        const isZeroDenominator = denVal === null || denVal === 0;

        let deduplicationNote: string | undefined;
        if (numerator.duplicateCount > 0) {
          deduplicationNote = `${numerator.duplicateCount} duplicate ${numerator.field} ${
            numerator.duplicateCount === 1 ? 'entry was' : 'entries were'
          } deduplicated (${numerator.rawRowCount} raw rows counted as ${
            numerator.distinctCount ?? numerator.value ?? 0
          } distinct).`;
        } else if (denominator.duplicateCount > 0) {
          deduplicationNote = `${denominator.duplicateCount} duplicate ${denominator.field} ${
            denominator.duplicateCount === 1 ? 'entry was' : 'entries were'
          } deduplicated (${denominator.rawRowCount} raw rows counted as ${
            denominator.distinctCount ?? denominator.value ?? 0
          } distinct).`;
        }

        ratio = {
          numerator,
          denominator,
          isZeroDenominator,
          ...(deduplicationNote ? { deduplicationNote } : {}),
        };
        aggregationSummary = `${numerator.label} / ${denominator.label}`;
      }
    }
    if (!aggregationSummary) {
      aggregationSummary = `Calculated: ${postCalc.expression}`;
    }
  } else if (directAgg) {
    aggregationSummary = directAgg.whereField
      ? `${directAgg.op}(${directAgg.field} where ${directAgg.whereField})`
      : `${directAgg.op}(${directAgg.field})`;
  } else if (matchedRows.length > 0) {
    const rawVal = computeAggregation(matchedRows, options.measureField, 'sum');
    aggregationSummary = `sum(${options.measureField})`;
    if (value === null && rawVal !== null) {
      summaryRow[options.measureField] = rawVal;
    }
  } else {
    aggregationSummary = options.measureField;
  }

  const grouping: Array<{ field: string; value: unknown }> = [];
  if (options.groupValues) {
    for (const [field, val] of Object.entries(options.groupValues)) {
      if (val !== undefined) grouping.push({ field, value: val });
    }
  }

  const inferredDateField =
    options.dateField ??
    (spec.dateGrains ? Object.keys(spec.dateGrains)[0] : undefined);
  let dateRange: MetricExplanation['dateRange'];
  if (inferredDateField && matchedRows.length > 0) {
    const dateVals = matchedRows
      .map((r) => r[inferredDateField])
      .filter((v): v is string | number | Date => v !== null && v !== undefined && v !== '')
      .map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v)))
      .sort();
    if (dateVals.length > 0) {
      dateRange = {
        field: inferredDateField,
        start: dateVals[0],
        end: dateVals[dateVals.length - 1],
      };
    }
  }

  let splitBreakdown: ExplainSplitRow[] | undefined;
  let reconciledTotal: MetricExplanation['reconciledTotal'];
  if (options.splitByField) {
    const splitField = options.splitByField;
    const buckets = new Map<string, DatasetRow[]>();
    for (const row of matchedRows) {
      const rawKey = row[splitField];
      const key =
        rawKey === null || rawKey === undefined || rawKey === '' ? '(Blank)' : String(rawKey);
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(row);
    }

    splitBreakdown = [];
    const numAlias = ratio?.numerator.key;
    const denAlias = ratio?.denominator.key;

    for (const [key, sliceRows] of buckets.entries()) {
      const sliceSummary = computeAggregateRow(sliceRows, resolvedAggs, spec);
      splitBreakdown.push({
        key,
        value: toFiniteNumberOrNull(sliceSummary[options.measureField]),
        ...(numAlias !== undefined
          ? { numerator: toFiniteNumberOrNull(sliceSummary[numAlias]) ?? undefined }
          : {}),
        ...(denAlias !== undefined
          ? { denominator: toFiniteNumberOrNull(sliceSummary[denAlias]) ?? undefined }
          : {}),
        rowCount: sliceRows.length,
      });
    }

    const nonNullVals = splitBreakdown
      .map((s) => s.value)
      .filter((v): v is number => v !== null);
    const naiveAverage =
      nonNullVals.length > 0
        ? nonNullVals.reduce((acc, v) => acc + v, 0) / nonNullVals.length
        : null;

    reconciledTotal = {
      value: toFiniteNumberOrNull(summaryRow[options.measureField]),
      ...(ratio ? { numerator: ratio.numerator.value ?? undefined, denominator: ratio.denominator.value ?? undefined } : {}),
      naiveAverage,
    };
  }

  return {
    title: options.title ?? options.measureLabel ?? options.measureField,
    datasetId: spec.datasetId,
    measureField: options.measureField,
    measureLabel: options.measureLabel ?? options.measureField,
    value: toFiniteNumberOrNull(summaryRow[options.measureField]),
    aggregationSummary,
    ...(expression ? { expression } : {}),
    grouping,
    ...(dateRange ? { dateRange } : {}),
    activeFilters,
    matchedRowCount: matchedRows.length,
    rows: matchedRows.map((r) => ({ ...r })),
    ...(ratio ? { ratio } : {}),
    ...(options.splitByField ? { splitByField: options.splitByField, splitBreakdown, reconciledTotal } : {}),
    sourceMode: 'live',
  };
}

export function sanitizeMetricQuestion(question: SavedMetricQuestion): SavedMetricQuestion {
  const clean: SavedMetricQuestion = {
    version: 1,
    id: question.id,
    title: question.title,
    datasetId: question.datasetId,
    query: JSON.parse(JSON.stringify(question.query)) as QuerySpec,
    measureField: question.measureField,
    ...(question.measureLabel !== undefined ? { measureLabel: question.measureLabel } : {}),
    ...(question.selection ? { selection: { ...question.selection } } : {}),
    ...(question.splitByField !== undefined ? { splitByField: question.splitByField } : {}),
    filters: JSON.parse(JSON.stringify(question.filters ?? [])) as FilterRule[],
    freshnessMode: question.freshnessMode === 'snapshot' ? 'snapshot' : 'live',
    ...(question.snapshot
      ? {
          snapshot: {
            capturedAt: question.snapshot.capturedAt,
            value: question.snapshot.value,
            ...(question.snapshot.numeratorValue !== undefined
              ? { numeratorValue: question.snapshot.numeratorValue }
              : {}),
            ...(question.snapshot.denominatorValue !== undefined
              ? { denominatorValue: question.snapshot.denominatorValue }
              : {}),
            ...(question.snapshot.matchedRowCount !== undefined
              ? { matchedRowCount: question.snapshot.matchedRowCount }
              : {}),
            ...(question.snapshot.note !== undefined ? { note: question.snapshot.note } : {}),
          },
        }
      : {}),
  };
  return clean;
}

export function serializeMetricQuestion(question: SavedMetricQuestion): string {
  return JSON.stringify(sanitizeMetricQuestion(question));
}

export function parseMetricQuestion(raw: string): SavedMetricQuestion {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid SavedMetricQuestion: must be an object.');
  }
  const obj = parsed as Record<string, unknown>;
  if ('rows' in obj) {
    throw new Error('Invalid SavedMetricQuestion: source records must not be persisted.');
  }
  if (obj.version !== 1) {
    throw new Error(`Unsupported SavedMetricQuestion version: ${String(obj.version)}.`);
  }
  if (typeof obj.id !== 'string' || !obj.id.trim()) {
    throw new Error('Invalid SavedMetricQuestion: id is required.');
  }
  if (typeof obj.title !== 'string' || !obj.title.trim()) {
    throw new Error('Invalid SavedMetricQuestion: title is required.');
  }
  if (typeof obj.datasetId !== 'string' || !obj.datasetId.trim()) {
    throw new Error('Invalid SavedMetricQuestion: datasetId is required.');
  }
  if (!obj.query || typeof obj.query !== 'object' || Array.isArray(obj.query)) {
    throw new Error('Invalid SavedMetricQuestion: query is required.');
  }
  if (typeof obj.measureField !== 'string' || !obj.measureField.trim()) {
    throw new Error('Invalid SavedMetricQuestion: measureField is required.');
  }
  if (obj.freshnessMode !== 'live' && obj.freshnessMode !== 'snapshot') {
    throw new Error('Invalid SavedMetricQuestion: freshnessMode must be "live" or "snapshot".');
  }
  return sanitizeMetricQuestion(obj as unknown as SavedMetricQuestion);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const mod = padded.length % 4;
  const full = mod === 0 ? padded : padded + '='.repeat(4 - mod);
  const binary = atob(full);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeQuestionToHash(
  question: SavedMetricQuestion,
  prefix = 'question='
): string {
  const json = serializeMetricQuestion(question);
  const bytes = new TextEncoder().encode(json);
  return `#${prefix}${bytesToBase64Url(bytes)}`;
}

export function decodeQuestionFromHash(
  hash: string,
  prefix = 'question='
): SavedMetricQuestion | null {
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!cleaned.startsWith(prefix)) return null;
  const payload = cleaned.slice(prefix.length);
  if (!payload) return null;
  try {
    const bytes = base64UrlToBytes(payload);
    const json = new TextDecoder().decode(bytes);
    return parseMetricQuestion(json);
  } catch {
    return null;
  }
}

export function reopenMetricQuestion(
  question: SavedMetricQuestion,
  engine?: DataEngine
): MetricExplanation {
  if (question.freshnessMode === 'snapshot' && question.snapshot) {
    const snap = question.snapshot;
    const grouping: Array<{ field: string; value: unknown }> = [];
    if (question.selection) {
      for (const [field, value] of Object.entries(question.selection)) {
        if (value !== undefined) grouping.push({ field, value });
      }
    }
    return {
      title: question.title,
      datasetId: question.datasetId,
      measureField: question.measureField,
      measureLabel: question.measureLabel ?? question.measureField,
      value: snap.value,
      aggregationSummary: snap.note ?? `Dated host snapshot (${snap.capturedAt})`,
      grouping,
      activeFilters: [...question.filters],
      matchedRowCount: snap.matchedRowCount ?? 0,
      rows: [],
      ...(snap.numeratorValue !== undefined || snap.denominatorValue !== undefined
        ? {
            ratio: {
              numerator: {
                key: 'numerator',
                label: 'Snapshot numerator',
                op: 'countDistinct',
                field: question.measureField,
                value: snap.numeratorValue ?? null,
                rawRowCount: snap.numeratorValue ?? 0,
                duplicateCount: 0,
                rows: [],
              },
              denominator: {
                key: 'denominator',
                label: 'Snapshot denominator',
                op: 'countDistinct',
                field: question.measureField,
                value: snap.denominatorValue ?? null,
                rawRowCount: snap.denominatorValue ?? 0,
                duplicateCount: 0,
                rows: [],
              },
              isZeroDenominator: snap.denominatorValue === 0 || snap.denominatorValue === null,
            },
          }
        : {}),
      ...(question.splitByField ? { splitByField: question.splitByField } : {}),
      sourceMode: 'host-snapshot',
      snapshotTimestamp: snap.capturedAt,
    };
  }

  if (!engine) {
    throw new Error('DataEngine is required to recalculate a live SavedMetricQuestion.');
  }

  return explainQueryMetric(engine, question.query, {
    title: question.title,
    measureField: question.measureField,
    measureLabel: question.measureLabel,
    groupValues: question.selection,
    globalFilters: question.filters,
    splitByField: question.splitByField,
  });
}

import type {
  ChartDatum,
  ChartOptions,
  ChartPointSelectionEvent,
  ChartRangeSelection,
  ChartSelectEvent,
  ChartState,
  ChartType,
  ChartViewport,
} from './types.js';

export const DEFAULT_VIEWPORT: ChartViewport = { start: 0, end: 1 };

export function clampViewport(
  viewport: Partial<ChartViewport> | undefined,
  minSpan = 0.05
): ChartViewport {
  const safeMin = Math.max(0.01, Math.min(1, minSpan));
  let start = typeof viewport?.start === 'number' && Number.isFinite(viewport.start) ? viewport.start : 0;
  let end = typeof viewport?.end === 'number' && Number.isFinite(viewport.end) ? viewport.end : 1;

  if (start > end) {
    const tmp = start;
    start = end;
    end = tmp;
  }

  start = Math.max(0, Math.min(1 - safeMin, start));
  end = Math.max(start + safeMin, Math.min(1, end));
  if (end - start < safeMin) {
    start = Math.max(0, end - safeMin);
  }

  return {
    start: Number(start.toFixed(6)),
    end: Number(end.toFixed(6)),
  };
}

export function isFullViewport(viewport: ChartViewport): boolean {
  return viewport.start <= 0.0001 && viewport.end >= 0.9999;
}

export function zoomViewport(
  current: ChartViewport,
  factor: number,
  anchor = 0.5,
  minSpan = 0.05
): ChartViewport {
  const clamped = clampViewport(current, minSpan);
  const safeAnchor = Math.max(0, Math.min(1, anchor));
  const currentSpan = clamped.end - clamped.start;
  const nextSpan = Math.max(minSpan, Math.min(1, currentSpan * factor));
  const anchorPos = clamped.start + currentSpan * safeAnchor;
  let nextStart = anchorPos - nextSpan * safeAnchor;
  let nextEnd = nextStart + nextSpan;

  if (nextStart < 0) {
    nextEnd = Math.min(1, nextEnd - nextStart);
    nextStart = 0;
  }
  if (nextEnd > 1) {
    nextStart = Math.max(0, nextStart - (nextEnd - 1));
    nextEnd = 1;
  }
  return clampViewport({ start: nextStart, end: nextEnd }, minSpan);
}

export function panViewport(
  current: ChartViewport,
  deltaFraction: number,
  minSpan = 0.05
): ChartViewport {
  const clamped = clampViewport(current, minSpan);
  const span = clamped.end - clamped.start;
  if (span >= 1) return clamped;

  let nextStart = clamped.start + deltaFraction;
  if (nextStart < 0) nextStart = 0;
  if (nextStart + span > 1) nextStart = 1 - span;
  return clampViewport({ start: nextStart, end: nextStart + span }, minSpan);
}

export interface SlicedViewportData {
  data: ChartDatum[];
  startIndex: number;
  endIndex: number;
}

export function sliceDataByViewport(
  data: ChartDatum[],
  viewport: ChartViewport
): SlicedViewportData {
  if (data.length <= 1 || isFullViewport(viewport)) {
    return {
      data,
      startIndex: 0,
      endIndex: Math.max(0, data.length - 1),
    };
  }
  const maxIdx = data.length - 1;
  const startIndex = Math.max(0, Math.min(maxIdx - 1, Math.floor(viewport.start * maxIdx)));
  const endIndex = Math.max(startIndex + 1, Math.min(maxIdx, Math.ceil(viewport.end * maxIdx)));
  return {
    data: data.slice(startIndex, endIndex + 1),
    startIndex,
    endIndex,
  };
}

export function normalizeChartState(
  input: Partial<ChartState> | undefined,
  fallbackSelectedCategory?: unknown
): ChartState {
  const viewport = clampViewport(input?.viewport);
  const hiddenSeries = Array.isArray(input?.hiddenSeries)
    ? Array.from(new Set(input.hiddenSeries.filter((k): k is string => typeof k === 'string')))
    : [];
  const selectedCategory =
    input && 'selectedCategory' in input ? input.selectedCategory : fallbackSelectedCategory;
  const selectedRange =
    input?.selectedRange && typeof input.selectedRange === 'object'
      ? { start: input.selectedRange.start, end: input.selectedRange.end }
      : null;
  const hasPointKeys = Array.isArray(input?.selectedPointKeys);
  const selectedPointKeys = hasPointKeys
    ? Array.from(new Set(input!.selectedPointKeys!.filter((k): k is string => typeof k === 'string')))
    : undefined;

  return {
    version: 1,
    viewport,
    selectedCategory,
    selectedRange,
    ...(selectedPointKeys !== undefined ? { selectedPointKeys } : {}),
    hiddenSeries,
  };
}

export interface ChartTableSyncTarget {
  /** Called when chart selection changes so the table can filter/highlight. */
  applyTableFilter: (field: string, value: unknown) => void;
  /** Called when chart brush range selects a subset of records. */
  applyTableRange?: (field: string, values: unknown[]) => void;
  /** Called when table selection changes so the chart can highlight the category. */
  applyChartSelection: (category: unknown) => void;
}

export interface ChartTableSyncAdapter {
  handleChartSelect: (event: ChartSelectEvent) => void;
  handleChartRangeSelect: (field: string, range: ChartRangeSelection | null) => void;
  handleChartPointSelection?: (field: string, selection: ChartPointSelectionEvent) => void;
  handleTableRowSelect: (rows: Record<string, unknown>[], field: string) => void;
  clear: (field: string) => void;
  getActiveCategory: () => unknown;
}

/**
 * Explicit coordination adapter linking a standalone PallattuChart and a
 * standalone PallattuTable (or any grid) without adding cross-package imports.
 */
export function createChartTableSyncAdapter(
  target: ChartTableSyncTarget
): ChartTableSyncAdapter {
  let activeCategory: unknown = undefined;

  return {
    handleChartSelect(event: ChartSelectEvent) {
      activeCategory = activeCategory === event.value ? undefined : event.value;
      target.applyTableFilter(event.field, activeCategory);
      target.applyChartSelection(activeCategory);
    },
    handleChartRangeSelect(field: string, range: ChartRangeSelection | null) {
      if (!range || range.data.length === 0) {
        activeCategory = undefined;
        target.applyTableRange?.(field, []);
        return;
      }
      const values = range.data
        .map((row) => row[field])
        .filter((v) => v !== null && v !== undefined);
      target.applyTableRange?.(field, values);
    },
    handleChartPointSelection(field: string, selection: ChartPointSelectionEvent) {
      if (selection.data.length === 0) {
        activeCategory = undefined;
        target.applyTableRange?.(field, []);
        return;
      }
      const values = selection.data
        .map((row) => row[field])
        .filter((v) => v !== null && v !== undefined);
      target.applyTableRange?.(field, values);
    },
    handleTableRowSelect(rows: Record<string, unknown>[], field: string) {
      const next = rows.length > 0 ? rows[0]?.[field] : undefined;
      activeCategory = next;
      target.applyChartSelection(activeCategory);
    },
    clear(field: string) {
      activeCategory = undefined;
      target.applyTableFilter(field, undefined);
      target.applyTableRange?.(field, []);
      target.applyChartSelection(undefined);
    },
    getActiveCategory() {
      return activeCategory;
    },
  };
}

/**
 * Structural contract matching `@pallattu/table`'s `getSelectedRangeData()`
 * without introducing any runtime import between foundation packages.
 */
export interface RangeChartSourceData {
  rowKeys: string[];
  columnKeys: string[];
  rows: ChartDatum[];
  categoryField: string | null;
  numericFields: string[];
}

export type RangeChartBindingMode = 'snapshot' | 'linked';

export interface RangeChartAdapterOptions {
  chartType: ChartType;
  mode: RangeChartBindingMode;
  getRangeData: () => RangeChartSourceData;
  onOptions: (options: ChartOptions) => void;
  overrides?: Partial<ChartOptions>;
}

export interface RangeChartAdapter {
  getMode: () => RangeChartBindingMode;
  setMode: (mode: RangeChartBindingMode) => void;
  setChartType: (chartType: ChartType) => void;
  /** Re-reads the source range when in `linked` mode (no-op in `snapshot` mode unless `force` is true). */
  refresh: (force?: boolean) => ChartOptions | null;
  getSnapshot: () => RangeChartSourceData;
}

/**
 * Builds `ChartOptions` from a selected table cell range (single-series or multi-series).
 */
export function buildChartOptionsFromTableRange(
  rangeData: RangeChartSourceData,
  chartType: ChartType = 'bar',
  overrides: Partial<ChartOptions> = {}
): ChartOptions {
  const xField = rangeData.categoryField ?? rangeData.columnKeys[0] ?? '__rowKey';
  const numericFields = rangeData.numericFields;
  const multiSeries =
    numericFields.length > 1 &&
    chartType !== 'pie' &&
    chartType !== 'donut' &&
    chartType !== 'kpi' &&
    chartType !== 'histogram';

  return {
    type: chartType,
    xField,
    yField: numericFields[0],
    series: multiSeries ? numericFields.map((key) => ({ key, label: key })) : undefined,
    data: rangeData.rows.map((r) => ({ ...r })),
    ...overrides,
  };
}

/**
 * Coordinates creating a chart from a selected table range in either `snapshot`
 * (frozen copy) or `linked` (recomputes when grid edits or filters change) mode.
 */
export function createRangeChartAdapter(options: RangeChartAdapterOptions): RangeChartAdapter {
  let mode: RangeChartBindingMode = options.mode;
  let chartType: ChartType = options.chartType;
  let snapshot: RangeChartSourceData = cloneRangeData(options.getRangeData());

  const emit = (source: RangeChartSourceData): ChartOptions => {
    const nextOpts = buildChartOptionsFromTableRange(source, chartType, options.overrides);
    options.onOptions(nextOpts);
    return nextOpts;
  };

  emit(snapshot);

  return {
    getMode: () => mode,
    setMode(nextMode: RangeChartBindingMode) {
      mode = nextMode;
      if (mode === 'linked') {
        snapshot = cloneRangeData(options.getRangeData());
        emit(snapshot);
      }
    },
    setChartType(nextType: ChartType) {
      chartType = nextType;
      const source = mode === 'linked' ? cloneRangeData(options.getRangeData()) : snapshot;
      snapshot = source;
      emit(source);
    },
    refresh(force = false) {
      if (mode !== 'linked' && !force) return null;
      snapshot = cloneRangeData(options.getRangeData());
      return emit(snapshot);
    },
    getSnapshot: () => cloneRangeData(snapshot),
  };
}

function cloneRangeData(data: RangeChartSourceData): RangeChartSourceData {
  return {
    rowKeys: [...data.rowKeys],
    columnKeys: [...data.columnKeys],
    rows: data.rows.map((r) => ({ ...r })),
    categoryField: data.categoryField,
    numericFields: [...data.numericFields],
  };
}

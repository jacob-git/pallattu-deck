import { isFullViewport } from './exploration.js';
import { expandRangeWithIntervals } from './intervals.js';
import { parseNumericOrNull, parseTimestampOrNull } from './scales.js';
import type {
  ChartDatum,
  ChartFacetConfig,
  ChartOptions,
  ChartSeries,
  ChartViewport,
  ReferenceLineSpec,
} from './types.js';

export interface FacetPanelData {
  value: string;
  title: string;
  rows: ChartDatum[];
  isEmpty: boolean;
}

export interface FacetPanelPlacement {
  index: number;
  col: number;
  row: number;
  x: number;
  y: number;
  outerWidth: number;
  outerHeight: number;
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  marginBottom: number;
  plotWidth: number;
  plotHeight: number;
  headerHeight: number;
  showYAxis: boolean;
  showXAxis: boolean;
}

export interface FacetGridLayout {
  cols: number;
  rows: number;
  totalWidth: number;
  totalHeight: number;
  gap: number;
  plotWidth: number;
  plotHeight: number;
  panels: FacetPanelPlacement[];
}

export interface FacetDomainSummary {
  sharedCategories: string[];
  sharedXNumericRange: { min: number; max: number } | null;
  sharedYRange: { min: number; max: number };
  sharedY2Range: { min: number; max: number } | null;
}

export function partitionFacetPanels(
  data: ChartDatum[],
  facet: ChartFacetConfig
): FacetPanelData[] {
  const field = facet.field;
  const formatTitle = facet.formatTitle;
  const buckets = new Map<string, ChartDatum[]>();

  if (Array.isArray(facet.values) && facet.values.length > 0) {
    const seenVals = new Set<string>();
    for (const rawVal of facet.values) {
      const key = String(rawVal);
      if (seenVals.has(key)) continue;
      seenVals.add(key);
      buckets.set(key, []);
    }
    for (const row of data) {
      const raw = row[field];
      if (raw === null || raw === undefined) continue;
      const key = String(raw);
      const bucket = buckets.get(key);
      if (bucket) bucket.push(row);
    }
  } else {
    for (const row of data) {
      const raw = row[field];
      if (raw === null || raw === undefined || raw === '') continue;
      const key = String(raw);
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = [];
        buckets.set(key, bucket);
      }
      bucket.push(row);
    }
  }

  const panels: FacetPanelData[] = [];
  for (const [value, rows] of buckets.entries()) {
    panels.push({
      value,
      title: formatTitle ? formatTitle(value) : value,
      rows,
      isEmpty: rows.length === 0,
    });
  }
  return panels;
}

export function sliceFacetCategoriesByViewport(
  categories: string[],
  viewport: ChartViewport
): { categories: string[]; startIndex: number; endIndex: number } {
  if (categories.length <= 1 || isFullViewport(viewport)) {
    return {
      categories,
      startIndex: 0,
      endIndex: Math.max(0, categories.length - 1),
    };
  }
  const maxIdx = categories.length - 1;
  const startIndex = Math.max(0, Math.min(maxIdx - 1, Math.floor(viewport.start * maxIdx)));
  const endIndex = Math.max(startIndex + 1, Math.min(maxIdx, Math.ceil(viewport.end * maxIdx)));
  return {
    categories: categories.slice(startIndex, endIndex + 1),
    startIndex,
    endIndex,
  };
}

export function computeFacetGridLayout(params: {
  panelCount: number;
  width: number;
  height: number;
  columns?: number;
  gap?: number;
  headerHeight?: number;
  leftAxisWidth: number;
  innerLeftPad?: number;
  rightMargin: number;
  bottomAxisHeight: number;
  innerBottomPad?: number;
  topPlotPad?: number;
  sharedY: boolean;
  sharedX: boolean;
  minPanelHeight?: number;
}): FacetGridLayout {
  const count = Math.max(1, params.panelCount);
  const gap = Math.max(4, params.gap ?? 14);
  const headerHeight = params.headerHeight ?? 24;
  const innerLeftPad = params.innerLeftPad ?? 12;
  const innerBottomPad = params.innerBottomPad ?? 12;
  const topPlotPad = params.topPlotPad ?? 12;
  const minPanelHeight = params.minPanelHeight ?? 148;

  let cols: number;
  if (
    typeof params.columns === 'number' &&
    Number.isFinite(params.columns) &&
    params.columns >= 1
  ) {
    cols = Math.max(1, Math.min(count, Math.floor(params.columns)));
  } else {
    const maxCols = Math.max(1, Math.min(4, Math.floor((params.width + gap) / (260 + gap))));
    cols = count === 4 && maxCols === 3 ? 2 : Math.min(count, maxCols);
  }

  const rows = Math.ceil(count / cols);

  const colMarginLeft: number[] = [];
  let totalHorizontalOverhead = gap * Math.max(0, cols - 1);
  for (let c = 0; c < cols; c++) {
    const ml = !params.sharedY || c === 0 ? params.leftAxisWidth : innerLeftPad;
    colMarginLeft.push(ml);
    totalHorizontalOverhead += ml + params.rightMargin;
  }

  const plotWidth = Math.max(48, Math.floor((params.width - totalHorizontalOverhead) / cols));
  const colOuterWidths = colMarginLeft.map((ml) => ml + plotWidth + params.rightMargin);
  const colXs: number[] = [];
  let curX = 0;
  for (let c = 0; c < cols; c++) {
    colXs.push(curX);
    curX += colOuterWidths[c]! + gap;
  }
  const totalWidth = Math.max(
    params.width,
    colOuterWidths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, cols - 1)
  );

  // Determine which panels show X axis ticks
  const panelShowX: boolean[] = [];
  const rowHasXAxis: boolean[] = new Array(rows).fill(false);
  for (let i = 0; i < count; i++) {
    const showX = !params.sharedX || i + cols >= count;
    panelShowX.push(showX);
    if (showX) {
      rowHasXAxis[Math.floor(i / cols)] = true;
    }
  }

  // Compute uniform plotHeight so totalHeight fits available height or grows cleanly for readability
  const rowVerticalOverhead = (r: number) =>
    headerHeight + topPlotPad + (rowHasXAxis[r] ? params.bottomAxisHeight : innerBottomPad);
  let sumRowOverhead = gap * Math.max(0, rows - 1);
  for (let r = 0; r < rows; r++) {
    sumRowOverhead += rowVerticalOverhead(r);
  }

  const minPlotHFromPanel = Math.max(
    72,
    minPanelHeight - headerHeight - topPlotPad - params.bottomAxisHeight
  );
  const availPlotH = Math.floor((params.height - sumRowOverhead) / Math.max(1, rows));
  const plotHeight = Math.max(minPlotHFromPanel, availPlotH);

  const rowOuterHeights: number[] = [];
  const rowYs: number[] = [];
  let curY = 0;
  for (let r = 0; r < rows; r++) {
    const oh = rowVerticalOverhead(r) + plotHeight;
    rowOuterHeights.push(oh);
    rowYs.push(curY);
    curY += oh + gap;
  }
  const totalHeight =
    rowOuterHeights.reduce((sum, h) => sum + h, 0) + gap * Math.max(0, rows - 1);

  const panels: FacetPanelPlacement[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const showYAxis = !params.sharedY || col === 0;
    const showXAxis = panelShowX[i]!;
    const marginLeft = colMarginLeft[col]!;
    const marginTop = headerHeight + topPlotPad;
    const marginBottom = showXAxis ? params.bottomAxisHeight : innerBottomPad;
    panels.push({
      index: i,
      col,
      row,
      x: colXs[col]!,
      y: rowYs[row]!,
      outerWidth: colOuterWidths[col]!,
      outerHeight: rowOuterHeights[row]!,
      marginLeft,
      marginRight: params.rightMargin,
      marginTop,
      marginBottom,
      plotWidth,
      plotHeight,
      headerHeight,
      showYAxis,
      showXAxis,
    });
  }

  return {
    cols,
    rows,
    totalWidth,
    totalHeight,
    gap,
    plotWidth,
    plotHeight,
    panels,
  };
}

export function computePanelYRange(
  rows: ChartDatum[],
  targetSeries: ChartSeries[],
  isStacked: boolean,
  isNormalized: boolean,
  referenceLine?: ReferenceLineSpec
): { min: number; max: number } {
  if (isNormalized) {
    let hasNeg = false;
    let hasPos = false;
    for (const row of rows) {
      for (const s of targetSeries) {
        const v = parseNumericOrNull(row[s.key]);
        if (v !== null && v < 0) hasNeg = true;
        if (v !== null && v > 0) hasPos = true;
      }
    }
    const min = hasNeg ? -1 : 0;
    const max = hasPos ? 1 : hasNeg ? 0 : 1;
    return { min, max };
  }

  let minVal = Infinity;
  let maxVal = -Infinity;
  if (isStacked) {
    minVal = 0;
    maxVal = 0;
    for (const row of rows) {
      let posSum = 0;
      let negSum = 0;
      for (const s of targetSeries) {
        const v = parseNumericOrNull(row[s.key]);
        if (v === null) continue;
        if (v >= 0) posSum += v;
        else negSum += v;
      }
      if (posSum > maxVal) maxVal = posSum;
      if (negSum < minVal) minVal = negSum;
    }
  } else {
    for (const row of rows) {
      for (const s of targetSeries) {
        const v = parseNumericOrNull(row[s.key]);
        if (v === null) continue;
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
    const expanded = expandRangeWithIntervals(rows, targetSeries, { min: minVal, max: maxVal });
    minVal = expanded.min;
    maxVal = expanded.max;
    if (!Number.isFinite(minVal)) minVal = 0;
    if (!Number.isFinite(maxVal)) maxVal = 10;
  }

  if (referenceLine && Number.isFinite(referenceLine.value)) {
    if (referenceLine.value > maxVal) maxVal = referenceLine.value;
    if (referenceLine.value < minVal) minVal = referenceLine.value;
  }

  return { min: minVal, max: maxVal };
}

export function computeFacetSharedDomains(
  panels: FacetPanelData[],
  options: ChartOptions,
  visibleSeries: ChartSeries[]
): FacetDomainSummary {
  const xField = options.xField ?? '';
  const xAxisType = options.xAxis?.type ?? (options.type === 'scatter' ? 'linear' : 'category');
  const isNormalized = options.type === 'normalizedStackedBar';
  const isStacked = options.type === 'stackedBar' || isNormalized;

  const nonEmptyRows = panels.flatMap((p) => p.rows);

  const sharedCategories: string[] = [];
  const seenCats = new Set<string>();
  if (xAxisType === 'category' && options.type !== 'scatter') {
    for (const row of nonEmptyRows) {
      const raw = xField ? row[xField] : undefined;
      if (raw === undefined || raw === null) continue;
      const key = String(raw);
      if (!seenCats.has(key)) {
        seenCats.add(key);
        sharedCategories.push(key);
      }
    }
  }

  let sharedXNumericRange: { min: number; max: number } | null = null;
  if (xAxisType === 'time' || xAxisType === 'linear' || options.type === 'scatter') {
    let xMin = Infinity;
    let xMax = -Infinity;
    for (const row of nonEmptyRows) {
      const raw = xField ? row[xField] : null;
      const val = xAxisType === 'time' ? parseTimestampOrNull(raw) : parseNumericOrNull(raw);
      if (val === null) continue;
      if (val < xMin) xMin = val;
      if (val > xMax) xMax = val;
    }
    if (Number.isFinite(xMin) && Number.isFinite(xMax)) {
      sharedXNumericRange = { min: xMin, max: xMax };
    }
  }

  const leftSeries = visibleSeries.filter((s) => (s.yAxis ?? 'left') === 'left');
  const rightSeries = visibleSeries.filter((s) => s.yAxis === 'right');
  const primaryLeft = leftSeries.length > 0 ? leftSeries : visibleSeries;

  const sharedYRange = computePanelYRange(
    nonEmptyRows,
    primaryLeft,
    isStacked,
    isNormalized,
    options.referenceLine
  );

  const sharedY2Range =
    rightSeries.length > 0
      ? computePanelYRange(nonEmptyRows, rightSeries, false, false)
      : null;

  return {
    sharedCategories,
    sharedXNumericRange,
    sharedYRange,
    sharedY2Range,
  };
}

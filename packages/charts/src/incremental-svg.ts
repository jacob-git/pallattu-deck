import {
  buildCurveAreaPath,
  buildCurveLinePath,
  type CurvePoint,
} from './curves.js';
import { sliceDataByViewport } from './exploration.js';
import {
  computeLinearScale,
  computeLogScale,
  computeTimeScale,
  formatTimeTick,
  parseNumericOrNull,
  parseTimestampOrNull,
  type LinearScale,
} from './scales.js';
import { resizeMarkerSvgElement } from './series-style.js';
import { appendXAxisLabel } from './svg-helpers.js';
import type {
  AxisConfig,
  AxisScaleType,
  ChartDatum,
  ChartSeries,
  ChartViewport,
  ReferenceLineSpec,
  SeriesCurveType,
  SeriesMarkerShape,
} from './types.js';

export interface IncrementalSeriesNode {
  series: ChartSeries;
  isArea: boolean;
  curve: SeriesCurveType;
  axisSide: 'left' | 'right';
  axisScale: LinearScale;
  axisZeroY: number;
  polyline: SVGPolylineElement | null;
  linePath: SVGPathElement | null;
  areaPath: SVGPathElement | null;
  lastMarkerEl: SVGElement | null;
  lastMarkerShape: SeriesMarkerShape;
  lastMarkerSize: number;
  lastMarkerHitOnly: boolean;
  formatter: (value: number) => string;
}

export interface CartesianLiveState {
  data: ChartDatum[];
  xScale: LinearScale | null;
  xRangeStart: number;
  xRangeEnd: number;
}

export interface CartesianIncrementalParams {
  svg: SVGSVGElement;
  xTicksGroup: SVGGElement;
  xField: string;
  xAxisType: AxisScaleType;
  xAxisConfig?: AxisConfig;
  yAxisConfig?: AxisConfig;
  y2AxisConfig?: AxisConfig;
  referenceLine?: ReferenceLineSpec;
  leftScale: LinearScale;
  rightScale: LinearScale | null;
  plotW: number;
  plotH: number;
  chartTitle: string;
  formatLeft: (value: number) => string;
  hasInteractiveMarks: boolean;
  seriesNodes: IncrementalSeriesNode[];
  liveState: CartesianLiveState;
}

export interface CartesianIncrementalHandle {
  tryUpdate: (
    nextFullData: readonly ChartDatum[],
    viewport: ChartViewport,
    isLatestOnly: boolean
  ) => boolean;
}

function buildAxisScale(minVal: number, maxVal: number, axis?: AxisConfig): LinearScale {
  const bounds = { min: axis?.min, max: axis?.max };
  if (axis?.type === 'log') {
    return computeLogScale(minVal, maxVal, bounds);
  }
  return computeLinearScale(minVal, maxVal, axis?.ticks ?? 4, bounds);
}

export function createCartesianIncrementalHandle(
  params: CartesianIncrementalParams
): CartesianIncrementalHandle {
  const {
    svg,
    xTicksGroup,
    xField,
    xAxisType,
    xAxisConfig,
    yAxisConfig,
    y2AxisConfig,
    referenceLine,
    leftScale,
    rightScale,
    plotW,
    plotH,
    chartTitle,
    formatLeft,
    hasInteractiveMarks,
    seriesNodes,
    liveState,
  } = params;

  const leftNodes = seriesNodes.filter((n) => n.axisSide === 'left');
  const rightNodes = seriesNodes.filter((n) => n.axisSide === 'right');

  const checkAxisDomainStable = (
    visible: readonly ChartDatum[],
    nodes: readonly IncrementalSeriesNode[],
    currentScale: LinearScale,
    axisConfig: AxisConfig | undefined,
    includeRefLine: boolean
  ): { ok: boolean; min: number; max: number } => {
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (let i = 0; i < visible.length; i++) {
      const row = visible[i]!;
      for (let j = 0; j < nodes.length; j++) {
        const v = parseNumericOrNull(row[nodes[j]!.series.key]);
        if (v === null) {
          return { ok: false, min: 0, max: 0 };
        }
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
    if (includeRefLine && referenceLine && Number.isFinite(referenceLine.value)) {
      if (referenceLine.value > maxVal) maxVal = referenceLine.value;
      if (referenceLine.value < minVal) minVal = referenceLine.value;
    }
    if (!Number.isFinite(minVal)) minVal = 0;
    if (!Number.isFinite(maxVal)) maxVal = 10;
    const recomputed = buildAxisScale(minVal, maxVal, axisConfig);
    const sameDomain =
      Math.abs(recomputed.domain[0] - currentScale.domain[0]) < 1e-9 &&
      Math.abs(recomputed.domain[1] - currentScale.domain[1]) < 1e-9;
    return { ok: sameDomain, min: minVal, max: maxVal };
  };

  return {
    tryUpdate(nextFullData, viewport, isLatestOnly): boolean {
      if (seriesNodes.length === 0) return false;

      const sliced = sliceDataByViewport(nextFullData as ChartDatum[], viewport);
      const nextVisible = sliced.data;
      if (nextVisible.length < 2) return false;

      if (hasInteractiveMarks && !isLatestOnly) {
        return false;
      }
      if (hasInteractiveMarks && isLatestOnly && nextVisible.length !== liveState.data.length) {
        return false;
      }

      const leftTargets = leftNodes.length > 0 ? leftNodes : seriesNodes;
      const leftCheck = checkAxisDomainStable(nextVisible, leftTargets, leftScale, yAxisConfig, true);
      if (!leftCheck.ok) return false;

      if (rightScale && rightNodes.length > 0) {
        const rightCheck = checkAxisDomainStable(
          nextVisible,
          rightNodes,
          rightScale,
          y2AxisConfig,
          false
        );
        if (!rightCheck.ok) return false;
      }

      let nextXScale: LinearScale | null = null;
      if (xAxisType === 'time') {
        const timestamps: number[] = [];
        for (let i = 0; i < nextVisible.length; i++) {
          const t = parseTimestampOrNull(xField ? nextVisible[i]![xField] : null);
          if (t !== null) timestamps.push(t);
        }
        nextXScale = computeTimeScale(timestamps, xAxisConfig?.ticks ?? 5, {
          min: xAxisConfig?.min,
          max: xAxisConfig?.max,
        });
      } else if (xAxisType === 'linear') {
        let xMin = Infinity;
        let xMax = -Infinity;
        for (let i = 0; i < nextVisible.length; i++) {
          const n = parseNumericOrNull(xField ? nextVisible[i]![xField] : null);
          if (n !== null) {
            if (n < xMin) xMin = n;
            if (n > xMax) xMax = n;
          }
        }
        if (!Number.isFinite(xMin)) xMin = 0;
        if (!Number.isFinite(xMax)) xMax = 1;
        nextXScale = computeLinearScale(xMin, xMax, xAxisConfig?.ticks ?? 5, {
          min: xAxisConfig?.min ?? xMin,
          max: xAxisConfig?.max ?? xMax,
        });
      }

      const xDomainChanged =
        (liveState.xScale === null) !== (nextXScale === null) ||
        (liveState.xScale !== null &&
          nextXScale !== null &&
          (liveState.xScale.domain[0] !== nextXScale.domain[0] ||
            liveState.xScale.domain[1] !== nextXScale.domain[1]));

      const prevCount = liveState.data.length;
      liveState.data = nextVisible;
      liveState.xScale = nextXScale;

      const xRangeStart = liveState.xRangeStart;
      const xRangeEnd = liveState.xRangeEnd;
      const xs: number[] = new Array(nextVisible.length);
      for (let i = 0; i < nextVisible.length; i++) {
        if (nextXScale) {
          const raw = xField ? nextVisible[i]![xField] : i;
          const numeric =
            xAxisType === 'time' ? parseTimestampOrNull(raw) : parseNumericOrNull(raw);
          if (numeric !== null) {
            xs[i] =
              nextXScale.domain[0] === nextXScale.domain[1]
                ? (xRangeStart + xRangeEnd) / 2
                : nextXScale.map(numeric, xRangeStart, xRangeEnd);
            continue;
          }
        }
        xs[i] = nextVisible.length > 1 ? (i * plotW) / (nextVisible.length - 1) : plotW / 2;
      }

      for (let sIdx = 0; sIdx < seriesNodes.length; sIdx++) {
        const node = seriesNodes[sIdx]!;
        const pts: string[] = new Array(nextVisible.length);
        const curvePts: CurvePoint[] =
          node.isArea || node.linePath !== null ? new Array(nextVisible.length) : [];
        let lastX = 0;
        let lastY = 0;
        let lastVal = 0;

        for (let i = 0; i < nextVisible.length; i++) {
          const val = parseNumericOrNull(nextVisible[i]![node.series.key])!;
          const x = xs[i]!;
          const y = node.axisScale.map(val, plotH, 0);
          pts[i] = `${x},${y}`;
          if (curvePts.length > 0) {
            curvePts[i] = { x, y };
          }
          if (i === nextVisible.length - 1) {
            lastX = x;
            lastY = y;
            lastVal = val;
          }
        }

        if (node.polyline) {
          node.polyline.setAttribute('points', pts.join(' '));
        }
        if (node.linePath) {
          node.linePath.setAttribute('d', buildCurveLinePath(curvePts, node.curve));
        }
        if (node.areaPath && node.isArea && nextVisible.length > 1) {
          node.areaPath.setAttribute('d', buildCurveAreaPath(curvePts, node.axisZeroY, node.curve));
        }
        if (node.lastMarkerEl && isLatestOnly) {
          if (node.lastMarkerHitOnly || node.lastMarkerShape === 'circle' || node.lastMarkerShape === 'none') {
            node.lastMarkerEl.setAttribute('cx', String(lastX));
            node.lastMarkerEl.setAttribute('cy', String(lastY));
          } else {
            resizeMarkerSvgElement(
              node.lastMarkerEl,
              node.lastMarkerShape,
              lastX,
              lastY,
              node.lastMarkerSize
            );
          }
          if (node.lastMarkerEl.hasAttribute('aria-label')) {
            const latestRow = nextVisible[nextVisible.length - 1]!;
            const category = xField ? latestRow[xField] : nextVisible.length - 1;
            node.lastMarkerEl.setAttribute(
              'aria-label',
              `${String(category)}, ${node.series.label ?? node.series.key}: ${node.formatter(lastVal)}`
            );
          }
        }
      }

      if (!isLatestOnly || xDomainChanged || prevCount !== nextVisible.length) {
        xTicksGroup.innerHTML = '';
        if (nextXScale) {
          const tz = xAxisConfig?.timeZone ?? 'UTC';
          const labelStep = Math.max(1, Math.ceil((nextXScale.ticks.length * 64) / plotW));
          nextXScale.ticks.forEach((tick, idx) => {
            if (idx % labelStep !== 0 && idx !== nextXScale!.ticks.length - 1) return;
            const x =
              nextXScale!.domain[0] === nextXScale!.domain[1]
                ? (xRangeStart + xRangeEnd) / 2
                : nextXScale!.map(tick, xRangeStart, xRangeEnd);
            const text = xAxisConfig?.format
              ? xAxisConfig.format(tick)
              : xAxisType === 'time'
                ? formatTimeTick(tick, tz)
                : String(tick);
            appendXAxisLabel(
              xTicksGroup,
              text,
              x,
              plotH + 18,
              Math.max(54, plotW / nextXScale!.ticks.length)
            );
          });
        } else {
          const slotW = plotW / Math.max(1, nextVisible.length);
          const step = Math.max(1, Math.ceil(48 / Math.max(1, slotW)));
          nextVisible.forEach((row, i) => {
            if (i % step !== 0) return;
            const category = xField ? row[xField] : i;
            const text = xAxisConfig?.format
              ? xAxisConfig.format(String(category ?? ''))
              : String(category ?? '');
            appendXAxisLabel(xTicksGroup, text, xs[i]!, plotH + 18, Math.max(44, slotW * step));
          });
        }
      }

      const descText = `${nextVisible.length} categories across ${seriesNodes.length} visible series (${seriesNodes.map((n) => n.series.label ?? n.series.key).join(', ')}). Range ${formatLeft(leftCheck.min)} to ${formatLeft(leftCheck.max)}.`;
      svg.setAttribute('aria-label', `${chartTitle}. ${descText}`);
      const descEl = svg.querySelector('desc');
      if (descEl) {
        descEl.textContent = descText;
      }

      return true;
    },
  };
}

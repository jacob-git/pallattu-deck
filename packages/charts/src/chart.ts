import { formatChartValue } from './format.js';
import { computeLinearRegression, computeLinearScale } from './scales.js';
import {
  buildSeriesColorMap,
  getVisibleSeries,
  reconcileHiddenSeries,
  toggleHiddenSeries,
} from './series-state.js';
import type { ChartDatum, ChartOptions, ChartSeries, ReferenceLineSpec } from './types.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const DEFAULT_CHART_PALETTE = [
  '#2563eb',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f97316',
];

export const CHART_PALETTES: Record<string, string[]> = {
  ocean: ['#2563eb', '#0ea5e9', '#06b6d4', '#14b8a6', '#3b82f6', '#6366f1'],
  emerald: ['#059669', '#10b981', '#34d399', '#0d9488', '#84cc16', '#16a34a'],
  sunset: ['#ea580c', '#f59e0b', '#ef4444', '#ec4899', '#d97706', '#f43f5e'],
  violet: ['#7c3aed', '#8b5cf6', '#a855f7', '#6366f1', '#ec4899', '#c084fc'],
  slate: ['#334155', '#475569', '#64748b', '#94a3b8', '#1e293b', '#0f172a'],
};

function createSvgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {}
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, String(val));
  }
  return el;
}

function toNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)];
}

function describeArcSlice(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = Math.min(359.99, endAngle - startAngle);
  const end = startAngle + sweep;
  const largeArc = sweep > 180 ? 1 : 0;

  const [ox1, oy1] = polarToCartesian(cx, cy, outerR, startAngle);
  const [ox2, oy2] = polarToCartesian(cx, cy, outerR, end);

  if (innerR <= 0) {
    return [
      `M ${cx} ${cy}`,
      `L ${ox1} ${oy1}`,
      `A ${outerR} ${outerR} 0 ${largeArc} 1 ${ox2} ${oy2}`,
      'Z',
    ].join(' ');
  }

  const [ix1, iy1] = polarToCartesian(cx, cy, innerR, end);
  const [ix2, iy2] = polarToCartesian(cx, cy, innerR, startAngle);

  return [
    `M ${ox1} ${oy1}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${ox2} ${oy2}`,
    `L ${ix1} ${iy1}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${ix2} ${iy2}`,
    'Z',
  ].join(' ');
}

export class PallattuChart {
  private container: HTMLElement;
  private options: ChartOptions;
  private rootEl: HTMLElement;
  private canvasEl: HTMLElement;
  private legendEl: HTMLElement;
  private tooltipEl: HTMLElement;
  private resizeObserver: ResizeObserver | null = null;
  private hiddenSeries = new Set<string>();

  constructor(container: HTMLElement, options: ChartOptions) {
    this.container = container;
    this.options = options;

    this.rootEl = document.createElement('div');
    this.rootEl.className = 'pc-chart-root';
    this.rootEl.style.position = 'relative';
    this.rootEl.style.width = '100%';
    this.rootEl.style.height = '100%';
    this.rootEl.style.display = 'flex';
    this.rootEl.style.flexDirection = 'column';
    this.rootEl.style.minHeight = '0';

    this.canvasEl = document.createElement('div');
    this.canvasEl.className = 'pc-chart-canvas';
    this.canvasEl.style.flex = '1';
    this.canvasEl.style.minHeight = '0';
    this.canvasEl.style.position = 'relative';

    this.legendEl = document.createElement('div');
    this.legendEl.className = 'pc-chart-legend';
    this.legendEl.style.display = 'flex';
    this.legendEl.style.flexWrap = 'wrap';
    this.legendEl.style.justifyContent = 'center';
    this.legendEl.style.gap = '12px';
    this.legendEl.style.paddingTop = '6px';
    this.legendEl.style.fontSize = '12px';

    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'pc-chart-tooltip';
    this.tooltipEl.style.position = 'absolute';
    this.tooltipEl.style.pointerEvents = 'none';
    this.tooltipEl.style.display = 'none';
    this.tooltipEl.style.zIndex = '30';
    this.tooltipEl.style.padding = '6px 10px';
    this.tooltipEl.style.borderRadius = '6px';
    this.tooltipEl.style.background = 'rgba(15, 23, 42, 0.92)';
    this.tooltipEl.style.color = '#f8fafc';
    this.tooltipEl.style.fontSize = '12px';
    this.tooltipEl.style.lineHeight = '1.4';
    this.tooltipEl.style.whiteSpace = 'nowrap';
    this.tooltipEl.style.boxShadow = '0 4px 12px rgba(0,0,0,0.2)';

    this.rootEl.append(this.canvasEl, this.legendEl, this.tooltipEl);
    this.container.appendChild(this.rootEl);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.render();
      });
      this.resizeObserver.observe(this.canvasEl);
    }

    this.render();
  }

  update(nextOptions: ChartOptions): void {
    this.options = nextOptions;
    this.hiddenSeries = reconcileHiddenSeries(this.resolveSeries(), this.hiddenSeries);
    this.render();
  }

  resize(): void {
    this.render();
  }

  exportSvg(): string | null {
    const svg = this.canvasEl.querySelector('svg');
    if (!svg) return null;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', SVG_NS);
    return new XMLSerializer().serializeToString(clone);
  }

  downloadSvg(filename = 'pallattu-chart.svg'): boolean {
    const markup = this.exportSvg();
    if (!markup) return false;
    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    return true;
  }

  async downloadPng(filename = 'pallattu-chart.png', scale = 2): Promise<boolean> {
    const markup = this.exportSvg();
    if (!markup) return false;
    const svg = this.canvasEl.querySelector('svg');
    const width = Number(svg?.getAttribute('width')) || 600;
    const height = Number(svg?.getAttribute('height')) || 360;

    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      ctx.fillStyle = getComputedStyle(this.rootEl).backgroundColor || '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, width, height);

      const pngUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = filename;
      link.click();
      return true;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  destroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.rootEl.remove();
  }

  private getPalette(): string[] {
    return this.options.colors && this.options.colors.length > 0
      ? this.options.colors
      : DEFAULT_CHART_PALETTE;
  }

  private resolveSeries(): ChartSeries[] {
    if (this.options.series && this.options.series.length > 0) {
      return this.options.series;
    }
    if (this.options.yField) {
      return [{ key: this.options.yField, label: this.options.yField }];
    }
    return [];
  }

  private formatVal(value: number): string {
    if (this.options.formatValue) {
      return this.options.formatValue(value);
    }
    return formatChartValue(value, this.options.valueFormat);
  }

  private showTooltip(event: MouseEvent, text: string): void {
    const rect = this.rootEl.getBoundingClientRect();
    this.tooltipEl.textContent = text;
    this.tooltipEl.style.display = 'block';
    const x = Math.min(rect.width - 140, Math.max(8, event.clientX - rect.left + 10));
    const y = Math.max(8, event.clientY - rect.top - 32);
    this.tooltipEl.style.left = `${x}px`;
    this.tooltipEl.style.top = `${y}px`;
  }

  private hideTooltip(): void {
    this.tooltipEl.style.display = 'none';
  }

  private render(): void {
    this.canvasEl.innerHTML = '';
    this.legendEl.innerHTML = '';
    this.hideTooltip();

    if (this.options.type === 'kpi') {
      this.renderKpi();
      return;
    }

    const data = this.options.data ?? [];
    if (data.length === 0) {
      const empty = document.createElement('div');
      empty.style.display = 'flex';
      empty.style.alignItems = 'center';
      empty.style.justifyContent = 'center';
      empty.style.height = '100%';
      empty.style.fontSize = '13px';
      empty.style.color = 'var(--pd-text-muted, #64748b)';
      empty.textContent = 'No data available';
      this.canvasEl.appendChild(empty);
      return;
    }

    const width = Math.max(180, this.canvasEl.clientWidth || 360);
    const height = Math.max(120, this.canvasEl.clientHeight || 200);

    if (this.options.type === 'pie' || this.options.type === 'donut') {
      this.renderPieOrDonut(data, width, height, this.options.type === 'donut');
      return;
    }

    if (this.options.type === 'horizontalBar') {
      this.renderHorizontalBar(data, width, height);
      return;
    }

    if (this.options.type === 'scatter') {
      this.renderScatter(data, width, height);
      return;
    }

    this.renderCartesian(data, width, height);
  }

  private renderKpi(): void {
    this.legendEl.style.display = 'none';
    const firstRow = this.options.data[0];
    const yField = this.options.yField ?? this.options.series?.[0]?.key;
    const rawValue = firstRow && yField ? toNumber(firstRow[yField]) : 0;

    const wrap = document.createElement('div');
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.justifyContent = 'center';
    wrap.style.height = '100%';
    wrap.style.gap = '4px';

    const valueEl = document.createElement('div');
    valueEl.style.fontSize = '30px';
    valueEl.style.fontWeight = '700';
    valueEl.style.letterSpacing = '-0.02em';
    valueEl.style.lineHeight = '1.1';
    valueEl.textContent = this.formatVal(rawValue);
    wrap.appendChild(valueEl);

    if (this.options.kpiLabel) {
      const labelEl = document.createElement('div');
      labelEl.style.fontSize = '13px';
      labelEl.style.color = 'var(--pd-text-muted, #64748b)';
      labelEl.textContent = this.options.kpiLabel;
      wrap.appendChild(labelEl);
    }

    if (this.options.kpiSubtext) {
      const subEl = document.createElement('div');
      subEl.style.fontSize = '12px';
      subEl.style.color = '#10b981';
      subEl.style.fontWeight = '500';
      subEl.textContent = this.options.kpiSubtext;
      wrap.appendChild(subEl);
    }

    this.canvasEl.appendChild(wrap);
  }

  private renderCartesian(data: ChartDatum[], width: number, height: number): void {
    const xField = this.options.xField ?? '';
    const allSeries = this.resolveSeries();
    if (allSeries.length === 0) return;
    this.hiddenSeries = reconcileHiddenSeries(allSeries, this.hiddenSeries);
    const seriesList = getVisibleSeries(allSeries, this.hiddenSeries);
    const palette = this.getPalette();
    const seriesColorMap = buildSeriesColorMap(allSeries, palette);

    const showGrid = this.options.showGrid ?? true;
    const showLegend = this.options.showLegend ?? allSeries.length > 1;
    this.legendEl.style.display = showLegend ? 'flex' : 'none';

    let minVal = 0;
    let maxVal = 0;
    if (this.options.type === 'stackedBar') {
      for (const row of data) {
        let posSum = 0;
        let negSum = 0;
        for (const s of seriesList) {
          const v = toNumber(row[s.key]);
          if (v >= 0) posSum += v;
          else negSum += v;
        }
        if (posSum > maxVal) maxVal = posSum;
        if (negSum < minVal) minVal = negSum;
      }
    } else {
      for (const row of data) {
        for (const s of seriesList) {
          const v = toNumber(row[s.key]);
          if (v < minVal) minVal = v;
          if (v > maxVal) maxVal = v;
        }
      }
    }

    if (this.options.referenceLine && Number.isFinite(this.options.referenceLine.value)) {
      const refVal = this.options.referenceLine.value;
      if (refVal > maxVal) maxVal = refVal;
      if (refVal < minVal) minVal = refVal;
    }

    const yScale = computeLinearScale(minVal, maxVal, 4);
    const maxTickLen = yScale.ticks.reduce(
      (max, tick) => Math.max(max, this.formatVal(tick).length),
      3
    );
    const margin = {
      top: 12,
      right: 16,
      bottom: 28,
      left: Math.max(48, Math.ceil(maxTickLen * 7.2) + 16),
    };
    const plotW = Math.max(40, width - margin.left - margin.right);
    const plotH = Math.max(40, height - margin.top - margin.bottom);
    const svg = createSvgEl('svg', {
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      style: 'display:block;width:100%;height:100%;',
    });

    const g = createSvgEl('g', {
      transform: `translate(${margin.left}, ${margin.top})`,
    });
    svg.appendChild(g);

    // Y-axis ticks & gridlines
    for (const tick of yScale.ticks) {
      const y = yScale.map(tick, plotH, 0);
      if (showGrid) {
        g.appendChild(
          createSvgEl('line', {
            x1: 0,
            x2: plotW,
            y1: y,
            y2: y,
            stroke: 'var(--pd-border, #e2e8f0)',
            'stroke-width': 1,
          })
        );
      }
      const label = createSvgEl('text', {
        x: -8,
        y: y + 4,
        'text-anchor': 'end',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 11,
      });
      label.textContent = this.formatVal(tick);
      g.appendChild(label);
    }

    // X-axis baseline
    const zeroY = yScale.map(0, plotH, 0);
    g.appendChild(
      createSvgEl('line', {
        x1: 0,
        x2: plotW,
        y1: zeroY,
        y2: zeroY,
        stroke: 'var(--pd-border, #cbd5e1)',
        'stroke-width': 1,
      })
    );

    const slotW = plotW / data.length;

    if (this.options.type === 'stackedBar') {
      const groupPad = Math.min(20, slotW * 0.28);
      const barW = Math.max(6, slotW - groupPad);

      data.forEach((row, i) => {
        const category = xField ? row[xField] : i;
        const isSelected =
          this.options.selectedCategory !== undefined &&
          this.options.selectedCategory !== null &&
          this.options.selectedCategory === category;
        const isDimmed =
          this.options.selectedCategory !== undefined &&
          this.options.selectedCategory !== null &&
          !isSelected;

        let posAccum = 0;
        let negAccum = 0;
        const rectX = i * slotW + groupPad / 2;

        seriesList.forEach((series, sIdx) => {
          const val = toNumber(row[series.key]);
          const base = val >= 0 ? posAccum : negAccum;
          const top = base + val;
          if (val >= 0) posAccum = top;
          else negAccum = top;

          const yBase = yScale.map(base, plotH, 0);
          const yTop = yScale.map(top, plotH, 0);
          const rectY = Math.min(yBase, yTop);
          const rectH = Math.max(1, Math.abs(yBase - yTop));
          const color = seriesColorMap.get(series.key) ?? palette[sIdx % palette.length]!;

          const bar = createSvgEl('rect', {
            x: rectX,
            y: rectY,
            width: barW,
            height: rectH,
            rx: 2,
            fill: color,
            opacity: isDimmed ? 0.35 : 0.92,
            style: this.options.onSelect ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
          });

          bar.addEventListener('mousemove', (ev) => {
            bar.setAttribute('opacity', '1');
            this.showTooltip(
              ev,
              `${String(category)} (${series.label ?? series.key}): ${this.formatVal(val)}`
            );
          });
          bar.addEventListener('mouseleave', () => {
            bar.setAttribute('opacity', isDimmed ? '0.35' : '0.92');
            this.hideTooltip();
          });
          if (this.options.onSelect) {
            this.bindSelectableSvg(
              bar,
              `${String(category)}, ${series.label ?? series.key}: ${this.formatVal(val)}`,
              () => {
                this.options.onSelect?.({
                  field: xField,
                  value: category,
                  seriesKey: series.key,
                  datum: row,
                });
              }
            );
          }

          g.appendChild(bar);
        });

        this.appendXAxisLabel(g, String(category), i * slotW + slotW / 2, plotH + 18, slotW);
      });
    } else if (this.options.type === 'bar') {
      const groupPad = Math.min(16, slotW * 0.22);
      const barGap = seriesList.length > 1 ? 3 : 0;
      const barW = Math.max(
        4,
        (slotW - groupPad - barGap * (seriesList.length - 1)) / seriesList.length
      );

      data.forEach((row, i) => {
        const category = xField ? row[xField] : i;
        const isSelected =
          this.options.selectedCategory !== undefined &&
          this.options.selectedCategory !== null &&
          this.options.selectedCategory === category;
        const isDimmed =
          this.options.selectedCategory !== undefined &&
          this.options.selectedCategory !== null &&
          !isSelected;

        seriesList.forEach((series, sIdx) => {
          const val = toNumber(row[series.key]);
          const yVal = yScale.map(val, plotH, 0);
          const rectY = Math.min(yVal, zeroY);
          const rectH = Math.max(1, Math.abs(zeroY - yVal));
          const rectX = i * slotW + groupPad / 2 + sIdx * (barW + barGap);
          const color = seriesColorMap.get(series.key) ?? palette[sIdx % palette.length]!;

          const bar = createSvgEl('rect', {
            x: rectX,
            y: rectY,
            width: barW,
            height: rectH,
            rx: 3,
            fill: color,
            opacity: isDimmed ? 0.35 : 0.92,
            style: this.options.onSelect ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
          });

          bar.addEventListener('mousemove', (ev) => {
            bar.setAttribute('opacity', '1');
            const label =
              seriesList.length > 1
                ? `${String(category)} (${series.label ?? series.key}): ${this.formatVal(val)}`
                : `${String(category)}: ${this.formatVal(val)}`;
            this.showTooltip(ev, label);
          });
          bar.addEventListener('mouseleave', () => {
            bar.setAttribute('opacity', isDimmed ? '0.35' : '0.92');
            this.hideTooltip();
          });
          if (this.options.onSelect) {
            this.bindSelectableSvg(
              bar,
              `${String(category)}, ${series.label ?? series.key}: ${this.formatVal(val)}`,
              () => {
                this.options.onSelect?.({
                  field: xField,
                  value: category,
                  seriesKey: series.key,
                  datum: row,
                });
              }
            );
          }

          g.appendChild(bar);
        });

        this.appendXAxisLabel(g, String(category), i * slotW + slotW / 2, plotH + 18, slotW);
      });
    } else {
      // Line or Area chart
      const stepX = data.length > 1 ? plotW / (data.length - 1) : 0;

      seriesList.forEach((series, sIdx) => {
        const color = seriesColorMap.get(series.key) ?? palette[sIdx % palette.length]!;
        const points: Array<[number, number, ChartDatum, unknown, number]> = data.map((row, i) => {
          const x = data.length > 1 ? i * stepX : plotW / 2;
          const val = toNumber(row[series.key]);
          const y = yScale.map(val, plotH, 0);
          const category = xField ? row[xField] : i;
          return [x, y, row, category, val];
        });

        const pathPoints = points.map(([x, y]) => `${x},${y}`).join(' ');

        if (this.options.type === 'area' && points.length > 1) {
          const firstX = points[0]![0];
          const lastX = points[points.length - 1]![0];
          const areaPath = `M ${firstX} ${zeroY} L ${points.map(([x, y]) => `${x} ${y}`).join(' L ')} L ${lastX} ${zeroY} Z`;
          g.appendChild(
            createSvgEl('path', {
              d: areaPath,
              fill: color,
              opacity: 0.16,
            })
          );
        }

        g.appendChild(
          createSvgEl('polyline', {
            points: pathPoints,
            fill: 'none',
            stroke: color,
            'stroke-width': 2.25,
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
          })
        );

        for (const [x, y, row, category, val] of points) {
          const dot = createSvgEl('circle', {
            cx: x,
            cy: y,
            r: 4,
            fill: color,
            stroke: 'var(--pd-surface, #ffffff)',
            'stroke-width': 1.5,
            style: this.options.onSelect ? 'cursor:pointer;' : '',
          });
          dot.addEventListener('mousemove', (ev) => {
            dot.setAttribute('r', '5.5');
            const label =
              seriesList.length > 1
                ? `${String(category)} (${series.label ?? series.key}): ${this.formatVal(val)}`
                : `${String(category)}: ${this.formatVal(val)}`;
            this.showTooltip(ev, label);
          });
          dot.addEventListener('mouseleave', () => {
            dot.setAttribute('r', '4');
            this.hideTooltip();
          });
          if (this.options.onSelect) {
            this.bindSelectableSvg(
              dot,
              `${String(category)}, ${series.label ?? series.key}: ${this.formatVal(val)}`,
              () => {
                this.options.onSelect?.({
                  field: xField,
                  value: category,
                  seriesKey: series.key,
                  datum: row,
                });
              }
            );
          }
          g.appendChild(dot);
        }
      });

      data.forEach((row, i) => {
        const x = data.length > 1 ? i * stepX : plotW / 2;
        const category = xField ? row[xField] : i;
        this.appendXAxisLabel(g, String(category), x, plotH + 18, Math.max(40, slotW));
      });

      if (this.options.showTrendline && data.length >= 2 && seriesList[0]) {
        const firstSeries = seriesList[0];
        const reg = computeLinearRegression(
          data.map((row, idx) => [idx, toNumber(row[firstSeries.key])])
        );
        if (reg) {
          const y1 = yScale.map(reg.predict(0), plotH, 0);
          const y2 = yScale.map(reg.predict(data.length - 1), plotH, 0);
          g.appendChild(
            createSvgEl('line', {
              x1: 0,
              x2: plotW,
              y1,
              y2,
              stroke: '#f59e0b',
              'stroke-width': 1.75,
              'stroke-dasharray': '6 4',
            })
          );
        }
      }
    }

    if (this.options.referenceLine && Number.isFinite(this.options.referenceLine.value)) {
      this.appendReferenceLine(
        g,
        this.options.referenceLine,
        yScale.map(this.options.referenceLine.value, plotH, 0),
        plotW
      );
    }

    if (showLegend) {
      allSeries.forEach((series, idx) => {
        const isHidden = this.hiddenSeries.has(series.key);
        const color = seriesColorMap.get(series.key) ?? palette[idx % palette.length]!;
        this.appendLegendItem(
          series.label ?? series.key,
          color,
          allSeries.length > 1
            ? {
                hidden: isHidden,
                onToggle: () => {
                  this.hiddenSeries = toggleHiddenSeries(allSeries, this.hiddenSeries, series.key);
                  this.render();
                },
              }
            : undefined
        );
      });
    }

    this.canvasEl.appendChild(svg);
  }

  private renderHorizontalBar(data: ChartDatum[], width: number, height: number): void {
    const xField = this.options.xField ?? '';
    const allSeries = this.resolveSeries();
    if (allSeries.length === 0) return;
    this.hiddenSeries = reconcileHiddenSeries(allSeries, this.hiddenSeries);
    const seriesList = getVisibleSeries(allSeries, this.hiddenSeries);
    const palette = this.getPalette();
    const seriesColorMap = buildSeriesColorMap(allSeries, palette);
    const showGrid = this.options.showGrid ?? true;
    const showLegend = this.options.showLegend ?? allSeries.length > 1;
    this.legendEl.style.display = showLegend ? 'flex' : 'none';

    let minVal = 0;
    let maxVal = 0;
    let maxCatLen = 3;
    for (const row of data) {
      const cat = String(xField ? row[xField] ?? '' : '');
      if (cat.length > maxCatLen) maxCatLen = cat.length;
      for (const s of seriesList) {
        const v = toNumber(row[s.key]);
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }

    const xScale = computeLinearScale(minVal, maxVal, 4);
    const maxTickLen = xScale.ticks.reduce(
      (max, tick) => Math.max(max, this.formatVal(tick).length),
      3
    );
    const margin = {
      top: 10,
      right: Math.max(28, Math.ceil(maxTickLen * 4) + 10),
      bottom: 26,
      left: Math.min(120, Math.max(52, Math.ceil(maxCatLen * 7) + 14)),
    };
    const plotW = Math.max(40, width - margin.left - margin.right);
    const plotH = Math.max(40, height - margin.top - margin.bottom);

    const svg = createSvgEl('svg', {
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      style: 'display:block;width:100%;height:100%;',
    });

    const g = createSvgEl('g', {
      transform: `translate(${margin.left}, ${margin.top})`,
    });
    svg.appendChild(g);

    for (const tick of xScale.ticks) {
      const x = xScale.map(tick, 0, plotW);
      if (showGrid) {
        g.appendChild(
          createSvgEl('line', {
            x1: x,
            x2: x,
            y1: 0,
            y2: plotH,
            stroke: 'var(--pd-border, #e2e8f0)',
            'stroke-width': 1,
          })
        );
      }
      const label = createSvgEl('text', {
        x,
        y: plotH + 16,
        'text-anchor': 'middle',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 11,
      });
      label.textContent = this.formatVal(tick);
      g.appendChild(label);
    }

    const zeroX = xScale.map(0, 0, plotW);
    const slotH = plotH / data.length;
    const groupPad = Math.min(12, slotH * 0.24);
    const barGap = seriesList.length > 1 ? 2 : 0;
    const barH = Math.max(
      4,
      (slotH - groupPad - barGap * (seriesList.length - 1)) / seriesList.length
    );

    data.forEach((row, i) => {
      const category = xField ? row[xField] : i;
      const isSelected =
        this.options.selectedCategory !== undefined &&
        this.options.selectedCategory !== null &&
        this.options.selectedCategory === category;
      const isDimmed =
        this.options.selectedCategory !== undefined &&
        this.options.selectedCategory !== null &&
        !isSelected;

      seriesList.forEach((series, sIdx) => {
        const val = toNumber(row[series.key]);
        const xVal = xScale.map(val, 0, plotW);
        const rectX = Math.min(zeroX, xVal);
        const rectW = Math.max(1, Math.abs(xVal - zeroX));
        const rectY = i * slotH + groupPad / 2 + sIdx * (barH + barGap);
        const color =
          seriesColorMap.get(series.key) ?? series.color ?? palette[sIdx % palette.length]!;

        const bar = createSvgEl('rect', {
          x: rectX,
          y: rectY,
          width: rectW,
          height: barH,
          rx: 3,
          fill: color,
          opacity: isDimmed ? 0.35 : 0.92,
          style: this.options.onSelect ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
        });

        bar.addEventListener('mousemove', (ev) => {
          bar.setAttribute('opacity', '1');
          const text =
            seriesList.length > 1
              ? `${String(category)} (${series.label ?? series.key}): ${this.formatVal(val)}`
              : `${String(category)}: ${this.formatVal(val)}`;
          this.showTooltip(ev, text);
        });
        bar.addEventListener('mouseleave', () => {
          bar.setAttribute('opacity', isDimmed ? '0.35' : '0.92');
          this.hideTooltip();
        });
        if (this.options.onSelect) {
          this.bindSelectableSvg(
            bar,
            `${String(category)}, ${series.label ?? series.key}: ${this.formatVal(val)}`,
            () => {
              this.options.onSelect?.({
                field: xField,
                value: category,
                seriesKey: series.key,
                datum: row,
              });
            }
          );
        }

        g.appendChild(bar);
      });

      const catText = String(category);
      const maxChars = Math.max(4, Math.floor((margin.left - 14) / 7));
      const catLabel = createSvgEl('text', {
        x: -8,
        y: i * slotH + slotH / 2 + 4,
        'text-anchor': 'end',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 11,
      });
      catLabel.textContent =
        catText.length > maxChars ? `${catText.slice(0, maxChars - 1)}…` : catText;
      g.appendChild(catLabel);
    });

    if (showLegend) {
      allSeries.forEach((series, idx) => {
        const isHidden = this.hiddenSeries.has(series.key);
        const color = seriesColorMap.get(series.key) ?? palette[idx % palette.length]!;
        this.appendLegendItem(
          series.label ?? series.key,
          color,
          allSeries.length > 1
            ? {
                hidden: isHidden,
                onToggle: () => {
                  this.hiddenSeries = toggleHiddenSeries(allSeries, this.hiddenSeries, series.key);
                  this.render();
                },
              }
            : undefined
        );
      });
    }

    this.canvasEl.appendChild(svg);
  }

  private renderScatter(data: ChartDatum[], width: number, height: number): void {
    const xField = this.options.xField ?? '';
    const yField = this.options.yField ?? this.options.series?.[0]?.key ?? '';
    if (!xField || !yField) return;

    const palette = this.getPalette();
    const showGrid = this.options.showGrid ?? true;
    this.legendEl.style.display = 'none';

    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;

    for (const row of data) {
      const xv = toNumber(row[xField]);
      const yv = toNumber(row[yField]);
      if (xv < xMin) xMin = xv;
      if (xv > xMax) xMax = xv;
      if (yv < yMin) yMin = yv;
      if (yv > yMax) yMax = yv;
    }

    const xScale = computeLinearScale(xMin, xMax, 4);
    const yScale = computeLinearScale(yMin, yMax, 4);
    const maxYTickLen = yScale.ticks.reduce(
      (max, tick) => Math.max(max, this.formatVal(tick).length),
      3
    );

    const margin = {
      top: 12,
      right: 18,
      bottom: 28,
      left: Math.max(48, Math.ceil(maxYTickLen * 7.2) + 16),
    };
    const plotW = Math.max(40, width - margin.left - margin.right);
    const plotH = Math.max(40, height - margin.top - margin.bottom);

    const svg = createSvgEl('svg', {
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      style: 'display:block;width:100%;height:100%;',
    });

    const g = createSvgEl('g', {
      transform: `translate(${margin.left}, ${margin.top})`,
    });
    svg.appendChild(g);

    for (const tick of yScale.ticks) {
      const y = yScale.map(tick, plotH, 0);
      if (showGrid) {
        g.appendChild(
          createSvgEl('line', {
            x1: 0,
            x2: plotW,
            y1: y,
            y2: y,
            stroke: 'var(--pd-border, #e2e8f0)',
            'stroke-width': 1,
          })
        );
      }
      const label = createSvgEl('text', {
        x: -8,
        y: y + 4,
        'text-anchor': 'end',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 11,
      });
      label.textContent = this.formatVal(tick);
      g.appendChild(label);
    }

    for (const tick of xScale.ticks) {
      const x = xScale.map(tick, 0, plotW);
      if (showGrid) {
        g.appendChild(
          createSvgEl('line', {
            x1: x,
            x2: x,
            y1: 0,
            y2: plotH,
            stroke: 'var(--pd-border, #e2e8f0)',
            'stroke-width': 1,
            opacity: 0.6,
          })
        );
      }
      const label = createSvgEl('text', {
        x,
        y: plotH + 18,
        'text-anchor': 'middle',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 11,
      });
      label.textContent = String(tick);
      g.appendChild(label);
    }

    const color = palette[0]!;
    for (const row of data) {
      const xv = toNumber(row[xField]);
      const yv = toNumber(row[yField]);
      const cx = xScale.map(xv, 0, plotW);
      const cy = yScale.map(yv, plotH, 0);

      const dot = createSvgEl('circle', {
        cx,
        cy,
        r: 5,
        fill: color,
        opacity: 0.82,
        stroke: 'var(--pd-surface, #ffffff)',
        'stroke-width': 1.2,
        style: this.options.onSelect ? 'cursor:pointer;' : '',
      });

      dot.addEventListener('mousemove', (ev) => {
        dot.setAttribute('r', '7');
        dot.setAttribute('opacity', '1');
        this.showTooltip(ev, `${xField}: ${xv}, ${yField}: ${this.formatVal(yv)}`);
      });
      dot.addEventListener('mouseleave', () => {
        dot.setAttribute('r', '5');
        dot.setAttribute('opacity', '0.82');
        this.hideTooltip();
      });
      if (this.options.onSelect) {
        this.bindSelectableSvg(
          dot,
          `${xField}: ${xv}, ${yField}: ${this.formatVal(yv)}`,
          () => {
            this.options.onSelect?.({
              field: xField,
              value: row[xField],
              seriesKey: yField,
              datum: row,
            });
          }
        );
      }

      g.appendChild(dot);
    }

    if (this.options.showTrendline && data.length >= 2) {
      const reg = computeLinearRegression(
        data.map((row) => [toNumber(row[xField]), toNumber(row[yField])])
      );
      if (reg) {
        const clampY = (val: number) => Math.max(0, Math.min(plotH, val));
        const x1 = xScale.map(xMin, 0, plotW);
        const x2 = xScale.map(xMax, 0, plotW);
        const y1 = clampY(yScale.map(reg.predict(xMin), plotH, 0));
        const y2 = clampY(yScale.map(reg.predict(xMax), plotH, 0));
        g.appendChild(
          createSvgEl('line', {
            x1,
            x2,
            y1,
            y2,
            stroke: '#f59e0b',
            'stroke-width': 1.75,
            'stroke-dasharray': '6 4',
          })
        );
      }
    }

    if (this.options.referenceLine && Number.isFinite(this.options.referenceLine.value)) {
      this.appendReferenceLine(
        g,
        this.options.referenceLine,
        yScale.map(this.options.referenceLine.value, plotH, 0),
        plotW
      );
    }

    this.canvasEl.appendChild(svg);
  }

  private appendReferenceLine(
    group: SVGGElement,
    spec: ReferenceLineSpec,
    y: number,
    plotW: number
  ): void {
    const color = spec.color ?? '#ef4444';
    group.appendChild(
      createSvgEl('line', {
        x1: 0,
        x2: plotW,
        y1: y,
        y2: y,
        stroke: color,
        'stroke-width': 1.5,
        'stroke-dasharray': '5 4',
      })
    );
    const labelText = spec.label ?? this.formatVal(spec.value);
    const pillW = Math.max(44, Math.ceil(labelText.length * 6.8) + 12);
    const pillH = 18;
    const pillY = Math.max(2, y - pillH - 3);
    group.appendChild(
      createSvgEl('rect', {
        x: plotW - pillW - 2,
        y: pillY,
        width: pillW,
        height: pillH,
        rx: 4,
        fill: 'var(--pd-surface, #ffffff)',
        stroke: color,
        'stroke-width': 1,
        opacity: 0.96,
      })
    );
    const text = createSvgEl('text', {
      x: plotW - 8,
      y: pillY + 12.5,
      'text-anchor': 'end',
      fill: color,
      'font-size': 11,
      'font-weight': 600,
    });
    text.textContent = labelText;
    group.appendChild(text);
  }

  private renderPieOrDonut(
    data: ChartDatum[],
    width: number,
    height: number,
    isDonut: boolean
  ): void {
    const xField = this.options.xField ?? '';
    const yField = this.options.yField ?? this.options.series?.[0]?.key ?? '';
    const palette = this.getPalette();
    const showLegend = this.options.showLegend ?? true;
    this.legendEl.style.display = showLegend ? 'flex' : 'none';

    const total = data.reduce((sum, row) => sum + Math.max(0, toNumber(row[yField])), 0);
    if (total <= 0) return;

    const svg = createSvgEl('svg', {
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      style: 'display:block;width:100%;height:100%;',
    });

    const cx = width / 2;
    const cy = height / 2;
    const outerR = Math.max(24, Math.min(width, height) / 2 - 10);
    const innerR = isDonut ? outerR * 0.56 : 0;

    let currentAngle = 0;

    data.forEach((row, idx) => {
      const value = Math.max(0, toNumber(row[yField]));
      const category = xField ? row[xField] : idx;
      const pct = (value / total) * 100;
      const sweep = (value / total) * 360;
      const color = palette[idx % palette.length]!;

      const isSelected =
        this.options.selectedCategory !== undefined &&
        this.options.selectedCategory !== null &&
        this.options.selectedCategory === category;
      const isDimmed =
        this.options.selectedCategory !== undefined &&
        this.options.selectedCategory !== null &&
        !isSelected;

      const slice = createSvgEl('path', {
        d: describeArcSlice(cx, cy, outerR, innerR, currentAngle, currentAngle + sweep),
        fill: color,
        stroke: 'var(--pd-surface, #ffffff)',
        'stroke-width': 1.5,
        opacity: isDimmed ? 0.35 : 0.94,
        style: this.options.onSelect ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
      });

      slice.addEventListener('mousemove', (ev) => {
        slice.setAttribute('opacity', '1');
        this.showTooltip(
          ev,
          `${String(category)}: ${this.formatVal(value)} (${pct.toFixed(1)}%)`
        );
      });
      slice.addEventListener('mouseleave', () => {
        slice.setAttribute('opacity', isDimmed ? '0.35' : '0.94');
        this.hideTooltip();
      });
      if (this.options.onSelect) {
        this.bindSelectableSvg(
          slice,
          `${String(category)}: ${this.formatVal(value)} (${pct.toFixed(1)}%)`,
          () => {
            this.options.onSelect?.({
              field: xField,
              value: category,
              seriesKey: yField,
              datum: row,
            });
          }
        );
      }

      svg.appendChild(slice);

      if (showLegend) {
        this.appendLegendItem(`${String(category)} (${pct.toFixed(0)}%)`, color);
      }

      currentAngle += sweep;
    });

    this.canvasEl.appendChild(svg);
  }

  private appendXAxisLabel(
    group: SVGGElement,
    text: string,
    x: number,
    y: number,
    maxWidth: number
  ): void {
    const maxChars = Math.max(3, Math.floor(maxWidth / 7));
    const display = text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
    const el = createSvgEl('text', {
      x,
      y,
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    el.textContent = display;
    group.appendChild(el);
  }

  private bindSelectableSvg(
    el: SVGElement,
    ariaLabel: string,
    onActivate: () => void
  ): void {
    el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', ariaLabel);
    el.addEventListener('click', onActivate);
    el.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        onActivate();
      }
    });
  }

  private appendLegendItem(
    label: string,
    color: string,
    interactive?: { hidden: boolean; onToggle: () => void }
  ): void {
    const item = document.createElement(interactive ? 'button' : 'span');
    if (interactive) {
      (item as HTMLButtonElement).type = 'button';
      item.style.border = 'none';
      item.style.background = 'transparent';
      item.style.padding = '2px 4px';
      item.style.cursor = 'pointer';
      item.style.fontFamily = 'inherit';
      item.style.fontSize = 'inherit';
      item.style.opacity = interactive.hidden ? '0.45' : '1';
      item.style.textDecoration = interactive.hidden ? 'line-through' : 'none';
      item.title = interactive.hidden ? `Show ${label}` : `Hide ${label}`;
      item.setAttribute('aria-pressed', String(!interactive.hidden));
      item.setAttribute('aria-label', interactive.hidden ? `Show ${label} series` : `Hide ${label} series`);
      item.addEventListener('click', (ev) => {
        ev.stopPropagation();
        interactive.onToggle();
      });
    }
    item.style.display = 'inline-flex';
    item.style.alignItems = 'center';
    item.style.gap = '6px';
    item.style.color = 'var(--pd-text-muted, #64748b)';

    const swatch = document.createElement('span');
    swatch.style.width = '10px';
    swatch.style.height = '10px';
    swatch.style.borderRadius = '2px';
    swatch.style.background = color;
    swatch.style.flexShrink = '0';

    const text = document.createElement('span');
    text.textContent = label;

    item.append(swatch, text);
    this.legendEl.appendChild(item);
  }
}

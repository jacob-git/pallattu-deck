import { formatChartValue } from './format.js';
import { renderCartesianChart } from './render-cartesian.js';
import { renderHorizontalBarChart } from './render-horizontal-bar.js';
import { renderKpiCard, renderPieOrDonutChart } from './render-pie.js';
import { renderScatterChart } from './render-scatter.js';
import { reconcileHiddenSeries } from './series-state.js';
import { SVG_NS, type ChartRenderContext } from './svg-helpers.js';
import type { ChartOptions, ChartSeries } from './types.js';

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

export class PallattuChart {
  private container: HTMLElement;
  private options: ChartOptions;
  private rootEl: HTMLElement;
  private canvasEl: HTMLElement;
  private legendEl: HTMLElement;
  private tooltipEl: HTMLElement;
  private resizeObserver: ResizeObserver | null = null;
  private hiddenSeries = new Set<string>();
  private seriesColorRegistry = new Map<string, string>();
  private nextColorIndex = 0;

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
    this.applyThemeOverrides();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.render();
      });
      this.resizeObserver.observe(this.canvasEl);
    }

    this.render();
  }

  update(nextOptions: ChartOptions): void {
    const paletteChanged =
      JSON.stringify(this.options.colors ?? null) !== JSON.stringify(nextOptions.colors ?? null);
    this.options = nextOptions;
    if (paletteChanged) {
      this.seriesColorRegistry.clear();
      this.nextColorIndex = 0;
    }
    this.applyThemeOverrides();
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

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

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

  private applyThemeOverrides(): void {
    const t = this.options.theme;
    if (!t) return;
    if (t.background) this.rootEl.style.setProperty('--pd-surface', t.background);
    if (t.text) this.rootEl.style.setProperty('--pd-text', t.text);
    if (t.textMuted) this.rootEl.style.setProperty('--pd-text-muted', t.textMuted);
    if (t.border) this.rootEl.style.setProperty('--pd-border', t.border);
    if (t.accent) this.rootEl.style.setProperty('--pd-accent', t.accent);
  }

  private getSeriesColor(series: ChartSeries, _fallbackIndex: number): string {
    if (series.color) {
      this.seriesColorRegistry.set(series.key, series.color);
      return series.color;
    }
    const existing = this.seriesColorRegistry.get(series.key);
    if (existing) return existing;
    const palette = this.getPalette();
    const assigned = palette[this.nextColorIndex % palette.length]!;
    this.nextColorIndex += 1;
    this.seriesColorRegistry.set(series.key, assigned);
    return assigned;
  }

  private createRenderContext(): ChartRenderContext {
    return {
      options: this.options,
      canvasEl: this.canvasEl,
      legendEl: this.legendEl,
      getPalette: () => this.getPalette(),
      getSeriesColor: (series, idx) => this.getSeriesColor(series, idx),
      resolveSeries: () => this.resolveSeries(),
      formatVal: (value) => this.formatVal(value),
      showTooltip: (ev, text) => this.showTooltip(ev, text),
      hideTooltip: () => this.hideTooltip(),
      getHiddenSeries: () => this.hiddenSeries,
      setHiddenSeries: (next) => {
        this.hiddenSeries = next;
      },
      rerender: () => this.render(),
    };
  }

  private render(): void {
    this.canvasEl.innerHTML = '';
    this.legendEl.innerHTML = '';
    this.hideTooltip();

    const ctx = this.createRenderContext();

    if (this.options.type === 'kpi') {
      renderKpiCard(ctx);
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
      renderPieOrDonutChart(ctx, data, width, height, this.options.type === 'donut');
      return;
    }

    if (this.options.type === 'horizontalBar') {
      renderHorizontalBarChart(ctx, data, width, height);
      return;
    }

    if (this.options.type === 'scatter') {
      renderScatterChart(ctx, data, width, height);
      return;
    }

    renderCartesianChart(ctx, data, width, height);
  }
}

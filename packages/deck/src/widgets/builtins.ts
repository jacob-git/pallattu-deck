import {
  CHART_PALETTES,
  PallattuChart,
  type ChartOptions,
  type ChartSeries,
  type ChartType,
  type ValueFormatSpec,
} from '@pallattu/charts';
import { pivotRows } from '@pallattu/data';
import { PallattuTable, type TableColumn } from '@pallattu/table';
import type { WidgetConfig, WidgetContext, WidgetDefinition } from '../core/types.js';

function resolveRows(ctx: WidgetContext, widget: WidgetConfig) {
  if (widget.query) {
    return ctx.query(widget.query).rows;
  }
  if (widget.datasetId) {
    return ctx.query({ datasetId: widget.datasetId }).rows;
  }
  return [];
}

function buildChartOptions(ctx: WidgetContext, widget: WidgetConfig): ChartOptions {
  const opts = widget.options ?? {};
  const chartType = (typeof opts.chartType === 'string' ? opts.chartType : 'bar') as ChartType;
  const xField =
    typeof opts.xField === 'string' ? opts.xField : widget.query?.groupBy?.[0];
  const yField =
    typeof opts.yField === 'string'
      ? opts.yField
      : widget.query?.aggregations?.[0]?.as ?? widget.query?.aggregations?.[0]?.field;
  const seriesField = typeof opts.seriesField === 'string' ? opts.seriesField : undefined;
  let data = resolveRows(ctx, widget);
  let series = Array.isArray(opts.series) ? (opts.series as ChartSeries[]) : undefined;

  if (seriesField && xField && yField && data.length > 0) {
    const pivoted = pivotRows(data, xField, seriesField, yField);
    data = pivoted.rows;
    series = pivoted.seriesKeys.map((key) => ({ key, label: key }));
  }

  const paletteName = typeof opts.palette === 'string' ? opts.palette : undefined;
  const colors = Array.isArray(opts.colors)
    ? (opts.colors as string[])
    : paletteName && CHART_PALETTES[paletteName]
      ? CHART_PALETTES[paletteName]
      : undefined;
  const valueFormat = opts.valueFormat as ValueFormatSpec | undefined;
  const formatValue =
    typeof opts.formatValue === 'function' ? (opts.formatValue as (v: number) => string) : undefined;
  const crossFilter = opts.crossFilter !== false;

  const ownFilter = ctx.getFilters().find((rule) => rule.id === widget.id);
  const selectedCategory =
    ownFilter && ownFilter.field === xField && ownFilter.operator === 'eq'
      ? ownFilter.value
      : undefined;

  return {
    type: chartType,
    data,
    xField,
    yField,
    series,
    colors,
    showLegend: typeof opts.showLegend === 'boolean' ? opts.showLegend : undefined,
    showGrid: typeof opts.showGrid === 'boolean' ? opts.showGrid : undefined,
    showTrendline: typeof opts.showTrendline === 'boolean' ? opts.showTrendline : undefined,
    referenceLine:
      opts.referenceLine && typeof opts.referenceLine === 'object'
        ? (opts.referenceLine as ChartOptions['referenceLine'])
        : undefined,
    selectedCategory,
    valueFormat,
    formatValue,
    kpiLabel: typeof opts.kpiLabel === 'string' ? opts.kpiLabel : undefined,
    kpiSubtext: typeof opts.kpiSubtext === 'string' ? opts.kpiSubtext : undefined,
    onSelect:
      crossFilter && xField
        ? (event) => {
            const current = ctx.getFilters().find((rule) => rule.id === widget.id);
            if (current && current.field === event.field && current.value === event.value) {
              ctx.emitFilter(null);
            } else {
              ctx.emitFilter({
                field: event.field,
                operator: 'eq',
                value: event.value,
                datasetId: widget.query?.datasetId ?? widget.datasetId,
              });
            }
          }
        : undefined,
  };
}

export const chartWidgetDefinition: WidgetDefinition = {
  type: 'chart',
  label: 'Chart',
  defaultSize: { w: 6, h: 4 },
  mount(ctx) {
    const chart = new PallattuChart(ctx.container, buildChartOptions(ctx, ctx.widget));
    let currentWidget = ctx.widget;

    const actions = document.createElement('div');
    actions.className = 'pd-chart-export-bar';
    const svgBtn = document.createElement('button');
    svgBtn.type = 'button';
    svgBtn.className = 'pd-btn-mini';
    svgBtn.textContent = 'SVG';
    svgBtn.title = 'Download chart as SVG';
    svgBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      chart.downloadSvg(`${currentWidget.id}.svg`);
    });
    const pngBtn = document.createElement('button');
    pngBtn.type = 'button';
    pngBtn.className = 'pd-btn-mini';
    pngBtn.textContent = 'PNG';
    pngBtn.title = 'Download chart as PNG';
    pngBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      void chart.downloadPng(`${currentWidget.id}.png`);
    });
    actions.append(svgBtn, pngBtn);
    ctx.container.style.position = 'relative';
    ctx.container.appendChild(actions);

    return {
      update(nextWidget) {
        currentWidget = nextWidget;
        chart.update(buildChartOptions(ctx, nextWidget));
      },
      resize() {
        chart.resize();
      },
      destroy() {
        actions.remove();
        chart.destroy();
      },
    };
  },
};

export const kpiWidgetDefinition: WidgetDefinition = {
  type: 'kpi',
  label: 'KPI Metric',
  defaultSize: { w: 4, h: 2 },
  mount(ctx) {
    const makeOptions = (widget: WidgetConfig): ChartOptions => ({
      ...buildChartOptions(ctx, widget),
      type: 'kpi',
      onSelect: undefined,
    });
    const kpi = new PallattuChart(ctx.container, makeOptions(ctx.widget));
    return {
      update(nextWidget) {
        kpi.update(makeOptions(nextWidget));
      },
      resize() {
        kpi.resize();
      },
      destroy() {
        kpi.destroy();
      },
    };
  },
};

export const tableWidgetDefinition: WidgetDefinition = {
  type: 'table',
  label: 'Data Table',
  defaultSize: { w: 12, h: 5 },
  mount(ctx) {
    const makeOptions = (widget: WidgetConfig) => {
      const opts = widget.options ?? {};
      return {
        rows: resolveRows(ctx, widget),
        columns: Array.isArray(opts.columns) ? (opts.columns as TableColumn[]) : undefined,
        groupBy: typeof opts.groupBy === 'string' && opts.groupBy !== '' ? opts.groupBy : undefined,
        rowHeight: typeof opts.rowHeight === 'number' ? opts.rowHeight : undefined,
        searchable: typeof opts.searchable === 'boolean' ? opts.searchable : true,
        columnFilters: typeof opts.columnFilters === 'boolean' ? opts.columnFilters : false,
        selectable: typeof opts.selectable === 'boolean' ? opts.selectable : false,
        exportable: typeof opts.exportable === 'boolean' ? opts.exportable : true,
        exportFilename:
          typeof opts.exportFilename === 'string'
            ? opts.exportFilename
            : `${widget.id}.csv`,
      };
    };

    const table = new PallattuTable(ctx.container, makeOptions(ctx.widget));
    return {
      update(nextWidget) {
        table.update(makeOptions(nextWidget));
      },
      resize() {
        table.resize();
      },
      destroy() {
        table.destroy();
      },
    };
  },
};

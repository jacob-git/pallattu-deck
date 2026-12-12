import {
  CHART_PALETTES,
  PallattuChart,
  type ChartAnnotation,
  type ChartInteractiveAnnotationsOptions,
  type ChartOptions,
  type ChartRendererMode,
  type ChartSeries,
  type ChartState,
  type ChartType,
  type ValueFormatSpec,
} from '@pallattu/charts';
import { getAggregationAlias, pivotRows } from '@pallattu/data';
import {
  PallattuTable,
  type TableCalculatedColumn,
  type TableColumn,
  type TableColumnGroupConfig,
  type TableConditionalFormatRule,
  type TableDensity,
  type TableDetailTableOptions,
  type TableEditMode,
  type TableGroupDisplayType,
  type TablePaginationOptions,
  type TableRow,
  type TableRowSelectionMode,
  type TableSideBarOptions,
  type TableState,
  type TableStatusBarOptions,
} from '@pallattu/table';
import type { DatasetRow, WidgetConfig, WidgetContext, WidgetDefinition } from '../core/types.js';
import { AsyncWidgetLoader } from './async-loader.js';

function resolveChartCrossFilterFields(
  chartType: ChartType,
  opts: Record<string, unknown>,
  xField?: string
): { primaryField?: string; secondaryField?: string } {
  if (chartType === 'geoMap') {
    const geo = opts.geoMap && typeof opts.geoMap === 'object' ? (opts.geoMap as Record<string, unknown>) : {};
    const mode = geo.mode === 'points' ? 'points' : 'choropleth';
    const field =
      mode === 'points'
        ? (typeof geo.labelField === 'string' && geo.labelField
            ? geo.labelField
            : typeof geo.regionField === 'string' && geo.regionField
              ? geo.regionField
              : xField ?? 'region')
        : (typeof geo.regionField === 'string' && geo.regionField ? geo.regionField : xField ?? 'region');
    return { primaryField: field };
  }
  if (chartType === 'sankey') {
    const sk = opts.sankey && typeof opts.sankey === 'object' ? (opts.sankey as Record<string, unknown>) : {};
    const primary = typeof sk.sourceField === 'string' && sk.sourceField ? sk.sourceField : xField ?? 'source';
    const secondary = typeof sk.targetField === 'string' && sk.targetField ? sk.targetField : 'target';
    return { primaryField: primary, secondaryField: secondary };
  }
  if (chartType === 'calendarHeatmap') {
    const cal =
      opts.calendarHeatmap && typeof opts.calendarHeatmap === 'object'
        ? (opts.calendarHeatmap as Record<string, unknown>)
        : {};
    const field =
      typeof cal.dateField === 'string' && cal.dateField ? cal.dateField : xField ?? 'date';
    return { primaryField: field };
  }
  return { primaryField: xField };
}

function isCalendarDayKey(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function calendarDayRange(dayKey: string): [string, string] {
  return [`${dayKey}T00:00:00.000Z`, `${dayKey}T23:59:59.999Z`];
}

function buildChartOptions(
  ctx: WidgetContext,
  widget: WidgetConfig,
  rows: DatasetRow[]
): ChartOptions {
  const opts = widget.options ?? {};
  const chartType = (typeof opts.chartType === 'string' ? opts.chartType : 'bar') as ChartType;
  const xField =
    typeof opts.xField === 'string' ? opts.xField : widget.query?.groupBy?.[0];
  const yField =
    typeof opts.yField === 'string'
      ? opts.yField
      : widget.query?.aggregations?.[0]
        ? getAggregationAlias(widget.query.aggregations[0])
        : undefined;
  const seriesField = typeof opts.seriesField === 'string' ? opts.seriesField : undefined;
  const facet =
    opts.facet && typeof opts.facet === 'object'
      ? (opts.facet as ChartOptions['facet'])
      : undefined;
  let data = rows;
  let series = Array.isArray(opts.series) ? (opts.series as ChartSeries[]) : undefined;

  if (seriesField && xField && yField && data.length > 0) {
    const overrideMap = new Map<string, ChartSeries>();
    if (series) {
      for (const s of series) overrideMap.set(s.key, s);
    }
    if (facet?.field) {
      const grouped = new Map<string, DatasetRow[]>();
      for (const row of data) {
        const rawFacet = row[facet.field];
        if (rawFacet === null || rawFacet === undefined || rawFacet === '') continue;
        const fKey = String(rawFacet);
        let list = grouped.get(fKey);
        if (!list) {
          list = [];
          grouped.set(fKey, list);
        }
        list.push(row);
      }
      const combinedRows: DatasetRow[] = [];
      const unionKeys: string[] = [];
      const seenKeys = new Set<string>();
      for (const [facetVal, groupRows] of grouped.entries()) {
        const pivoted = pivotRows(groupRows, xField, seriesField, yField);
        for (const key of pivoted.seriesKeys) {
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            unionKeys.push(key);
          }
        }
        for (const pRow of pivoted.rows) {
          combinedRows.push({ ...pRow, [facet.field]: facetVal });
        }
      }
      data = combinedRows;
      series = unionKeys.map((key) => {
        const override = overrideMap.get(key);
        return override ? { ...override, key, label: override.label ?? key } : { key, label: key };
      });
    } else {
      const pivoted = pivotRows(data, xField, seriesField, yField);
      data = pivoted.rows;
      series = pivoted.seriesKeys.map((key) => {
        const override = overrideMap.get(key);
        return override ? { ...override, key, label: override.label ?? key } : { key, label: key };
      });
    }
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
  const hasSelectAction = ctx.hasWidgetAction?.('select') ?? false;
  const crossFilter = opts.crossFilter !== false;
  const { primaryField, secondaryField } = resolveChartCrossFilterFields(chartType, opts, xField);

  const ownFilter = ctx.getFilters().find((rule) => rule.id === widget.id);
  const selectedCategory =
    ownFilter &&
    (ownFilter.field === primaryField || (secondaryField !== undefined && ownFilter.field === secondaryField))
      ? ownFilter.operator === 'eq'
        ? ownFilter.value
        : chartType === 'calendarHeatmap' &&
            ownFilter.operator === 'between' &&
            Array.isArray(ownFilter.value) &&
            typeof ownFilter.value[0] === 'string' &&
            /^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(ownFilter.value[0])
          ? ownFilter.value[0].slice(0, 10)
          : undefined
      : undefined;

  return {
    type: chartType,
    data,
    xField,
    yField,
    sizeField: typeof opts.sizeField === 'string' ? opts.sizeField : undefined,
    valueField: typeof opts.valueField === 'string' ? opts.valueField : undefined,
    totalField: typeof opts.totalField === 'string' ? opts.totalField : undefined,
    bins: typeof opts.bins === 'number' && Number.isFinite(opts.bins) ? opts.bins : undefined,
    series,
    colors,
    xAxis:
      opts.xAxis && typeof opts.xAxis === 'object'
        ? (opts.xAxis as ChartOptions['xAxis'])
        : undefined,
    yAxis:
      opts.yAxis && typeof opts.yAxis === 'object'
        ? (opts.yAxis as ChartOptions['yAxis'])
        : undefined,
    y2Axis:
      opts.y2Axis && typeof opts.y2Axis === 'object'
        ? (opts.y2Axis as ChartOptions['y2Axis'])
        : undefined,
    facet,
    showLegend: typeof opts.showLegend === 'boolean' ? opts.showLegend : undefined,
    showGrid: typeof opts.showGrid === 'boolean' ? opts.showGrid : undefined,
    showTrendline: typeof opts.showTrendline === 'boolean' ? opts.showTrendline : undefined,
    interactiveZoom: typeof opts.interactiveZoom === 'boolean' ? opts.interactiveZoom : undefined,
    showNavigator: typeof opts.showNavigator === 'boolean' ? opts.showNavigator : undefined,
    brushSelection: typeof opts.brushSelection === 'boolean' ? opts.brushSelection : undefined,
    pointSelection:
      typeof opts.pointSelection === 'boolean' ||
      (opts.pointSelection && typeof opts.pointSelection === 'object')
        ? (opts.pointSelection as ChartOptions['pointSelection'])
        : undefined,
    streaming:
      opts.streaming && typeof opts.streaming === 'object'
        ? (opts.streaming as ChartOptions['streaming'])
        : undefined,
    funnel:
      opts.funnel && typeof opts.funnel === 'object'
        ? (opts.funnel as ChartOptions['funnel'])
        : undefined,
    treemap:
      opts.treemap && typeof opts.treemap === 'object'
        ? (opts.treemap as ChartOptions['treemap'])
        : undefined,
    bullet:
      opts.bullet && typeof opts.bullet === 'object'
        ? (opts.bullet as ChartOptions['bullet'])
        : undefined,
    gantt:
      opts.gantt && typeof opts.gantt === 'object'
        ? (opts.gantt as ChartOptions['gantt'])
        : undefined,
    sankey:
      opts.sankey && typeof opts.sankey === 'object'
        ? (opts.sankey as ChartOptions['sankey'])
        : undefined,
    geoMap:
      opts.geoMap && typeof opts.geoMap === 'object'
        ? (opts.geoMap as ChartOptions['geoMap'])
        : undefined,
    divergingBar:
      opts.divergingBar && typeof opts.divergingBar === 'object'
        ? (opts.divergingBar as ChartOptions['divergingBar'])
        : undefined,
    curve: typeof opts.curve === 'string' ? (opts.curve as ChartOptions['curve']) : undefined,
    gauge:
      opts.gauge && typeof opts.gauge === 'object'
        ? (opts.gauge as ChartOptions['gauge'])
        : undefined,
    radar:
      opts.radar && typeof opts.radar === 'object'
        ? (opts.radar as ChartOptions['radar'])
        : undefined,
    dumbbell:
      opts.dumbbell && typeof opts.dumbbell === 'object'
        ? (opts.dumbbell as ChartOptions['dumbbell'])
        : undefined,
    calendarHeatmap:
      opts.calendarHeatmap && typeof opts.calendarHeatmap === 'object'
        ? (opts.calendarHeatmap as ChartOptions['calendarHeatmap'])
        : undefined,
    candlestick:
      opts.candlestick && typeof opts.candlestick === 'object'
        ? (opts.candlestick as ChartOptions['candlestick'])
        : undefined,
    sunburst:
      opts.sunburst && typeof opts.sunburst === 'object'
        ? (opts.sunburst as ChartOptions['sunburst'])
        : undefined,
    crosshair: typeof opts.crosshair === 'boolean' ? opts.crosshair : undefined,
    sharedTooltip: typeof opts.sharedTooltip === 'boolean' ? opts.sharedTooltip : undefined,
    downsample:
      typeof opts.downsample === 'boolean' || (opts.downsample && typeof opts.downsample === 'object')
        ? (opts.downsample as ChartOptions['downsample'])
        : undefined,
    renderer:
      opts.renderer === 'svg' || opts.renderer === 'canvas' || opts.renderer === 'auto'
        ? (opts.renderer as ChartRendererMode)
        : undefined,
    canvasThreshold:
      typeof opts.canvasThreshold === 'number' && Number.isFinite(opts.canvasThreshold)
        ? opts.canvasThreshold
        : undefined,
    annotations: Array.isArray(opts.annotations)
      ? (opts.annotations as ChartOptions['annotations'])
      : undefined,
    interactiveAnnotations:
      typeof opts.interactiveAnnotations === 'boolean' ||
      (opts.interactiveAnnotations && typeof opts.interactiveAnnotations === 'object')
        ? (opts.interactiveAnnotations as boolean | ChartInteractiveAnnotationsOptions)
        : undefined,
    onAnnotationsChange:
      opts.interactiveAnnotations
        ? (nextAnnotations: ChartAnnotation[]) => {
            ctx.updateOptions({
              annotations: nextAnnotations.length > 0 ? nextAnnotations : undefined,
            });
          }
        : undefined,
    referenceLine:
      opts.referenceLine && typeof opts.referenceLine === 'object'
        ? (opts.referenceLine as ChartOptions['referenceLine'])
        : undefined,
    selectedCategory,
    dataLabels:
      typeof opts.dataLabels === 'string' ||
      (opts.dataLabels && typeof opts.dataLabels === 'object')
        ? (opts.dataLabels as ChartOptions['dataLabels'])
        : undefined,
    valueFormat,
    formatValue,
    kpiLabel: typeof opts.kpiLabel === 'string' ? opts.kpiLabel : undefined,
    kpiSubtext: typeof opts.kpiSubtext === 'string' ? opts.kpiSubtext : undefined,
    onSelect:
      (crossFilter && primaryField) || hasSelectAction
        ? (event) => {
            if (ctx.hasWidgetAction?.('select')) {
              ctx.emitSelect?.({
                datasetId: widget.query?.datasetId ?? widget.datasetId,
                field: event.field,
                value: event.value,
                seriesKey: event.seriesKey,
                datum: event.datum,
                records: event.records,
              });
              return;
            }
            const current = ctx.getFilters().find((rule) => rule.id === widget.id);
            if (chartType === 'calendarHeatmap' && isCalendarDayKey(event.value)) {
              const range = calendarDayRange(event.value);
              const matchesCurrent =
                current &&
                current.field === event.field &&
                ((current.operator === 'between' &&
                  Array.isArray(current.value) &&
                  current.value[0] === range[0] &&
                  current.value[1] === range[1]) ||
                  (current.operator === 'eq' && current.value === event.value));
              if (matchesCurrent) {
                ctx.emitFilter(null);
              } else {
                ctx.emitFilter({
                  field: event.field,
                  operator: 'between',
                  value: range,
                  datasetId: widget.query?.datasetId ?? widget.datasetId,
                  provenance: {
                    source: 'cross-filter',
                    label: widget.title,
                    sourceWidgetId: widget.id,
                  },
                });
              }
              return;
            }
            if (
              event.value === undefined ||
              event.value === null ||
              (current && current.field === event.field && current.value === event.value)
            ) {
              ctx.emitFilter(null);
            } else {
              ctx.emitFilter({
                field: event.field,
                operator: 'eq',
                value: event.value,
                datasetId: widget.query?.datasetId ?? widget.datasetId,
                provenance: {
                  source: 'cross-filter',
                  label: widget.title,
                  sourceWidgetId: widget.id,
                },
              });
            }
          }
        : undefined,
    onDrillThrough: (event) => {
      ctx.emitDrillThrough?.({
        datasetId: widget.query?.datasetId ?? widget.datasetId,
        field: event.field,
        value: event.value,
        seriesKey: event.seriesKey,
        datum: event.datum,
        records: event.records,
      });
    },
  };
}

export const chartWidgetDefinition: WidgetDefinition = {
  type: 'chart',
  label: 'Chart',
  defaultSize: { w: 6, h: 4 },
  mount(ctx) {
    let currentWidget = ctx.widget;
    let chart: PallattuChart | null = null;

    const loader = new AsyncWidgetLoader(ctx, (nextWidget, rows) => {
      currentWidget = nextWidget;
      chart?.update(buildChartOptions(ctx, nextWidget, rows));
    });

    const initialRows = loader.load(ctx.widget);
    chart = new PallattuChart(ctx.container, buildChartOptions(ctx, ctx.widget, initialRows));
    const baselineState = chart.getState();

    let attachedSyncGroup = '';
    let detachSync: (() => void) | null = null;
    const reconcileSyncGroup = (widget: WidgetConfig): void => {
      const nextGroup =
        typeof widget.options?.syncGroup === 'string' ? widget.options.syncGroup.trim() : '';
      if (nextGroup === attachedSyncGroup) return;
      detachSync?.();
      detachSync = null;
      attachedSyncGroup = nextGroup;
      if (nextGroup && chart && ctx.attachChartSync) {
        detachSync = ctx.attachChartSync(nextGroup, chart, widget.id);
      }
    };
    reconcileSyncGroup(ctx.widget);

    const actions = document.createElement('div');
    actions.className = 'pd-chart-export-bar';
    const svgBtn = document.createElement('button');
    svgBtn.type = 'button';
    svgBtn.className = 'pd-btn-mini';
    svgBtn.textContent = 'SVG';
    svgBtn.title = 'Download chart as SVG';
    svgBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      chart?.downloadSvg(`${currentWidget.id}.svg`);
    });
    const pngBtn = document.createElement('button');
    pngBtn.type = 'button';
    pngBtn.className = 'pd-btn-mini';
    pngBtn.textContent = 'PNG';
    pngBtn.title = 'Download chart as PNG';
    pngBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      void chart?.downloadPng(`${currentWidget.id}.png`);
    });
    actions.append(svgBtn, pngBtn);
    ctx.container.style.position = 'relative';
    ctx.container.appendChild(actions);

    return {
      update(nextWidget) {
        currentWidget = nextWidget;
        reconcileSyncGroup(nextWidget);
        const rows = loader.load(nextWidget);
        if (!ctx.isAsyncDataset(nextWidget.query?.datasetId ?? nextWidget.datasetId ?? '')) {
          chart?.update(buildChartOptions(ctx, nextWidget, rows));
        }
      },
      resize() {
        chart?.resize();
      },
      getState() {
        return chart ? (chart.getState() as unknown as Record<string, unknown>) : undefined;
      },
      setState(state) {
        chart?.setState(state as Partial<ChartState>);
      },
      resetState() {
        chart?.setState(baselineState);
      },
      destroy() {
        detachSync?.();
        detachSync = null;
        loader.destroy();
        actions.remove();
        chart?.destroy();
        chart = null;
      },
    };
  },
};

export const kpiWidgetDefinition: WidgetDefinition = {
  type: 'kpi',
  label: 'KPI Metric',
  defaultSize: { w: 4, h: 2 },
  mount(ctx) {
    let kpi: PallattuChart | null = null;
    const makeOptions = (widget: WidgetConfig, rows: DatasetRow[]): ChartOptions => ({
      ...buildChartOptions(ctx, widget, rows),
      type: 'kpi',
      onSelect: undefined,
    });

    const loader = new AsyncWidgetLoader(ctx, (nextWidget, rows) => {
      kpi?.update(makeOptions(nextWidget, rows));
    });

    const initialRows = loader.load(ctx.widget);
    kpi = new PallattuChart(ctx.container, makeOptions(ctx.widget, initialRows));

    return {
      update(nextWidget) {
        const rows = loader.load(nextWidget);
        if (!ctx.isAsyncDataset(nextWidget.query?.datasetId ?? nextWidget.datasetId ?? '')) {
          kpi?.update(makeOptions(nextWidget, rows));
        }
      },
      resize() {
        kpi?.resize();
      },
      destroy() {
        loader.destroy();
        kpi?.destroy();
        kpi = null;
      },
    };
  },
};

export const tableWidgetDefinition: WidgetDefinition = {
  type: 'table',
  label: 'Data Table',
  defaultSize: { w: 12, h: 5 },
  mount(ctx) {
    let table: PallattuTable | null = null;
    const makeOptions = (widget: WidgetConfig, rows: DatasetRow[]) => {
      const opts = widget.options ?? {};
      return {
        rows,
        columns: Array.isArray(opts.columns) ? (opts.columns as TableColumn[]) : undefined,
        groupBy: Array.isArray(opts.groupBy)
          ? (opts.groupBy.filter((g): g is string => typeof g === 'string' && g.length > 0))
          : typeof opts.groupBy === 'string' && opts.groupBy !== ''
            ? opts.groupBy
            : undefined,
        pinnedTotals: typeof opts.pinnedTotals === 'boolean' ? opts.pinnedTotals : false,
        editable: typeof opts.editable === 'boolean' ? opts.editable : false,
        editMode:
          typeof opts.editMode === 'string'
            ? (opts.editMode as TableEditMode)
            : undefined,
        singleClickEdit:
          typeof opts.singleClickEdit === 'boolean' ? opts.singleClickEdit : false,
        typeToEdit: typeof opts.typeToEdit === 'boolean' ? opts.typeToEdit : false,
        enterNavigatesVertically:
          typeof opts.enterNavigatesVertically === 'boolean'
            ? opts.enterNavigatesVertically
            : false,
        allowRowAdd: typeof opts.allowRowAdd === 'boolean' ? opts.allowRowAdd : false,
        allowRowDelete:
          typeof opts.allowRowDelete === 'boolean' ? opts.allowRowDelete : false,
        rowHeight: typeof opts.rowHeight === 'number' ? opts.rowHeight : undefined,
        density:
          typeof opts.density === 'string' ? (opts.density as TableDensity) : undefined,
        searchable: typeof opts.searchable === 'boolean' ? opts.searchable : true,
        columnFilters: typeof opts.columnFilters === 'boolean' ? opts.columnFilters : false,
        filterPopovers:
          typeof opts.filterPopovers === 'boolean' ? opts.filterPopovers : false,
        headerMenus: typeof opts.headerMenus === 'boolean' ? opts.headerMenus : false,
        columnDragReorder:
          typeof opts.columnDragReorder === 'boolean' ? opts.columnDragReorder : false,
        rowDragReorder:
          typeof opts.rowDragReorder === 'boolean' ? opts.rowDragReorder : false,
        selectable:
          typeof opts.selectable === 'boolean' ||
          opts.selectable === 'single' ||
          opts.selectable === 'multiple'
            ? (opts.selectable as boolean | TableRowSelectionMode)
            : false,
        rowSelectionMode:
          opts.rowSelectionMode === 'single' || opts.rowSelectionMode === 'multiple'
            ? (opts.rowSelectionMode as TableRowSelectionMode)
            : undefined,
        groupSelectsChildren:
          typeof opts.groupSelectsChildren === 'boolean' ? opts.groupSelectsChildren : false,
        columnGroups: Array.isArray(opts.columnGroups)
          ? (opts.columnGroups as TableColumnGroupConfig[])
          : undefined,
        exportable: typeof opts.exportable === 'boolean' ? opts.exportable : true,
        exportFilename:
          typeof opts.exportFilename === 'string'
            ? opts.exportFilename
            : `${widget.id}.csv`,
        pagination:
          typeof opts.pagination === 'boolean' ||
          (opts.pagination && typeof opts.pagination === 'object')
            ? (opts.pagination as boolean | TablePaginationOptions)
            : undefined,
        groupPanel: typeof opts.groupPanel === 'boolean' ? opts.groupPanel : false,
        groupDisplayType:
          typeof opts.groupDisplayType === 'string'
            ? (opts.groupDisplayType as TableGroupDisplayType)
            : undefined,
        groupIncludeFooter:
          typeof opts.groupIncludeFooter === 'boolean' ? opts.groupIncludeFooter : false,
        groupDefaultExpanded:
          typeof opts.groupDefaultExpanded === 'number' &&
          Number.isFinite(opts.groupDefaultExpanded)
            ? opts.groupDefaultExpanded
            : undefined,
        sideBar:
          typeof opts.sideBar === 'boolean' ||
          (opts.sideBar && typeof opts.sideBar === 'object')
            ? (opts.sideBar as boolean | TableSideBarOptions)
            : false,
        statusBar:
          typeof opts.statusBar === 'boolean' ||
          (opts.statusBar && typeof opts.statusBar === 'object')
            ? (opts.statusBar as boolean | TableStatusBarOptions)
            : false,
        pinnedBottomRows: Array.isArray(opts.pinnedBottomRows)
          ? (opts.pinnedBottomRows as TableRow[])
          : undefined,
        enableCellChangeFlash:
          typeof opts.enableCellChangeFlash === 'boolean'
            ? opts.enableCellChangeFlash
            : false,
        pivotable: typeof opts.pivotable === 'boolean' ? opts.pivotable : false,
        calculatedColumns: Array.isArray(opts.calculatedColumns)
          ? (opts.calculatedColumns as TableCalculatedColumn[])
          : undefined,
        conditionalFormats: Array.isArray(opts.conditionalFormats)
          ? (opts.conditionalFormats as TableConditionalFormatRule[])
          : undefined,
        editableCalculatedColumns:
          typeof opts.editableCalculatedColumns === 'boolean'
            ? opts.editableCalculatedColumns
            : false,
        detailTable:
          opts.detailTable && typeof opts.detailTable === 'object'
            ? (opts.detailTable as TableDetailTableOptions)
            : undefined,
        ...(ctx.onExplainSubtotal
          ? {
              onExplainSubtotal: (subCtx: {
                groupField: string;
                groupValue: unknown;
                columnKey: string;
                value: unknown;
                rows: DatasetRow[];
              }) => ctx.onExplainSubtotal?.(subCtx),
            }
          : {}),
      };
    };

    const loader = new AsyncWidgetLoader(ctx, (nextWidget, rows) => {
      table?.update(makeOptions(nextWidget, rows));
    });

    const initialRows = loader.load(ctx.widget);
    table = new PallattuTable(ctx.container, makeOptions(ctx.widget, initialRows));
    const baselineState = table.getState();

    return {
      update(nextWidget) {
        const rows = loader.load(nextWidget);
        if (!ctx.isAsyncDataset(nextWidget.query?.datasetId ?? nextWidget.datasetId ?? '')) {
          table?.update(makeOptions(nextWidget, rows));
        }
      },
      resize() {
        table?.resize();
      },
      getState() {
        return table ? (table.getState() as unknown as Record<string, unknown>) : undefined;
      },
      setState(state) {
        table?.setState(state as Partial<TableState>);
      },
      resetState() {
        table?.setState(baselineState);
      },
      destroy() {
        loader.destroy();
        table?.destroy();
        table = null;
      },
    };
  },
};

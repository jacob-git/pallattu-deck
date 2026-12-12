import { describe, expect, it } from 'vitest';
import {
  DECK_CONFIG_VERSION,
  cloneConfig,
  createDefaultConfig,
  decodeConfigFromHash,
  encodeConfigToHash,
  parseDeckConfig,
  serializeDeckConfig,
  validateDeckConfig,
} from '../src/core/config.js';
import { PallattuDeck } from '../src/core/deck.js';
import type { DeckConfig } from '../src/core/types.js';

function makeRichSupportedConfig(): DeckConfig {
  return createDefaultConfig({
    id: 'sales-analytics-v1',
    title: 'Quarterly Sales',
    theme: 'dark',
    filterControls: [
      { id: 'fc-region', datasetId: 'sales', field: 'region', label: 'Region', kind: 'multiSelect' },
      { id: 'fc-rev', datasetId: 'sales', field: 'revenue', label: 'Revenue', kind: 'range' },
    ],
    filters: [
      { id: 'fc-region', datasetId: 'sales', field: 'region', operator: 'in', value: ['North', 'West'] },
    ],
    widgets: [
      {
        id: 'chart-1',
        type: 'chart',
        title: 'Revenue by Region',
        position: { x: 0, y: 0, w: 6, h: 4, minW: 3, minH: 2 },
        query: {
          datasetId: 'sales',
          computedFields: [{ as: 'unitPrice', op: 'div', left: 'revenue', right: 'units' }],
          filters: [{ field: 'revenue', operator: 'gte', value: 1000 }],
          groupBy: ['region'],
          aggregations: [{ field: 'revenue', op: 'sum', as: 'totalRevenue' }],
          sort: [{ field: 'totalRevenue', direction: 'desc' }],
          limit: 10,
          offset: 0,
        },
        options: {
          chartType: 'bar',
          xField: 'region',
          yField: 'totalRevenue',
          valueFormat: { style: 'currency', currency: 'USD' },
          referenceLine: { value: 50000, label: 'Target' },
          showLegend: false,
          showGrid: true,
        },
      },
      {
        id: 'table-1',
        type: 'table',
        title: 'Orders',
        position: { x: 6, y: 0, w: 6, h: 4 },
        datasetId: 'sales',
        options: {
          rowHeight: 36,
          searchable: true,
          columnFilters: true,
          selectable: true,
          columns: [{ key: 'id', label: 'Order ID' }, { key: 'revenue', label: 'Revenue' }],
        },
      },
      {
        id: 'custom-1',
        type: 'custom-badge',
        title: 'Custom Widget',
        position: { x: 0, y: 4, w: 4, h: 2 },
        options: {
          arbitraryNested: { threshold: 99, tags: ['ops', 'live'] },
          customFlag: true,
        },
      },
    ],
  });
}

describe('DeckConfig persistence contract', () => {
  it('creates a valid default config', () => {
    const config = createDefaultConfig({ title: 'Sales' });
    expect(config.version).toBe(DECK_CONFIG_VERSION);
    expect(config.title).toBe('Sales');
    expect(config.layout.columns).toBe(12);
    expect(validateDeckConfig(config)).toEqual({ valid: true, errors: [] });
  });

  it('round-trips a full supported config with nested queries, filters, and custom widgets', () => {
    const original = makeRichSupportedConfig();
    const json = serializeDeckConfig(original);
    const parsed = parseDeckConfig(json);
    expect(parsed).toEqual(original);
  });

  it('distinguishes cloneConfig() from JSON serialization for functions and dates', () => {
    const formatter = (v: number) => `$${v}`;
    const createdAt = new Date('2026-03-15T00:00:00.000Z');
    const original = createDefaultConfig({
      id: 'fn-date-test',
      filters: [{ field: 'orderDate', operator: 'gte', value: createdAt }],
      widgets: [
        {
          id: 'w1',
          type: 'kpi',
          title: 'Revenue',
          position: { x: 0, y: 0, w: 4, h: 2 },
          options: { formatValue: formatter, valueFormat: 'currency' },
        },
      ],
    });

    // In-memory clone preserves functions and Date instances.
    const cloned = cloneConfig(original);
    expect(cloned.widgets[0]?.options?.formatValue).toBe(formatter);
    expect(cloned.filters[0]?.value).toBeInstanceOf(Date);
    expect((cloned.filters[0]?.value as Date).toISOString()).toBe('2026-03-15T00:00:00.000Z');

    // JSON persistence drops functions and converts Dates to ISO strings.
    const parsed = parseDeckConfig(serializeDeckConfig(original));
    expect(parsed.widgets[0]?.options?.formatValue).toBeUndefined();
    expect(parsed.widgets[0]?.options?.valueFormat).toBe('currency');
    expect(parsed.filters[0]?.value).toBe('2026-03-15T00:00:00.000Z');
  });

  it('rejects unsupported, missing, or non-integer config versions clearly', () => {
    const missing = { ...createDefaultConfig(), version: undefined };
    const missingRes = validateDeckConfig(missing);
    expect(missingRes.valid).toBe(false);
    expect(missingRes.errors[0]).toMatch(/missing config version/);

    const future = { ...createDefaultConfig(), version: 2 };
    const futureRes = validateDeckConfig(future);
    expect(futureRes.valid).toBe(false);
    expect(futureRes.errors[0]).toMatch(/unsupported config version 2/);

    const floatVer = { ...createDefaultConfig(), version: 1.5 };
    const floatRes = validateDeckConfig(floatVer);
    expect(floatRes.valid).toBe(false);
    expect(floatRes.errors[0]).toMatch(/must be an integer/);
  });

  it('rejects duplicate widget IDs and non-finite or invalid geometry', () => {
    const invalid = {
      version: 1,
      id: 'bad',
      title: 'Bad',
      layout: { columns: 12, rowHeight: Number.POSITIVE_INFINITY, gap: Number.NaN },
      widgets: [
        { id: 'dup', type: 'text', title: 'A', position: { x: 0, y: 0, w: 4, h: 2 } },
        {
          id: 'dup',
          type: 'text',
          title: 'B',
          position: { x: -1, y: Number.NaN, w: 0, h: Number.POSITIVE_INFINITY, minW: 0 },
        },
      ],
      filters: [],
    };

    const result = validateDeckConfig(invalid);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('layout.rowHeight'),
        expect.stringContaining('layout.gap'),
        expect.stringContaining('widgets[1].id: duplicate widget id "dup"'),
        expect.stringContaining('widgets[1].position.x'),
        expect.stringContaining('widgets[1].position.y'),
        expect.stringContaining('widgets[1].position.w'),
        expect.stringContaining('widgets[1].position.h'),
        expect.stringContaining('widgets[1].position.minW'),
      ])
    );

    expect(() => serializeDeckConfig(invalid as unknown as DeckConfig)).toThrow(/Invalid DeckConfig/);
  });

  it('validates nested queries, filters, filterControls, and built-in widget options with paths', () => {
    const malformed = {
      version: 1,
      id: 'nested-bad',
      title: 'Nested Bad',
      layout: { columns: 12, rowHeight: 72, gap: 12 },
      filters: [
        { field: 'region', operator: 'in', value: 'North' },
        { field: 'revenue', operator: 'between', value: [100] },
        { field: '', operator: 'bogus', value: 1 },
      ],
      filterControls: [
        { id: 'fc1', datasetId: 'sales', field: 'region', kind: 'invalidKind' },
        { id: 'fc1', datasetId: '', field: 'category' },
      ],
      widgets: [
        {
          id: 'w-chart',
          type: 'chart',
          title: 'Bad Chart',
          position: { x: 0, y: 0, w: 6, h: 4 },
          query: {
            datasetId: '',
            computedFields: [{ as: 'margin' }],
            aggregations: [{ field: 'revenue', op: 'median' }],
            sort: [{ field: 'revenue', direction: 'up' }],
            limit: -5,
          },
          options: {
            chartType: 'unknownChartType',
            valueFormat: 'hex',
            referenceLine: { value: Number.NaN },
          },
        },
        {
          id: 'w-table',
          type: 'table',
          title: 'Bad Table',
          position: { x: 6, y: 0, w: 6, h: 4 },
          options: {
            rowHeight: 0,
            columns: [{ key: '' }],
          },
        },
      ],
    };

    const result = validateDeckConfig(malformed);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('filters[0].value'),
        expect.stringContaining('filters[1].value'),
        expect.stringContaining('filters[2].field'),
        expect.stringContaining('filters[2].operator'),
        expect.stringContaining('filterControls[0].kind'),
        expect.stringContaining('filterControls[1].id: duplicate filter control id'),
        expect.stringContaining('filterControls[1].datasetId'),
        expect.stringContaining('widgets[0].query.datasetId'),
        expect.stringContaining('widgets[0].query.computedFields[0]'),
        expect.stringContaining('widgets[0].query.aggregations[0].op'),
        expect.stringContaining('widgets[0].query.sort[0].direction'),
        expect.stringContaining('widgets[0].query.limit'),
        expect.stringContaining('widgets[0].options.chartType'),
        expect.stringContaining('widgets[0].options.valueFormat'),
        expect.stringContaining('widgets[0].options.referenceLine.value'),
        expect.stringContaining('widgets[1].options.rowHeight'),
        expect.stringContaining('widgets[1].options.columns[0].key'),
      ])
    );
  });

  it('throws on malformed JSON in parseDeckConfig', () => {
    expect(() => parseDeckConfig('{not-json')).toThrow(/Invalid DeckConfig JSON/);
  });

  it('encodes config only in URL hash and restores cleanly when datasets are supplied separately', () => {
    const config = makeRichSupportedConfig();
    const hash = encodeConfigToHash(config);
    expect(hash.startsWith('#deck=')).toBe(true);
    expect(decodeConfigFromHash('#invalid')).toBeNull();

    const decoded = decodeConfigFromHash(hash);
    expect(decoded).toEqual(config);

    // Supply datasets separately into a fresh deck instance and verify queries + filters work.
    const deck = new PallattuDeck({
      config: decoded!,
      datasets: [
        {
          id: 'sales',
          rows: [
            { id: '1', region: 'North', revenue: 40000, units: 10 },
            { id: '2', region: 'South', revenue: 25000, units: 5 },
            { id: '3', region: 'West', revenue: 30000, units: 6 },
          ],
        },
      ],
    });

    const chartWidget = deck.exportConfig().widgets[0]!;
    const result = deck.query(chartWidget.query!);
    // Active top-level filter restricts region to ['North', 'West'].
    expect(result.rows.map((r) => r.region)).toEqual(['North', 'West']);
  });

  it('validates per-series styling, marker config, and selective dataLabels options', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets[0]!.options = {
      ...valid.widgets[0]!.options,
      chartType: 'line',
      dataLabels: { show: 'last', position: 'right', avoidOverlap: true, showSeriesName: true },
      series: [
        {
          key: 'actual',
          label: 'Actuals',
          lineStyle: 'solid',
          strokeWidth: 2.5,
          marker: { shape: 'circle', size: 4, hollow: false },
          dataLabels: 'last',
        },
        {
          key: 'forecast',
          label: 'Forecast',
          lineStyle: 'dashed',
          strokeDasharray: '7 4',
          opacity: 0.9,
          areaOpacity: 0.2,
          marker: { shape: 'diamond', size: 5, hollow: true },
        },
      ],
    };
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.widgets[0]!.options = {
      ...invalid.widgets[0]!.options,
      dataLabels: { show: 'bogusMode', position: 'diagonal', offset: -5 },
      series: [
        {
          key: 'forecast',
          lineStyle: 'zig-zag',
          strokeWidth: 0,
          opacity: 1.5,
          marker: { shape: 'star', size: -2 },
        },
      ],
    };
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.dataLabels.show'),
        expect.stringContaining('widgets[0].options.dataLabels.position'),
        expect.stringContaining('widgets[0].options.dataLabels.offset'),
        expect.stringContaining('widgets[0].options.series[0].lineStyle'),
        expect.stringContaining('widgets[0].options.series[0].strokeWidth'),
        expect.stringContaining('widgets[0].options.series[0].opacity'),
        expect.stringContaining('widgets[0].options.series[0].marker.shape'),
        expect.stringContaining('widgets[0].options.series[0].marker.size'),
      ])
    );
  });

  it('validates small multiples facet options on chart widgets', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets[0]!.options = {
      ...valid.widgets[0]!.options,
      chartType: 'line',
      facet: {
        field: 'region',
        values: ['North', 'South', 'East', 'West'],
        columns: 2,
        yScale: 'shared',
        xScale: 'shared',
        gap: 16,
        emptyMessage: 'No records',
      },
    };
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.widgets[0]!.options = {
      ...invalid.widgets[0]!.options,
      chartType: 'line',
      facet: {
        field: '',
        values: ['North', 42],
        columns: 0,
        yScale: 'relative',
        xScale: 'fixed',
        gap: -4,
      },
    };
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.facet.field'),
        expect.stringContaining('widgets[0].options.facet.values'),
        expect.stringContaining('widgets[0].options.facet.columns'),
        expect.stringContaining('widgets[0].options.facet.yScale'),
        expect.stringContaining('widgets[0].options.facet.xScale'),
        expect.stringContaining('widgets[0].options.facet.gap'),
      ])
    );
  });

  it('validates series interval and errorBar options on chart widgets', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets[0]!.options = {
      ...valid.widgets[0]!.options,
      chartType: 'combo',
      series: [
        {
          key: 'measured',
          type: 'bar',
          interval: {
            lowerField: 'measuredLow',
            upperField: 'measuredHigh',
            style: 'errorBar',
            strokeWidth: 2,
            capWidth: 10,
            label: '+/- 1 SD',
          },
        },
        {
          key: 'forecast',
          type: 'line',
          interval: {
            lowerField: 'forecastLow',
            upperField: 'forecastHigh',
            style: 'band',
            opacity: 0.2,
            connectNulls: false,
            label: '90% CI',
          },
        },
      ],
    };
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.widgets[0]!.options = {
      ...invalid.widgets[0]!.options,
      chartType: 'line',
      series: [
        {
          key: 'forecast',
          interval: {
            lowerField: '',
            upperField: 123,
            style: 'ribbon',
            opacity: 1.5,
            strokeWidth: 0,
            capWidth: -3,
          },
        },
      ],
    };
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.series[0].interval.lowerField'),
        expect.stringContaining('widgets[0].options.series[0].interval.upperField'),
        expect.stringContaining('widgets[0].options.series[0].interval.style'),
        expect.stringContaining('widgets[0].options.series[0].interval.opacity'),
        expect.stringContaining('widgets[0].options.series[0].interval.strokeWidth'),
        expect.stringContaining('widgets[0].options.series[0].interval.capWidth'),
      ])
    );
  });

  it('validates pointSelection options on chart widgets', () => {
    const validBool = makeRichSupportedConfig();
    validBool.widgets[0]!.options = {
      ...validBool.widgets[0]!.options,
      chartType: 'scatter',
      pointSelection: true,
    };
    expect(validateDeckConfig(validBool)).toEqual({ valid: true, errors: [] });

    const validObj = makeRichSupportedConfig();
    validObj.widgets[0]!.options = {
      ...validObj.widgets[0]!.options,
      chartType: 'scatter',
      pointSelection: { enabled: true, mode: 'both', keyField: 'id' },
    };
    expect(validateDeckConfig(validObj)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.widgets[0]!.options = {
      ...invalid.widgets[0]!.options,
      chartType: 'scatter',
      pointSelection: { enabled: 'yes', mode: 'marquee', keyField: '' },
    };
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.pointSelection.enabled'),
        expect.stringContaining('widgets[0].options.pointSelection.mode'),
        expect.stringContaining('widgets[0].options.pointSelection.keyField'),
      ])
    );
  });

  it('validates streaming options on chart widgets', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets[0]!.options = {
      ...valid.widgets[0]!.options,
      chartType: 'line',
      streaming: { maxPoints: 250, viewportPolicy: 'follow', keyField: 'id' },
    };
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.widgets[0]!.options = {
      ...invalid.widgets[0]!.options,
      chartType: 'line',
      streaming: { maxPoints: 0, viewportPolicy: 'jump', keyField: '' },
    };
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.streaming.maxPoints'),
        expect.stringContaining('widgets[0].options.streaming.viewportPolicy'),
        expect.stringContaining('widgets[0].options.streaming.keyField'),
      ])
    );
  });

  it('validates funnel chartType and options on chart widgets', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets[0]!.options = {
      ...valid.widgets[0]!.options,
      chartType: 'funnel',
      funnel: {
        stageOrder: ['Signup', 'Verified', 'Trial', 'Checkout', 'Payment'],
        recordsField: 'accounts',
        showConnectors: true,
        showConversion: true,
        showOverallConversion: true,
      },
    };
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.widgets[0]!.options = {
      ...invalid.widgets[0]!.options,
      chartType: 'funnel',
      funnel: {
        stageOrder: ['Signup', ''],
        recordsField: '',
        showConnectors: 'yes',
        showConversion: 123,
      },
    };
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.funnel.stageOrder'),
        expect.stringContaining('widgets[0].options.funnel.recordsField'),
        expect.stringContaining('widgets[0].options.funnel.showConnectors'),
        expect.stringContaining('widgets[0].options.funnel.showConversion'),
      ])
    );
  });

  it('validates treemap chartType and hierarchy, size, and color options on chart widgets', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets[0]!.options = {
      ...valid.widgets[0]!.options,
      chartType: 'treemap',
      treemap: {
        hierarchyFields: ['category', 'product'],
        sizeField: 'revenue',
        colorField: 'margin',
        colorScale: 'diverging',
        colorDomain: [0, 0.6],
        showGroupHeaders: true,
        showColorLegend: true,
        tilePadding: 3,
      },
    };
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.widgets[0]!.options = {
      ...invalid.widgets[0]!.options,
      chartType: 'treemap',
      treemap: {
        hierarchyFields: ['category', ''],
        sizeField: '',
        colorField: '',
        colorScale: 'rainbow',
        colorDomain: [0.5, 0.2],
        showGroupHeaders: 'yes',
        tilePadding: 40,
      },
    };
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.treemap.hierarchyFields'),
        expect.stringContaining('widgets[0].options.treemap.sizeField'),
        expect.stringContaining('widgets[0].options.treemap.colorField'),
        expect.stringContaining('widgets[0].options.treemap.colorScale'),
        expect.stringContaining('widgets[0].options.treemap.colorDomain'),
        expect.stringContaining('widgets[0].options.treemap.showGroupHeaders'),
        expect.stringContaining('widgets[0].options.treemap.tilePadding'),
      ])
    );
  });

  it('validates stackedArea and normalizedStackedArea chart types on chart widgets', () => {
    const absCfg = makeRichSupportedConfig();
    absCfg.widgets[0]!.options = {
      ...absCfg.widgets[0]!.options,
      chartType: 'stackedArea',
    };
    expect(validateDeckConfig(absCfg)).toEqual({ valid: true, errors: [] });

    const normCfg = makeRichSupportedConfig();
    normCfg.widgets[0]!.options = {
      ...normCfg.widgets[0]!.options,
      chartType: 'normalizedStackedArea',
    };
    expect(validateDeckConfig(normCfg)).toEqual({ valid: true, errors: [] });
  });

  it('validates bullet chartType and performance band options on chart widgets', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets[0]!.options = {
      chartType: 'bullet',
      xField: 'region',
      yField: 'actual',
      valueFormat: 'currency',
      bullet: {
        targetField: 'target',
        subtitleField: 'segment',
        min: 0,
        max: 1200000,
        showBandLegend: true,
        showValueLabels: true,
        bands: [
          { label: 'Below Plan', max: 600000 },
          { label: 'On Track', max: 950000 },
          { label: 'Strong', max: 1200000 },
        ],
      },
    };
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.widgets[0]!.options = {
      chartType: 'bullet',
      bullet: {
        targetField: '',
        min: 100,
        max: 50,
        showBandLegend: 'yes',
        bands: [{ label: '', max: 'bad' }],
      },
    };
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.bullet.targetField'),
        expect.stringContaining('widgets[0].options.bullet.max'),
        expect.stringContaining('widgets[0].options.bullet.showBandLegend'),
        expect.stringContaining('widgets[0].options.bullet.bands[0].label'),
        expect.stringContaining('widgets[0].options.bullet.bands[0].max'),
      ])
    );
  });

  it('validates gantt chartType and timeline options on chart widgets', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets[0]!.options = {
      chartType: 'gantt',
      xField: 'task',
      gantt: {
        startField: 'start',
        endField: 'end',
        groupField: 'phase',
        progressField: 'progress',
        todayLine: '2026-03-08T00:00:00Z',
        showProgress: true,
        showDurationLabels: true,
        showLegend: true,
      },
    };
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.widgets[0]!.options = {
      chartType: 'gantt',
      gantt: {
        startField: '',
        showProgress: 'yes',
        todayLine: '',
      },
    };
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.gantt.startField'),
        expect.stringContaining('widgets[0].options.gantt.showProgress'),
        expect.stringContaining('widgets[0].options.gantt.todayLine'),
      ])
    );
  });

  it('validates configurable dashboard actions, target pages, parameter mappings, and reset behaviors', () => {
    const valid = makeRichSupportedConfig();
    valid.pages = [
      { id: 'overview', title: 'Overview' },
      { id: 'order-detail', title: 'Order Detail' },
    ];
    valid.activePageId = 'overview';
    valid.actions = [
      {
        id: 'drill-orders',
        label: 'Open Order Detail',
        sourceWidgetId: 'w-chart',
        trigger: 'select',
        kind: 'navigatePage',
        targetPageId: 'order-detail',
        parameterMappings: [
          { sourceField: 'quarter', targetField: 'quarter', operator: 'eq' },
        ],
        filterScope: 'dataset',
        targetDatasetId: 'sales',
        resetBehavior: 'restoreOrigin',
      },
    ];
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.pages = [{ id: 'overview', title: 'Overview' }];
    invalid.actions = [
      {
        id: 'dup',
        sourceWidgetId: 'w-chart',
        trigger: 'hover' as never,
        kind: 'navigatePage',
        targetPageId: 'missing-page',
        parameterMappings: [{ sourceField: '', targetField: '', operator: 'badOp' as never }],
        filterScope: 'unknown' as never,
        resetBehavior: 'wipeEverything' as never,
      },
      {
        id: 'dup',
        sourceWidgetId: '',
        trigger: 'select',
        kind: 'filter',
      },
    ];
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('actions[0].trigger'),
        expect.stringContaining('actions[0].targetPageId'),
        expect.stringContaining('actions[0].parameterMappings[0].sourceField'),
        expect.stringContaining('actions[0].parameterMappings[0].targetField'),
        expect.stringContaining('actions[0].parameterMappings[0].operator'),
        expect.stringContaining('actions[0].filterScope'),
        expect.stringContaining('actions[0].resetBehavior'),
        expect.stringContaining('actions[1].id: duplicate action id "dup"'),
        expect.stringContaining('actions[1].sourceWidgetId'),
      ])
    );
  });

  it('validates named views / bookmarks, widgetStates maps, scopes, and activeBookmarkId', () => {
    const valid = makeRichSupportedConfig();
    valid.pages = [
      { id: 'overview', title: 'National Overview' },
      { id: 'exceptions', title: 'Regional Exceptions' },
    ];
    valid.activePageId = 'exceptions';
    valid.activeBookmarkId = 'bm-exceptions';
    valid.bookmarks = [
      {
        id: 'bm-national',
        name: 'National Overview',
        activePageId: 'overview',
        filters: [],
        widgetStates: {},
      },
      {
        id: 'bm-exceptions',
        name: 'Regional Exceptions',
        activePageId: 'exceptions',
        filters: [{ id: 'f1', field: 'region', operator: 'eq', value: 'EMEA' }],
        widgetStates: {
          'w-table': { searchQuery: 'Delayed', sorts: [{ key: 'revenue', direction: 'desc' }] },
        },
        scope: { includePage: true, includeFilters: true, includeWidgetStates: true },
      },
    ];
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.pages = [{ id: 'overview', title: 'National Overview' }];
    invalid.activeBookmarkId = 'missing-bm';
    invalid.bookmarks = [
      {
        id: 'dup-bm',
        name: '',
        activePageId: 'missing-page',
        filters: 'bad' as never,
        widgetStates: { w1: 'not-object' as never },
        scope: { includeFilters: 'yes' as never },
      },
      {
        id: 'dup-bm',
        name: 'Duplicate',
        filters: [],
      },
    ];
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('bookmarks[0].name'),
        expect.stringContaining('bookmarks[0].activePageId'),
        expect.stringContaining('bookmarks[0].filters'),
        expect.stringContaining('bookmarks[0].widgetStates.w1'),
        expect.stringContaining('bookmarks[0].scope.includeFilters'),
        expect.stringContaining('bookmarks[1].id: duplicate bookmark id "dup-bm"'),
        expect.stringContaining('activeBookmarkId: unknown bookmark id "missing-bm"'),
      ])
    );
  });

  it('validates typed parameters, parameterValues, visibleWhen, conditionalPresentation, and $param tokens', () => {
    const valid = makeRichSupportedConfig();
    valid.parameters = [
      {
        id: 'metric',
        label: 'Metric',
        type: 'string',
        defaultValue: 'revenue',
        allowedValues: [
          { value: 'revenue', label: 'Revenue' },
          { value: 'margin', label: 'Gross Margin' },
        ],
      },
      {
        id: 'target',
        label: 'Target',
        type: 'number',
        defaultValue: 180000,
        min: 50000,
        max: 500000,
        step: 10000,
      },
      {
        id: 'showDetail',
        label: 'Show Detail',
        type: 'boolean',
        defaultValue: false,
      },
    ];
    valid.parameterValues = {
      metric: 'margin',
      target: 220000,
      showDetail: true,
    };
    valid.widgets[0]!.visibleWhen = {
      match: 'and',
      rules: [
        { parameterId: 'showDetail', operator: 'isTrue' },
        { parameterId: 'target', operator: 'gte', value: 100000 },
      ],
    };
    valid.widgets[0]!.options = {
      ...valid.widgets[0]!.options,
      referenceLine: { value: '$param.target', label: 'Target' },
    };
    valid.widgets[0]!.conditionalPresentation = [
      {
        id: 'margin-tone',
        when: { parameterId: 'metric', operator: 'eq', value: 'margin' },
        title: 'Margin Overview',
        options: { palette: 'emerald' },
        tone: 'positive',
      },
    ];
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.parameters = [
      {
        id: 'metric',
        label: 'Metric',
        type: 'string',
        defaultValue: 'profit',
        allowedValues: ['revenue', 'margin'],
      },
      {
        id: 'metric',
        label: '',
        type: 'number',
        defaultValue: 10,
        min: 100,
        max: 50,
        step: 0,
      },
    ];
    invalid.parameterValues = {
      unknownParam: 'abc',
      metric: 'cost',
    };
    invalid.widgets[0]!.visibleWhen = {
      parameterId: '',
      operator: 'bogusOp' as never,
    };
    invalid.widgets[0]!.conditionalPresentation = [
      {
        when: { parameterId: 'metric', operator: 'eq', value: 'margin' },
        tone: 'neon' as never,
      },
    ];
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('parameters[0].defaultValue'),
        expect.stringContaining('parameters[1].id: duplicate parameter id "metric"'),
        expect.stringContaining('parameters[1].label'),
        expect.stringContaining('parameters[1].max: must be >= min'),
        expect.stringContaining('parameters[1].step'),
        expect.stringContaining('parameterValues.unknownParam'),
        expect.stringContaining('parameterValues.metric'),
        expect.stringContaining('widgets[0].visibleWhen.parameterId'),
        expect.stringContaining('widgets[0].visibleWhen.operator'),
        expect.stringContaining('widgets[0].conditionalPresentation[0].tone'),
      ])
    );
  });

  it('validates sections, narrowLayout, pagination, and widget sectionId/pageBreakBefore', () => {
    const valid = makeRichSupportedConfig();
    valid.sections = [
      {
        id: 'sec-exec',
        title: 'Executive Summary',
        order: 0,
        collapsible: true,
        collapsed: false,
        pageBreakBefore: false,
      },
    ];
    valid.widgets[0]!.sectionId = 'sec-exec';
    valid.widgets[0]!.pageBreakBefore = true;
    valid.narrowLayout = [{ widgetId: valid.widgets[0]!.id, order: 0, h: 3, hidden: false }];
    valid.pagination = {
      pageSize: 'a4',
      orientation: 'landscape',
      repeatHeader: '{{title}} | Page {{page}} of {{pageCount}}',
      repeatFooter: 'Page {{page}}',
      maxRowsPerPage: 8,
      showPageNumbers: true,
    };
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.pages = [{ id: 'p1', title: 'Main' }];
    invalid.sections = [
      { id: 'sec-1', title: '', pageId: 'missing-page', collapsible: 'yes' as never },
      { id: 'sec-1', title: 'Dup', order: Number.NaN },
    ];
    invalid.widgets[0]!.sectionId = '';
    invalid.widgets[0]!.pageBreakBefore = 'yes' as never;
    invalid.narrowLayout = [
      { widgetId: 'w1', order: -1, h: 0, hidden: 'nope' as never },
      { widgetId: 'w1', order: 1 },
    ];
    invalid.pagination = {
      pageSize: 'tabloid' as never,
      orientation: 'diagonal' as never,
      maxRowsPerPage: 0,
      showPageNumbers: 'true' as never,
    };
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].sectionId'),
        expect.stringContaining('widgets[0].pageBreakBefore'),
        expect.stringContaining('sections[0].title'),
        expect.stringContaining('sections[0].pageId'),
        expect.stringContaining('sections[0].collapsible'),
        expect.stringContaining('sections[1].id: duplicate section id "sec-1"'),
        expect.stringContaining('sections[1].order'),
        expect.stringContaining('narrowLayout[0].order'),
        expect.stringContaining('narrowLayout[0].h'),
        expect.stringContaining('narrowLayout[0].hidden'),
        expect.stringContaining('narrowLayout[1].widgetId: duplicate widget id "w1"'),
        expect.stringContaining('pagination.pageSize'),
        expect.stringContaining('pagination.orientation'),
        expect.stringContaining('pagination.maxRowsPerPage'),
        expect.stringContaining('pagination.showPageNumbers'),
      ])
    );
  });

  it('validates Studio table widget workspace, editing, filter popover, and sparkline options', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets[0] = {
      id: 'tbl-ops',
      type: 'table',
      title: 'Operational Workspace Grid',
      position: { x: 0, y: 0, w: 12, h: 5 },
      query: { datasetId: 'sales' },
      options: {
        groupBy: ['region', 'category'],
        searchable: true,
        columnFilters: true,
        filterPopovers: true,
        headerMenus: true,
        columnDragReorder: true,
        rowDragReorder: true,
        selectable: true,
        editable: true,
        editMode: 'row',
        allowRowAdd: true,
        allowRowDelete: true,
        groupPanel: true,
        groupDisplayType: 'groupRows',
        groupIncludeFooter: true,
        groupDefaultExpanded: 1,
        sideBar: { panels: ['columns', 'filters', 'pivot'], defaultPanel: 'columns', position: 'right' },
        statusBar: { showRowCount: true, showFilteredCount: true, showSelectedCount: true, showAggregations: true },
        pinnedTotals: true,
        pinnedBottomRows: [{ region: 'Target', revenue: 50000 }],
        enableCellChangeFlash: true,
        pivotable: true,
        density: 'compact',
        pagination: { pageSize: 25, pageSizeOptions: [10, 25, 50] },
        columns: [
          { key: 'region', label: 'Region', filterType: 'set', headerTooltip: 'Sales territory', wrapHeaderText: true, headerMenu: true },
          { key: 'category', label: 'Category', editor: 'autocomplete' },
          { key: 'revenue', label: 'Revenue', enableCellChangeFlash: true },
          { key: 'trend', label: 'Trend', sparkline: { type: 'area', fillOpacity: 0.25, height: 22 } },
        ],
        conditionalFormats: [
          {
            id: 'cf-high-rev',
            kind: 'highlight',
            columnKey: 'revenue',
            operator: 'gte',
            value: 50000,
            style: { backgroundColor: '#dcfce7', textColor: '#14532d', bold: true },
          },
          {
            id: 'cf-rev-icons',
            kind: 'iconSet',
            columnKey: 'revenue',
            iconSet: 'arrows',
          },
        ],
      },
    };
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const reopened = parseDeckConfig(serializeDeckConfig(valid));
    expect(reopened.widgets[0]?.options?.editMode).toBe('row');
    expect(reopened.widgets[0]?.options?.groupBy).toEqual(['region', 'category']);
    expect(reopened.widgets[0]?.options?.conditionalFormats).toHaveLength(2);

    const invalid = makeRichSupportedConfig();
    invalid.widgets[0] = {
      id: 'tbl-bad',
      type: 'table',
      title: 'Invalid Grid',
      position: { x: 0, y: 0, w: 12, h: 5 },
      query: { datasetId: 'sales' },
      options: {
        groupBy: ['region', ''] as unknown as string[],
        filterPopovers: 'yes' as unknown as boolean,
        editMode: 'inline' as unknown as string,
        groupDisplayType: 'split' as unknown as string,
        groupDefaultExpanded: 1.5,
        sideBar: { panels: ['bogus' as never], position: 'top' as never },
        statusBar: { showRowCount: 'true' as never },
        pinnedBottomRows: ['not-an-object' as never],
        columns: [
          { key: 'revenue', filterType: 'fuzzy' as never, editor: 'richtext' as never, sparkline: { type: 'pie' as never, fillOpacity: 2 } },
        ],
        conditionalFormats: [
          { id: '', kind: 'bogus', columnKey: '' },
          { id: 'c2', kind: 'colorScale', columnKey: 'revenue', colors: ['#fff'] },
        ],
      },
    };
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.groupBy[1]'),
        expect.stringContaining('widgets[0].options.filterPopovers'),
        expect.stringContaining('widgets[0].options.editMode'),
        expect.stringContaining('widgets[0].options.groupDisplayType'),
        expect.stringContaining('widgets[0].options.groupDefaultExpanded'),
        expect.stringContaining('widgets[0].options.sideBar.panels[0]'),
        expect.stringContaining('widgets[0].options.sideBar.position'),
        expect.stringContaining('widgets[0].options.statusBar.showRowCount'),
        expect.stringContaining('widgets[0].options.pinnedBottomRows[0]'),
        expect.stringContaining('widgets[0].options.columns[0].filterType'),
        expect.stringContaining('widgets[0].options.columns[0].editor'),
        expect.stringContaining('widgets[0].options.columns[0].sparkline.type'),
        expect.stringContaining('widgets[0].options.columns[0].sparkline.fillOpacity'),
        expect.stringContaining('widgets[0].options.conditionalFormats[0].id'),
        expect.stringContaining('widgets[0].options.conditionalFormats[0].kind'),
        expect.stringContaining('widgets[0].options.conditionalFormats[1].colors'),
      ])
    );
  });

  it('validates Studio sankey and geoMap options across serialize/parse round-trips', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets = [
      {
        id: 'w-sankey',
        type: 'chart',
        title: 'Channel Flow',
        position: { x: 0, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'sankey',
          sankey: {
            sourceField: 'source',
            targetField: 'target',
            valueField: 'value',
            nodeWidth: 18,
            nodePadding: 12,
            linkOpacity: 0.45,
            showValues: true,
          },
        },
      },
      {
        id: 'w-geo',
        type: 'chart',
        title: 'Global Revenue Map',
        position: { x: 6, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'geoMap',
          geoMap: {
            mode: 'choropleth',
            map: 'world',
            projection: 'mercator',
            regionField: 'region',
            valueField: 'revenue',
            colorScale: 'sequential',
            showLegend: true,
            showLabels: false,
            showDiagnostics: true,
          },
        },
      },
    ];
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const roundTrip = parseDeckConfig(serializeDeckConfig(valid));
    expect(roundTrip.widgets[0]?.options?.chartType).toBe('sankey');
    expect(roundTrip.widgets[1]?.options?.chartType).toBe('geoMap');

    valid.widgets.push({
      id: 'w-canvas',
      type: 'chart',
      title: 'Dense Scatter',
      position: { x: 0, y: 4, w: 12, h: 4 },
      query: { datasetId: 'sales' },
      options: {
        chartType: 'scatter',
        renderer: 'auto',
        canvasThreshold: 5000,
      },
    });
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.widgets = [
      {
        id: 'w-sankey-bad',
        type: 'chart',
        title: 'Bad Sankey',
        position: { x: 0, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'sankey',
          sankey: { nodeWidth: 0, linkOpacity: 1.5, showValues: 'yes' as never },
        },
      },
      {
        id: 'w-geo-bad',
        type: 'chart',
        title: 'Bad Geo',
        position: { x: 6, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'geoMap',
          renderer: 'webgl' as never,
          canvasThreshold: 0,
          geoMap: { mode: 'hexbin' as never, map: 'mars' as never, projection: 'ortho' as never, minPointRadius: -2 },
        },
      },
    ];
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.sankey.nodeWidth'),
        expect.stringContaining('widgets[0].options.sankey.linkOpacity'),
        expect.stringContaining('widgets[0].options.sankey.showValues'),
        expect.stringContaining('widgets[1].options.renderer'),
        expect.stringContaining('widgets[1].options.canvasThreshold'),
        expect.stringContaining('widgets[1].options.geoMap.mode'),
        expect.stringContaining('widgets[1].options.geoMap.map'),
        expect.stringContaining('widgets[1].options.geoMap.projection'),
        expect.stringContaining('widgets[1].options.geoMap.minPointRadius'),
      ])
    );
  });

  it('validates horizontalStackedBar, horizontalNormalizedStackedBar, divergingBar, and curve options', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets = [
      {
        id: 'w-hstacked',
        type: 'chart',
        title: 'Horizontal Stacked',
        position: { x: 0, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'horizontalStackedBar',
          xField: 'region',
          series: [{ key: 'platform' }, { key: 'analytics' }],
        },
      },
      {
        id: 'w-hnorm',
        type: 'chart',
        title: 'Horizontal Normalized',
        position: { x: 6, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'horizontalNormalizedStackedBar',
          xField: 'region',
        },
      },
      {
        id: 'w-diverging',
        type: 'chart',
        title: 'Sentiment Tornado',
        position: { x: 0, y: 4, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'divergingBar',
          xField: 'feature',
          divergingBar: {
            leftSeries: ['detractors'],
            rightSeries: ['promoters'],
            symmetricAxis: true,
            showCenterAxis: true,
            showValueLabels: false,
            formatLeftAbsolute: true,
          },
        },
      },
      {
        id: 'w-smooth-line',
        type: 'chart',
        title: 'Smooth & Step Line',
        position: { x: 6, y: 4, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'line',
          xField: 'month',
          curve: 'smooth',
          series: [{ key: 'revenue', curve: 'stepAfter' }],
        },
      },
    ];
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const roundTrip = parseDeckConfig(serializeDeckConfig(valid));
    expect(roundTrip.widgets[2]?.options?.chartType).toBe('divergingBar');
    expect(roundTrip.widgets[2]?.options?.divergingBar).toEqual({
      leftSeries: ['detractors'],
      rightSeries: ['promoters'],
      symmetricAxis: true,
      showCenterAxis: true,
      showValueLabels: false,
      formatLeftAbsolute: true,
    });
    expect(roundTrip.widgets[3]?.options?.curve).toBe('smooth');

    const invalid = makeRichSupportedConfig();
    invalid.widgets = [
      {
        id: 'w-bad-div',
        type: 'chart',
        title: 'Bad Diverging',
        position: { x: 0, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'divergingBar',
          curve: 'cubicCatmull' as never,
          series: [{ key: 'a', curve: 'spline' as never }],
          divergingBar: {
            leftSeries: [''] as never,
            symmetricAxis: 'yes' as never,
            showValueLabels: 1 as never,
          },
        },
      },
    ];
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.curve'),
        expect.stringContaining('widgets[0].options.series[0].curve'),
        expect.stringContaining('widgets[0].options.divergingBar.leftSeries'),
        expect.stringContaining('widgets[0].options.divergingBar.symmetricAxis'),
        expect.stringContaining('widgets[0].options.divergingBar.showValueLabels'),
      ])
    );
  });

  it('validates gauge and radar widget options and round-trips through JSON', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets = [
      {
        id: 'w-gauge',
        type: 'chart',
        title: 'SLA Gauge',
        position: { x: 0, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'gauge',
          xField: 'metric',
          yField: 'score',
          gauge: {
            min: 0,
            max: 100,
            target: 85,
            startAngle: -180,
            endAngle: 0,
            showNeedle: true,
            bands: [
              { label: 'Risk', max: 50, color: '#ef4444' },
              { label: 'Target', max: 100, color: '#10b981' },
            ],
          },
        },
      },
      {
        id: 'w-radar',
        type: 'chart',
        title: 'Capability Radar',
        position: { x: 6, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'radar',
          xField: 'dimension',
          radar: {
            gridShape: 'circle',
            levels: 5,
            min: 0,
            max: 100,
            fillOpacity: 0.25,
            showMarkers: true,
            showLevelLabels: true,
          },
        },
      },
    ];
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const roundTrip = parseDeckConfig(serializeDeckConfig(valid));
    expect(roundTrip.widgets[0]?.options?.chartType).toBe('gauge');
    expect((roundTrip.widgets[0]?.options?.gauge as { target?: number })?.target).toBe(85);
    expect(roundTrip.widgets[1]?.options?.chartType).toBe('radar');
    expect((roundTrip.widgets[1]?.options?.radar as { gridShape?: string })?.gridShape).toBe('circle');

    const invalid = makeRichSupportedConfig();
    invalid.widgets = [
      {
        id: 'w-gauge-bad',
        type: 'chart',
        title: 'Bad Gauge',
        position: { x: 0, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'gauge',
          gauge: {
            min: 100,
            max: 50,
            startAngle: 0,
            endAngle: -180,
            showNeedle: 'yes' as never,
            bands: [{ max: 'bad' as never }],
          },
        },
      },
      {
        id: 'w-radar-bad',
        type: 'chart',
        title: 'Bad Radar',
        position: { x: 6, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'radar',
          radar: {
            gridShape: 'hex' as never,
            levels: 1,
            fillOpacity: 1.5,
            showMarkers: 'no' as never,
          },
        },
      },
    ];
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.gauge.max'),
        expect.stringContaining('widgets[0].options.gauge.endAngle'),
        expect.stringContaining('widgets[0].options.gauge.showNeedle'),
        expect.stringContaining('widgets[0].options.gauge.bands[0].max'),
        expect.stringContaining('widgets[1].options.radar.gridShape'),
        expect.stringContaining('widgets[1].options.radar.levels'),
        expect.stringContaining('widgets[1].options.radar.fillOpacity'),
        expect.stringContaining('widgets[1].options.radar.showMarkers'),
      ])
    );
  });

  it('validates dumbbell and calendarHeatmap widget options and round-trips through JSON', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets = [
      {
        id: 'w-dumbbell',
        type: 'chart',
        title: 'Adoption Dumbbell',
        position: { x: 0, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'dumbbell',
          xField: 'region',
          dumbbell: {
            startField: 'q1',
            endField: 'q4',
            variant: 'rangeBar',
            sortBy: 'delta',
            colorByDirection: true,
            showDeltaLabels: true,
            dotRadius: 6,
          },
        },
      },
      {
        id: 'w-cal',
        type: 'chart',
        title: 'Activity Calendar',
        position: { x: 6, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'calendarHeatmap',
          xField: 'date',
          valueField: 'count',
          calendarHeatmap: {
            dateField: 'date',
            valueField: 'count',
            weekStart: 1,
            colorScale: 'diverging',
            colorDomain: [0, 20],
            cellGap: 3,
            showWeekdayLabels: true,
            showMonthLabels: true,
            showLegend: true,
          },
        },
      },
    ];
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const roundTrip = parseDeckConfig(serializeDeckConfig(valid));
    expect(roundTrip.widgets[0]?.options?.chartType).toBe('dumbbell');
    expect((roundTrip.widgets[0]?.options?.dumbbell as { variant?: string })?.variant).toBe('rangeBar');
    expect(roundTrip.widgets[1]?.options?.chartType).toBe('calendarHeatmap');
    expect((roundTrip.widgets[1]?.options?.calendarHeatmap as { weekStart?: number })?.weekStart).toBe(1);

    const invalid = makeRichSupportedConfig();
    invalid.widgets = [
      {
        id: 'w-db-bad',
        type: 'chart',
        title: 'Bad Dumbbell',
        position: { x: 0, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'dumbbell',
          dumbbell: {
            variant: 'lollipop' as never,
            sortBy: 'random' as never,
            dotRadius: 0,
            showDeltaLabels: 'yes' as never,
          },
        },
      },
      {
        id: 'w-cal-bad',
        type: 'chart',
        title: 'Bad Calendar',
        position: { x: 6, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'calendarHeatmap',
          calendarHeatmap: {
            weekStart: 2 as never,
            colorScale: 'rainbow' as never,
            colorDomain: [10, 5],
            cellGap: 25,
          },
        },
      },
    ];
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.dumbbell.variant'),
        expect.stringContaining('widgets[0].options.dumbbell.sortBy'),
        expect.stringContaining('widgets[0].options.dumbbell.dotRadius'),
        expect.stringContaining('widgets[0].options.dumbbell.showDeltaLabels'),
        expect.stringContaining('widgets[1].options.calendarHeatmap.weekStart'),
        expect.stringContaining('widgets[1].options.calendarHeatmap.colorScale'),
        expect.stringContaining('widgets[1].options.calendarHeatmap.colorDomain'),
        expect.stringContaining('widgets[1].options.calendarHeatmap.cellGap'),
      ])
    );
  });

  it('validates candlestick and sunburst widget options and round-trips through JSON', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets = [
      {
        id: 'w-candle',
        type: 'chart',
        title: 'Price OHLC',
        position: { x: 0, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'candlestick',
          xField: 'day',
          candlestick: {
            openField: 'open',
            highField: 'high',
            lowField: 'low',
            closeField: 'close',
            variant: 'ohlc',
            hollowUp: false,
            showLegend: true,
          },
        },
      },
      {
        id: 'w-sunburst',
        type: 'chart',
        title: 'Portfolio Sunburst',
        position: { x: 6, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'sunburst',
          sunburst: {
            hierarchyFields: ['division', 'product'],
            sizeField: 'revenue',
            innerRadiusRatio: 0.25,
            padAngle: 1,
            ringPadding: 3,
            showLabels: true,
            showCenterTotal: true,
          },
        },
      },
    ];
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const roundTrip = parseDeckConfig(serializeDeckConfig(valid));
    expect(roundTrip.widgets[0]?.options?.chartType).toBe('candlestick');
    expect((roundTrip.widgets[0]?.options?.candlestick as { variant?: string })?.variant).toBe('ohlc');
    expect(roundTrip.widgets[1]?.options?.chartType).toBe('sunburst');
    expect((roundTrip.widgets[1]?.options?.sunburst as { hierarchyFields?: string[] })?.hierarchyFields).toEqual([
      'division',
      'product',
    ]);

    const invalid = makeRichSupportedConfig();
    invalid.widgets = [
      {
        id: 'w-candle-bad',
        type: 'chart',
        title: 'Bad Candle',
        position: { x: 0, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'candlestick',
          candlestick: {
            variant: 'renko' as never,
            hollowUp: 'yes' as never,
            openField: '',
          },
        },
      },
      {
        id: 'w-sunburst-bad',
        type: 'chart',
        title: 'Bad Sunburst',
        position: { x: 6, y: 0, w: 6, h: 4 },
        query: { datasetId: 'sales' },
        options: {
          chartType: 'sunburst',
          sunburst: {
            hierarchyFields: [''] as never,
            innerRadiusRatio: 0.8,
            padAngle: 25,
            showCenterTotal: 'no' as never,
          },
        },
      },
    ];
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[0].options.candlestick.variant'),
        expect.stringContaining('widgets[0].options.candlestick.hollowUp'),
        expect.stringContaining('widgets[0].options.candlestick.openField'),
        expect.stringContaining('widgets[1].options.sunburst.hierarchyFields'),
        expect.stringContaining('widgets[1].options.sunburst.innerRadiusRatio'),
        expect.stringContaining('widgets[1].options.sunburst.padAngle'),
        expect.stringContaining('widgets[1].options.sunburst.showCenterTotal'),
      ])
    );
  });

  it('validates single-row selection, groupSelectsChildren, flex, column locks, and multi-tier columnGroups on table widgets', () => {
    const valid = makeRichSupportedConfig();
    valid.widgets[1]!.options = {
      ...valid.widgets[1]!.options,
      selectable: 'single',
      rowSelectionMode: 'single',
      groupSelectsChildren: true,
      columnGroups: [{ id: 'Metrics', label: 'Key Metrics', collapsible: true, defaultCollapsed: false }],
      columns: [
        { key: 'id', lockPosition: 'left', lockPinned: true, lockVisible: true },
        {
          key: 'revenue',
          group: ['Metrics', 'TopLine'],
          columnGroupShow: 'open',
          flex: 2,
        },
      ],
    };
    expect(validateDeckConfig(valid)).toEqual({ valid: true, errors: [] });

    const invalid = makeRichSupportedConfig();
    invalid.widgets[1]!.options = {
      selectable: 'bogus' as never,
      rowSelectionMode: 'multi' as never,
      groupSelectsChildren: 'yes' as never,
      columnGroups: [{ id: '' } as never],
      columns: [
        {
          key: 'revenue',
          group: [123] as never,
          columnGroupShow: 'sometimes' as never,
          flex: 0,
          lockPosition: 'center' as never,
          lockPinned: 'yes' as never,
          lockVisible: 'no' as never,
        },
      ],
    };
    const res = validateDeckConfig(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('widgets[1].options.selectable'),
        expect.stringContaining('widgets[1].options.rowSelectionMode'),
        expect.stringContaining('widgets[1].options.groupSelectsChildren'),
        expect.stringContaining('widgets[1].options.columnGroups[0].id'),
        expect.stringContaining('widgets[1].options.columns[0].group'),
        expect.stringContaining('widgets[1].options.columns[0].columnGroupShow'),
        expect.stringContaining('widgets[1].options.columns[0].flex'),
        expect.stringContaining('widgets[1].options.columns[0].lockPosition'),
        expect.stringContaining('widgets[1].options.columns[0].lockPinned'),
        expect.stringContaining('widgets[1].options.columns[0].lockVisible'),
      ])
    );
  });
});

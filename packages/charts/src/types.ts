export type ChartType =
  | 'bar'
  | 'stackedBar'
  | 'normalizedStackedBar'
  | 'horizontalBar'
  | 'line'
  | 'area'
  | 'stackedArea'
  | 'normalizedStackedArea'
  | 'combo'
  | 'pie'
  | 'donut'
  | 'scatter'
  | 'histogram'
  | 'bubble'
  | 'heatmap'
  | 'waterfall'
  | 'boxPlot'
  | 'funnel'
  | 'treemap'
  | 'bullet'
  | 'gantt'
  | 'sankey'
  | 'geoMap'
  | 'kpi';

export type AxisScaleType = 'category' | 'linear' | 'time' | 'log';

export type ChartDatum = Record<string, unknown>;

export interface AxisConfig {
  type?: AxisScaleType;
  title?: string;
  min?: number;
  max?: number;
  ticks?: number;
  timeZone?: string;
  valueFormat?: ValueFormatSpec;
  format?: (value: number | string) => string;
}

export type SeriesLineStyle = 'solid' | 'dashed' | 'dotted';

export type SeriesIntervalStyle = 'band' | 'errorBar' | 'both';

export interface SeriesIntervalConfig {
  /** Datum field containing the lower bound value for each point. */
  lowerField: string;
  /** Datum field containing the upper bound value for each point. */
  upperField: string;
  /** Visual style: shaded 'band' (default for line/area), 'errorBar' whiskers (default for bar/scatter), or 'both'. */
  style?: SeriesIntervalStyle;
  /** Optional fill/stroke color override (defaults to parent series color). */
  color?: string;
  /** Fill opacity for 'band' style (0 to 1, default 0.18). */
  opacity?: number;
  /** Stroke width for 'errorBar' stems/caps (default 1.5). */
  strokeWidth?: number;
  /** Cap width in pixels for 'errorBar' whiskers (default 8). */
  capWidth?: number;
  /** Bridge shaded bands across rows with missing bounds (defaults to series.connectNulls ?? false). */
  connectNulls?: boolean;
  /** Optional label shown in tooltips and accessible text (e.g. '90% CI' or '+/- 1 SD'). */
  label?: string;
}

export type SeriesMarkerShape =
  | 'circle'
  | 'square'
  | 'diamond'
  | 'triangle'
  | 'cross'
  | 'none';

export interface SeriesMarkerConfig {
  shape?: SeriesMarkerShape;
  size?: number;
  visible?: boolean;
  hollow?: boolean;
}

export type DataLabelMode =
  | 'none'
  | 'all'
  | 'last'
  | 'first'
  | 'firstAndLast'
  | 'minMax'
  | 'selected';

export type DataLabelPosition = 'auto' | 'top' | 'bottom' | 'right' | 'center';

export interface DataLabelContext {
  category: unknown;
  series: ChartSeries;
  value: number;
  index: number;
  pointCount: number;
  datum: ChartDatum;
  formattedValue: string;
}

export interface DataLabelConfig {
  show?: DataLabelMode | Array<number | string>;
  position?: DataLabelPosition;
  avoidOverlap?: boolean;
  offset?: number;
  showSeriesName?: boolean;
  format?: (ctx: DataLabelContext) => string;
  color?: string;
}

export interface ChartSeries {
  key: string;
  label?: string;
  color?: string;
  type?: 'bar' | 'line' | 'area';
  yAxis?: 'left' | 'right';
  connectNulls?: boolean;
  lineStyle?: SeriesLineStyle;
  strokeDasharray?: string;
  strokeWidth?: number;
  areaOpacity?: number;
  opacity?: number;
  marker?: SeriesMarkerShape | SeriesMarkerConfig;
  dataLabels?: DataLabelMode | DataLabelConfig;
  interval?: SeriesIntervalConfig;
}

export type FacetScaleMode = 'shared' | 'independent';

export interface ChartFacetConfig {
  /** Datum field used to split rows into panels (e.g. 'region'). */
  field: string;
  /** Optional explicit panel values in display order (enables deterministic ordering and empty panels). */
  values?: string[];
  /** Explicit column count (>= 1). When omitted, responsive columns (1 to 4) are chosen from width. */
  columns?: number;
  /** Shared vs. independent Y-axis domain across panels (default 'shared'). */
  yScale?: FacetScaleMode;
  /** Shared vs. independent X-axis domain across panels (default 'shared'). */
  xScale?: FacetScaleMode;
  /** Pixel gap between panels (default 14). */
  gap?: number;
  /** Optional custom formatter for panel headers. */
  formatTitle?: (value: string) => string;
  /** Optional empty-panel message (default 'No data'). */
  emptyMessage?: string;
}

export type ValueFormatName = 'compact' | 'number' | 'currency' | 'percent';

export interface ValueFormatObject {
  type: ValueFormatName;
  currency?: string;
  decimals?: number;
  locale?: string;
}

export type ValueFormatSpec = ValueFormatName | ValueFormatObject;

export interface ChartSelectEvent {
  field: string;
  value: unknown;
  seriesKey?: string;
  datum: ChartDatum;
  records?: ChartDatum[];
  facetField?: string;
  facetValue?: string;
}

export interface ChartDrillThroughEvent {
  field: string;
  value: unknown;
  seriesKey?: string;
  datum: ChartDatum;
  records?: ChartDatum[];
  chartType: ChartType;
  facetField?: string;
  facetValue?: string;
}

export interface ChartViewport {
  /** Normalized start position in [0, 1]. */
  start: number;
  /** Normalized end position in [0, 1]. */
  end: number;
}

export interface ChartRangeSelection {
  start: unknown;
  end: unknown;
  startIndex: number;
  endIndex: number;
  data: ChartDatum[];
}

export type ChartPointSelectionMode = 'click' | 'lasso' | 'both';

export interface ChartPointSelectionOptions {
  /** Enable noncontiguous multi-point selection (defaults to true when object is passed). */
  enabled?: boolean;
  /** Interaction mode: 'click' (toggle separate points), 'lasso' (freehand polygon), or 'both' (default). */
  mode?: ChartPointSelectionMode;
  /** Optional stable datum key field (e.g. 'id'). Falls back to datum index string when omitted. */
  keyField?: string;
}

export type ChartPointSelectionSource = 'click' | 'lasso' | 'keyboard' | 'api' | 'clear';

export interface ChartPointSelectionEvent {
  keys: string[];
  indices: number[];
  data: ChartDatum[];
  count: number;
  source: ChartPointSelectionSource;
}

export type ChartViewportStreamPolicy = 'follow' | 'freeze';

export type ChartIncrementalUpdateMode = 'incremental' | 'full' | 'noop';

export interface ChartStreamingOptions {
  /** Maximum number of rows retained in the sliding buffer when appending samples. */
  maxPoints?: number;
  /** Zoomed viewport behavior during appends: 'follow' keeps right edge pinned when live, 'freeze' holds visible history. */
  viewportPolicy?: ChartViewportStreamPolicy;
  /** Optional stable datum key field used to reconcile point selection across bounded evictions. */
  keyField?: string;
}

export interface ChartAppendOptions {
  /** Override streaming.maxPoints for this append call. */
  maxPoints?: number;
  /** Override streaming.viewportPolicy for this append call. */
  viewportPolicy?: ChartViewportStreamPolicy;
}

export interface ChartPatchLatestOptions {
  /** Optional x-axis value guard; when present and mismatched against the latest row, no update occurs. */
  matchX?: unknown;
}

export interface ChartIncrementalUpdateResult {
  mode: ChartIncrementalUpdateMode;
  appendedCount: number;
  evictedCount: number;
  updatedLatest: boolean;
  totalPoints: number;
  viewportAdjusted: boolean;
  selectionChanged: boolean;
}

export interface ChartState {
  version: 1;
  viewport: ChartViewport;
  selectedCategory?: unknown;
  selectedRange?: { start: unknown; end: unknown } | null;
  selectedPointKeys?: string[];
  hiddenSeries: string[];
}

export interface ChartAnnotation {
  id?: string;
  type: 'line' | 'band' | 'point';
  axis?: 'x' | 'y' | 'y2';
  value?: number | string;
  yValue?: number;
  from?: number | string;
  to?: number | string;
  label?: string;
  color?: string;
  opacity?: number;
}

export interface ChartHoverEvent {
  xValue: unknown;
  index: number;
  /** Normalized X position (0..1) across the plot area for cross-scale sync. */
  fraction: number;
  seriesKey?: string;
  yValue?: number | null;
  datum?: ChartDatum;
}

export interface ChartInteractiveAnnotationsOptions {
  enabled?: boolean;
  /** Annotation kind placed on click ('line' | 'point', default 'line'). */
  mode?: 'line' | 'point';
  /** Target axis for placed line annotations ('x' | 'y', default 'x'). */
  axis?: 'x' | 'y';
  /** Default color for placed annotations (default '#f59e0b'). */
  color?: string;
  /** Custom label formatter for placed annotations. */
  formatLabel?: (info: { axis: 'x' | 'y'; value: number | string; yValue?: number }) => string;
  /** Require Alt+click when placing annotations (defaults to true when onSelect is set, false otherwise). */
  requireModifier?: boolean;
}

export interface ReferenceLineSpec {
  value: number;
  label?: string;
  color?: string;
}

export type ChartDirection = 'ltr' | 'rtl';

export interface ChartMessages {
  noData?: string;
  resetZoom?: string;
  emptyPanel?: string;
  clearSelection?: string;
}

export interface ChartThemeOverrides {
  fontFamily?: string;
  bg?: string;
  background?: string;
  surface?: string;
  surfaceSubtle?: string;
  text?: string;
  textMuted?: string;
  border?: string;
  accent?: string;
  accentHover?: string;
  accentText?: string;
  radius?: string;
  shadow?: string;
  colors?: string[];
}

export interface ChartTooltipContext {
  category: unknown;
  series: ChartSeries;
  value: number | null;
  datum: ChartDatum;
  lower?: number | null;
  upper?: number | null;
}

export type ChartDownsampleStrategy = 'minmax' | 'lttb';

export type ChartRendererMode = 'svg' | 'canvas' | 'auto';

export interface ChartDownsampleOptions {
  enabled?: boolean;
  maxPoints?: number;
  strategy?: ChartDownsampleStrategy;
}

export interface ChartRenderMeta {
  originalCount: number;
  renderedCount: number;
  downsampled: boolean;
  strategy?: ChartDownsampleStrategy;
  renderer?: 'svg' | 'canvas';
}

export interface ChartExportOptions {
  includeLegend?: boolean;
  background?: string;
}

export interface ChartFunnelOptions {
  /** Explicit ordered stage names. Missing stages are included with count 0. */
  stageOrder?: string[];
  /** Optional datum field holding contributing records on pre-aggregated stage rows. */
  recordsField?: string;
  /** Render translucent tapered connectors between adjacent stages (default true). */
  showConnectors?: boolean;
  /** Display step conversion and drop-off from the previous stage (default true). */
  showConversion?: boolean;
  /** Display overall conversion percentage from the first stage (default true). */
  showOverallConversion?: boolean;
}

export type TreemapColorScale =
  | 'diverging'
  | 'sequential'
  | [string, string]
  | [string, string, string];

export interface ChartTreemapOptions {
  /** Ordered hierarchy fields from parent to leaf (e.g. ['category', 'product']). */
  hierarchyFields?: string[];
  /** Numeric field encoding tile area (defaults to options.sizeField ?? options.yField). */
  sizeField?: string;
  /** Optional numeric field encoding tile color (e.g. 'margin'). */
  colorField?: string;
  /** Optional value format for colorField labels and legend (e.g. 'percent'). */
  colorFormat?: ValueFormatSpec;
  /** Color scale preset or custom hex stops when colorField is set (default 'diverging'). */
  colorScale?: TreemapColorScale;
  /** Optional explicit [min, max] domain for colorField. */
  colorDomain?: [number, number];
  /** Show parent group headers with reconciled totals when depth >= 2 (default true). */
  showGroupHeaders?: boolean;
  /** Show continuous color legend bar inside the SVG when colorField is set (default true). */
  showColorLegend?: boolean;
  /** Pixel padding between sibling tiles (default 3). */
  tilePadding?: number;
}

export interface BulletBandSpec {
  /** Label for this performance band (e.g. 'Below Plan', 'On Track', 'Strong'). */
  label: string;
  /** Upper threshold value for this band on the shared scale. */
  max: number;
  /** Optional custom fill color for this band. */
  color?: string;
}

export interface ChartBulletOptions {
  /** Datum field containing the numeric target value (default 'target'). */
  targetField?: string;
  /** Optional datum field for a short subtitle under each row label. */
  subtitleField?: string;
  /** Optional datum field containing per-row range upper bounds (number[] or BulletBandSpec[]). */
  rangesField?: string;
  /** Shared labeled performance bands sorted ascending by `max`. */
  bands?: BulletBandSpec[];
  /** Optional explicit minimum value for the shared scale (defaults to 0 unless negatives exist). */
  min?: number;
  /** Optional explicit maximum value for the shared scale across all rows. */
  max?: number;
  /** Render inline SVG legend for performance bands, actual bars, and target marker (default true). */
  showBandLegend?: boolean;
  /** Render formatted actual value and variance vs target on the right (default true). */
  showValueLabels?: boolean;
  /** Fill color for actual bar when actual >= target (default palette[0] or '#2563eb'). */
  aboveTargetColor?: string;
  /** Fill color for actual bar when actual < target (default '#d97706'). */
  belowTargetColor?: string;
  /** Stroke color for the vertical target marker (default 'var(--pd-text, #0f172a)'). */
  targetColor?: string;
}

export interface ChartGanttOptions {
  /** Datum field containing task start timestamp (default 'start'). */
  startField?: string;
  /** Datum field containing task end timestamp (default 'end'). */
  endField?: string;
  /** Optional numeric completion percentage field (0..100). */
  progressField?: string;
  /** Optional grouping/phase field coloring bars and populating the legend. */
  groupField?: string;
  /** Optional boolean field marking zero-duration milestones. */
  milestoneField?: string;
  /** Optional per-datum CSS color override field. */
  colorField?: string;
  /** Render a vertical marker at current time (`true`) or an explicit timestamp. */
  todayLine?: boolean | number | string;
  /** Render inner progress fill when `progressField` is present (default true). */
  showProgress?: boolean;
  /** Render duration/progress labels next to bars when space permits (default true). */
  showDurationLabels?: boolean;
  /** Render inline SVG group legend (default true when `groupField` produces groups). */
  showLegend?: boolean;
}

export interface ChartSankeyOptions {
  /** Datum field holding the flow source node name (defaults to options.xField ?? 'source'). */
  sourceField?: string;
  /** Datum field holding the flow target node name (default 'target'). */
  targetField?: string;
  /** Datum field holding positive flow weight (defaults to options.yField ?? options.valueField ?? 'value'). */
  valueField?: string;
  /** Width in pixels for each node rectangle (default 16). */
  nodeWidth?: number;
  /** Vertical gap in pixels between sibling nodes in the same stage (default 14). */
  nodePadding?: number;
  /** Opacity for flow ribbons (0 to 1, default 0.42). */
  linkOpacity?: number;
  /** Show node total values alongside node labels (default true). */
  showValues?: boolean;
  /** Optional explicit ordered list of node names overriding topological stage placement hints. */
  stageOrder?: string[];
}

export type GeoMapMode = 'choropleth' | 'points';
export type GeoMapPreset = 'world' | 'world-countries' | 'us-regions' | 'us-states' | 'custom';
export type GeoMapProjection = 'equirectangular' | 'mercator';

export interface GeoMapRegionFeature {
  /** Primary canonical region identifier (e.g. 'North America' or 'US'). */
  id: string;
  /** Display name rendered in labels and tooltips. */
  name: string;
  /** Optional matching aliases (case-insensitive, e.g. ['NA', 'USA']). */
  aliases?: string[];
  /** Multi-polygon rings as [longitude, latitude] coordinate tuples. */
  polygons: Array<Array<[number, number]>>;
}

export interface ChartGeoMapOptions {
  /** Visualization mode: region choropleth fill or coordinate point markers (default 'choropleth'). */
  mode?: GeoMapMode;
  /** Built-in geography preset or 'custom' when providing `regions` (default 'world'). */
  map?: GeoMapPreset;
  /** Custom region polygons used when map is 'custom' or to extend built-in regions. */
  regions?: GeoMapRegionFeature[];
  /** Datum field matching region id/name/aliases in choropleth mode (defaults to options.xField ?? 'region'). */
  regionField?: string;
  /** Latitude field in points mode (default 'lat'). */
  latField?: string;
  /** Longitude field in points mode (default 'lon'). */
  lonField?: string;
  /** Metric field coloring regions or annotating points (defaults to options.yField ?? options.valueField ?? 'value'). */
  valueField?: string;
  /** Point size metric field in points mode (defaults to valueField). */
  sizeField?: string;
  /** Label field shown in point tooltips and labels. */
  labelField?: string;
  /** Map projection ('equirectangular' or 'mercator', default 'equirectangular'). */
  projection?: GeoMapProjection;
  /** Choropleth color scale preset or 2-3 color stops (default 'sequential'). */
  colorScale?: TreemapColorScale;
  /** Optional explicit [min, max] domain for choropleth colors. */
  colorDomain?: [number, number];
  /** Fill color for regions with no matching records (default 'var(--pd-surface-subtle, #f1f5f9)'). */
  emptyColor?: string;
  /** Show legend inside the map SVG (default true). */
  showLegend?: boolean;
  /** Show region or top point labels (default false). */
  showLabels?: boolean;
  /** Show missing coordinate / unmatched region diagnostics badge when anomalies occur (default true). */
  showDiagnostics?: boolean;
  /** Minimum point marker radius in px for points mode (default 5). */
  minPointRadius?: number;
  /** Maximum point marker radius in px for points mode (default 18). */
  maxPointRadius?: number;
  /** Enable interactive wheel, drag-pan, button, and keyboard zoom controls on the map. */
  interactiveZoom?: boolean;
  /** Automatically zoom and pan to frame a selected region when clicked (default false). */
  zoomOnSelect?: boolean;
  /** Declarative region id, name, or alias to frame on initial render/update. */
  zoomToRegion?: string;
  /** Minimum map zoom factor (default 1). */
  minZoom?: number;
  /** Maximum map zoom factor (default 8). */
  maxZoom?: number;
}

export interface ChartOptions {
  type: ChartType;
  data: ChartDatum[];
  xField?: string;
  yField?: string;
  /** Bubble radius field (for `bubble` charts). */
  sizeField?: string;
  /** Heatmap cell value field (for `heatmap` charts). */
  valueField?: string;
  /** Optional boolean field flagging total/subtotal rows in `waterfall` charts. */
  totalField?: string;
  /** Optional number of bins for `histogram` charts. */
  bins?: number;
  /** Funnel chart stage ordering, conversion, and record-detail configuration. */
  funnel?: ChartFunnelOptions;
  /** Treemap hierarchy, size, and color encoding configuration. */
  treemap?: ChartTreemapOptions;
  /** Bullet chart target, performance bands, and scale configuration. */
  bullet?: ChartBulletOptions;
  /** Read-only Gantt timeline start/end, progress, group, and milestone options. */
  gantt?: ChartGanttOptions;
  /** Sankey flow diagram node/link field mappings and layout options. */
  sankey?: ChartSankeyOptions;
  /** Geographic map projection, regions, and point/choropleth options. */
  geoMap?: ChartGeoMapOptions;
  series?: ChartSeries[];
  colors?: string[];
  xAxis?: AxisConfig;
  yAxis?: AxisConfig;
  y2Axis?: AxisConfig;
  facet?: ChartFacetConfig;
  caption?: string;
  theme?: ChartThemeOverrides;
  /** Optional text direction ('ltr' or 'rtl'). Inherits from document when omitted. */
  dir?: ChartDirection;
  /** Optional BCP 47 locale tag for number/currency formatting defaults. */
  locale?: string;
  /** Optional i18n message overrides for chart UI labels. */
  messages?: ChartMessages;
  showLegend?: boolean;
  showGrid?: boolean;
  showTrendline?: boolean;
  referenceLine?: ReferenceLineSpec;
  annotations?: ChartAnnotation[];
  /** Enable click-to-place and click/keyboard-to-remove chart annotations. */
  interactiveAnnotations?: boolean | ChartInteractiveAnnotationsOptions;
  selectedCategory?: unknown;
  dataLabels?: DataLabelMode | DataLabelConfig;
  valueFormat?: ValueFormatSpec;
  formatValue?: (value: number) => string;
  formatTooltip?: (ctx: ChartTooltipContext) => string;
  kpiLabel?: string;
  kpiSubtext?: string;
  /** Enable interactive wheel/keyboard zoom, pan, and reset controls. */
  interactiveZoom?: boolean;
  /** Show interactive range navigator strip below cartesian charts. */
  showNavigator?: boolean;
  /** Enable drag-to-brush range selection on cartesian plots. */
  brushSelection?: boolean;
  /** Enable noncontiguous multi-point selection and scatter/bubble lasso. */
  pointSelection?: boolean | ChartPointSelectionOptions;
  /** Bounded streaming and incremental update options. */
  streaming?: ChartStreamingOptions;
  /** Render vertical crosshair line on hover. */
  crosshair?: boolean;
  /** Show multi-series shared tooltip on hover. */
  sharedTooltip?: boolean;
  /** Data reduction configuration for dense cartesian datasets. */
  downsample?: boolean | ChartDownsampleOptions;
  /** Render mode for dense scatter, line, area, and heatmap plots ('svg' | 'canvas' | 'auto'). */
  renderer?: ChartRendererMode;
  /** Point count threshold when renderer is 'auto' (default 5000). */
  canvasThreshold?: number;
  /** Enable subtle transitions (automatically disabled under prefers-reduced-motion). */
  animate?: boolean;
  /** Controlled chart state (viewport, selection, hiddenSeries). */
  state?: Partial<ChartState>;
  /** Initial uncontrolled chart state. */
  initialState?: Partial<ChartState>;
  onSelect?: (event: ChartSelectEvent) => void;
  onDrillThrough?: (event: ChartDrillThroughEvent) => void;
  onHover?: (event: ChartHoverEvent | null) => void;
  onAnnotationsChange?: (annotations: ChartAnnotation[]) => void;
  onViewportChange?: (viewport: ChartViewport) => void;
  onRangeSelect?: (selection: ChartRangeSelection | null) => void;
  onPointSelectionChange?: (selection: ChartPointSelectionEvent) => void;
  onStateChange?: (state: ChartState) => void;
}

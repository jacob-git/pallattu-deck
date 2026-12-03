export type ChartType =
  | 'bar'
  | 'stackedBar'
  | 'normalizedStackedBar'
  | 'horizontalBar'
  | 'line'
  | 'area'
  | 'combo'
  | 'pie'
  | 'donut'
  | 'scatter'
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

export interface ChartSeries {
  key: string;
  label?: string;
  color?: string;
  type?: 'bar' | 'line' | 'area';
  yAxis?: 'left' | 'right';
  connectNulls?: boolean;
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
}

export interface ReferenceLineSpec {
  value: number;
  label?: string;
  color?: string;
}

export interface ChartThemeOverrides {
  background?: string;
  text?: string;
  textMuted?: string;
  border?: string;
  accent?: string;
}

export interface ChartTooltipContext {
  category: unknown;
  series: ChartSeries;
  value: number | null;
  datum: ChartDatum;
}

export interface ChartOptions {
  type: ChartType;
  data: ChartDatum[];
  xField?: string;
  yField?: string;
  series?: ChartSeries[];
  colors?: string[];
  xAxis?: AxisConfig;
  yAxis?: AxisConfig;
  y2Axis?: AxisConfig;
  caption?: string;
  theme?: ChartThemeOverrides;
  showLegend?: boolean;
  showGrid?: boolean;
  showTrendline?: boolean;
  referenceLine?: ReferenceLineSpec;
  selectedCategory?: unknown;
  valueFormat?: ValueFormatSpec;
  formatValue?: (value: number) => string;
  formatTooltip?: (ctx: ChartTooltipContext) => string;
  kpiLabel?: string;
  kpiSubtext?: string;
  onSelect?: (event: ChartSelectEvent) => void;
}

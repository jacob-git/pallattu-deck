export type ChartType =
  | 'bar'
  | 'stackedBar'
  | 'horizontalBar'
  | 'line'
  | 'area'
  | 'pie'
  | 'donut'
  | 'scatter'
  | 'kpi';

export type ChartDatum = Record<string, unknown>;

export interface ChartSeries {
  key: string;
  label?: string;
  color?: string;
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

export interface ChartOptions {
  type: ChartType;
  data: ChartDatum[];
  xField?: string;
  yField?: string;
  series?: ChartSeries[];
  colors?: string[];
  showLegend?: boolean;
  showGrid?: boolean;
  showTrendline?: boolean;
  referenceLine?: ReferenceLineSpec;
  selectedCategory?: unknown;
  valueFormat?: ValueFormatSpec;
  formatValue?: (value: number) => string;
  kpiLabel?: string;
  kpiSubtext?: string;
  onSelect?: (event: ChartSelectEvent) => void;
}

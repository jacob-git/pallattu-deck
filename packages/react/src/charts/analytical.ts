import { analyticalChartRenderers } from '@pallattu/charts/analytical';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type HistogramChartViewProps = VariantFamilyChartViewProps<'histogram'>;
export type BubbleChartViewProps = VariantFamilyChartViewProps<'bubble'>;
export type HeatmapChartViewProps = VariantFamilyChartViewProps<'heatmap'>;
export type WaterfallChartViewProps = VariantFamilyChartViewProps<'waterfall'>;
export type BoxPlotChartViewProps = VariantFamilyChartViewProps<'boxPlot'>;

export const HistogramChartView = createFamilyChartView(
  'histogram',
  analyticalChartRenderers,
  'HistogramChartView'
);

export const BubbleChartView = createFamilyChartView(
  'bubble',
  analyticalChartRenderers,
  'BubbleChartView'
);

export const HeatmapChartView = createFamilyChartView(
  'heatmap',
  analyticalChartRenderers,
  'HeatmapChartView'
);

export const WaterfallChartView = createFamilyChartView(
  'waterfall',
  analyticalChartRenderers,
  'WaterfallChartView'
);

export const BoxPlotChartView = createFamilyChartView(
  'boxPlot',
  analyticalChartRenderers,
  'BoxPlotChartView'
);

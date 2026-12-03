import { createDefaultConfig } from './config.js';
import type { DeckConfig } from './types.js';

export type DashboardTemplateId = 'blank' | 'executive-kpi' | 'analytics-grid';

export interface DashboardTemplateSummary {
  id: DashboardTemplateId;
  name: string;
  description: string;
}

export const DASHBOARD_TEMPLATES: DashboardTemplateSummary[] = [
  {
    id: 'blank',
    name: 'Blank Report',
    description: 'Empty canvas ready for visual authoring.',
  },
  {
    id: 'executive-kpi',
    name: 'Executive KPI Overview',
    description: 'Two summary KPI cards above a trend chart and detail table.',
  },
  {
    id: 'analytics-grid',
    name: 'Multi-Page Analytics',
    description: 'Two-tab report separating Summary charts from Raw Data.',
  },
];

export function createConfigFromTemplate(
  templateId: DashboardTemplateId,
  options: {
    id?: string;
    title?: string;
    datasetId?: string;
    dimensionField?: string;
    measureField?: string;
  } = {}
): DeckConfig {
  const datasetId = options.datasetId ?? 'sales';
  const dim = options.dimensionField ?? 'region';
  const measure = options.measureField ?? 'revenue';

  if (templateId === 'blank') {
    return createDefaultConfig({
      id: options.id ?? 'blank-report',
      title: options.title ?? 'Untitled Report',
      widgets: [],
    });
  }

  if (templateId === 'analytics-grid') {
    return createDefaultConfig({
      id: options.id ?? 'analytics-report',
      title: options.title ?? 'Analytics Report',
      pages: [
        { id: 'overview', title: 'Overview' },
        { id: 'details', title: 'Details' },
      ],
      activePageId: 'overview',
      widgets: [
        {
          id: 'tpl-chart',
          type: 'chart',
          title: `${measure} by ${dim}`,
          pageId: 'overview',
          position: { x: 0, y: 0, w: 12, h: 4 },
          query: {
            datasetId,
            groupBy: [dim],
            aggregations: [{ field: measure, op: 'sum' }],
          },
          options: { chartType: 'bar', xField: dim, yField: measure },
        },
        {
          id: 'tpl-table',
          type: 'table',
          title: 'Detail Records',
          pageId: 'details',
          position: { x: 0, y: 0, w: 12, h: 5 },
          query: { datasetId },
          options: { searchable: true, exportable: true },
        },
      ],
    });
  }

  return createDefaultConfig({
    id: options.id ?? 'executive-kpi',
    title: options.title ?? 'Executive Overview',
    widgets: [
      {
        id: 'tpl-kpi-total',
        type: 'kpi',
        title: `Total ${measure}`,
        position: { x: 0, y: 0, w: 6, h: 2 },
        query: { datasetId, aggregations: [{ field: measure, op: 'sum' }] },
        options: { valueFormat: 'currency' },
      },
      {
        id: 'tpl-kpi-avg',
        type: 'kpi',
        title: `Average ${measure}`,
        position: { x: 6, y: 0, w: 6, h: 2 },
        query: { datasetId, aggregations: [{ field: measure, op: 'avg' }] },
        options: { valueFormat: 'currency' },
      },
      {
        id: 'tpl-main-chart',
        type: 'chart',
        title: `${measure} Breakdown`,
        position: { x: 0, y: 2, w: 12, h: 4 },
        query: {
          datasetId,
          groupBy: [dim],
          aggregations: [{ field: measure, op: 'sum' }],
        },
        options: { chartType: 'bar', xField: dim, yField: measure },
      },
    ],
  });
}

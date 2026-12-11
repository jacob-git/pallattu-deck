import { createDefaultConfig } from './config.js';
import type { DeckConfig } from './types.js';

export type DashboardTemplateId =
  | 'blank'
  | 'executive-kpi'
  | 'analytics-grid'
  | 'workspace-ops';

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
  {
    id: 'workspace-ops',
    name: 'Operations Workspace & Flow',
    description: 'Combines KPIs, a Sankey pipeline flow chart, and an editable workspace table with panels and sparklines.',
  },
];

export function createConfigFromTemplate(
  templateId: DashboardTemplateId,
  options: {
    id?: string;
    title?: string;
    datasetId?: string;
    flowDatasetId?: string;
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

  if (templateId === 'workspace-ops') {
    const flowDatasetId = options.flowDatasetId ?? datasetId;
    return createDefaultConfig({
      id: options.id ?? 'workspace-ops-report',
      title: options.title ?? 'Operations Workspace & Flow',
      widgets: [
        {
          id: 'tpl-ops-kpi-total',
          type: 'kpi',
          title: `Total ${measure}`,
          position: { x: 0, y: 0, w: 6, h: 2 },
          query: { datasetId, aggregations: [{ field: measure, op: 'sum', as: measure }] },
          options: { valueFormat: 'currency' },
        },
        {
          id: 'tpl-ops-kpi-avg',
          type: 'kpi',
          title: `Average ${measure}`,
          position: { x: 6, y: 0, w: 6, h: 2 },
          query: { datasetId, aggregations: [{ field: measure, op: 'avg', as: measure }] },
          options: { valueFormat: 'currency' },
        },
        {
          id: 'tpl-ops-flow',
          type: 'chart',
          title: 'Channel & Plan Conversion Flow',
          position: { x: 0, y: 2, w: 12, h: 4 },
          query: { datasetId: flowDatasetId },
          options: {
            chartType: 'sankey',
            sankey: { sourceField: 'source', targetField: 'target', valueField: 'value', showValues: true },
          },
        },
        {
          id: 'tpl-ops-table',
          type: 'table',
          title: 'Operations Grid (Filters, Panels, Row Edit & Sparklines)',
          position: { x: 0, y: 6, w: 12, h: 5 },
          query: { datasetId },
          options: {
            searchable: true,
            columnFilters: true,
            filterPopovers: true,
            headerMenus: true,
            columnDragReorder: true,
            selectable: true,
            editable: true,
            editMode: 'row',
            allowRowAdd: true,
            allowRowDelete: true,
            groupPanel: true,
            groupDisplayType: 'singleColumn',
            groupIncludeFooter: true,
            pinnedTotals: true,
            sideBar: { panels: ['columns', 'filters', 'pivot'], defaultPanel: 'columns' },
            statusBar: true,
            exportable: true,
            columns: [
              { key: 'account', label: 'Account', width: 160 },
              { key: dim, label: 'Region', width: 110, filterType: 'set' },
              { key: measure, label: 'Revenue', align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
              { key: 'trend', label: 'Trend', width: 120, sparkline: { type: 'area' }, editable: false },
            ],
          },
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
        query: { datasetId, aggregations: [{ field: measure, op: 'sum', as: measure }] },
        options: { valueFormat: 'currency' },
      },
      {
        id: 'tpl-kpi-avg',
        type: 'kpi',
        title: `Average ${measure}`,
        position: { x: 6, y: 0, w: 6, h: 2 },
        query: { datasetId, aggregations: [{ field: measure, op: 'avg', as: measure }] },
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
          aggregations: [{ field: measure, op: 'sum', as: measure }],
        },
        options: { chartType: 'bar', xField: dim, yField: measure },
      },
    ],
  });
}

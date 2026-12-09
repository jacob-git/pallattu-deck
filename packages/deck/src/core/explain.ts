import {
  formatFieldLabel,
  type DatasetRow,
  type ExplainMetricContext,
  type MetricExplanation,
  type SavedMetricQuestion,
} from '@pallattu/data';
import { createDefaultConfig } from './config.js';
import type { DeckConfig, WidgetConfig } from './types.js';

export type ExplainDetailResult =
  | {
      status: 'ready';
      rows: DatasetRow[];
      totalCount?: number;
      numeratorRows?: DatasetRow[];
      denominatorRows?: DatasetRow[];
      note?: string;
    }
  | { status: 'empty'; message?: string }
  | { status: 'unavailable'; message?: string };

export type DeckExplainDetailProvider = (
  context: ExplainMetricContext,
  signal?: AbortSignal
) => ExplainDetailResult | Promise<ExplainDetailResult>;

export type DeckOpenAnalysisTarget = 'table' | 'chart' | 'studio';

export interface DeckOpenAnalysisEvent {
  target: DeckOpenAnalysisTarget;
  question: SavedMetricQuestion;
  explanation: MetricExplanation;
}

export function buildQuestionFromExplanation(input: {
  id?: string;
  widget: WidgetConfig;
  explanation: MetricExplanation;
  freshnessMode: 'live' | 'snapshot';
  nowIso?: string;
}): SavedMetricQuestion {
  const selection: Record<string, unknown> = {};
  for (const g of input.explanation.grouping) {
    selection[g.field] = g.value;
  }
  const hasSelection = Object.keys(selection).length > 0;
  const baseQuery = input.widget.query ?? {
    datasetId: input.explanation.datasetId,
  };

  return {
    version: 1,
    id:
      input.id ??
      `q-${input.widget.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    title: input.explanation.title,
    datasetId: input.explanation.datasetId,
    query: JSON.parse(JSON.stringify(baseQuery)),
    measureField: input.explanation.measureField,
    measureLabel: input.explanation.measureLabel,
    ...(hasSelection ? { selection } : {}),
    ...(input.explanation.splitByField ? { splitByField: input.explanation.splitByField } : {}),
    filters: JSON.parse(JSON.stringify(input.explanation.activeFilters)),
    freshnessMode: input.freshnessMode,
    ...(input.freshnessMode === 'snapshot'
      ? {
          snapshot: {
            capturedAt: input.nowIso ?? new Date().toISOString(),
            value: input.explanation.value,
            ...(input.explanation.ratio
              ? {
                  numeratorValue: input.explanation.ratio.numerator.value,
                  denominatorValue: input.explanation.ratio.denominator.value,
                }
              : {}),
            matchedRowCount: input.explanation.matchedRowCount,
            note: input.explanation.aggregationSummary,
          },
        }
      : {}),
  };
}

export function buildTableOptionsFromExplanation(explanation: MetricExplanation): {
  rows: DatasetRow[];
  columns: Array<{ key: string; label: string }>;
} {
  if (explanation.splitBreakdown && explanation.splitBreakdown.length > 0 && explanation.splitByField) {
    const splitKey = explanation.splitByField;
    const rows: DatasetRow[] = explanation.splitBreakdown.map((slice) => ({
      [splitKey]: slice.key,
      ...(slice.numerator !== undefined ? { numerator: slice.numerator } : {}),
      ...(slice.denominator !== undefined ? { denominator: slice.denominator } : {}),
      [explanation.measureField]: slice.value,
      rowCount: slice.rowCount,
    }));
    const columns: Array<{ key: string; label: string }> = [
      { key: splitKey, label: formatFieldLabel(splitKey) },
    ];
    if (explanation.ratio) {
      columns.push({ key: 'numerator', label: explanation.ratio.numerator.label });
      columns.push({ key: 'denominator', label: explanation.ratio.denominator.label });
    }
    columns.push({ key: explanation.measureField, label: explanation.measureLabel });
    columns.push({ key: 'rowCount', label: 'Rows' });
    return { rows, columns };
  }

  const rows = explanation.rows.map((r) => ({ ...r }));
  const keySet = new Set<string>();
  for (const r of rows.slice(0, 25)) {
    for (const k of Object.keys(r)) keySet.add(k);
  }
  const columns = Array.from(keySet).map((key) => ({
    key,
    label: formatFieldLabel(key),
  }));
  return { rows, columns };
}

export function buildChartOptionsFromExplanation(explanation: MetricExplanation): {
  type: 'bar';
  data: DatasetRow[];
  xField: string;
  yField: string;
  valueFormat?: 'percent' | 'number';
} {
  const isPercent =
    explanation.ratio !== undefined ||
    /rate|pct|percent|share|margin/i.test(explanation.measureField);

  if (explanation.splitBreakdown && explanation.splitBreakdown.length > 0 && explanation.splitByField) {
    const xField = explanation.splitByField;
    const data: DatasetRow[] = explanation.splitBreakdown.map((slice) => ({
      [xField]: slice.key,
      [explanation.measureField]: slice.value ?? 0,
      ...(slice.numerator !== undefined ? { numerator: slice.numerator } : {}),
      ...(slice.denominator !== undefined ? { denominator: slice.denominator } : {}),
    }));
    return {
      type: 'bar',
      data,
      xField,
      yField: explanation.measureField,
      valueFormat: isPercent ? 'percent' : 'number',
    };
  }

  const groupField = explanation.grouping[0]?.field ?? 'category';
  return {
    type: 'bar',
    data: [
      {
        [groupField]:
          explanation.grouping[0]?.value !== undefined
            ? String(explanation.grouping[0].value)
            : explanation.measureLabel,
        [explanation.measureField]: explanation.value ?? 0,
      },
    ],
    xField: groupField,
    yField: explanation.measureField,
    valueFormat: isPercent ? 'percent' : 'number',
  };
}

export function buildDeckConfigFromExplanation(
  explanation: MetricExplanation,
  question: SavedMetricQuestion
): DeckConfig {
  const baseQuery = JSON.parse(JSON.stringify(question.query)) as NonNullable<WidgetConfig['query']>;
  const existingFilters = JSON.parse(JSON.stringify(question.filters ?? []));
  const splitField = explanation.splitByField ?? baseQuery.groupBy?.[0];
  const isPercent =
    explanation.ratio !== undefined ||
    /rate|pct|percent|share|margin/i.test(explanation.measureField);
  const valueFormat = isPercent ? 'percent' : 'number';

  const kpiQuery: NonNullable<WidgetConfig['query']> = {
    ...baseQuery,
    groupBy: undefined,
    filters: [...(baseQuery.filters ?? [])],
  };

  const chartQuery: NonNullable<WidgetConfig['query']> = {
    ...baseQuery,
    ...(splitField ? { groupBy: [splitField] } : {}),
    filters: [...(baseQuery.filters ?? [])],
  };

  const detailQuery: NonNullable<WidgetConfig['query']> = {
    datasetId: question.datasetId,
    ...(baseQuery.joinRelationshipIds ? { joinRelationshipIds: [...baseQuery.joinRelationshipIds] } : {}),
    ...(baseQuery.computedFields ? { computedFields: [...baseQuery.computedFields] } : {}),
    ...(baseQuery.calculatedFields ? { calculatedFields: [...baseQuery.calculatedFields] } : {}),
    ...(baseQuery.dateGrains ? { dateGrains: { ...baseQuery.dateGrains } } : {}),
    ...(baseQuery.filters ? { filters: [...baseQuery.filters] } : {}),
  };

  return createDefaultConfig({
    id: `explain-${question.id}`,
    title: `Analysis: ${explanation.title}`,
    filters: existingFilters,
    savedQuestions: [question],
    widgets: [
      {
        id: 'explain-kpi',
        type: 'kpi',
        title: explanation.measureLabel,
        position: { x: 0, y: 0, w: 4, h: 2 },
        query: kpiQuery,
        options: {
          yField: explanation.measureField,
          valueFormat,
          kpiLabel: explanation.aggregationSummary,
          explainable: true,
        },
      },
      {
        id: 'explain-chart',
        type: 'chart',
        title: splitField
          ? `${explanation.measureLabel} by ${formatFieldLabel(splitField)}`
          : explanation.title,
        position: { x: 4, y: 0, w: 8, h: 4 },
        query: chartQuery,
        options: {
          chartType: 'bar',
          xField: splitField ?? explanation.grouping[0]?.field ?? 'category',
          yField: explanation.measureField,
          valueFormat,
          explainable: true,
        },
      },
      {
        id: 'explain-records-table',
        type: 'table',
        title: 'Underlying Records',
        position: { x: 0, y: 4, w: 12, h: 4 },
        query: detailQuery,
        options: {
          searchable: true,
          exportable: true,
          explainable: true,
        },
      },
    ],
  });
}

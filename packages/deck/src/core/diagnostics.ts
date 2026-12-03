import { validateDeckConfig } from './config-validation.js';
import { getRegisteredTheme } from './themes.js';
import type { DeckConfig, FieldSchema } from './types.js';

export interface DeckDiagnostic {
  severity: 'error' | 'warning';
  code:
    | 'INVALID_CONFIG'
    | 'MISSING_DATASET'
    | 'UNKNOWN_FIELD'
    | 'UNKNOWN_PAGE'
    | 'UNREGISTERED_THEME'
    | 'OVERLAPPING_WIDGETS';
  path: string;
  message: string;
  suggestion?: string;
}

export interface DiagnoseDeckOptions {
  /** Known registered dataset IDs (in-memory or async). */
  datasetIds?: string[];
  /** Optional field schemas keyed by dataset ID for field-level checks. */
  datasetSchemas?: Record<string, FieldSchema[]>;
}

/**
 * Runs actionable static and semantic diagnostics against a DeckConfig.
 * Useful in host apps, CI checks, and authoring tools to surface clear fixes
 * for missing datasets, typos in field names, unknown pages, or overlapping widgets.
 */
export function diagnoseDeckConfig(
  config: DeckConfig,
  options: DiagnoseDeckOptions = {}
): DeckDiagnostic[] {
  const diagnostics: DeckDiagnostic[] = [];

  const validation = validateDeckConfig(config);
  if (!validation.valid) {
    for (const err of validation.errors) {
      diagnostics.push({
        severity: 'error',
        code: 'INVALID_CONFIG',
        path: 'config',
        message: err,
        suggestion: 'Fix the schema error before loading or serializing this DeckConfig.',
      });
    }
    return diagnostics;
  }

  if (
    config.theme &&
    config.theme !== 'light' &&
    config.theme !== 'dark' &&
    !getRegisteredTheme(config.theme)
  ) {
    diagnostics.push({
      severity: 'warning',
      code: 'UNREGISTERED_THEME',
      path: 'theme',
      message: `Theme "${config.theme}" is not registered; falling back to light base.`,
      suggestion: `Call registerTheme({ name: "${config.theme}", tokens: { ... } }) before mounting PallattuDeck.`,
    });
  }

  const pageIds = new Set((config.pages ?? []).map((p) => p.id));
  const knownDatasets = options.datasetIds ? new Set(options.datasetIds) : null;
  const schemaFieldsByDataset = new Map<string, Set<string>>();
  if (options.datasetSchemas) {
    for (const [dsId, fields] of Object.entries(options.datasetSchemas)) {
      schemaFieldsByDataset.set(dsId, new Set(fields.map((f) => f.name)));
    }
  }

  config.widgets.forEach((w, idx) => {
    const wPath = `widgets[${idx}] (${w.id})`;

    if (pageIds.size > 0 && w.pageId && !pageIds.has(w.pageId)) {
      diagnostics.push({
        severity: 'warning',
        code: 'UNKNOWN_PAGE',
        path: `${wPath}.pageId`,
        message: `Widget "${w.id}" references page "${w.pageId}", which is not in config.pages.`,
        suggestion: `Add page "${w.pageId}" to config.pages or assign an existing pageId.`,
      });
    }

    const dsId = w.query?.datasetId ?? w.datasetId;
    if (dsId && knownDatasets && !knownDatasets.has(dsId)) {
      diagnostics.push({
        severity: 'error',
        code: 'MISSING_DATASET',
        path: `${wPath}.datasetId`,
        message: `Widget "${w.id}" references dataset "${dsId}", which is not registered.`,
        suggestion: `Register dataset "${dsId}" via datasets/asyncSources or deck.registerDataset().`,
      });
    }

    const fields = dsId ? schemaFieldsByDataset.get(dsId) : undefined;
    if (fields && fields.size > 0 && w.query) {
      for (const gb of w.query.groupBy ?? []) {
        if (!fields.has(gb)) {
          diagnostics.push({
            severity: 'error',
            code: 'UNKNOWN_FIELD',
            path: `${wPath}.query.groupBy`,
            message: `Field "${gb}" does not exist in dataset "${dsId}".`,
            suggestion: `Available fields: ${Array.from(fields).slice(0, 8).join(', ')}.`,
          });
        }
      }
      for (const agg of w.query.aggregations ?? []) {
        if (agg.field && agg.field !== '*' && !fields.has(agg.field)) {
          diagnostics.push({
            severity: 'error',
            code: 'UNKNOWN_FIELD',
            path: `${wPath}.query.aggregations`,
            message: `Aggregation field "${agg.field}" does not exist in dataset "${dsId}".`,
            suggestion: `Available fields: ${Array.from(fields).slice(0, 8).join(', ')}.`,
          });
        }
      }
    }
  });

  // Check pairwise widget overlaps per page
  const byPage = new Map<string, typeof config.widgets>();
  for (const w of config.widgets) {
    const key = w.pageId ?? '__default__';
    const list = byPage.get(key) ?? [];
    list.push(w);
    byPage.set(key, list);
  }
  for (const [, list] of byPage) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!.position;
        const b = list[j]!.position;
        const overlaps =
          a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        if (overlaps) {
          diagnostics.push({
            severity: 'warning',
            code: 'OVERLAPPING_WIDGETS',
            path: `widgets`,
            message: `Widgets "${list[i]!.id}" and "${list[j]!.id}" overlap on the grid.`,
            suggestion: 'Adjust widget positions or enter Edit mode to auto-compact the layout.',
          });
        }
      }
    }
  }

  return diagnostics;
}

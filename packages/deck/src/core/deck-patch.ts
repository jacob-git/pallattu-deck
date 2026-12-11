import { validateQuerySpecAgainstSchemas } from '@pallattu/data';
import { findFirstAvailablePosition, type LayoutItem } from '@pallattu/layout';
import { cloneConfig } from './config.js';
import { validateDeckConfig } from './config-validation.js';
import { diagnoseDeckConfig, type DeckDiagnostic } from './diagnostics.js';
import { summarizeConfigDiff, type NaturalLanguageTargetDeck } from './nl-authoring.js';
import type {
  DeckConfig,
  DeckPageConfig,
  DeckTheme,
  FieldSchema,
  FilterRule,
  WidgetConfig,
} from './types.js';

export type DeckPatchOperation =
  | { op: 'setMetadata'; title?: string; theme?: DeckTheme }
  | {
      op: 'addWidget';
      widget: Omit<WidgetConfig, 'position'> & { position?: WidgetConfig['position'] };
    }
  | { op: 'updateWidget'; widgetId: string; patch: Partial<Omit<WidgetConfig, 'id'>> }
  | { op: 'removeWidget'; widgetId: string }
  | { op: 'setFilters'; filters: FilterRule[] }
  | { op: 'addFilter'; filter: FilterRule }
  | { op: 'clearFilters' }
  | { op: 'addPage'; page: DeckPageConfig }
  | { op: 'removePage'; pageId: string }
  | { op: 'setTableConditionalFormats'; widgetId: string; rules: Record<string, unknown>[] }
  | { op: 'setChartAnnotations'; widgetId: string; annotations: Record<string, unknown>[] };

export interface DeckPatchDocument {
  version: 1;
  summary?: string;
  operations: DeckPatchOperation[];
}

export interface DeckPatchOptions {
  datasetSchemas?: Record<string, FieldSchema[]>;
  strictDiagnostics?: boolean;
}

export interface DeckPatchValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  diagnostics: DeckDiagnostic[];
  diffSummary: string[];
  nextConfig: DeckConfig | null;
}

export interface DeckPatchApplyResult extends DeckPatchValidationResult {
  applied: boolean;
}

export const DECK_PATCH_JSON_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'PallattuDeckPatchDocument',
  type: 'object',
  required: ['version', 'operations'],
  additionalProperties: false,
  properties: {
    version: { const: 1 },
    summary: { type: 'string' },
    operations: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['op'],
        properties: {
          op: {
            type: 'string',
            enum: [
              'setMetadata',
              'addWidget',
              'updateWidget',
              'removeWidget',
              'setFilters',
              'addFilter',
              'clearFilters',
              'addPage',
              'removePage',
              'setTableConditionalFormats',
              'setChartAnnotations',
            ],
          },
        },
      },
    },
  },
} as const;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_OPS = new Set<string>([
  'setMetadata',
  'addWidget',
  'updateWidget',
  'removeWidget',
  'setFilters',
  'addFilter',
  'clearFilters',
  'addPage',
  'removePage',
  'setTableConditionalFormats',
  'setChartAnnotations',
]);

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function findForbiddenKeys(value: unknown, path: string, out: string[]): void {
  if (Array.isArray(value)) {
    value.forEach((item, idx) => findForbiddenKeys(item, `${path}[${idx}]`, out));
    return;
  }
  if (!isPlainRecord(value)) return;
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      out.push(`${path}.${key}: forbidden key "${key}".`);
      continue;
    }
    findForbiddenKeys(value[key], `${path}.${key}`, out);
  }
}

function defaultWidgetSize(type: string): { w: number; h: number } {
  if (type === 'table') return { w: 12, h: 5 };
  if (type === 'chart') return { w: 6, h: 4 };
  if (type === 'kpi') return { w: 4, h: 2 };
  return { w: 4, h: 3 };
}

function toLayoutItems(widgets: WidgetConfig[]): LayoutItem[] {
  return widgets.map((w) => ({
    id: w.id,
    x: w.position.x,
    y: w.position.y,
    w: w.position.w,
    h: w.position.h,
    minW: w.position.minW,
    minH: w.position.minH,
  }));
}

/**
 * Validates untrusted JSON patch structure before executing against a live DeckConfig.
 */
export function validateDeckPatch(input: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isPlainRecord(input)) {
    return { valid: false, errors: ['Patch must be a plain object.'] };
  }

  findForbiddenKeys(input, 'patch', errors);
  if (input.version !== 1) {
    errors.push('patch.version must equal 1.');
  }
  if (!Array.isArray(input.operations) || input.operations.length === 0) {
    errors.push('patch.operations must be a non-empty array.');
    return { valid: false, errors };
  }

  input.operations.forEach((op, idx) => {
    const p = `patch.operations[${idx}]`;
    if (!isPlainRecord(op)) {
      errors.push(`${p}: operation must be an object.`);
      return;
    }
    if (typeof op.op !== 'string' || !VALID_OPS.has(op.op)) {
      errors.push(`${p}.op "${String(op.op)}" is unsupported.`);
      return;
    }
    switch (op.op) {
      case 'addWidget':
        if (!isPlainRecord(op.widget) || typeof op.widget.id !== 'string' || op.widget.id.trim() === '') {
          errors.push(`${p}.widget.id must be a non-empty string.`);
        } else if (typeof op.widget.type !== 'string' || op.widget.type.trim() === '') {
          errors.push(`${p}.widget.type must be a non-empty string.`);
        }
        break;
      case 'updateWidget':
        if (typeof op.widgetId !== 'string' || op.widgetId.trim() === '' || !isPlainRecord(op.patch)) {
          errors.push(`${p}: updateWidget requires widgetId and patch object.`);
        }
        break;
      case 'removeWidget':
        if (typeof op.widgetId !== 'string' || op.widgetId.trim() === '') {
          errors.push(`${p}: removeWidget requires widgetId.`);
        }
        break;
      case 'setFilters':
        if (!Array.isArray(op.filters)) errors.push(`${p}.filters must be an array.`);
        break;
      case 'addFilter':
        if (!isPlainRecord(op.filter) || typeof op.filter.field !== 'string') {
          errors.push(`${p}: addFilter requires filter object with field.`);
        }
        break;
      case 'addPage':
        if (!isPlainRecord(op.page) || typeof op.page.id !== 'string' || op.page.id.trim() === '') {
          errors.push(`${p}: addPage requires page object with id.`);
        }
        break;
      case 'removePage':
        if (typeof op.pageId !== 'string' || op.pageId.trim() === '') {
          errors.push(`${p}: removePage requires pageId.`);
        }
        break;
      case 'setTableConditionalFormats':
        if (typeof op.widgetId !== 'string' || !Array.isArray(op.rules)) {
          errors.push(`${p}: setTableConditionalFormats requires widgetId and rules[].`);
        }
        break;
      case 'setChartAnnotations':
        if (typeof op.widgetId !== 'string' || !Array.isArray(op.annotations)) {
          errors.push(`${p}: setChartAnnotations requires widgetId and annotations[].`);
        }
        break;
    }
  });

  return { valid: errors.length === 0, errors };
}

function executeOperations(
  draft: DeckConfig,
  operations: DeckPatchOperation[],
  errors: string[]
): void {
  for (let i = 0; i < operations.length; i++) {
    const op = operations[i]!;
    switch (op.op) {
      case 'setMetadata':
        if (op.title !== undefined) draft.title = op.title;
        if (op.theme !== undefined) draft.theme = op.theme;
        break;

      case 'addWidget': {
        if (draft.widgets.some((w) => w.id === op.widget.id)) {
          errors.push(`Cannot addWidget "${op.widget.id}": duplicate widget id.`);
          break;
        }
        const defSize = defaultWidgetSize(op.widget.type);
        const slot =
          op.widget.position ??
          (() => {
            const pos = findFirstAvailablePosition(
              toLayoutItems(draft.widgets),
              defSize.w,
              defSize.h,
              draft.layout.columns
            );
            return { x: pos.x, y: pos.y, w: defSize.w, h: defSize.h };
          })();
        draft.widgets.push(
          cloneConfig({
            ...op.widget,
            title: op.widget.title ?? op.widget.id,
            position: slot,
          }) as WidgetConfig
        );
        break;
      }

      case 'updateWidget': {
        const idx = draft.widgets.findIndex((w) => w.id === op.widgetId);
        if (idx === -1) {
          errors.push(`Cannot updateWidget "${op.widgetId}": widget not found.`);
          break;
        }
        const cur = draft.widgets[idx]!;
        const nextPatch = cloneConfig(op.patch);
        draft.widgets[idx] = {
          ...cur,
          ...nextPatch,
          position: nextPatch.position ? { ...cur.position, ...nextPatch.position } : cur.position,
          options: nextPatch.options ? { ...(cur.options ?? {}), ...nextPatch.options } : cur.options,
        };
        break;
      }

      case 'removeWidget': {
        const before = draft.widgets.length;
        draft.widgets = draft.widgets.filter((w) => w.id !== op.widgetId);
        if (draft.widgets.length === before) {
          errors.push(`Cannot removeWidget "${op.widgetId}": widget not found.`);
        }
        break;
      }

      case 'setFilters':
        draft.filters = cloneConfig(op.filters);
        break;

      case 'addFilter':
        draft.filters = [
          ...draft.filters.filter((f) => f.id !== op.filter.id),
          cloneConfig(op.filter),
        ];
        break;

      case 'clearFilters':
        draft.filters = [];
        break;

      case 'addPage': {
        const pages = [...(draft.pages ?? [])];
        if (pages.some((p) => p.id === op.page.id)) {
          errors.push(`Cannot addPage "${op.page.id}": duplicate page id.`);
          break;
        }
        pages.push(cloneConfig(op.page));
        draft.pages = pages;
        break;
      }

      case 'removePage': {
        const pages = draft.pages ?? [];
        const nextPages = pages.filter((p) => p.id !== op.pageId);
        if (nextPages.length === pages.length) {
          errors.push(`Cannot removePage "${op.pageId}": page not found.`);
          break;
        }
        draft.pages = nextPages;
        draft.widgets = draft.widgets.filter((w) => w.pageId !== op.pageId);
        if (draft.activePageId === op.pageId) {
          draft.activePageId = nextPages[0]?.id;
        }
        break;
      }

      case 'setTableConditionalFormats': {
        const widget = draft.widgets.find((w) => w.id === op.widgetId);
        if (!widget || widget.type !== 'table') {
          errors.push(`Cannot setTableConditionalFormats "${op.widgetId}": table widget not found.`);
          break;
        }
        widget.options = {
          ...(widget.options ?? {}),
          conditionalFormats: op.rules.length > 0 ? cloneConfig(op.rules) : undefined,
        };
        break;
      }

      case 'setChartAnnotations': {
        const widget = draft.widgets.find((w) => w.id === op.widgetId);
        if (!widget || widget.type !== 'chart') {
          errors.push(`Cannot setChartAnnotations "${op.widgetId}": chart widget not found.`);
          break;
        }
        widget.options = {
          ...(widget.options ?? {}),
          annotations: op.annotations.length > 0 ? cloneConfig(op.annotations) : undefined,
        };
        break;
      }
    }
  }
}

/**
 * Dry-runs a safe patch against a DeckConfig snapshot without mutating the source config.
 */
export function previewDeckPatch(
  currentConfig: DeckConfig,
  patch: unknown,
  opts: DeckPatchOptions = {}
): DeckPatchValidationResult {
  const schemaCheck = validateDeckPatch(patch);
  if (!schemaCheck.valid) {
    return {
      valid: false,
      errors: schemaCheck.errors,
      warnings: [],
      diagnostics: [],
      diffSummary: [],
      nextConfig: null,
    };
  }

  const baseClone = cloneConfig(currentConfig);
  const draft = cloneConfig(currentConfig);
  const execErrors: string[] = [];
  executeOperations(draft, (patch as DeckPatchDocument).operations, execErrors);

  if (execErrors.length > 0) {
    return {
      valid: false,
      errors: execErrors,
      warnings: [],
      diagnostics: [],
      diffSummary: [],
      nextConfig: null,
    };
  }

  const configCheck = validateDeckConfig(draft);
  if (!configCheck.valid) {
    return {
      valid: false,
      errors: configCheck.errors,
      warnings: [],
      diagnostics: [],
      diffSummary: [],
      nextConfig: null,
    };
  }

  const schemas = opts.datasetSchemas ?? {};
  const schemaIds = Object.keys(schemas);
  const diagnostics = diagnoseDeckConfig(draft, {
    datasetIds: schemaIds,
    datasetSchemas: schemas,
  });

  if (schemaIds.length > 0) {
    for (const widget of draft.widgets) {
      if (!widget.query) continue;
      const qCheck = validateQuerySpecAgainstSchemas(widget.query, schemas);
      for (const err of qCheck.errors) {
        diagnostics.push({
          severity: 'error',
          code: 'UNKNOWN_FIELD',
          path: `widgets.${widget.id}.query`,
          message: `Widget "${widget.title}" (${widget.id}): ${err}`,
        });
      }
    }
  }

  const warnings = diagnostics.filter((d) => d.severity === 'warning').map((d) => d.message);
  const diagErrors = diagnostics.filter((d) => d.severity === 'error').map((d) => d.message);

  if (opts.strictDiagnostics && diagErrors.length > 0) {
    return {
      valid: false,
      errors: diagErrors,
      warnings,
      diagnostics,
      diffSummary: [],
      nextConfig: null,
    };
  }

  return {
    valid: true,
    errors: [],
    warnings,
    diagnostics,
    diffSummary: summarizeConfigDiff(baseClone, draft),
    nextConfig: draft,
  };
}

/**
 * Previews, validates, and atomically applies a patch onto a live Deck instance (undoable).
 */
export function applyDeckPatch(
  target: NaturalLanguageTargetDeck,
  patch: unknown,
  opts: DeckPatchOptions = {}
): DeckPatchApplyResult {
  const result = previewDeckPatch(target.exportConfig(), patch, {
    ...opts,
    datasetSchemas: opts.datasetSchemas ?? target.getDatasetSchemas?.(),
  });
  if (!result.valid || !result.nextConfig) {
    return { ...result, applied: false };
  }
  target.applyConfigSnapshot(result.nextConfig);
  return { ...result, applied: true };
}

import { validateChartWidgetOptions } from './chart-options-validation.js';
import { validateParameterValue } from './parameters.js';
import {
  FILTER_OPERATORS,
  isFiniteNumber,
  isNonEmptyString,
  isPlainObject,
  validateFilterRule,
  validateQuerySpec,
} from './query-validation.js';
import { validateTableWidgetOptions } from './table-options-validation.js';
import type { DeckParameterConfig, ValidationResult } from './types.js';

export const DECK_CONFIG_VERSION = 1 as const;

const FILTER_CONTROL_KINDS = new Set(['select', 'multiSelect', 'range', 'dateRange']);
const ACTION_TRIGGERS = new Set(['select', 'drillThrough']);
const ACTION_KINDS = new Set(['navigatePage', 'filter', 'resetFilters']);
const ACTION_RESET_BEHAVIORS = new Set(['restoreOrigin', 'clearActionFilters', 'keepFilters']);
const ACTION_FILTER_SCOPES = new Set(['global', 'dataset', 'widget']);
const PARAMETER_TYPES = new Set(['string', 'number', 'boolean', 'date']);
const CONDITION_OPERATORS = new Set([
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'notIn',
  'isTrue',
  'isFalse',
]);
const PAGE_SIZES = new Set(['letter', 'a4']);
const PAGE_ORIENTATIONS = new Set(['portrait', 'landscape']);
const CONDITIONAL_TONES = new Set(['default', 'positive', 'warning', 'danger', 'info']);

function validateBuiltinWidgetOptions(
  type: string,
  options: Record<string, unknown>,
  path: string,
  errors: string[]
): void {
  if (type === 'text') {
    if (options.content !== undefined && typeof options.content !== 'string') {
      errors.push(`${path}.content: must be a string.`);
    }
    return;
  }

  if (type === 'chart' || type === 'kpi') {
    validateChartWidgetOptions(type, options, path, errors);
    return;
  }

  if (type === 'table') {
    validateTableWidgetOptions(options, path, errors);
  }
}

function isPrimitiveParameterValue(value: unknown): boolean {
  return (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    isFiniteNumber(value)
  );
}

function matchesParameterType(type: string, value: unknown): boolean {
  if (type === 'string') return typeof value === 'string';
  if (type === 'number') return isFiniteNumber(value);
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'date') {
    return typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Date.parse(value));
  }
  return false;
}

function validateConditionRule(rule: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(rule)) {
    errors.push(`${path}: must be an object.`);
    return;
  }
  if (!isNonEmptyString(rule.parameterId)) {
    errors.push(`${path}.parameterId: must be a non-empty string.`);
  }
  if (typeof rule.operator !== 'string' || !CONDITION_OPERATORS.has(rule.operator)) {
    errors.push(`${path}.operator: unsupported condition operator.`);
    return;
  }
  if (rule.operator === 'in' || rule.operator === 'notIn') {
    if (!Array.isArray(rule.value) || rule.value.some((v) => !isPrimitiveParameterValue(v))) {
      errors.push(`${path}.value: must be an array of primitive parameter values.`);
    }
  } else if (rule.operator !== 'isTrue' && rule.operator !== 'isFalse') {
    if (!isPrimitiveParameterValue(rule.value)) {
      errors.push(`${path}.value: must be a primitive parameter value.`);
    }
  }
}

function validateVisibilityRule(rule: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(rule)) {
    errors.push(`${path}: must be an object.`);
    return;
  }
  if ('rules' in rule) {
    if (rule.match !== undefined && rule.match !== 'and' && rule.match !== 'or') {
      errors.push(`${path}.match: must be "and" or "or".`);
    }
    if (!Array.isArray(rule.rules)) {
      errors.push(`${path}.rules: must be an array.`);
    } else {
      rule.rules.forEach((entry, idx) => {
        validateConditionRule(entry, `${path}.rules[${idx}]`, errors);
      });
    }
    return;
  }
  validateConditionRule(rule, path, errors);
}

export function validateDeckConfig(input: unknown): ValidationResult {
  const errors: string[] = [];

  if (!isPlainObject(input)) {
    return { valid: false, errors: ['Config must be a non-null object.'] };
  }

  if (input.version === undefined) {
    errors.push(`version: missing config version (expected ${DECK_CONFIG_VERSION}).`);
  } else if (!isFiniteNumber(input.version) || !Number.isInteger(input.version)) {
    errors.push(`version: must be an integer (expected ${DECK_CONFIG_VERSION}).`);
  } else if (input.version !== DECK_CONFIG_VERSION) {
    errors.push(
      `version: unsupported config version ${input.version} (supported: ${DECK_CONFIG_VERSION}).`
    );
  }

  if (!isNonEmptyString(input.id)) {
    errors.push('id: must be a non-empty string.');
  }

  if (typeof input.title !== 'string') {
    errors.push('title: must be a string.');
  }

  if (!isPlainObject(input.layout)) {
    errors.push('layout: must be an object.');
  } else {
    const layout = input.layout;
    if (
      !isFiniteNumber(layout.columns) ||
      !Number.isInteger(layout.columns) ||
      layout.columns < 1
    ) {
      errors.push('layout.columns: must be a positive integer.');
    }
    if (!isFiniteNumber(layout.rowHeight) || layout.rowHeight <= 0) {
      errors.push('layout.rowHeight: must be a finite positive number.');
    }
    if (!isFiniteNumber(layout.gap) || layout.gap < 0) {
      errors.push('layout.gap: must be a finite non-negative number.');
    }
  }

  if (!Array.isArray(input.widgets)) {
    errors.push('widgets: must be an array.');
  } else {
    const seenIds = new Set<string>();
    input.widgets.forEach((widget, idx) => {
      const wPath = `widgets[${idx}]`;
      if (!isPlainObject(widget)) {
        errors.push(`${wPath}: must be an object.`);
        return;
      }

      if (!isNonEmptyString(widget.id)) {
        errors.push(`${wPath}.id: must be a non-empty string.`);
      } else if (seenIds.has(widget.id)) {
        errors.push(`${wPath}.id: duplicate widget id "${widget.id}".`);
      } else {
        seenIds.add(widget.id);
      }

      if (!isNonEmptyString(widget.type)) {
        errors.push(`${wPath}.type: must be a non-empty string.`);
      }

      if (typeof widget.title !== 'string') {
        errors.push(`${wPath}.title: must be a string.`);
      }

      if (!isPlainObject(widget.position)) {
        errors.push(`${wPath}.position: must be an object.`);
      } else {
        const pos = widget.position;
        if (!isFiniteNumber(pos.x) || pos.x < 0) {
          errors.push(`${wPath}.position.x: must be a finite number >= 0.`);
        }
        if (!isFiniteNumber(pos.y) || pos.y < 0) {
          errors.push(`${wPath}.position.y: must be a finite number >= 0.`);
        }
        if (!isFiniteNumber(pos.w) || pos.w <= 0) {
          errors.push(`${wPath}.position.w: must be a finite number > 0.`);
        }
        if (!isFiniteNumber(pos.h) || pos.h <= 0) {
          errors.push(`${wPath}.position.h: must be a finite number > 0.`);
        }
        if (pos.minW !== undefined && (!isFiniteNumber(pos.minW) || pos.minW <= 0)) {
          errors.push(`${wPath}.position.minW: must be a finite number > 0.`);
        }
        if (pos.minH !== undefined && (!isFiniteNumber(pos.minH) || pos.minH <= 0)) {
          errors.push(`${wPath}.position.minH: must be a finite number > 0.`);
        }
      }

      if (widget.datasetId !== undefined && !isNonEmptyString(widget.datasetId)) {
        errors.push(`${wPath}.datasetId: must be a non-empty string if provided.`);
      }

      if (widget.sectionId !== undefined && !isNonEmptyString(widget.sectionId)) {
        errors.push(`${wPath}.sectionId: must be a non-empty string if provided.`);
      }

      if (widget.pageBreakBefore !== undefined && typeof widget.pageBreakBefore !== 'boolean') {
        errors.push(`${wPath}.pageBreakBefore: must be a boolean.`);
      }

      if (widget.query !== undefined) {
        validateQuerySpec(widget.query, `${wPath}.query`, errors);
      }

      if (widget.options !== undefined) {
        if (!isPlainObject(widget.options)) {
          errors.push(`${wPath}.options: must be an object.`);
        } else if (isNonEmptyString(widget.type)) {
          validateBuiltinWidgetOptions(widget.type, widget.options, `${wPath}.options`, errors);
        }
      }

      if (widget.visibleWhen !== undefined) {
        validateVisibilityRule(widget.visibleWhen, `${wPath}.visibleWhen`, errors);
      }

      if (widget.conditionalPresentation !== undefined) {
        if (!Array.isArray(widget.conditionalPresentation)) {
          errors.push(`${wPath}.conditionalPresentation: must be an array.`);
        } else {
          widget.conditionalPresentation.forEach((cp, cpIdx) => {
            const cpPath = `${wPath}.conditionalPresentation[${cpIdx}]`;
            if (!isPlainObject(cp)) {
              errors.push(`${cpPath}: must be an object.`);
              return;
            }
            if (cp.id !== undefined && !isNonEmptyString(cp.id)) {
              errors.push(`${cpPath}.id: must be a non-empty string if provided.`);
            }
            if (cp.when === undefined) {
              errors.push(`${cpPath}.when: is required.`);
            } else {
              validateVisibilityRule(cp.when, `${cpPath}.when`, errors);
            }
            if (cp.title !== undefined && typeof cp.title !== 'string') {
              errors.push(`${cpPath}.title: must be a string.`);
            }
            if (
              cp.tone !== undefined &&
              (typeof cp.tone !== 'string' || !CONDITIONAL_TONES.has(cp.tone))
            ) {
              errors.push(
                `${cpPath}.tone: must be "default", "positive", "warning", "danger", or "info".`
              );
            }
            if (cp.options !== undefined) {
              if (!isPlainObject(cp.options)) {
                errors.push(`${cpPath}.options: must be an object.`);
              } else if (isNonEmptyString(widget.type)) {
                validateBuiltinWidgetOptions(widget.type, cp.options, `${cpPath}.options`, errors);
              }
            }
          });
        }
      }
    });
  }

  if (!Array.isArray(input.filters)) {
    errors.push('filters: must be an array.');
  } else {
    input.filters.forEach((rule, idx) => {
      validateFilterRule(rule, `filters[${idx}]`, errors);
    });
  }

  if (input.filterControls !== undefined) {
    if (!Array.isArray(input.filterControls)) {
      errors.push('filterControls: must be an array.');
    } else {
      const seenControlIds = new Set<string>();
      input.filterControls.forEach((control, idx) => {
        const cPath = `filterControls[${idx}]`;
        if (!isPlainObject(control)) {
          errors.push(`${cPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(control.id)) {
          errors.push(`${cPath}.id: must be a non-empty string.`);
        } else if (seenControlIds.has(control.id)) {
          errors.push(`${cPath}.id: duplicate filter control id "${control.id}".`);
        } else {
          seenControlIds.add(control.id);
        }
        if (!isNonEmptyString(control.datasetId)) {
          errors.push(`${cPath}.datasetId: must be a non-empty string.`);
        }
        if (!isNonEmptyString(control.field)) {
          errors.push(`${cPath}.field: must be a non-empty string.`);
        }
        if (control.label !== undefined && typeof control.label !== 'string') {
          errors.push(`${cPath}.label: must be a string if provided.`);
        }
        if (
          control.kind !== undefined &&
          (typeof control.kind !== 'string' || !FILTER_CONTROL_KINDS.has(control.kind))
        ) {
          errors.push(`${cPath}.kind: must be one of select, multiSelect, range, dateRange.`);
        }
      });
    }
  }

  const validParametersById = new Map<string, DeckParameterConfig>();
  const seenParamIds = new Set<string>();

  if (input.parameters !== undefined) {
    if (!Array.isArray(input.parameters)) {
      errors.push('parameters: must be an array if provided.');
    } else {
      input.parameters.forEach((param, idx) => {
        const pPath = `parameters[${idx}]`;
        if (!isPlainObject(param)) {
          errors.push(`${pPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(param.id)) {
          errors.push(`${pPath}.id: must be a non-empty string.`);
        } else if (seenParamIds.has(param.id)) {
          errors.push(`${pPath}.id: duplicate parameter id "${param.id}".`);
        } else {
          seenParamIds.add(param.id);
        }
        if (!isNonEmptyString(param.label)) {
          errors.push(`${pPath}.label: must be a non-empty string.`);
        }
        if (typeof param.type !== 'string' || !PARAMETER_TYPES.has(param.type)) {
          errors.push(`${pPath}.type: must be "string", "number", "boolean", or "date".`);
          return;
        }
        const paramType = param.type;
        if (param.description !== undefined && typeof param.description !== 'string') {
          errors.push(`${pPath}.description: must be a string.`);
        }
        if (param.min !== undefined && !isFiniteNumber(param.min)) {
          errors.push(`${pPath}.min: must be a finite number.`);
        }
        if (param.max !== undefined && !isFiniteNumber(param.max)) {
          errors.push(`${pPath}.max: must be a finite number.`);
        }
        if (isFiniteNumber(param.min) && isFiniteNumber(param.max) && param.max < param.min) {
          errors.push(`${pPath}.max: must be >= min.`);
        }
        if (param.step !== undefined && (!isFiniteNumber(param.step) || param.step <= 0)) {
          errors.push(`${pPath}.step: must be a positive finite number.`);
        }
        if (param.allowedValues !== undefined) {
          if (!Array.isArray(param.allowedValues)) {
            errors.push(`${pPath}.allowedValues: must be an array.`);
          } else {
            param.allowedValues.forEach((entry, oIdx) => {
              const oPath = `${pPath}.allowedValues[${oIdx}]`;
              if (isPlainObject(entry)) {
                if (!matchesParameterType(paramType, entry.value)) {
                  errors.push(`${oPath}.value: must match parameter type "${paramType}".`);
                }
                if (entry.label !== undefined && typeof entry.label !== 'string') {
                  errors.push(`${oPath}.label: must be a string.`);
                }
              } else if (!matchesParameterType(paramType, entry)) {
                errors.push(`${oPath}: must match parameter type "${paramType}".`);
              }
            });
          }
        }
        if (isNonEmptyString(param.id) && !validParametersById.has(param.id)) {
          validParametersById.set(param.id, param as unknown as DeckParameterConfig);
        }
        if (!matchesParameterType(paramType, param.defaultValue)) {
          errors.push(`${pPath}.defaultValue: must match parameter type "${paramType}".`);
        } else {
          const typedParam = param as unknown as DeckParameterConfig;
          const check = validateParameterValue(typedParam, typedParam.defaultValue);
          if (!check.valid) {
            errors.push(`${pPath}.defaultValue: ${check.error}`);
          }
        }
      });
    }
  }

  if (input.parameterValues !== undefined) {
    if (!isPlainObject(input.parameterValues)) {
      errors.push('parameterValues: must be a plain object if provided.');
    } else {
      for (const [pId, pVal] of Object.entries(input.parameterValues)) {
        if (!isNonEmptyString(pId)) {
          errors.push('parameterValues: parameter id keys must be non-empty strings.');
          continue;
        }
        if (Array.isArray(input.parameters)) {
          const def = validParametersById.get(pId);
          if (!def) {
            errors.push(`parameterValues.${pId}: unknown parameter id "${pId}".`);
          } else {
            const check = validateParameterValue(def, pVal);
            if (!check.valid) {
              errors.push(`parameterValues.${pId}: ${check.error}`);
            }
          }
        } else if (!isPrimitiveParameterValue(pVal)) {
          errors.push(`parameterValues.${pId}: must be a string, finite number, or boolean.`);
        }
      }
    }
  }

  if (
    input.theme !== undefined &&
    (typeof input.theme !== 'string' || input.theme.trim().length === 0)
  ) {
    errors.push('theme: must be a non-empty string if provided.');
  }

  if (input.themeTokens !== undefined) {
    if (!isPlainObject(input.themeTokens)) {
      errors.push('themeTokens: must be a plain object if provided.');
    } else {
      for (const [tokenKey, tokenVal] of Object.entries(input.themeTokens)) {
        if (tokenKey === 'chartColors') {
          if (
            !Array.isArray(tokenVal) ||
            tokenVal.some((c) => typeof c !== 'string' || c.trim().length === 0)
          ) {
            errors.push('themeTokens.chartColors: must be an array of non-empty strings.');
          }
        } else if (typeof tokenVal !== 'string') {
          errors.push(`themeTokens.${tokenKey}: must be a string.`);
        }
      }
    }
  }

  if (
    input.density !== undefined &&
    input.density !== 'compact' &&
    input.density !== 'comfortable' &&
    input.density !== 'spacious'
  ) {
    errors.push('density: must be "compact", "comfortable", or "spacious" if provided.');
  }

  if (input.relationships !== undefined) {
    if (!Array.isArray(input.relationships)) {
      errors.push('relationships: must be an array if provided.');
    } else {
      input.relationships.forEach((r, idx) => {
        const rPath = `relationships[${idx}]`;
        if (!isPlainObject(r)) {
          errors.push(`${rPath}: must be an object.`);
          return;
        }
        if (typeof r.id !== 'string' || !r.id.trim()) {
          errors.push(`${rPath}.id: must be a non-empty string.`);
        }
        if (typeof r.fromDataset !== 'string' || !r.fromDataset.trim()) {
          errors.push(`${rPath}.fromDataset: must be a non-empty string.`);
        }
        if (typeof r.fromField !== 'string' || !r.fromField.trim()) {
          errors.push(`${rPath}.fromField: must be a non-empty string.`);
        }
        if (typeof r.toDataset !== 'string' || !r.toDataset.trim()) {
          errors.push(`${rPath}.toDataset: must be a non-empty string.`);
        }
        if (typeof r.toField !== 'string' || !r.toField.trim()) {
          errors.push(`${rPath}.toField: must be a non-empty string.`);
        }
        if (
          r.cardinality !== 'one-to-one' &&
          r.cardinality !== 'many-to-one' &&
          r.cardinality !== 'one-to-many'
        ) {
          errors.push(`${rPath}.cardinality: must be one-to-one, many-to-one, or one-to-many.`);
        }
      });
    }
  }

  if (input.comments !== undefined) {
    if (!Array.isArray(input.comments)) {
      errors.push('comments: must be an array if provided.');
    } else {
      input.comments.forEach((c, idx) => {
        const cPath = `comments[${idx}]`;
        if (!isPlainObject(c)) {
          errors.push(`${cPath}: must be an object.`);
          return;
        }
        if (typeof c.id !== 'string' || !c.id.trim()) {
          errors.push(`${cPath}.id: must be a non-empty string.`);
        }
        if (typeof c.widgetId !== 'string' || !c.widgetId.trim()) {
          errors.push(`${cPath}.widgetId: must be a non-empty string.`);
        }
        if (typeof c.author !== 'string' || !c.author.trim()) {
          errors.push(`${cPath}.author: must be a non-empty string.`);
        }
        if (typeof c.text !== 'string' || !c.text.trim()) {
          errors.push(`${cPath}.text: must be a non-empty string.`);
        }
        if (typeof c.createdAt !== 'string' || !c.createdAt.trim()) {
          errors.push(`${cPath}.createdAt: must be an ISO timestamp string.`);
        }
      });
    }
  }

  if (input.actions !== undefined) {
    if (!Array.isArray(input.actions)) {
      errors.push('actions: must be an array if provided.');
    } else {
      const seenActionIds = new Set<string>();
      const validPageIds = Array.isArray(input.pages)
        ? new Set(
            input.pages
              .filter((p): p is { id: string } => isPlainObject(p) && isNonEmptyString(p.id))
              .map((p) => p.id)
          )
        : null;

      input.actions.forEach((action, idx) => {
        const aPath = `actions[${idx}]`;
        if (!isPlainObject(action)) {
          errors.push(`${aPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(action.id)) {
          errors.push(`${aPath}.id: must be a non-empty string.`);
        } else if (seenActionIds.has(action.id)) {
          errors.push(`${aPath}.id: duplicate action id "${action.id}".`);
        } else {
          seenActionIds.add(action.id);
        }
        if (action.label !== undefined && typeof action.label !== 'string') {
          errors.push(`${aPath}.label: must be a string.`);
        }
        if (!isNonEmptyString(action.sourceWidgetId)) {
          errors.push(`${aPath}.sourceWidgetId: must be a non-empty string.`);
        }
        if (typeof action.trigger !== 'string' || !ACTION_TRIGGERS.has(action.trigger)) {
          errors.push(`${aPath}.trigger: must be "select" or "drillThrough".`);
        }
        if (typeof action.kind !== 'string' || !ACTION_KINDS.has(action.kind)) {
          errors.push(`${aPath}.kind: must be "navigatePage", "filter", or "resetFilters".`);
        }
        if (action.kind === 'navigatePage') {
          if (!isNonEmptyString(action.targetPageId)) {
            errors.push(`${aPath}.targetPageId: must be a non-empty string for navigatePage.`);
          } else if (validPageIds && !validPageIds.has(action.targetPageId)) {
            errors.push(`${aPath}.targetPageId: unknown page id "${action.targetPageId}".`);
          }
        } else if (action.targetPageId !== undefined && !isNonEmptyString(action.targetPageId)) {
          errors.push(`${aPath}.targetPageId: must be a non-empty string if provided.`);
        }
        if (
          action.filterScope !== undefined &&
          (typeof action.filterScope !== 'string' || !ACTION_FILTER_SCOPES.has(action.filterScope))
        ) {
          errors.push(`${aPath}.filterScope: must be "global", "dataset", or "widget".`);
        }
        if (action.targetDatasetId !== undefined && !isNonEmptyString(action.targetDatasetId)) {
          errors.push(`${aPath}.targetDatasetId: must be a non-empty string if provided.`);
        }
        if (action.targetWidgetIds !== undefined) {
          if (
            !Array.isArray(action.targetWidgetIds) ||
            action.targetWidgetIds.some((id) => !isNonEmptyString(id))
          ) {
            errors.push(`${aPath}.targetWidgetIds: must be an array of non-empty strings.`);
          }
        }
        if (
          action.resetBehavior !== undefined &&
          (typeof action.resetBehavior !== 'string' || !ACTION_RESET_BEHAVIORS.has(action.resetBehavior))
        ) {
          errors.push(
            `${aPath}.resetBehavior: must be "restoreOrigin", "clearActionFilters", or "keepFilters".`
          );
        }
        if (action.parameterMappings !== undefined) {
          if (!Array.isArray(action.parameterMappings)) {
            errors.push(`${aPath}.parameterMappings: must be an array.`);
          } else {
            action.parameterMappings.forEach((m, mIdx) => {
              const mPath = `${aPath}.parameterMappings[${mIdx}]`;
              if (!isPlainObject(m)) {
                errors.push(`${mPath}: must be an object.`);
                return;
              }
              if (!isNonEmptyString(m.sourceField)) {
                errors.push(`${mPath}.sourceField: must be a non-empty string.`);
              }
              if (!isNonEmptyString(m.targetField)) {
                errors.push(`${mPath}.targetField: must be a non-empty string.`);
              }
              if (
                m.operator !== undefined &&
                (typeof m.operator !== 'string' || !FILTER_OPERATORS.has(m.operator))
              ) {
                errors.push(`${mPath}.operator: unsupported filter operator.`);
              }
              if (m.targetDatasetId !== undefined && !isNonEmptyString(m.targetDatasetId)) {
                errors.push(`${mPath}.targetDatasetId: must be a non-empty string if provided.`);
              }
            });
          }
        }
      });
    }
  }

  const validPageIdsForBookmarks = Array.isArray(input.pages)
    ? new Set(
        input.pages
          .filter((p): p is { id: string } => isPlainObject(p) && isNonEmptyString(p.id))
          .map((p) => p.id)
      )
    : null;
  const seenBookmarkIds = new Set<string>();

  if (input.bookmarks !== undefined) {
    if (!Array.isArray(input.bookmarks)) {
      errors.push('bookmarks: must be an array if provided.');
    } else {
      input.bookmarks.forEach((bm, idx) => {
        const bPath = `bookmarks[${idx}]`;
        if (!isPlainObject(bm)) {
          errors.push(`${bPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(bm.id)) {
          errors.push(`${bPath}.id: must be a non-empty string.`);
        } else if (seenBookmarkIds.has(bm.id)) {
          errors.push(`${bPath}.id: duplicate bookmark id "${bm.id}".`);
        } else {
          seenBookmarkIds.add(bm.id);
        }
        if (!isNonEmptyString(bm.name)) {
          errors.push(`${bPath}.name: must be a non-empty string.`);
        }
        if (bm.description !== undefined && typeof bm.description !== 'string') {
          errors.push(`${bPath}.description: must be a string.`);
        }
        if (bm.createdAt !== undefined && typeof bm.createdAt !== 'string') {
          errors.push(`${bPath}.createdAt: must be a string.`);
        }
        if (bm.updatedAt !== undefined && typeof bm.updatedAt !== 'string') {
          errors.push(`${bPath}.updatedAt: must be a string.`);
        }
        if (bm.activePageId !== undefined && bm.activePageId !== null) {
          if (!isNonEmptyString(bm.activePageId)) {
            errors.push(`${bPath}.activePageId: must be null or a non-empty string.`);
          } else if (validPageIdsForBookmarks && !validPageIdsForBookmarks.has(bm.activePageId)) {
            errors.push(`${bPath}.activePageId: unknown page id "${bm.activePageId}".`);
          }
        }
        if (!Array.isArray(bm.filters)) {
          errors.push(`${bPath}.filters: must be an array.`);
        } else {
          bm.filters.forEach((rule, rIdx) => {
            validateFilterRule(rule, `${bPath}.filters[${rIdx}]`, errors);
          });
        }
        if (bm.widgetStates !== undefined) {
          if (!isPlainObject(bm.widgetStates)) {
            errors.push(`${bPath}.widgetStates: must be a plain object.`);
          } else {
            for (const [wId, wState] of Object.entries(bm.widgetStates)) {
              if (!isNonEmptyString(wId)) {
                errors.push(`${bPath}.widgetStates: widget id keys must be non-empty strings.`);
              } else if (!isPlainObject(wState)) {
                errors.push(`${bPath}.widgetStates.${wId}: must be an object.`);
              }
            }
          }
        }
        if (bm.parameterValues !== undefined) {
          if (!isPlainObject(bm.parameterValues)) {
            errors.push(`${bPath}.parameterValues: must be a plain object.`);
          } else {
            for (const [pId, pVal] of Object.entries(bm.parameterValues)) {
              if (!isNonEmptyString(pId)) {
                errors.push(`${bPath}.parameterValues: parameter keys must be non-empty strings.`);
              } else if (!isPrimitiveParameterValue(pVal)) {
                errors.push(
                  `${bPath}.parameterValues.${pId}: must be a string, finite number, or boolean.`
                );
              }
            }
          }
        }
        if (bm.scope !== undefined) {
          if (!isPlainObject(bm.scope)) {
            errors.push(`${bPath}.scope: must be an object.`);
          } else {
            for (const key of [
              'includePage',
              'includeFilters',
              'includeWidgetStates',
              'includeParameters',
            ]) {
              if (bm.scope[key] !== undefined && typeof bm.scope[key] !== 'boolean') {
                errors.push(`${bPath}.scope.${key}: must be a boolean.`);
              }
            }
          }
        }
      });
    }
  }

  if (input.activeBookmarkId !== undefined) {
    if (!isNonEmptyString(input.activeBookmarkId)) {
      errors.push('activeBookmarkId: must be a non-empty string if provided.');
    } else if (Array.isArray(input.bookmarks) && !seenBookmarkIds.has(input.activeBookmarkId)) {
      errors.push(`activeBookmarkId: unknown bookmark id "${input.activeBookmarkId}".`);
    }
  }

  if (input.sections !== undefined) {
    if (!Array.isArray(input.sections)) {
      errors.push('sections: must be an array if provided.');
    } else {
      const seenSectionIds = new Set<string>();
      input.sections.forEach((sec, idx) => {
        const sPath = `sections[${idx}]`;
        if (!isPlainObject(sec)) {
          errors.push(`${sPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(sec.id)) {
          errors.push(`${sPath}.id: must be a non-empty string.`);
        } else if (seenSectionIds.has(sec.id)) {
          errors.push(`${sPath}.id: duplicate section id "${sec.id}".`);
        } else {
          seenSectionIds.add(sec.id);
        }
        if (!isNonEmptyString(sec.title)) {
          errors.push(`${sPath}.title: must be a non-empty string.`);
        }
        if (sec.description !== undefined && typeof sec.description !== 'string') {
          errors.push(`${sPath}.description: must be a string.`);
        }
        if (sec.pageId !== undefined) {
          if (!isNonEmptyString(sec.pageId)) {
            errors.push(`${sPath}.pageId: must be a non-empty string if provided.`);
          } else if (validPageIdsForBookmarks && !validPageIdsForBookmarks.has(sec.pageId)) {
            errors.push(`${sPath}.pageId: unknown page id "${sec.pageId}".`);
          }
        }
        if (sec.order !== undefined && !isFiniteNumber(sec.order)) {
          errors.push(`${sPath}.order: must be a finite number.`);
        }
        for (const flag of ['collapsible', 'collapsed', 'pageBreakBefore']) {
          if (sec[flag] !== undefined && typeof sec[flag] !== 'boolean') {
            errors.push(`${sPath}.${flag}: must be a boolean.`);
          }
        }
        if (sec.visibleWhen !== undefined) {
          validateVisibilityRule(sec.visibleWhen, `${sPath}.visibleWhen`, errors);
        }
      });
    }
  }

  if (input.narrowLayout !== undefined) {
    if (!Array.isArray(input.narrowLayout)) {
      errors.push('narrowLayout: must be an array if provided.');
    } else {
      const seenNarrowIds = new Set<string>();
      input.narrowLayout.forEach((item, idx) => {
        const nPath = `narrowLayout[${idx}]`;
        if (!isPlainObject(item)) {
          errors.push(`${nPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(item.widgetId)) {
          errors.push(`${nPath}.widgetId: must be a non-empty string.`);
        } else if (seenNarrowIds.has(item.widgetId)) {
          errors.push(`${nPath}.widgetId: duplicate widget id "${item.widgetId}".`);
        } else {
          seenNarrowIds.add(item.widgetId);
        }
        if (!isFiniteNumber(item.order) || !Number.isInteger(item.order) || item.order < 0) {
          errors.push(`${nPath}.order: must be a non-negative integer.`);
        }
        if (item.h !== undefined && (!isFiniteNumber(item.h) || item.h <= 0)) {
          errors.push(`${nPath}.h: must be a positive finite number.`);
        }
        if (item.hidden !== undefined && typeof item.hidden !== 'boolean') {
          errors.push(`${nPath}.hidden: must be a boolean.`);
        }
      });
    }
  }

  if (input.pagination !== undefined) {
    if (!isPlainObject(input.pagination)) {
      errors.push('pagination: must be an object if provided.');
    } else {
      const pg = input.pagination;
      if (
        pg.pageSize !== undefined &&
        (typeof pg.pageSize !== 'string' || !PAGE_SIZES.has(pg.pageSize))
      ) {
        errors.push('pagination.pageSize: must be "letter" or "a4".');
      }
      if (
        pg.orientation !== undefined &&
        (typeof pg.orientation !== 'string' || !PAGE_ORIENTATIONS.has(pg.orientation))
      ) {
        errors.push('pagination.orientation: must be "portrait" or "landscape".');
      }
      if (pg.repeatHeader !== undefined && typeof pg.repeatHeader !== 'string') {
        errors.push('pagination.repeatHeader: must be a string.');
      }
      if (pg.repeatFooter !== undefined && typeof pg.repeatFooter !== 'string') {
        errors.push('pagination.repeatFooter: must be a string.');
      }
      if (
        pg.maxRowsPerPage !== undefined &&
        (!isFiniteNumber(pg.maxRowsPerPage) ||
          !Number.isInteger(pg.maxRowsPerPage) ||
          pg.maxRowsPerPage < 1)
      ) {
        errors.push('pagination.maxRowsPerPage: must be a positive integer.');
      }
      if (pg.showPageNumbers !== undefined && typeof pg.showPageNumbers !== 'boolean') {
        errors.push('pagination.showPageNumbers: must be a boolean.');
      }
    }
  }

  if (input.savedQuestions !== undefined) {
    if (!Array.isArray(input.savedQuestions)) {
      errors.push('savedQuestions: must be an array if provided.');
    } else {
      const seenQIds = new Set<string>();
      input.savedQuestions.forEach((q, idx) => {
        const qPath = `savedQuestions[${idx}]`;
        if (!isPlainObject(q)) {
          errors.push(`${qPath}: must be an object.`);
          return;
        }
        if ('rows' in q) {
          errors.push(`${qPath}.rows: source records must not be persisted in savedQuestions.`);
        }
        if (q.version !== 1) {
          errors.push(`${qPath}.version: must be 1.`);
        }
        if (!isNonEmptyString(q.id)) {
          errors.push(`${qPath}.id: must be a non-empty string.`);
        } else if (seenQIds.has(q.id)) {
          errors.push(`${qPath}.id: duplicate question id "${q.id}".`);
        } else {
          seenQIds.add(q.id);
        }
        if (!isNonEmptyString(q.title)) {
          errors.push(`${qPath}.title: must be a non-empty string.`);
        }
        if (!isNonEmptyString(q.datasetId)) {
          errors.push(`${qPath}.datasetId: must be a non-empty string.`);
        }
        if (!isNonEmptyString(q.measureField)) {
          errors.push(`${qPath}.measureField: must be a non-empty string.`);
        }
        if (q.freshnessMode !== 'live' && q.freshnessMode !== 'snapshot') {
          errors.push(`${qPath}.freshnessMode: must be "live" or "snapshot".`);
        }
        if (!isPlainObject(q.query)) {
          errors.push(`${qPath}.query: must be an object.`);
        } else {
          validateQuerySpec(q.query, `${qPath}.query`, errors);
        }
        if (!Array.isArray(q.filters)) {
          errors.push(`${qPath}.filters: must be an array.`);
        } else {
          q.filters.forEach((rule, rIdx) => {
            validateFilterRule(rule, `${qPath}.filters[${rIdx}]`, errors);
          });
        }
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

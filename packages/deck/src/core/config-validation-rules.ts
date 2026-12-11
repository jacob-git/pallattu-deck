import { validateChartWidgetOptions } from './chart-options-validation.js';
import { validateParameterValue } from './parameters.js';
import {
  isFiniteNumber,
  isNonEmptyString,
  isPlainObject,
  validateQuerySpec,
} from './query-validation.js';
import { validateTableWidgetOptions } from './table-options-validation.js';
import type { DeckParameterConfig } from './types.js';

const FILTER_CONTROL_KINDS = new Set(['select', 'multiSelect', 'range', 'dateRange']);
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
const CONDITIONAL_TONES = new Set(['default', 'positive', 'warning', 'danger', 'info']);

export function isPrimitiveParameterValue(value: unknown): boolean {
  return (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    isFiniteNumber(value)
  );
}

export function matchesParameterType(type: string, value: unknown): boolean {
  if (type === 'string') return typeof value === 'string';
  if (type === 'number') return isFiniteNumber(value);
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'date') {
    return typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Date.parse(value));
  }
  return false;
}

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

export function validateConditionRule(rule: unknown, path: string, errors: string[]): void {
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

export function validateVisibilityRule(rule: unknown, path: string, errors: string[]): void {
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

/** Validates the dashboard widgets array, geometry, queries, options, and conditional overrides. */
export function validateWidgetsSection(widgets: unknown, errors: string[]): void {
  if (!Array.isArray(widgets)) {
    errors.push('widgets: must be an array.');
    return;
  }
  const seenIds = new Set<string>();
  widgets.forEach((widget, idx) => {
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

/** Validates dashboard filter bar control descriptors. */
export function validateFilterControlsSection(filterControls: unknown, errors: string[]): void {
  if (filterControls === undefined) return;
  if (!Array.isArray(filterControls)) {
    errors.push('filterControls: must be an array.');
    return;
  }
  const seenControlIds = new Set<string>();
  filterControls.forEach((control, idx) => {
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

/** Validates typed parameters and their runtime parameterValues map. */
export function validateParametersSection(
  parameters: unknown,
  parameterValues: unknown,
  errors: string[]
): void {
  const validParametersById = new Map<string, DeckParameterConfig>();
  const seenParamIds = new Set<string>();

  if (parameters !== undefined) {
    if (!Array.isArray(parameters)) {
      errors.push('parameters: must be an array if provided.');
    } else {
      parameters.forEach((param, idx) => {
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

  if (parameterValues !== undefined) {
    if (!isPlainObject(parameterValues)) {
      errors.push('parameterValues: must be a plain object if provided.');
    } else {
      for (const [pId, pVal] of Object.entries(parameterValues)) {
        if (!isNonEmptyString(pId)) {
          errors.push('parameterValues: parameter id keys must be non-empty strings.');
          continue;
        }
        if (Array.isArray(parameters)) {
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
}

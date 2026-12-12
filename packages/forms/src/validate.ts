import { resolveFieldStates } from './conditions.js';
import { parseLocalizedNumber } from './format.js';
import { getSchemaFields } from './state.js';
import type {
  FormCrossFieldRule,
  FormFieldError,
  FormFieldSchema,
  FormSchema,
  FormValidationResult,
} from './types.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function validateSingleField(
  field: FormFieldSchema,
  value: unknown,
  values: Readonly<Record<string, unknown>>,
  fieldNamePath: string,
  locale: string
): FormFieldError | null {
  if (field.required) {
    if (field.type === 'checkbox') {
      if (value !== true) {
        return { field: fieldNamePath, message: `${field.label} is required.` };
      }
    } else if (isEmpty(value)) {
      return { field: fieldNamePath, message: `${field.label} is required.` };
    }
  }

  if (isEmpty(value) && field.type !== 'array') {
    if (field.validate) {
      const custom = field.validate(value, values);
      if (custom) return { field: fieldNamePath, message: custom };
    }
    return null;
  }

  if (field.type === 'email' && typeof value === 'string' && !EMAIL_RE.test(value.trim())) {
    return { field: fieldNamePath, message: `${field.label} must be a valid email address.` };
  }

  if (field.type === 'number' || field.type === 'currency') {
    const num =
      typeof value === 'number'
        ? value
        : parseLocalizedNumber(String(value ?? ''), locale);
    if (num === null || !Number.isFinite(num)) {
      return { field: fieldNamePath, message: `${field.label} must be a valid number.` };
    }
    if (field.min !== undefined && num < field.min) {
      return { field: fieldNamePath, message: `${field.label} must be at least ${field.min}.` };
    }
    if (field.max !== undefined && num > field.max) {
      return { field: fieldNamePath, message: `${field.label} must be at most ${field.max}.` };
    }
  }

  if (typeof value === 'string') {
    if (field.minLength !== undefined && value.length < field.minLength) {
      return {
        field: fieldNamePath,
        message: `${field.label} must be at least ${field.minLength} characters.`,
      };
    }
    if (field.maxLength !== undefined && value.length > field.maxLength) {
      return {
        field: fieldNamePath,
        message: `${field.label} must be at most ${field.maxLength} characters.`,
      };
    }
    if (field.pattern) {
      const re = new RegExp(field.pattern);
      if (!re.test(value)) {
        return {
          field: fieldNamePath,
          message: field.patternMessage ?? `${field.label} format is invalid.`,
        };
      }
    }
  }

  if (field.type === 'array') {
    const arr = Array.isArray(value) ? value : [];
    if (field.minItems !== undefined && arr.length < field.minItems) {
      return {
        field: fieldNamePath,
        message: `${field.label} requires at least ${field.minItems} item(s).`,
      };
    }
    if (field.maxItems !== undefined && arr.length > field.maxItems) {
      return {
        field: fieldNamePath,
        message: `${field.label} allows at most ${field.maxItems} item(s).`,
      };
    }
  }

  if (field.validate) {
    const custom = field.validate(value, values);
    if (custom) return { field: fieldNamePath, message: custom };
  }

  return null;
}

function evaluateCrossFieldRule(
  rule: FormCrossFieldRule,
  values: Readonly<Record<string, unknown>>
): FormFieldError | null {
  const left = values[rule.field];
  const right = values[rule.otherField];
  if (isEmpty(left) && isEmpty(right)) return null;

  if (rule.op === 'matchField') {
    if (left !== right) return { field: rule.field, message: rule.message };
    return null;
  }
  if (rule.op === 'dateGteField') {
    const lMs = typeof left === 'string' ? Date.parse(left) : NaN;
    const rMs = typeof right === 'string' ? Date.parse(right) : NaN;
    if (Number.isFinite(lMs) && Number.isFinite(rMs) && lMs < rMs) {
      return { field: rule.field, message: rule.message };
    }
    return null;
  }
  if (rule.op === 'numberGteField') {
    const ln = Number(left);
    const rn = Number(right);
    if (Number.isFinite(ln) && Number.isFinite(rn) && ln < rn) {
      return { field: rule.field, message: rule.message };
    }
  }
  return null;
}

export function validateFormSync(
  schema: FormSchema,
  values: Readonly<Record<string, unknown>>,
  options: { stepIndex?: number; locale?: string } = {}
): FormValidationResult {
  const locale = options.locale ?? 'en-US';
  const fields = getSchemaFields(schema, options.stepIndex);
  const states = resolveFieldStates(schema, values);
  const errors: FormFieldError[] = [];

  for (const field of fields) {
    const state = states[field.name];
    if (state && !state.visible) continue;
    const err = validateSingleField(field, values[field.name], values, field.name, locale);
    if (err) errors.push(err);

    if (field.type === 'array' && field.items && Array.isArray(values[field.name])) {
      const itemsArr = values[field.name] as Array<Record<string, unknown>>;
      for (let idx = 0; idx < itemsArr.length; idx++) {
        const row = itemsArr[idx] ?? {};
        for (const sub of field.items) {
          const subErr = validateSingleField(
            sub,
            row[sub.name],
            row,
            `${field.name}[${idx}].${sub.name}`,
            locale
          );
          if (subErr) errors.push(subErr);
        }
      }
    }
  }

  const fieldNames = new Set(fields.map((f) => f.name));
  for (const rule of schema.crossFieldRules ?? []) {
    if (!fieldNames.has(rule.field)) continue;
    const fState = states[rule.field];
    const oState = states[rule.otherField];
    if ((fState && !fState.visible) || (oState && !oState.visible)) continue;
    const err = evaluateCrossFieldRule(rule, values);
    if (err) errors.push(err);
  }

  return { valid: errors.length === 0, errors };
}

export async function validateFormAsync(
  schema: FormSchema,
  values: Readonly<Record<string, unknown>>,
  options: { stepIndex?: number; locale?: string; signal?: AbortSignal } = {}
): Promise<FormValidationResult> {
  const syncRes = validateFormSync(schema, values, options);
  const errors = [...syncRes.errors];
  const invalidFields = new Set(errors.map((e) => e.field));

  const fields = getSchemaFields(schema, options.stepIndex);
  const states = resolveFieldStates(schema, values);

  for (const field of fields) {
    if (options.signal?.aborted) {
      return { valid: false, errors };
    }
    const state = states[field.name];
    if (state && !state.visible) continue;
    if (!field.asyncValidate || invalidFields.has(field.name)) continue;
    const msg = await field.asyncValidate(values[field.name], values, options.signal);
    if (options.signal?.aborted) {
      return { valid: false, errors };
    }
    if (msg) {
      errors.push({ field: field.name, message: msg });
    }
  }

  return { valid: errors.length === 0, errors };
}

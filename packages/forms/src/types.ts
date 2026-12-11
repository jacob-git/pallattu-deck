export type FormFieldType =
  | 'text'
  | 'textarea'
  | 'email'
  | 'number'
  | 'currency'
  | 'date'
  | 'select'
  | 'checkbox'
  | 'radio'
  | 'array';

export type FormConditionOp =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'in'
  | 'notEmpty'
  | 'empty';

export interface FormConditionRule {
  field: string;
  op: FormConditionOp;
  value?: unknown;
}

export type FormConditionExpr =
  | FormConditionRule
  | { all: readonly FormConditionExpr[] }
  | { any: readonly FormConditionExpr[] }
  | { not: FormConditionExpr };

export interface FormFieldOption {
  value: string;
  label: string;
}

export type FormSyncValidator = (
  value: unknown,
  values: Readonly<Record<string, unknown>>
) => string | null | undefined;

export type FormAsyncValidator = (
  value: unknown,
  values: Readonly<Record<string, unknown>>,
  signal?: AbortSignal
) => Promise<string | null | undefined>;

export interface FormFieldSchema {
  name: string;
  label: string;
  type: FormFieldType;
  required?: boolean;
  placeholder?: string;
  description?: string;
  defaultValue?: unknown;
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  patternMessage?: string;
  options?: readonly FormFieldOption[];
  currency?: string;
  visibleWhen?: FormConditionExpr;
  disabledWhen?: FormConditionExpr;
  items?: readonly FormFieldSchema[];
  minItems?: number;
  maxItems?: number;
  validate?: FormSyncValidator;
  asyncValidate?: FormAsyncValidator;
}

export type FormCrossFieldOp = 'matchField' | 'dateGteField' | 'numberGteField';

export interface FormCrossFieldRule {
  id: string;
  field: string;
  otherField: string;
  op: FormCrossFieldOp;
  message: string;
}

export interface FormStepSchema {
  id: string;
  title: string;
  description?: string;
  fields: readonly FormFieldSchema[];
}

export interface FormSchema {
  schemaVersion: 1;
  id?: string;
  title?: string;
  fields?: readonly FormFieldSchema[];
  steps?: readonly FormStepSchema[];
  crossFieldRules?: readonly FormCrossFieldRule[];
}

export interface FormFieldRuntimeState {
  visible: boolean;
  disabled: boolean;
}

export interface FormFieldError {
  field: string;
  message: string;
}

export interface FormValidationResult {
  valid: boolean;
  errors: FormFieldError[];
}

export interface FormDraftPayload {
  schemaVersion: 1;
  formId?: string;
  stepIndex: number;
  values: Record<string, unknown>;
  updatedAt: number;
}

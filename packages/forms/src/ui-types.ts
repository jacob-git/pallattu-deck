import type { FormDraftPayload, FormFieldError, FormSchema } from './types.js';

export type FormTheme = 'light' | 'dark';

export type FormTextDirection = 'ltr' | 'rtl';

export interface FormMessages {
  regionLabel: string;
  stepProgress: string;
  backButton: string;
  nextButton: string;
  submitButton: string;
  saveDraftButton: string;
  resetButton: string;
  addItemButton: string;
  removeItemButton: string;
  moveUpButton: string;
  moveDownButton: string;
  requiredBadge: string;
  errorSummaryHeading: string;
  validatingAsync: string;
  draftSavedAnnouncement: string;
  submittedAnnouncement: string;
  validationFailedAnnouncement: string;
  stepChangedAnnouncement: string;
}

export const defaultFormMessages: FormMessages = {
  regionLabel: 'Enterprise form',
  stepProgress: 'Step {current} of {total}: {title}',
  backButton: 'Back',
  nextButton: 'Next step',
  submitButton: 'Submit',
  saveDraftButton: 'Save draft',
  resetButton: 'Reset',
  addItemButton: '+ Add item',
  removeItemButton: 'Remove',
  moveUpButton: 'Up',
  moveDownButton: 'Down',
  requiredBadge: '*',
  errorSummaryHeading: 'Please fix {count} validation issue(s):',
  validatingAsync: 'Validating...',
  draftSavedAnnouncement: 'Saved form draft',
  submittedAnnouncement: 'Submitted form successfully',
  validationFailedAnnouncement: 'Validation failed with {count} error(s)',
  stepChangedAnnouncement: 'Moved to step {current}: {title}',
};

export interface FormChangeEvent {
  values: Record<string, unknown>;
  changedField: string | null;
  dirtyFields: string[];
  dirty: boolean;
}

export interface FormStepChangeEvent {
  stepIndex: number;
  stepId: string;
  stepTitle: string;
}

export interface FormSubmitEvent {
  values: Record<string, unknown>;
  stepIndex: number;
}

export interface PallattuFormOptions {
  schema: FormSchema;
  initialValues?: Readonly<Record<string, unknown>>;
  stepIndex?: number;
  theme?: FormTheme;
  dir?: FormTextDirection;
  locale?: string;
  readOnly?: boolean;
  autosaveDebounceMs?: number;
  messages?: Partial<FormMessages>;
  onChange?: (event: FormChangeEvent) => void;
  onStepChange?: (event: FormStepChangeEvent) => void;
  onDraftSave?: (draft: FormDraftPayload) => void;
  onSubmit?: (event: FormSubmitEvent) => void;
  onError?: (error: Error) => void;
}

export interface PallattuFormState {
  values: Record<string, unknown>;
  stepIndex: number;
  totalSteps: number;
  dirtyFields: string[];
  dirty: boolean;
  errors: FormFieldError[];
  valid: boolean;
  validating: boolean;
}

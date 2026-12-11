import {
  validateCompositionSections,
  validateSavedQuestionsSection,
} from './config-validation-composition.js';
import {
  validateFilterControlsSection,
  validateParametersSection,
  validateWidgetsSection,
} from './config-validation-rules.js';
import {
  validateActionsSection,
  validateBookmarksSection,
  validateCommentsSection,
  validateRelationshipsSection,
  validateThemeAndDensity,
} from './config-validation-sections.js';
import {
  isFiniteNumber,
  isNonEmptyString,
  isPlainObject,
  validateFilterRule,
} from './query-validation.js';
import type { ValidationResult } from './types.js';

export const DECK_CONFIG_VERSION = 1 as const;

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

  validateWidgetsSection(input.widgets, errors);

  if (!Array.isArray(input.filters)) {
    errors.push('filters: must be an array.');
  } else {
    input.filters.forEach((rule, idx) => {
      validateFilterRule(rule, `filters[${idx}]`, errors);
    });
  }

  validateFilterControlsSection(input.filterControls, errors);
  validateParametersSection(input.parameters, input.parameterValues, errors);
  validateThemeAndDensity(input, errors);
  validateRelationshipsSection(input.relationships, errors);
  validateCommentsSection(input.comments, errors);
  validateActionsSection(input.actions, input.pages, errors);
  validateBookmarksSection(input.bookmarks, input.activeBookmarkId, input.pages, errors);
  validateCompositionSections(
    input.sections,
    input.narrowLayout,
    input.pagination,
    input.pages,
    errors
  );
  validateSavedQuestionsSection(input.savedQuestions, errors);

  return { valid: errors.length === 0, errors };
}

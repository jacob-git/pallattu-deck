import { validateVisibilityRule } from './config-validation-rules.js';
import {
  isFiniteNumber,
  isNonEmptyString,
  isPlainObject,
  validateFilterRule,
  validateQuerySpec,
} from './query-validation.js';

const PAGE_SIZES = new Set(['letter', 'a4']);
const PAGE_ORIENTATIONS = new Set(['portrait', 'landscape']);

function collectValidPageIds(pages: unknown): Set<string> | null {
  if (!Array.isArray(pages)) return null;
  return new Set(
    pages
      .filter((p): p is { id: string } => isPlainObject(p) && isNonEmptyString(p.id))
      .map((p) => p.id)
  );
}

/** Validates page composition sections, narrow-layout overrides, and print pagination. */
export function validateCompositionSections(
  sections: unknown,
  narrowLayout: unknown,
  pagination: unknown,
  pages: unknown,
  errors: string[]
): void {
  const validPageIds = collectValidPageIds(pages);

  if (sections !== undefined) {
    if (!Array.isArray(sections)) {
      errors.push('sections: must be an array if provided.');
    } else {
      const seenSectionIds = new Set<string>();
      sections.forEach((sec, idx) => {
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
          } else if (validPageIds && !validPageIds.has(sec.pageId)) {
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

  if (narrowLayout !== undefined) {
    if (!Array.isArray(narrowLayout)) {
      errors.push('narrowLayout: must be an array if provided.');
    } else {
      const seenNarrowIds = new Set<string>();
      narrowLayout.forEach((item, idx) => {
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

  if (pagination !== undefined) {
    if (!isPlainObject(pagination)) {
      errors.push('pagination: must be an object if provided.');
    } else {
      const pg = pagination;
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
}

/** Validates persisted Explain This Number saved questions without raw rows. */
export function validateSavedQuestionsSection(savedQuestions: unknown, errors: string[]): void {
  if (savedQuestions === undefined) return;
  if (!Array.isArray(savedQuestions)) {
    errors.push('savedQuestions: must be an array if provided.');
    return;
  }
  const seenQIds = new Set<string>();
  savedQuestions.forEach((q, idx) => {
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

import { isPrimitiveParameterValue } from './config-validation-rules.js';
import {
  FILTER_OPERATORS,
  isNonEmptyString,
  isPlainObject,
  validateFilterRule,
} from './query-validation.js';

const ACTION_TRIGGERS = new Set(['select', 'drillThrough']);
const ACTION_KINDS = new Set(['navigatePage', 'filter', 'resetFilters']);
const ACTION_RESET_BEHAVIORS = new Set(['restoreOrigin', 'clearActionFilters', 'keepFilters']);
const ACTION_FILTER_SCOPES = new Set(['global', 'dataset', 'widget']);

function collectValidPageIds(pages: unknown): Set<string> | null {
  if (!Array.isArray(pages)) return null;
  return new Set(
    pages
      .filter((p): p is { id: string } => isPlainObject(p) && isNonEmptyString(p.id))
      .map((p) => p.id)
  );
}

/** Validates dashboard theme name, token overrides, and density preset. */
export function validateThemeAndDensity(
  input: Record<string, unknown>,
  errors: string[]
): void {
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
}

/** Validates dataset join relationship metadata. */
export function validateRelationshipsSection(relationships: unknown, errors: string[]): void {
  if (relationships === undefined) return;
  if (!Array.isArray(relationships)) {
    errors.push('relationships: must be an array if provided.');
    return;
  }
  relationships.forEach((r, idx) => {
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

/** Validates persisted widget comments and annotations. */
export function validateCommentsSection(comments: unknown, errors: string[]): void {
  if (comments === undefined) return;
  if (!Array.isArray(comments)) {
    errors.push('comments: must be an array if provided.');
    return;
  }
  comments.forEach((c, idx) => {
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

/** Validates configured dashboard drill/navigation actions. */
export function validateActionsSection(
  actions: unknown,
  pages: unknown,
  errors: string[]
): void {
  if (actions === undefined) return;
  if (!Array.isArray(actions)) {
    errors.push('actions: must be an array if provided.');
    return;
  }
  const seenActionIds = new Set<string>();
  const validPageIds = collectValidPageIds(pages);

  actions.forEach((action, idx) => {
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

/** Validates saved views/bookmarks and activeBookmarkId references. */
export function validateBookmarksSection(
  bookmarks: unknown,
  activeBookmarkId: unknown,
  pages: unknown,
  errors: string[]
): void {
  const validPageIds = collectValidPageIds(pages);
  const seenBookmarkIds = new Set<string>();

  if (bookmarks !== undefined) {
    if (!Array.isArray(bookmarks)) {
      errors.push('bookmarks: must be an array if provided.');
    } else {
      bookmarks.forEach((bm, idx) => {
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
          } else if (validPageIds && !validPageIds.has(bm.activePageId)) {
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

  if (activeBookmarkId !== undefined) {
    if (!isNonEmptyString(activeBookmarkId)) {
      errors.push('activeBookmarkId: must be a non-empty string if provided.');
    } else if (Array.isArray(bookmarks) && !seenBookmarkIds.has(activeBookmarkId)) {
      errors.push(`activeBookmarkId: unknown bookmark id "${activeBookmarkId}".`);
    }
  }
}

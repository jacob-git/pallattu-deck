import { describe, expect, it } from 'vitest';
import {
  FORMS_SCHEMA_VERSION,
  evaluateCondition,
  resolveFieldStates,
  type FormSchema,
} from '../src/index.js';

describe('@pallattu/forms conditional logic', () => {
  const schema: FormSchema = {
    schemaVersion: FORMS_SCHEMA_VERSION,
    fields: [
      { name: 'accountType', label: 'Account', type: 'select' },
      {
        name: 'taxId',
        label: 'Tax ID',
        type: 'text',
        visibleWhen: {
          all: [
            { field: 'accountType', op: 'eq', value: 'business' },
            { not: { field: 'exempt', op: 'eq', value: true } },
          ],
        },
        disabledWhen: { field: 'locked', op: 'eq', value: true },
      },
    ],
  };

  it('evaluates nested all/any/not conditions safely', () => {
    expect(evaluateCondition({ field: 'a', op: 'gt', value: 5 }, { a: 8 })).toBe(true);
    expect(evaluateCondition({ any: [{ field: 'x', op: 'eq', value: 1 }, { field: 'y', op: 'notEmpty' }] }, { x: 2, y: 'ok' })).toBe(true);

    const hidden = resolveFieldStates(schema, { accountType: 'personal' });
    expect(hidden.taxId?.visible).toBe(false);

    const shown = resolveFieldStates(schema, { accountType: 'business', exempt: false, locked: true });
    expect(shown.taxId?.visible).toBe(true);
    expect(shown.taxId?.disabled).toBe(true);
  });
});

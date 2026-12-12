import { describe, expect, it } from 'vitest';
import {
  FORMS_SCHEMA_VERSION,
  formatLocalizedCurrency,
  parseLocalizedNumber,
  validateFormAsync,
  validateFormSync,
  type FormSchema,
} from '../src/index.js';

const schema: FormSchema = {
  schemaVersion: FORMS_SCHEMA_VERSION,
  fields: [
    { name: 'accountType', label: 'Account Type', type: 'select', defaultValue: 'personal' },
    {
      name: 'company',
      label: 'Company',
      type: 'text',
      required: true,
      visibleWhen: { field: 'accountType', op: 'eq', value: 'business' },
    },
    {
      name: 'username',
      label: 'Username',
      type: 'text',
      required: true,
      asyncValidate: async (val) => (val === 'taken' ? 'Username is already taken.' : null),
    },
    { name: 'startDate', label: 'Start', type: 'date' },
    { name: 'endDate', label: 'End', type: 'date' },
  ],
  crossFieldRules: [
    {
      id: 'date-order',
      field: 'endDate',
      otherField: 'startDate',
      op: 'dateGteField',
      message: 'End date must be on or after start date.',
    },
  ],
};

describe('@pallattu/forms validation & locale parsing', () => {
  it('skips hidden fields, enforces cross-field and async validators', async () => {
    const syncPersonal = validateFormSync(schema, {
      accountType: 'personal',
      username: 'ada',
      startDate: '2026-03-10',
      endDate: '2026-03-01',
    });
    expect(syncPersonal.valid).toBe(false);
    expect(syncPersonal.errors).toEqual([{ field: 'endDate', message: 'End date must be on or after start date.' }]);

    const asyncTaken = await validateFormAsync(schema, {
      accountType: 'personal',
      username: 'taken',
      startDate: '2026-03-10',
      endDate: '2026-03-12',
    });
    expect(asyncTaken.valid).toBe(false);
    expect(asyncTaken.errors[0]?.message).toBe('Username is already taken.');
  });

  it('returns invalid when AbortSignal is aborted during async validation', async () => {
    const controller = new AbortController();
    const slowSchema: FormSchema = {
      schemaVersion: FORMS_SCHEMA_VERSION,
      fields: [
        {
          name: 'username',
          label: 'Username',
          type: 'text',
          asyncValidate: async (_val, _values, signal) => {
            controller.abort();
            return signal?.aborted ? null : 'Should not reach';
          },
        },
      ],
    };

    const abortedRes = await validateFormAsync(
      slowSchema,
      { username: 'ada' },
      { signal: controller.signal }
    );
    expect(abortedRes.valid).toBe(false);
  });

  it('parses localized numbers and formats currency cleanly', () => {
    expect(parseLocalizedNumber('1,234.50', 'en-US')).toBe(1234.5);
    expect(parseLocalizedNumber('1.234,50', 'de-DE')).toBe(1234.5);
    expect(formatLocalizedCurrency(1234.5, 'USD', 'en-US')).toContain('1,234.50');
  });
});

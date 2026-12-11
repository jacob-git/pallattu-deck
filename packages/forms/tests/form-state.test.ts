import { describe, expect, it } from 'vitest';
import {
  FORMS_SCHEMA_VERSION,
  defaultFormMessages,
  getSchemaFields,
  validateFormSync,
  type FormSchema,
} from '../src/index.js';

describe('@pallattu/forms wizard step scoping & messages', () => {
  const wizardSchema: FormSchema = {
    schemaVersion: FORMS_SCHEMA_VERSION,
    steps: [
      {
        id: 'step-account',
        title: 'Account',
        fields: [{ name: 'email', label: 'Email', type: 'email', required: true }],
      },
      {
        id: 'step-billing',
        title: 'Billing',
        fields: [{ name: 'amount', label: 'Budget', type: 'number', required: true, min: 100 }],
      },
    ],
  };

  it('scopes sync step validation without failing later wizard steps prematurely', () => {
    expect(defaultFormMessages.submitButton).toBe('Submit');
    expect(getSchemaFields(wizardSchema, 0).map((f) => f.name)).toEqual(['email']);
    const step0Valid = validateFormSync(wizardSchema, { email: 'ada@example.com' }, { stepIndex: 0 });
    expect(step0Valid.valid).toBe(true);

    const fullValid = validateFormSync(wizardSchema, { email: 'ada@example.com' });
    expect(fullValid.valid).toBe(false);
    expect(fullValid.errors[0]?.field).toBe('amount');
  });
});

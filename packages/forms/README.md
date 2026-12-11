# @pallattu/forms

Zero-dependency TypeScript schema-driven enterprise forms and multi-step wizard engine with declarative conditional logic, repeatable field arrays, locale-aware parsing/formatting, sync/async & cross-field validation, dirty tracking, and draft serialization.

## Install

```bash
npm install @pallattu/forms
```

Runs cleanly in modern browsers, Node, Bun, and edge runtimes with `"dependencies": {}` and zero sibling `@pallattu/*` imports.

## Quick Start

```ts
import {
  FORMS_SCHEMA_VERSION,
  createInitialValues,
  parseFormDraft,
  resolveFieldStates,
  serializeFormDraft,
  validateFormAsync,
  type FormSchema,
} from '@pallattu/forms';

const schema: FormSchema = {
  schemaVersion: FORMS_SCHEMA_VERSION,
  title: 'Workspace Onboarding',
  fields: [
    {
      name: 'accountType',
      label: 'Account Type',
      type: 'select',
      required: true,
      defaultValue: 'personal',
      options: [
        { value: 'personal', label: 'Personal' },
        { value: 'business', label: 'Business' },
      ],
    },
    {
      name: 'companyName',
      label: 'Company Name',
      type: 'text',
      required: true,
      visibleWhen: { field: 'accountType', op: 'eq', value: 'business' },
    },
  ],
};

const values = createInitialValues(schema);
const states = resolveFieldStates(schema, values);
const validation = await validateFormAsync(schema, { ...values, accountType: 'business', companyName: 'Pallattu Inc.' });
const draftJson = serializeFormDraft({ schemaVersion: 1, formId: 'onboarding', stepIndex: 0, values, updatedAt: Date.now() });
const restored = parseFormDraft(draftJson);
```

## Key Exports (`FM1`)

- **Conditions (`conditions.ts`)**: `evaluateCondition`, `resolveFieldStates`.
- **Formatting (`format.ts`)**: `parseLocalizedNumber`, `formatLocalizedNumber`, `formatLocalizedCurrency`.
- **Validation (`validate.ts`)**: `validateFormSync`, `validateFormAsync`.
- **State & Arrays (`state.ts`)**: `createInitialValues`, `getDirtyFields`, `isFormDirty`, `addArrayItem`, `removeArrayItem`, `moveArrayItem`, `getSchemaFields`.
- **Serialization (`serialize.ts`)**: `FORMS_SCHEMA_VERSION`, `FormConfigError`, `cloneFormValue`, `serializeFormDraft`, `parseFormDraft`.

## Host Integration Boundary

`@pallattu/forms` runs client-side or in Node runtimes without executing database calls. Async validators call host-supplied callbacks; the host owns persistence, authentication, and server-side authoritative validation.

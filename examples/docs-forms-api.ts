import type { DocPage } from './docs-types.js';

export const FORMS_API_PAGES: DocPage[] = [
  {
    id: 'forms-api',
    title: 'Forms API (@pallattu/forms)',
    category: 'API Reference',
    summary:
      'Zero-dependency schema-driven enterprise forms and multi-step wizard engine with conditional visibility/disabled rules, repeatable arrays, locale-aware parsing, sync/async validation, draft serialization, and <pallattu-form>.',
    keywords: [
      'forms',
      'wizard',
      'validation',
      'PallattuForm',
      'pallattu-form',
      'PallattuFormElement',
      'validateFormAsync',
      'serializeFormDraft',
      'resolveFieldStates',
    ],
    sections: [
      {
        id: 'forms-quickstart',
        heading: 'Quick Start (Multi-Step Wizard & Draft Serialization)',
        paragraphs: [
          'Install @pallattu/forms standalone with zero runtime dependencies and zero sibling @pallattu/* imports. Define a schema with conditional visibility, repeatable item arrays, async validators, and localized currency formatting.',
        ],
        codeTabs: [
          {
            label: 'Interactive Wizard',
            language: 'ts',
            content: `import { FORMS_SCHEMA_VERSION, PallattuForm, type FormSchema } from '@pallattu/forms';

const schema: FormSchema = {
  schemaVersion: FORMS_SCHEMA_VERSION,
  title: 'Workspace Onboarding',
  steps: [
    {
      id: 'account',
      title: 'Account Details',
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
    },
  ],
};

const form = new PallattuForm(document.getElementById('form-host')!, {
  schema,
  theme: 'light',
  locale: 'en-US',
  onDraftSave: (draft) => localStorage.setItem('onboarding-draft', JSON.stringify(draft)),
  onSubmit: ({ values }) => console.log('Submitted:', values),
});`,
          },
          {
            label: 'Headless Engine',
            language: 'ts',
            content: `import {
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
  fields: [
    { name: 'budget', label: 'Budget', type: 'currency', currency: 'USD', min: 100 },
  ],
};

const values = createInitialValues(schema);
const states = resolveFieldStates(schema, values);
const validation = await validateFormAsync(schema, { ...values, budget: 1500 });
const draftJson = serializeFormDraft({
  schemaVersion: FORMS_SCHEMA_VERSION,
  stepIndex: 0,
  values,
  updatedAt: Date.now(),
});
const restored = parseFormDraft(draftJson);`,
          },
        ],
      },
      {
        id: 'forms-exports',
        heading: 'Package Guarantees & Key Exports',
        paragraphs: [
          'Conditional rule evaluation, localized number parsing, validation, and draft serialization run purely in memory without DOM globals so hosts can reuse the same schemas on client and server.',
        ],
        apiRows: [
          { name: 'PallattuForm', type: 'Class', description: 'Accessible multi-step wizard renderer with role="alert" error summary links, repeatable array controls, autosave draft hooks, i18n/RTL, and light/dark --pd-* themes.' },
          { name: 'PallattuFormElement', type: 'CustomElement', description: 'SSR-safe <pallattu-form> Web Component preserving values and stepIndex across DOM reconnection, dispatching pfm-* events.' },
          { name: 'validateFormSync() / validateFormAsync()', type: 'Functions', description: 'Evaluate required/min/max/pattern constraints, cross-field comparisons, repeatable array bounds, and async host validators.' },
          { name: 'resolveFieldStates() / evaluateCondition()', type: 'Functions', description: 'Declaratively resolve per-field visible and disabled state from current values.' },
          { name: 'serializeFormDraft() / parseFormDraft()', type: 'Functions', description: 'Versioned JSON draft round-trip serializer with runtime schema validation.' },
        ],
      },
    ],
  },
];

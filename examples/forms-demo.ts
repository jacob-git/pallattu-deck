import {
  FORMS_SCHEMA_VERSION,
  PallattuForm,
  registerPallattuFormElement,
  type FormSchema,
  type PallattuFormElement,
} from '@pallattu/forms';

let initialized = false;

const DEMO_SCHEMA: FormSchema = {
  schemaVersion: FORMS_SCHEMA_VERSION,
  title: 'Workspace Onboarding Wizard',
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
            { value: 'personal', label: 'Personal Workspace' },
            { value: 'business', label: 'Business / Organization' },
          ],
        },
        {
          name: 'companyName',
          label: 'Company Name',
          type: 'text',
          required: true,
          placeholder: 'Pallattu Analytics Inc.',
          visibleWhen: { field: 'accountType', op: 'eq', value: 'business' },
        },
        {
          name: 'username',
          label: 'Workspace Handle (try "taken")',
          type: 'text',
          required: true,
          asyncValidate: async (value) => {
            await new Promise((resolve) => setTimeout(resolve, 15));
            return String(value).trim().toLowerCase() === 'taken'
              ? 'That workspace handle is already taken.'
              : null;
          },
        },
      ],
    },
    {
      id: 'team',
      title: 'Team & Budget',
      fields: [
        {
          name: 'budget',
          label: 'Monthly Budget (USD)',
          type: 'currency',
          currency: 'USD',
          defaultValue: 2500,
          min: 100,
        },
        {
          name: 'members',
          label: 'Team Members',
          type: 'array',
          minItems: 1,
          items: [
            { name: 'email', label: 'Member Email', type: 'email', required: true },
            { name: 'role', label: 'Role', type: 'text', defaultValue: 'Analyst' },
          ],
        },
      ],
    },
  ],
};

export function initStandaloneForms(): void {
  if (initialized) return;
  const host = document.getElementById('standalone-forms-wizard');
  const wcHost = document.getElementById('standalone-forms-wc');
  if (!host || !wcHost) return;
  initialized = true;

  host.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
      <span id="forms-demo-status" style="font-size:12px;color:var(--text-muted);">Choose Business to reveal Company Name, test async validation ("taken"), or edit repeatable rows.</span>
    </div>
    <div id="forms-wizard-mount"></div>
    <pre id="forms-output-preview" class="code-output" style="margin-top:12px;"></pre>
  `;

  const mountEl = document.getElementById('forms-wizard-mount')!;
  const statusEl = document.getElementById('forms-demo-status')!;
  const previewEl = document.getElementById('forms-output-preview')!;

  const updatePreview = (form: PallattuForm, note?: string): void => {
    const s = form.getState();
    statusEl.textContent = note ?? `Step ${s.stepIndex + 1} of ${s.totalSteps} | Dirty fields: ${s.dirtyFields.length} | Errors: ${s.errors.length}`;
    previewEl.textContent = JSON.stringify({ stepIndex: s.stepIndex, dirty: s.dirty, values: s.values });
  };

  const form = new PallattuForm(mountEl, {
    schema: DEMO_SCHEMA,
    theme: document.body.dataset.theme === 'dark' ? 'dark' : 'light',
    autosaveDebounceMs: 120,
    onChange: () => updatePreview(form),
    onStepChange: (ev) => updatePreview(form, `Moved to step ${ev.stepIndex + 1}: ${ev.stepTitle}`),
    onDraftSave: (draft) => updatePreview(form, `Autosaved draft at step ${draft.stepIndex + 1}`),
    onSubmit: (evt) => updatePreview(form, `Submitted onboarding with ${Object.keys(evt.values).length} fields`),
  });
  updatePreview(form);

  registerPallattuFormElement();
  wcHost.innerHTML = `
    <div style="margin-bottom:10px;">
      <span id="forms-wc-status" style="font-size:12px;color:var(--text-muted);">Listening for pfm-change, pfm-draft-save, and pfm-submit events.</span>
    </div>
    <pallattu-form id="demo-pallattu-form-el" theme="light"></pallattu-form>
  `;

  const wcEl = document.getElementById('demo-pallattu-form-el') as PallattuFormElement | null;
  const wcStatus = document.getElementById('forms-wc-status')!;
  if (wcEl) {
    wcEl.schema = {
      schemaVersion: FORMS_SCHEMA_VERSION,
      title: 'Quick Access Request',
      fields: [
        { name: 'fullName', label: 'Full Name', type: 'text', required: true },
        { name: 'workEmail', label: 'Work Email', type: 'email', required: true },
      ],
    };
    wcEl.addEventListener('pfm-change', (e) => {
      const detail = (e as CustomEvent<{ changedField: string | null; dirtyFields: string[] }>).detail;
      wcStatus.textContent = `pfm-change: field=${detail.changedField ?? 'bulk'}, dirty=${detail.dirtyFields.length}`;
    });
    wcEl.addEventListener('pfm-submit', (e) => {
      const detail = (e as CustomEvent<{ values: Record<string, unknown> }>).detail;
      wcStatus.textContent = `pfm-submit: ${JSON.stringify(detail.values)}`;
    });
  }
}

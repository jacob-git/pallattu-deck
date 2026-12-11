import type {
  TableConditionalFormatRule,
  TableConditionalHighlightOperator,
  TableConditionalIconSet,
} from '@pallattu/table';
import type { WidgetConfig } from '../core/types.js';
import type { TableInspectorCallbacks, TableInspectorUiHelpers } from './inspector-table.js';

const HIGHLIGHT_OPS: Array<{ value: TableConditionalHighlightOperator; label: string }> = [
  { value: 'gt', label: 'Greater than (>)' },
  { value: 'gte', label: 'At least (>=)' },
  { value: 'lt', label: 'Less than (<)' },
  { value: 'lte', label: 'At most (<=)' },
  { value: 'eq', label: 'Equals (=)' },
  { value: 'contains', label: 'Contains text' },
  { value: 'topN', label: 'Top N' },
  { value: 'bottomN', label: 'Bottom N' },
];

const HIGHLIGHT_PRESETS = [
  { value: 'positive', label: 'Positive Green', bg: '#dcfce7', fg: '#14532d' },
  { value: 'warning', label: 'Warning Amber', bg: '#fef3c7', fg: '#78350f' },
  { value: 'negative', label: 'Alert Red', bg: '#fee2e2', fg: '#7f1d1d' },
  { value: 'accent', label: 'Accent Blue', bg: '#dbeafe', fg: '#1e3a8a' },
] as const;

const COLOR_SCALE_PRESETS: Array<{ value: string; label: string; colors: [string, string] | [string, string, string] }> = [
  { value: 'blue', label: 'Light to Blue', colors: ['#eff6ff', '#1d4ed8'] },
  { value: 'rag', label: 'Red / Amber / Green', colors: ['#fee2e2', '#fef3c7', '#bbf7d0'] },
  { value: 'teal', label: 'Cream to Teal', colors: ['#fefce8', '#0f766e'] },
];

const ICON_SET_OPTIONS: Array<{ value: TableConditionalIconSet; label: string }> = [
  { value: 'arrows', label: 'Arrows (Up / Mid / Down)' },
  { value: 'traffic', label: 'Traffic Lights' },
  { value: 'flags', label: 'Flags' },
  { value: 'check', label: 'Checks & Alerts' },
];

function describeRule(rule: TableConditionalFormatRule): string {
  if (rule.kind === 'highlight') {
    const val = Array.isArray(rule.value) ? rule.value.join('..') : String(rule.value ?? '');
    return `${rule.columnKey} ${rule.operator} ${val}${rule.applyToRow ? ' (row)' : ''}`;
  }
  if (rule.kind === 'colorScale') {
    return `${rule.columnKey}: Color Scale`;
  }
  return `${rule.columnKey}: Icon Set (${rule.iconSet}${rule.reverse ? ', reversed' : ''})`;
}

/** Appends declarative conditional formatting rule builder & list into the Studio Table Inspector. */
export function appendTableConditionalFormatControls(
  form: HTMLElement,
  widget: WidgetConfig,
  allFields: Array<{ key: string; label: string }>,
  callbacks: TableInspectorCallbacks,
  helpers: TableInspectorUiHelpers
): void {
  const { createFieldGroup, createSelect } = helpers;
  const rules = Array.isArray(widget.options?.conditionalFormats)
    ? (widget.options.conditionalFormats as TableConditionalFormatRule[])
    : [];

  const container = document.createElement('div');
  container.className = 'pd-cf-section';
  container.style.cssText =
    'display:flex;flex-direction:column;gap:8px;padding:8px;border:1px solid var(--pd-border);border-radius:6px;background:var(--pd-surface-subtle);';

  if (rules.length > 0) {
    const list = document.createElement('div');
    list.style.cssText = 'display:flex;flex-direction:column;gap:4px;';
    for (const rule of rules) {
      const row = document.createElement('div');
      row.setAttribute('data-pd-cf-rule-id', rule.id);
      row.style.cssText =
        'display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 6px;border-radius:4px;background:var(--pd-surface);border:1px solid var(--pd-border);font-size:12px;';
      const label = document.createElement('span');
      label.textContent = describeRule(rule);
      label.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'pd-btn';
      removeBtn.style.cssText = 'padding:2px 6px;font-size:11px;';
      removeBtn.textContent = 'Remove';
      removeBtn.setAttribute('aria-label', `Remove conditional rule ${describeRule(rule)}`);
      removeBtn.addEventListener('click', () => {
        const nextRules = rules.filter((r) => r.id !== rule.id);
        callbacks.onUpdate(widget.id, { options: { conditionalFormats: nextRules } });
      });
      row.append(label, removeBtn);
      list.appendChild(row);
    }
    container.appendChild(list);
  }

  if (allFields.length === 0) {
    form.appendChild(createFieldGroup('Conditional Formatting', container));
    return;
  }

  let draftKind: 'highlight' | 'colorScale' | 'iconSet' = 'highlight';
  let draftCol = allFields[0]!.key;
  let draftOp: TableConditionalHighlightOperator = 'gt';
  let draftVal = '0';
  let draftPreset = 'positive';
  let draftApplyToRow = false;
  let draftScalePreset = 'blue';
  let draftIconSet: TableConditionalIconSet = 'arrows';
  let draftReverse = false;

  const colSelect = createSelect(
    allFields.map((f) => ({ value: f.key, label: f.label })),
    draftCol,
    (v) => {
      draftCol = v;
    }
  );
  colSelect.setAttribute('aria-label', 'Rule Column');

  const subFields = document.createElement('div');
  subFields.style.cssText = 'display:flex;flex-direction:column;gap:6px;';

  const renderKindFields = (): void => {
    subFields.replaceChildren();
    if (draftKind === 'highlight') {
      const opSel = createSelect(HIGHLIGHT_OPS, draftOp, (v) => {
        draftOp = v as TableConditionalHighlightOperator;
      });
      opSel.setAttribute('aria-label', 'Rule Operator');

      const valInput = document.createElement('input');
      valInput.type = 'text';
      valInput.className = 'pd-input';
      valInput.value = draftVal;
      valInput.placeholder = 'Threshold or text';
      valInput.setAttribute('aria-label', 'Rule Threshold Value');
      valInput.addEventListener('input', () => {
        draftVal = valInput.value;
      });

      const toneSel = createSelect(
        HIGHLIGHT_PRESETS.map((p) => ({ value: p.value, label: p.label })),
        draftPreset,
        (v) => {
          draftPreset = v;
        }
      );
      toneSel.setAttribute('aria-label', 'Rule Style');

      const rowChkWrap = document.createElement('label');
      rowChkWrap.className = 'pd-multiselect-item';
      const rowChk = document.createElement('input');
      rowChk.type = 'checkbox';
      rowChk.checked = draftApplyToRow;
      rowChk.addEventListener('change', () => {
        draftApplyToRow = rowChk.checked;
      });
      const rowChkText = document.createElement('span');
      rowChkText.textContent = 'Highlight whole row';
      rowChkWrap.append(rowChk, rowChkText);

      subFields.append(opSel, valInput, toneSel, rowChkWrap);
    } else if (draftKind === 'colorScale') {
      const scaleSel = createSelect(
        COLOR_SCALE_PRESETS.map((p) => ({ value: p.value, label: p.label })),
        draftScalePreset,
        (v) => {
          draftScalePreset = v;
        }
      );
      scaleSel.setAttribute('aria-label', 'Color Scale Palette');
      subFields.appendChild(scaleSel);
    } else {
      const iconSel = createSelect(ICON_SET_OPTIONS, draftIconSet, (v) => {
        draftIconSet = v as TableConditionalIconSet;
      });
      iconSel.setAttribute('aria-label', 'Icon Set');

      const revWrap = document.createElement('label');
      revWrap.className = 'pd-multiselect-item';
      const revChk = document.createElement('input');
      revChk.type = 'checkbox';
      revChk.checked = draftReverse;
      revChk.addEventListener('change', () => {
        draftReverse = revChk.checked;
      });
      const revSpan = document.createElement('span');
      revSpan.textContent = 'Reverse icon order';
      revWrap.append(revChk, revSpan);

      subFields.append(iconSel, revWrap);
    }
  };

  const kindSel = createSelect(
    [
      { value: 'highlight', label: 'Highlight Rule' },
      { value: 'colorScale', label: 'Color Scale' },
      { value: 'iconSet', label: 'Icon Set' },
    ],
    draftKind,
    (v) => {
      draftKind = v as 'highlight' | 'colorScale' | 'iconSet';
      renderKindFields();
    }
  );
  kindSel.setAttribute('aria-label', 'Rule Type');

  renderKindFields();

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'pd-btn pd-btn-primary';
  addBtn.setAttribute('data-pd-cf-add', 'true');
  addBtn.textContent = 'Add Formatting Rule';
  addBtn.addEventListener('click', () => {
    const id = `cf_${Date.now().toString(36)}_${rules.length + 1}`;
    let newRule: TableConditionalFormatRule;
    if (draftKind === 'highlight') {
      const tone = HIGHLIGHT_PRESETS.find((p) => p.value === draftPreset) ?? HIGHLIGHT_PRESETS[0];
      const numCandidate = Number(draftVal.trim());
      const value =
        draftOp === 'contains' || draftVal.trim() === '' || !Number.isFinite(numCandidate)
          ? draftVal
          : numCandidate;
      newRule = {
        id,
        kind: 'highlight',
        columnKey: draftCol,
        operator: draftOp,
        value,
        style: { backgroundColor: tone.bg, textColor: tone.fg, bold: true },
        ...(draftApplyToRow ? { applyToRow: true } : {}),
      };
    } else if (draftKind === 'colorScale') {
      const scale = COLOR_SCALE_PRESETS.find((p) => p.value === draftScalePreset) ?? COLOR_SCALE_PRESETS[0]!;
      newRule = {
        id,
        kind: 'colorScale',
        columnKey: draftCol,
        colors: [...scale.colors] as [string, string] | [string, string, string],
      };
    } else {
      newRule = {
        id,
        kind: 'iconSet',
        columnKey: draftCol,
        iconSet: draftIconSet,
        ...(draftReverse ? { reverse: true } : {}),
      };
    }
    callbacks.onUpdate(widget.id, {
      options: { conditionalFormats: [...rules, newRule] },
    });
  });

  container.append(colSelect, kindSel, subFields, addBtn);
  form.appendChild(createFieldGroup('Conditional Formatting', container));
}

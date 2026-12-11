import { applyCalculatedFields, parseSafeExpression } from '@pallattu/data';
import type {
  CalculatedFieldDefinition,
  DatasetRelationship,
  DatasetRow,
  QuerySpec,
  RegisteredDataset,
  WidgetConfig,
} from '../core/types.js';

export type FormulaBarScope = 'calculated' | 'postCalculated' | 'tableColumn';

export interface TableCalcColumnSpec {
  key: string;
  label?: string;
  formula: string;
  width?: number;
  align?: 'left' | 'right' | 'center';
}

export interface FormulaPreviewResult {
  ok: boolean;
  formatted?: string;
  error?: string;
}

const SAFE_FN_SNIPPETS: Array<{ label: string; snippet: string }> = [
  { label: 'abs()', snippet: 'abs()' },
  { label: 'round()', snippet: 'round(, 2)' },
  { label: 'min()', snippet: 'min(, )' },
  { label: 'max()', snippet: 'max(, )' },
  { label: 'coalesce()', snippet: 'coalesce(, 0)' },
  { label: 'ifnull()', snippet: 'ifnull(, 0)' },
];

interface DraftCacheEntry {
  widgetId: string;
  scope: FormulaBarScope;
  name: string;
  expression: string;
}

const draftCache = new WeakMap<HTMLElement, DraftCacheEntry>();

/** Evaluates a formula expression against known field names and an optional sample row. */
export function evaluateFormulaPreview(
  expression: string,
  sampleRow: DatasetRow | undefined,
  knownFields: readonly string[]
): FormulaPreviewResult {
  const trimmed = expression.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a formula expression (e.g. revenue - cost).' };
  }
  try {
    const parsed = parseSafeExpression(trimmed);
    if (knownFields.length > 0) {
      const known = new Set(knownFields);
      const missing = parsed.dependencies.filter((dep) => !known.has(dep));
      if (missing.length > 0) {
        return { ok: false, error: `Unknown field(s): ${missing.join(', ')}` };
      }
    }
    if (!sampleRow) {
      return { ok: true, formatted: 'Valid expression' };
    }
    const evaluated = applyCalculatedFields([sampleRow], [{ as: '__preview', expression: trimmed }]);
    const val = evaluated[0]?.__preview;
    if (val === null || val === undefined) {
      return { ok: true, formatted: 'null' };
    }
    if (typeof val === 'number') {
      return {
        ok: true,
        formatted: Number.isInteger(val) ? val.toLocaleString('en-US') : Number(val.toFixed(4)).toString(),
      };
    }
    return { ok: true, formatted: String(val) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function resolveFieldsForScope(
  scope: FormulaBarScope,
  widget: WidgetConfig,
  dataset: RegisteredDataset,
  datasets: RegisteredDataset[],
  relationships: DatasetRelationship[]
): { fields: string[]; sampleRow?: DatasetRow } {
  const query = widget.query;
  if (scope === 'postCalculated') {
    const aggAliases = (query?.aggregations ?? []).map((a) => a.as ?? `${a.op}_${a.field}`);
    const postAliases = (query?.postCalculatedFields ?? []).map((c) => c.as);
    const fields = Array.from(new Set([...aggAliases, ...postAliases]));
    return { fields };
  }

  const fieldNames = new Set<string>(dataset.schema.map((f) => f.name));
  for (const relId of query?.joinRelationshipIds ?? []) {
    const rel = relationships.find((r) => r.id === relId);
    const rightDs = rel ? datasets.find((d) => d.id === rel.toDataset) : undefined;
    if (rightDs) {
      for (const f of rightDs.schema) fieldNames.add(f.name);
    }
  }
  for (const c of query?.calculatedFields ?? []) {
    fieldNames.add(c.as);
  }
  if (scope === 'tableColumn' && Array.isArray(widget.options?.calculatedColumns)) {
    for (const c of widget.options.calculatedColumns as Array<{ key?: unknown }>) {
      if (typeof c?.key === 'string' && c.key) fieldNames.add(c.key);
    }
  }
  return { fields: Array.from(fieldNames), sampleRow: dataset.rows[0] };
}

function insertAtCursor(input: HTMLInputElement, snippet: string): void {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  const before = input.value.slice(0, start);
  const after = input.value.slice(end);
  const needsSpace = before.length > 0 && !/[\s(,+*/-]$/.test(before);
  const inserted = needsSpace ? ` ${snippet}` : snippet;
  input.value = `${before}${inserted}${after}`;
  const cursor = before.length + (snippet.includes('()') || snippet.includes('(,') ? inserted.indexOf('(') + 1 : inserted.length);
  input.focus();
  if (typeof input.setSelectionRange === 'function') {
    input.setSelectionRange(cursor, cursor);
  }
}

export function renderDeckFormulaBar(
  container: HTMLElement,
  state: {
    enabled: boolean;
    mode: 'view' | 'edit';
    widget: WidgetConfig | null;
    datasets: RegisteredDataset[];
    relationships: DatasetRelationship[];
  },
  callbacks: {
    onUpdateWidget: (widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>) => void;
  }
): void {
  const { enabled, mode, widget, datasets, relationships } = state;
  const dsId = widget?.query?.datasetId ?? widget?.datasetId;
  const dataset = dsId ? datasets.find((d) => d.id === dsId) : undefined;

  if (!enabled || mode !== 'edit' || !widget || !dataset || widget.type === 'text') {
    container.style.display = 'none';
    container.innerHTML = '';
    return;
  }

  container.style.display = 'flex';

  const activeFocusAttr =
    typeof document !== 'undefined' && container.contains(document.activeElement)
      ? (document.activeElement as HTMLElement | null)?.getAttribute('data-pd-formula-focus') ?? null
      : null;

  let draft = draftCache.get(container);
  if (!draft || draft.widgetId !== widget.id) {
    draft = {
      widgetId: widget.id,
      scope: widget.type === 'table' ? 'tableColumn' : 'calculated',
      name: '',
      expression: '',
    };
    draftCache.set(container, draft);
  }
  if (draft.scope === 'tableColumn' && widget.type !== 'table') {
    draft.scope = 'calculated';
  }

  const currentQuery: QuerySpec = {
    ...(widget.query ?? { datasetId: dataset.id }),
    datasetId: dataset.id,
  };

  container.innerHTML = '';

  // Row 1: fx badge + scope + name + '=' + expression + Apply + Clear
  const mainRow = document.createElement('div');
  mainRow.className = 'pd-formula-bar-main';

  const fxBadge = document.createElement('span');
  fxBadge.className = 'pd-formula-fx';
  fxBadge.textContent = 'fx';
  fxBadge.setAttribute('aria-hidden', 'true');

  const scopeSel = document.createElement('select');
  scopeSel.className = 'pd-select pd-formula-scope';
  scopeSel.setAttribute('aria-label', 'Formula target scope');
  scopeSel.setAttribute('data-pd-formula-scope', 'true');
  scopeSel.setAttribute('data-pd-formula-focus', 'scope');
  const scopeChoices: Array<{ value: FormulaBarScope; label: string }> = [
    ...(widget.type === 'table'
      ? [{ value: 'tableColumn' as const, label: 'Table Formula Column' }]
      : []),
    { value: 'calculated', label: 'Row Calculated Field' },
    { value: 'postCalculated', label: 'Post-Agg Measure' },
  ];
  for (const item of scopeChoices) {
    const opt = document.createElement('option');
    opt.value = item.value;
    opt.textContent = item.label;
    if (item.value === draft.scope) opt.selected = true;
    scopeSel.appendChild(opt);
  }

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'pd-input pd-formula-name';
  nameInput.placeholder = 'Column / field name (e.g. marginPct)';
  nameInput.value = draft.name;
  nameInput.setAttribute('aria-label', 'Formula column name');
  nameInput.setAttribute('data-pd-formula-name', 'true');
  nameInput.setAttribute('data-pd-formula-focus', 'name');

  const eqSpan = document.createElement('span');
  eqSpan.className = 'pd-formula-eq';
  eqSpan.textContent = '=';
  eqSpan.setAttribute('aria-hidden', 'true');

  const exprInput = document.createElement('input');
  exprInput.type = 'text';
  exprInput.className = 'pd-input pd-formula-input';
  exprInput.placeholder = 'Expression (e.g. round((revenue - cost) / revenue, 2))';
  exprInput.value = draft.expression;
  exprInput.setAttribute('aria-label', 'Formula expression');
  exprInput.setAttribute('data-pd-formula-input', 'true');
  exprInput.setAttribute('data-pd-formula-focus', 'expr');

  const applyBtn = document.createElement('button');
  applyBtn.type = 'button';
  applyBtn.className = 'pd-btn pd-btn-primary pd-formula-apply';
  applyBtn.textContent = 'Apply Formula';
  applyBtn.setAttribute('data-pd-formula-apply', 'true');

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'pd-btn pd-formula-clear';
  clearBtn.textContent = 'Clear';
  clearBtn.setAttribute('data-pd-formula-clear', 'true');

  mainRow.append(fxBadge, scopeSel, nameInput, eqSpan, exprInput, applyBtn, clearBtn);

  // Row 2: Live preview status + field & function insertion pills
  const helperRow = document.createElement('div');
  helperRow.className = 'pd-formula-bar-helpers';

  const statusEl = document.createElement('div');
  statusEl.className = 'pd-formula-status';
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.setAttribute('data-pd-formula-status', 'true');

  const pillsWrap = document.createElement('div');
  pillsWrap.className = 'pd-formula-pills';

  const refreshHelpers = () => {
    draft!.scope = scopeSel.value as FormulaBarScope;
    draft!.name = nameInput.value;
    draft!.expression = exprInput.value;

    const { fields, sampleRow } = resolveFieldsForScope(
      draft!.scope,
      widget,
      dataset,
      datasets,
      relationships
    );

    const preview = evaluateFormulaPreview(exprInput.value, sampleRow, fields);
    statusEl.classList.remove('pd-formula-preview', 'pd-formula-error');
    if (!exprInput.value.trim()) {
      statusEl.textContent = `${widget.title} (${dataset.name}): click a field or type a formula`;
      applyBtn.disabled = true;
    } else if (preview.ok) {
      statusEl.classList.add('pd-formula-preview');
      statusEl.textContent = `Preview: ${preview.formatted ?? 'Valid'}`;
      applyBtn.disabled = !nameInput.value.trim();
    } else {
      statusEl.classList.add('pd-formula-error');
      statusEl.textContent = preview.error ?? 'Invalid formula';
      applyBtn.disabled = true;
    }

    pillsWrap.innerHTML = '';
    for (const f of fields.slice(0, 10)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pd-formula-pill';
      btn.textContent = f;
      btn.setAttribute('data-pd-formula-field-pill', f);
      btn.addEventListener('click', () => {
        insertAtCursor(exprInput, f);
        refreshHelpers();
      });
      pillsWrap.appendChild(btn);
    }
    for (const fn of SAFE_FN_SNIPPETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pd-formula-pill pd-formula-pill-fn';
      btn.textContent = fn.label;
      btn.setAttribute('data-pd-formula-fn-pill', fn.label);
      btn.addEventListener('click', () => {
        insertAtCursor(exprInput, fn.snippet);
        refreshHelpers();
      });
      pillsWrap.appendChild(btn);
    }
  };

  const applyFormula = () => {
    const colName = nameInput.value.trim();
    const expression = exprInput.value.trim();
    if (!colName || !expression) return;
    const scope = scopeSel.value as FormulaBarScope;
    const { fields, sampleRow } = resolveFieldsForScope(scope, widget, dataset, datasets, relationships);
    const check = evaluateFormulaPreview(expression, sampleRow, fields);
    if (!check.ok) {
      statusEl.classList.remove('pd-formula-preview');
      statusEl.classList.add('pd-formula-error');
      statusEl.textContent = check.error ?? 'Invalid formula';
      return;
    }

    draft!.name = '';
    draft!.expression = '';

    if (scope === 'tableColumn') {
      const existing = Array.isArray(widget.options?.calculatedColumns)
        ? ([...(widget.options.calculatedColumns as TableCalcColumnSpec[])])
        : [];
      const nextCols: TableCalcColumnSpec[] = [
        ...existing.filter((c) => c.key !== colName),
        { key: colName, label: colName, formula: expression },
      ];
      callbacks.onUpdateWidget(widget.id, {
        options: { calculatedColumns: nextCols },
      });
      return;
    }

    if (scope === 'postCalculated') {
      const existing = currentQuery.postCalculatedFields ?? [];
      const next: CalculatedFieldDefinition[] = [
        ...existing.filter((c) => c.as !== colName),
        { as: colName, expression },
      ];
      callbacks.onUpdateWidget(widget.id, {
        query: { ...currentQuery, postCalculatedFields: next },
      });
      return;
    }

    const existing = currentQuery.calculatedFields ?? [];
    const next: CalculatedFieldDefinition[] = [
      ...existing.filter((c) => c.as !== colName),
      { as: colName, expression },
    ];
    callbacks.onUpdateWidget(widget.id, {
      query: { ...currentQuery, calculatedFields: next },
    });
  };

  scopeSel.addEventListener('change', refreshHelpers);
  nameInput.addEventListener('input', refreshHelpers);
  exprInput.addEventListener('input', refreshHelpers);
  exprInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      applyFormula();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      nameInput.value = '';
      exprInput.value = '';
      refreshHelpers();
    }
  });
  applyBtn.addEventListener('click', applyFormula);
  clearBtn.addEventListener('click', () => {
    nameInput.value = '';
    exprInput.value = '';
    refreshHelpers();
  });

  helperRow.append(statusEl, pillsWrap);
  container.append(mainRow, helperRow);

  // Row 3: Existing saved formulas across tableColumn, calculated, postCalculated
  const existingChips: Array<{ scope: FormulaBarScope; name: string; expression: string }> = [];
  if (widget.type === 'table' && Array.isArray(widget.options?.calculatedColumns)) {
    for (const c of widget.options.calculatedColumns as TableCalcColumnSpec[]) {
      if (c && typeof c.key === 'string' && typeof c.formula === 'string') {
        existingChips.push({ scope: 'tableColumn', name: c.key, expression: c.formula });
      }
    }
  }
  for (const c of currentQuery.calculatedFields ?? []) {
    existingChips.push({ scope: 'calculated', name: c.as, expression: c.expression });
  }
  for (const c of currentQuery.postCalculatedFields ?? []) {
    existingChips.push({ scope: 'postCalculated', name: c.as, expression: c.expression });
  }

  if (existingChips.length > 0) {
    const chipsRow = document.createElement('div');
    chipsRow.className = 'pd-formula-chips';
    for (const item of existingChips) {
      const chip = document.createElement('span');
      chip.className = 'pd-formula-chip';
      chip.setAttribute('data-pd-formula-chip', item.name);

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'pd-formula-chip-btn';
      loadBtn.textContent = `${item.name} = ${item.expression}`;
      loadBtn.title = `Load ${item.name} into formula bar`;
      loadBtn.addEventListener('click', () => {
        scopeSel.value = item.scope;
        nameInput.value = item.name;
        exprInput.value = item.expression;
        refreshHelpers();
        exprInput.focus();
      });

      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'pd-btn-mini';
      rmBtn.textContent = '×';
      rmBtn.setAttribute('aria-label', `Remove formula ${item.name}`);
      rmBtn.setAttribute('data-pd-formula-remove', item.name);
      rmBtn.addEventListener('click', () => {
        if (item.scope === 'tableColumn') {
          const existing = (widget.options?.calculatedColumns as TableCalcColumnSpec[]) ?? [];
          const next = existing.filter((c) => c.key !== item.name);
          callbacks.onUpdateWidget(widget.id, {
            options: { calculatedColumns: next.length > 0 ? next : undefined },
          });
        } else if (item.scope === 'postCalculated') {
          const next = (currentQuery.postCalculatedFields ?? []).filter((c) => c.as !== item.name);
          callbacks.onUpdateWidget(widget.id, {
            query: { ...currentQuery, postCalculatedFields: next.length > 0 ? next : undefined },
          });
        } else {
          const next = (currentQuery.calculatedFields ?? []).filter((c) => c.as !== item.name);
          callbacks.onUpdateWidget(widget.id, {
            query: { ...currentQuery, calculatedFields: next.length > 0 ? next : undefined },
          });
        }
      });

      chip.append(loadBtn, rmBtn);
      chipsRow.appendChild(chip);
    }
    container.appendChild(chipsRow);
  }

  refreshHelpers();

  if (activeFocusAttr) {
    const target = container.querySelector<HTMLElement>(`[data-pd-formula-focus="${activeFocusAttr}"]`);
    target?.focus();
  }
}

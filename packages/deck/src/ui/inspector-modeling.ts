import { parseSafeExpression } from '@pallattu/data';
import type {
  AggregationOp,
  AggregationSpec,
  CalculatedFieldDefinition,
  DatasetRelationship,
  DateGrain,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  RelationshipCardinality,
  WidgetConfig,
} from '../core/types.js';

export interface ModelingInspectorContext {
  widget: WidgetConfig;
  activeDataset: RegisteredDataset;
  datasets: RegisteredDataset[];
  relationships: DatasetRelationship[];
  onAddRelationship?: (rel: DatasetRelationship) => void;
  previewQuery?: (
    spec: QuerySpec
  ) => { ok: true; result: QueryResult } | { ok: false; error: string };
  onUpdate: (widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>) => void;
}

function makeSection(title: string, attr: string): { root: HTMLElement; body: HTMLElement } {
  const root = document.createElement('details');
  root.className = 'pd-field';
  root.setAttribute('data-pd-modeling', attr);
  root.open = true;
  root.style.borderTop = '1px solid var(--pd-border)';
  root.style.paddingTop = '8px';

  const summary = document.createElement('summary');
  summary.className = 'pd-label';
  summary.style.cursor = 'pointer';
  summary.style.marginBottom = '6px';
  summary.textContent = title;

  const body = document.createElement('div');
  body.style.display = 'flex';
  body.style.flexDirection = 'column';
  body.style.gap = '6px';

  root.append(summary, body);
  return { root, body };
}

function makeSelect(
  items: Array<{ value: string; label: string }>,
  current: string,
  ariaLabel: string
): HTMLSelectElement {
  const select = document.createElement('select');
  select.className = 'pd-select';
  select.setAttribute('aria-label', ariaLabel);
  for (const item of items) {
    const opt = document.createElement('option');
    opt.value = item.value;
    opt.textContent = item.label;
    if (item.value === current) opt.selected = true;
    select.appendChild(opt);
  }
  return select;
}

export function appendModelingControls(form: HTMLElement, ctx: ModelingInspectorContext): void {
  const { widget, activeDataset, datasets, relationships, onAddRelationship, previewQuery, onUpdate } =
    ctx;
  const currentQuery: QuerySpec = {
    ...(widget.query ?? { datasetId: activeDataset.id }),
    datasetId: activeDataset.id,
  };

  // 1. Relationships & Joined Rows Preview
  if (datasets.length > 1 && onAddRelationship) {
    const { root, body } = makeSection('Relationships & Join Preview', 'relationships');

    const activeJoinIds = new Set(currentQuery.joinRelationshipIds ?? []);
    const relevantRels = relationships.filter((r) => r.fromDataset === activeDataset.id);

    for (const rel of relevantRels) {
      const row = document.createElement('label');
      row.className = 'pd-multiselect-item';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = activeJoinIds.has(rel.id);
      chk.setAttribute('data-pd-join-toggle', rel.id);
      chk.addEventListener('change', () => {
        const nextIds = new Set(activeJoinIds);
        if (chk.checked) nextIds.add(rel.id);
        else nextIds.delete(rel.id);
        onUpdate(widget.id, {
          query: {
            ...currentQuery,
            joinRelationshipIds: nextIds.size > 0 ? Array.from(nextIds) : undefined,
          },
        });
      });
      const text = document.createElement('span');
      text.textContent = `${rel.fromDataset}.${rel.fromField} -> ${rel.toDataset}.${rel.toField} (${rel.cardinality})`;
      row.append(chk, text);
      body.appendChild(row);
    }

    const otherDatasets = datasets.filter((d) => d.id !== activeDataset.id);
    if (otherDatasets.length > 0) {
      const fromFieldSel = makeSelect(
        activeDataset.schema.map((f) => ({ value: f.name, label: f.label ?? f.name })),
        activeDataset.schema[0]?.name ?? '',
        'Join left field'
      );
      fromFieldSel.setAttribute('data-pd-rel-from-field', 'true');

      const toDatasetSel = makeSelect(
        otherDatasets.map((d) => ({ value: d.id, label: d.name })),
        otherDatasets[0]!.id,
        'Join target dataset'
      );
      toDatasetSel.setAttribute('data-pd-rel-to-dataset', 'true');

      const toFieldSel = document.createElement('select');
      toFieldSel.className = 'pd-select';
      toFieldSel.setAttribute('aria-label', 'Join right field');
      toFieldSel.setAttribute('data-pd-rel-to-field', 'true');

      const populateRightFields = () => {
        const target = otherDatasets.find((d) => d.id === toDatasetSel.value) ?? otherDatasets[0]!;
        toFieldSel.innerHTML = '';
        for (const f of target.schema) {
          const opt = document.createElement('option');
          opt.value = f.name;
          opt.textContent = f.label ?? f.name;
          toFieldSel.appendChild(opt);
        }
      };
      populateRightFields();
      toDatasetSel.addEventListener('change', populateRightFields);

      const cardSel = makeSelect(
        [
          { value: 'one-to-many', label: '1 : N (one-to-many)' },
          { value: 'many-to-one', label: 'N : 1 (many-to-one)' },
          { value: 'one-to-one', label: '1 : 1 (one-to-one)' },
        ],
        'one-to-many',
        'Join cardinality'
      );
      cardSel.setAttribute('data-pd-rel-cardinality', 'true');

      const addRelBtn = document.createElement('button');
      addRelBtn.type = 'button';
      addRelBtn.className = 'pd-btn';
      addRelBtn.textContent = '+ Add & Join Relationship';
      addRelBtn.setAttribute('data-pd-rel-add', 'true');
      addRelBtn.addEventListener('click', () => {
        const relId = `rel_${activeDataset.id}_${toDatasetSel.value}_${fromFieldSel.value}`;
        const rel: DatasetRelationship = {
          id: relId,
          fromDataset: activeDataset.id,
          fromField: fromFieldSel.value,
          toDataset: toDatasetSel.value,
          toField: toFieldSel.value,
          cardinality: cardSel.value as RelationshipCardinality,
        };
        onAddRelationship(rel);
        const nextIds = Array.from(new Set([...activeJoinIds, relId]));
        onUpdate(widget.id, {
          query: {
            ...currentQuery,
            joinRelationshipIds: nextIds,
          },
        });
      });

      const grid = document.createElement('div');
      grid.style.display = 'grid';
      grid.style.gridTemplateColumns = '1fr 1fr';
      grid.style.gap = '4px';
      grid.append(fromFieldSel, toDatasetSel, toFieldSel, cardSel);
      body.append(grid, addRelBtn);
    }

    // Live Joined Rows Preview or Diagnostic Error
    if (previewQuery && activeJoinIds.size > 0) {
      const previewBox = document.createElement('div');
      previewBox.setAttribute('data-pd-join-preview', 'true');
      previewBox.style.fontSize = '11px';
      previewBox.style.padding = '6px';
      previewBox.style.borderRadius = '6px';
      previewBox.style.background = 'var(--pd-surface-subtle)';
      previewBox.style.border = '1px solid var(--pd-border)';

      const res = previewQuery({
        datasetId: activeDataset.id,
        joinRelationshipIds: Array.from(activeJoinIds),
        limit: 3,
      });
      if (!res.ok) {
        previewBox.setAttribute('role', 'alert');
        previewBox.setAttribute('data-pd-modeling-error', 'true');
        previewBox.style.color = '#b91c1c';
        previewBox.textContent = `Join error: ${res.error}`;
      } else {
        const cols = res.result.schema.map((s) => s.name).slice(0, 6);
        const lines = res.result.rows.map((r) =>
          cols.map((c) => `${c}=${String(r[c] ?? 'null')}`).join(', ')
        );
        previewBox.textContent = `Joined preview (${res.result.totalRows} rows): ${lines.join(' | ')}`;
      }
      body.appendChild(previewBox);
    }

    form.appendChild(root);
  }

  // 2. Date Grain on X-Axis (for charts with a groupBy field)
  const xGroupField = currentQuery.groupBy?.[0] ?? (typeof widget.options?.xField === 'string' ? widget.options.xField : '');
  if (widget.type === 'chart' && xGroupField) {
    const currentGrain = currentQuery.dateGrains?.[xGroupField] ?? '';
    const grainSel = makeSelect(
      [
        { value: '', label: 'None (exact value)' },
        { value: 'day', label: 'Day (YYYY-MM-DD)' },
        { value: 'week', label: 'Week (Monday UTC)' },
        { value: 'month', label: 'Month (YYYY-MM)' },
        { value: 'quarter', label: 'Quarter (YYYY-Q#)' },
        { value: 'year', label: 'Year (YYYY)' },
      ],
      currentGrain,
      'X-Axis Date Grain'
    );
    grainSel.setAttribute('data-pd-date-grain', 'true');
    grainSel.addEventListener('change', () => {
      const nextGrains = { ...(currentQuery.dateGrains ?? {}) };
      if (!grainSel.value) {
        delete nextGrains[xGroupField];
      } else {
        nextGrains[xGroupField] = grainSel.value as DateGrain;
      }
      onUpdate(widget.id, {
        query: {
          ...currentQuery,
          groupBy: [xGroupField],
          dateGrains: Object.keys(nextGrains).length > 0 ? nextGrains : undefined,
          sort: [{ field: xGroupField, direction: 'asc' }],
        },
        options: { xField: xGroupField },
      });
    });

    const wrap = document.createElement('div');
    wrap.className = 'pd-field';
    const lbl = document.createElement('label');
    lbl.className = 'pd-label';
    lbl.textContent = `Date Grain (${xGroupField})`;
    wrap.append(lbl, grainSel);
    form.appendChild(wrap);
  }

  // 3. Measures & Calculated Expressions (Aggregations + Post-Aggregation Formulas)
  if (widget.type === 'chart' || widget.type === 'kpi' || widget.type === 'table') {
    const { root, body } = makeSection('Measures & Calculated Expressions', 'measures');

    // Collect available fields including joined right-side datasets
    const availableFields = new Map<string, string>();
    for (const f of activeDataset.schema) {
      availableFields.set(f.name, f.label ?? f.name);
    }
    for (const relId of currentQuery.joinRelationshipIds ?? []) {
      const rel = relationships.find((r) => r.id === relId);
      const rightDs = rel ? datasets.find((d) => d.id === rel.toDataset) : undefined;
      if (rightDs) {
        for (const f of rightDs.schema) {
          if (!availableFields.has(f.name)) {
            availableFields.set(f.name, `${rightDs.id}.${f.name}`);
          }
        }
      }
    }
    const fieldOpts = Array.from(availableFields.entries()).map(([value, label]) => ({
      value,
      label,
    }));

    const aggs = currentQuery.aggregations ?? [];
    for (const agg of aggs) {
      const chip = document.createElement('div');
      chip.style.display = 'flex';
      chip.style.justifyContent = 'space-between';
      chip.style.alignItems = 'center';
      chip.style.fontSize = '11.5px';
      const alias = agg.as ?? `${agg.op}_${agg.field}`;
      const whereTxt = agg.whereField ? ` where ${agg.whereField}` : '';
      const span = document.createElement('span');
      span.textContent = `${alias} = ${agg.op}(${agg.field}${whereTxt})`;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'pd-btn-mini';
      rm.textContent = '×';
      rm.addEventListener('click', () => {
        const nextAggs = aggs.filter((a) => a !== agg);
        onUpdate(widget.id, {
          query: {
            ...currentQuery,
            aggregations: nextAggs.length > 0 ? nextAggs : undefined,
          },
        });
      });
      chip.append(span, rm);
      body.appendChild(chip);
    }

    // Add Measure form
    const aliasIn = document.createElement('input');
    aliasIn.type = 'text';
    aliasIn.className = 'pd-input';
    aliasIn.placeholder = 'Measure alias (e.g. totalOrders)';
    aliasIn.setAttribute('data-pd-measure-alias', 'true');

    const fieldSel = makeSelect(fieldOpts, fieldOpts[0]?.value ?? '', 'Measure field');
    fieldSel.setAttribute('data-pd-measure-field', 'true');

    const opSel = makeSelect(
      [
        { value: 'countDistinct', label: 'Count Distinct' },
        { value: 'count', label: 'Count' },
        { value: 'sum', label: 'Sum' },
        { value: 'avg', label: 'Average' },
        { value: 'min', label: 'Min' },
        { value: 'max', label: 'Max' },
      ],
      'countDistinct',
      'Measure aggregation'
    );
    opSel.setAttribute('data-pd-measure-op', 'true');

    const whereSel = makeSelect(
      [{ value: '', label: 'All rows (no filter)' }, ...fieldOpts],
      '',
      'Measure where field present'
    );
    whereSel.setAttribute('data-pd-measure-where', 'true');

    const addMeasureBtn = document.createElement('button');
    addMeasureBtn.type = 'button';
    addMeasureBtn.className = 'pd-btn';
    addMeasureBtn.textContent = '+ Add Measure';
    addMeasureBtn.setAttribute('data-pd-measure-add', 'true');
    addMeasureBtn.addEventListener('click', () => {
      const alias = aliasIn.value.trim() || `${opSel.value}_${fieldSel.value}`;
      const spec: AggregationSpec = {
        field: fieldSel.value,
        op: opSel.value as AggregationOp,
        as: alias,
        ...(whereSel.value ? { whereField: whereSel.value } : {}),
      };
      const nextAggs = [...aggs.filter((a) => a.as !== alias), spec];
      onUpdate(widget.id, {
        query: {
          ...currentQuery,
          aggregations: nextAggs,
        },
      });
    });

    const mGrid = document.createElement('div');
    mGrid.style.display = 'grid';
    mGrid.style.gridTemplateColumns = '1fr 1fr';
    mGrid.style.gap = '4px';
    mGrid.append(aliasIn, fieldSel, opSel, whereSel);
    body.append(mGrid, addMeasureBtn);

    // Post-Aggregation Calculated Expressions
    const postCalcs = currentQuery.postCalculatedFields ?? [];
    for (const calc of postCalcs) {
      const chip = document.createElement('div');
      chip.style.display = 'flex';
      chip.style.justifyContent = 'space-between';
      chip.style.alignItems = 'center';
      chip.style.fontSize = '11.5px';
      const span = document.createElement('span');
      span.textContent = `${calc.as} = ${calc.expression}`;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'pd-btn-mini';
      rm.textContent = '×';
      rm.addEventListener('click', () => {
        const next = postCalcs.filter((c) => c.as !== calc.as);
        onUpdate(widget.id, {
          query: {
            ...currentQuery,
            postCalculatedFields: next.length > 0 ? next : undefined,
          },
        });
      });
      chip.append(span, rm);
      body.appendChild(chip);
    }

    const exprAliasIn = document.createElement('input');
    exprAliasIn.type = 'text';
    exprAliasIn.className = 'pd-input';
    exprAliasIn.placeholder = 'Expression name (e.g. returnRate)';
    exprAliasIn.setAttribute('data-pd-expr-alias', 'true');

    const exprIn = document.createElement('input');
    exprIn.type = 'text';
    exprIn.className = 'pd-input';
    exprIn.placeholder = 'Formula (e.g. returnedOrders / totalOrders)';
    exprIn.setAttribute('data-pd-expr-input', 'true');

    const exprErr = document.createElement('div');
    exprErr.setAttribute('role', 'alert');
    exprErr.setAttribute('data-pd-expr-error', 'true');
    exprErr.style.color = '#b91c1c';
    exprErr.style.fontSize = '11px';
    exprErr.style.display = 'none';

    const addExprBtn = document.createElement('button');
    addExprBtn.type = 'button';
    addExprBtn.className = 'pd-btn';
    addExprBtn.textContent = '+ Add Calculated Measure & Plot';
    addExprBtn.setAttribute('data-pd-expr-add', 'true');
    addExprBtn.addEventListener('click', () => {
      const alias = exprAliasIn.value.trim();
      const expression = exprIn.value.trim();
      if (!alias || !expression) {
        exprErr.style.display = 'block';
        exprErr.textContent = 'Provide both an expression name and formula.';
        return;
      }
      try {
        const parsed = parseSafeExpression(expression);
        const knownAliases = new Set([
          ...aggs.map((a) => a.as ?? `${a.op}_${a.field}`),
          ...postCalcs.map((c) => c.as),
        ]);
        const missing = parsed.dependencies.filter((dep) => !knownAliases.has(dep));
        if (missing.length > 0) {
          exprErr.style.display = 'block';
          exprErr.textContent = `Unknown field(s) in expression: ${missing.join(', ')}.`;
          return;
        }
      } catch (err) {
        exprErr.style.display = 'block';
        exprErr.textContent = err instanceof Error ? err.message : String(err);
        return;
      }

      exprErr.style.display = 'none';
      const nextCalc: CalculatedFieldDefinition = { as: alias, expression };
      const nextList = [...postCalcs.filter((c) => c.as !== alias), nextCalc];
      onUpdate(widget.id, {
        query: {
          ...currentQuery,
          postCalculatedFields: nextList,
        },
        options: {
          yField: alias,
          series: undefined,
        },
      });
    });

    body.append(exprAliasIn, exprIn, exprErr, addExprBtn);
    form.appendChild(root);
  }

  // 4. Chart Annotations & Sync Editor
  if (widget.type === 'chart') {
    const { root, body } = makeSection('Chart Annotations', 'annotations');
    const syncGroupWrap = document.createElement('label');
    syncGroupWrap.style.display = 'flex';
    syncGroupWrap.style.flexDirection = 'column';
    syncGroupWrap.style.gap = '4px';
    syncGroupWrap.style.fontSize = '11.5px';
    syncGroupWrap.textContent = 'Sync Group';
    const syncGroupIn = document.createElement('input');
    syncGroupIn.type = 'text';
    syncGroupIn.className = 'pd-input';
    syncGroupIn.placeholder = 'e.g. revenue-pair';
    syncGroupIn.value = typeof widget.options?.syncGroup === 'string' ? widget.options.syncGroup : '';
    syncGroupIn.setAttribute('data-pd-chart-sync-group', 'true');
    syncGroupIn.addEventListener('change', () => {
      const nextVal = syncGroupIn.value.trim();
      onUpdate(widget.id, { options: { syncGroup: nextVal || undefined } });
    });
    syncGroupWrap.appendChild(syncGroupIn);

    const interactiveAnnWrap = document.createElement('label');
    interactiveAnnWrap.style.display = 'flex';
    interactiveAnnWrap.style.alignItems = 'center';
    interactiveAnnWrap.style.gap = '6px';
    interactiveAnnWrap.style.fontSize = '11.5px';
    const interactiveAnnChk = document.createElement('input');
    interactiveAnnChk.type = 'checkbox';
    interactiveAnnChk.checked = Boolean(widget.options?.interactiveAnnotations);
    interactiveAnnChk.setAttribute('data-pd-interactive-annotations', 'true');
    interactiveAnnChk.addEventListener('change', () => {
      onUpdate(widget.id, {
        options: { interactiveAnnotations: interactiveAnnChk.checked ? true : undefined },
      });
    });
    interactiveAnnWrap.append(interactiveAnnChk, document.createTextNode('Click-to-place annotations'));
    body.append(syncGroupWrap, interactiveAnnWrap);

    const annotations = Array.isArray(widget.options?.annotations)
      ? ([...(widget.options.annotations as Array<Record<string, unknown>>)])
      : [];

    annotations.forEach((ann, idx) => {
      const chip = document.createElement('div');
      chip.style.display = 'flex';
      chip.style.justifyContent = 'space-between';
      chip.style.alignItems = 'center';
      chip.style.fontSize = '11.5px';
      const span = document.createElement('span');
      span.textContent = `${String(ann.type ?? 'line')} (${String(ann.axis ?? 'x')}=${String(ann.value ?? '')}): ${String(ann.label ?? '')}`;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'pd-btn-mini';
      rm.textContent = '×';
      rm.addEventListener('click', () => {
        const next = annotations.filter((_, i) => i !== idx);
        onUpdate(widget.id, { options: { annotations: next.length > 0 ? next : undefined } });
      });
      chip.append(span, rm);
      body.appendChild(chip);
    });

    const annAxisSel = makeSelect(
      [
        { value: 'x', label: 'X-Axis (category/month)' },
        { value: 'y', label: 'Y-Axis (value)' },
      ],
      'x',
      'Annotation axis'
    );
    annAxisSel.setAttribute('data-pd-ann-axis', 'true');

    const annValIn = document.createElement('input');
    annValIn.type = 'text';
    annValIn.className = 'pd-input';
    annValIn.placeholder = 'Value (e.g. 2026-03)';
    annValIn.setAttribute('data-pd-ann-value', 'true');

    const annLabelIn = document.createElement('input');
    annLabelIn.type = 'text';
    annLabelIn.className = 'pd-input';
    annLabelIn.placeholder = 'Label (e.g. Promo spike)';
    annLabelIn.setAttribute('data-pd-ann-label', 'true');

    const addAnnBtn = document.createElement('button');
    addAnnBtn.type = 'button';
    addAnnBtn.className = 'pd-btn';
    addAnnBtn.textContent = '+ Add Annotation';
    addAnnBtn.setAttribute('data-pd-ann-add', 'true');
    addAnnBtn.addEventListener('click', () => {
      const rawVal = annValIn.value.trim();
      const label = annLabelIn.value.trim();
      if (!rawVal) return;
      const axis = annAxisSel.value as 'x' | 'y';
      const value = axis === 'y' && !Number.isNaN(Number(rawVal)) ? Number(rawVal) : rawVal;
      const next = [
        ...annotations,
        {
          id: `ann-${Date.now().toString(36)}`,
          type: 'line',
          axis,
          value,
          label: label || String(value),
        },
      ];
      onUpdate(widget.id, { options: { annotations: next } });
    });

    body.append(annAxisSel, annValIn, annLabelIn, addAnnBtn);
    form.appendChild(root);
  }
}

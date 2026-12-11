import type { ComputedFieldOp, ComputedFieldSpec } from '@pallattu/data';
import type {
  AggregationOp,
  DatasetRelationship,
  DeckActionConfig,
  DeckPageConfig,
  DeckParameterConfig,
  DeckSectionConfig,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  WidgetConfig,
} from '../core/types.js';
import {
  appendActionsAndConditionsControls,
  clearInspectorActionDraft,
  saveInspectorActionDraft,
} from './inspector-actions.js';
import {
  AGG_OPS,
  appendChartInspectorControls,
} from './inspector-chart.js';
import { appendModelingControls } from './inspector-modeling.js';
import { appendTableInspectorControls } from './inspector-table.js';

export interface InspectorCallbacks {
  datasets: RegisteredDataset[];
  relationships?: DatasetRelationship[];
  pages?: DeckPageConfig[];
  sections?: DeckSectionConfig[];
  parameters?: DeckParameterConfig[];
  actions?: DeckActionConfig[];
  onAddAction?: (action: DeckActionConfig) => void;
  onRemoveAction?: (actionId: string) => void;
  onAddRelationship?: (rel: DatasetRelationship) => void;
  previewQuery?: (
    spec: QuerySpec
  ) => { ok: true; result: QueryResult } | { ok: false; error: string };
  onUpdate: (widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>) => void;
  onDuplicate?: (widgetId: string) => void;
  onRemove: (widgetId: string) => void;
  onClose: () => void;
}

function createFieldGroup(labelText: string, control: HTMLElement): HTMLElement {
  const wrap = document.createElement('label');
  wrap.className = 'pd-inspector-field';
  const label = document.createElement('span');
  label.className = 'pd-inspector-label';
  label.textContent = labelText;
  wrap.append(label, control);
  return wrap;
}

function createSelect(
  options: Array<{ value: string; label: string }>,
  selected: string,
  onChange: (value: string) => void
): HTMLSelectElement {
  const select = document.createElement('select');
  select.className = 'pd-select';
  for (const item of options) {
    const opt = document.createElement('option');
    opt.value = item.value;
    opt.textContent = item.label;
    if (item.value === selected) opt.selected = true;
    select.appendChild(opt);
  }
  select.addEventListener('change', () => onChange(select.value));
  return select;
}

export function renderInspector(
  container: HTMLElement,
  widget: WidgetConfig | null,
  callbacks: InspectorCallbacks
): void {
  if (widget) {
    saveInspectorActionDraft(container, widget.id);
  } else {
    clearInspectorActionDraft(container);
  }

  container.innerHTML = '';

  if (!widget) {
    container.style.display = 'none';
    return;
  }

  container.dataset.pdInspectorWidgetId = widget.id;
  container.style.display = 'flex';

  const header = document.createElement('div');
  header.className = 'pd-inspector-header';

  const heading = document.createElement('div');
  heading.className = 'pd-inspector-heading';
  heading.textContent = 'Widget Settings';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'pd-widget-remove pd-inspector-close';
  closeBtn.setAttribute('aria-label', 'Close inspector');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', callbacks.onClose);

  header.append(heading, closeBtn);

  const form = document.createElement('div');
  form.className = 'pd-inspector-body';

  // Title
  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.className = 'pd-input';
  titleInput.value = widget.title;
  titleInput.addEventListener('change', () => {
    callbacks.onUpdate(widget.id, { title: titleInput.value });
  });
  form.appendChild(createFieldGroup('Title', titleInput));

  const activeDatasetId = widget.query?.datasetId ?? widget.datasetId ?? callbacks.datasets[0]?.id ?? '';
  const activeDataset = callbacks.datasets.find((d) => d.id === activeDatasetId);

  if (widget.type === 'chart' || widget.type === 'kpi' || widget.type === 'table') {
    if (callbacks.datasets.length > 0) {
      const datasetSelect = createSelect(
        callbacks.datasets.map((d) => ({ value: d.id, label: d.name })),
        activeDatasetId,
        (nextDatasetId) => {
          const nextDs = callbacks.datasets.find((d) => d.id === nextDatasetId);
          const firstDim = nextDs?.schema.find((f) => f.role === 'dimension')?.name ?? nextDs?.schema[0]?.name;
          const firstMeasure = nextDs?.schema.find((f) => f.role === 'measure')?.name ?? nextDs?.schema[0]?.name;
          if (widget.type === 'chart' && firstDim && firstMeasure) {
            callbacks.onUpdate(widget.id, {
              datasetId: nextDatasetId,
              query: {
                datasetId: nextDatasetId,
                groupBy: [firstDim],
                aggregations: [{ field: firstMeasure, op: 'sum', as: firstMeasure }],
              },
              options: { xField: firstDim, yField: firstMeasure },
            });
          } else if (widget.type === 'kpi' && firstMeasure) {
            callbacks.onUpdate(widget.id, {
              datasetId: nextDatasetId,
              query: {
                datasetId: nextDatasetId,
                aggregations: [{ field: firstMeasure, op: 'sum', as: firstMeasure }],
              },
              options: { yField: firstMeasure },
            });
          } else {
            callbacks.onUpdate(widget.id, {
              datasetId: nextDatasetId,
              query: { datasetId: nextDatasetId },
            });
          }
        }
      );
      form.appendChild(createFieldGroup('Dataset', datasetSelect));
    }
  }

  if (widget.type === 'chart' && activeDataset) {
    appendChartInspectorControls(form, widget, activeDataset, callbacks.onUpdate, {
      createFieldGroup,
      createSelect,
    });
  }

  if (widget.type === 'table' && activeDataset) {
    appendTableInspectorControls(form, widget, activeDataset, callbacks, {
      createFieldGroup,
      createSelect,
    });
  }

  if ((widget.type === 'chart' || widget.type === 'kpi' || widget.type === 'table') && activeDataset) {
    const numericFields = activeDataset.schema.filter((f) => f.type === 'number');
    if (numericFields.length >= 1) {
      const cfContainer = document.createElement('div');
      cfContainer.style.display = 'flex';
      cfContainer.style.flexDirection = 'column';
      cfContainer.style.gap = '6px';

      const currentComputed = widget.query?.computedFields ?? [];
      for (const cf of currentComputed) {
        const chip = document.createElement('div');
        chip.style.display = 'flex';
        chip.style.alignItems = 'center';
        chip.style.justifyContent = 'space-between';
        chip.style.fontSize = '12px';
        const label = document.createElement('span');
        label.textContent = `${cf.as} = ${String(cf.left ?? '')} ${cf.op ?? ''} ${String(cf.right ?? '')}`;
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'pd-btn-mini';
        rm.textContent = '×';
        rm.setAttribute('aria-label', `Remove computed field ${cf.as}`);
        rm.addEventListener('click', () => {
          const next = currentComputed.filter((item) => item.as !== cf.as);
          callbacks.onUpdate(widget.id, {
            query: {
              ...(widget.query ?? { datasetId: activeDataset.id }),
              datasetId: activeDataset.id,
              computedFields: next.length > 0 ? next : undefined,
            },
          });
        });
        chip.append(label, rm);
        cfContainer.appendChild(chip);
      }

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'pd-input';
      nameInput.placeholder = 'Field name (e.g. unitPrice)';
      nameInput.setAttribute('aria-label', 'Computed field name');

      const leftSel = createSelect(
        numericFields.map((f) => ({ value: f.name, label: f.label ?? f.name })),
        numericFields[0]!.name,
        () => {}
      );
      leftSel.setAttribute('aria-label', 'Computed field left operand');

      const opSel = createSelect(
        [
          { value: 'add', label: '+ (add)' },
          { value: 'sub', label: '- (sub)' },
          { value: 'mul', label: '* (mul)' },
          { value: 'div', label: '/ (div)' },
        ],
        'div',
        () => {}
      );
      opSel.setAttribute('aria-label', 'Computed field operator');

      const rightSel = createSelect(
        numericFields.map((f) => ({ value: f.name, label: f.label ?? f.name })),
        numericFields[Math.min(1, numericFields.length - 1)]!.name,
        () => {}
      );
      rightSel.setAttribute('aria-label', 'Computed field right operand');

      const addCfBtn = document.createElement('button');
      addCfBtn.type = 'button';
      addCfBtn.className = 'pd-btn';
      addCfBtn.textContent = '+ Add Computed Field';
      addCfBtn.addEventListener('click', () => {
        const as = nameInput.value.trim();
        if (!as) return;
        const spec: ComputedFieldSpec = {
          as,
          op: opSel.value as ComputedFieldOp,
          left: leftSel.value,
          right: rightSel.value,
        };
        callbacks.onUpdate(widget.id, {
          query: {
            ...(widget.query ?? { datasetId: activeDataset.id }),
            datasetId: activeDataset.id,
            computedFields: [...currentComputed.filter((c) => c.as !== as), spec],
          },
        });
      });

      cfContainer.append(nameInput, leftSel, opSel, rightSel, addCfBtn);
      form.appendChild(createFieldGroup('Computed Fields', cfContainer));
    }
  }

  if (widget.type === 'kpi' && activeDataset) {
    const currentAgg = widget.query?.aggregations?.[0];
    const currentField = currentAgg?.field ?? '*';
    const currentOp: AggregationOp = currentAgg?.op ?? 'sum';
    const fieldOptions = [
      { value: '*', label: 'All Rows (*)' },
      ...activeDataset.schema.map((f) => ({ value: f.name, label: f.label ?? f.name })),
    ];

    const fieldSelect = createSelect(fieldOptions, currentField, (nextField) => {
      const alias = nextField === '*' ? 'count' : nextField;
      const op: AggregationOp = nextField === '*' ? 'count' : currentOp;
      callbacks.onUpdate(widget.id, {
        query: {
          datasetId: activeDataset.id,
          aggregations: [{ field: nextField, op, as: alias }],
        },
        options: { yField: alias },
      });
    });
    form.appendChild(createFieldGroup('Metric Field', fieldSelect));

    const opSelect = createSelect(AGG_OPS, currentOp, (nextOp) => {
      const alias = currentField === '*' ? 'count' : currentField;
      callbacks.onUpdate(widget.id, {
        query: {
          datasetId: activeDataset.id,
          aggregations: [{ field: currentField, op: nextOp as AggregationOp, as: alias }],
        },
        options: { yField: alias },
      });
    });
    form.appendChild(createFieldGroup('Aggregation', opSelect));

    const subInput = document.createElement('input');
    subInput.type = 'text';
    subInput.className = 'pd-input';
    subInput.value = typeof widget.options?.kpiLabel === 'string' ? widget.options.kpiLabel : '';
    subInput.addEventListener('change', () => {
      callbacks.onUpdate(widget.id, { options: { kpiLabel: subInput.value } });
    });
    form.appendChild(createFieldGroup('Subtitle', subInput));
  }

  if (widget.type === 'text') {
    const textarea = document.createElement('textarea');
    textarea.className = 'pd-textarea';
    textarea.rows = 4;
    textarea.value = typeof widget.options?.content === 'string' ? widget.options.content : '';
    textarea.addEventListener('change', () => {
      callbacks.onUpdate(widget.id, { options: { content: textarea.value } });
    });
    form.appendChild(createFieldGroup('Content', textarea));
  }

  if (activeDataset) {
    appendModelingControls(form, {
      widget,
      activeDataset,
      datasets: callbacks.datasets,
      relationships: callbacks.relationships ?? [],
      onAddRelationship: callbacks.onAddRelationship,
      previewQuery: callbacks.previewQuery,
      onUpdate: callbacks.onUpdate,
    });
  }

  appendActionsAndConditionsControls(
    form,
    {
      container,
      widget,
      pages: callbacks.pages,
      parameters: callbacks.parameters,
      actions: callbacks.actions,
      onAddAction: callbacks.onAddAction,
      onRemoveAction: callbacks.onRemoveAction,
      onUpdate: callbacks.onUpdate,
    },
    { createFieldGroup, createSelect }
  );

  const hasSections = Boolean(callbacks.sections && callbacks.sections.length > 0);
  if (hasSections || widget.sectionId !== undefined || widget.pageBreakBefore !== undefined) {
    const compSection = document.createElement('div');
    compSection.className = 'pd-inspector-field pd-composition-section';
    compSection.setAttribute('data-pd-composition-section', 'true');

    const sectionTitle = document.createElement('div');
    sectionTitle.className = 'pd-inspector-label';
    sectionTitle.textContent = 'Section & Pagination';
    compSection.appendChild(sectionTitle);

    if (hasSections) {
      const secSelect = createSelect(
        [
          { value: '', label: 'Ungrouped' },
          ...(callbacks.sections ?? []).map((s) => ({
            value: s.id,
            label: s.title,
          })),
        ],
        widget.sectionId ?? '',
        (val) => {
          callbacks.onUpdate(widget.id, { sectionId: val || undefined });
        }
      );
      secSelect.setAttribute('data-pd-widget-section', 'true');
      secSelect.setAttribute('aria-label', 'Widget section');
      compSection.appendChild(secSelect);
    }

    const pbLabel = document.createElement('label');
    pbLabel.className = 'pd-param-checkbox-label';
    const pbCheck = document.createElement('input');
    pbCheck.type = 'checkbox';
    pbCheck.checked = Boolean(widget.pageBreakBefore);
    pbCheck.setAttribute('data-pd-widget-page-break', 'true');
    pbCheck.setAttribute('aria-label', 'Page break before widget');
    pbCheck.addEventListener('change', () => {
      callbacks.onUpdate(widget.id, { pageBreakBefore: pbCheck.checked });
    });
    const pbText = document.createElement('span');
    pbText.textContent = 'Page break before widget';
    pbLabel.append(pbCheck, pbText);
    compSection.appendChild(pbLabel);

    form.appendChild(compSection);
  }

  const footer = document.createElement('div');
  footer.className = 'pd-inspector-footer';
  footer.style.display = 'flex';
  footer.style.gap = '8px';

  if (callbacks.onDuplicate) {
    const dupBtn = document.createElement('button');
    dupBtn.type = 'button';
    dupBtn.className = 'pd-btn';
    dupBtn.textContent = 'Duplicate Widget';
    dupBtn.addEventListener('click', () => callbacks.onDuplicate?.(widget.id));
    footer.appendChild(dupBtn);
  }

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'pd-btn pd-btn-danger';
  deleteBtn.textContent = 'Delete Widget';
  deleteBtn.addEventListener('click', () => callbacks.onRemove(widget.id));
  footer.appendChild(deleteBtn);

  container.append(header, form, footer);
}

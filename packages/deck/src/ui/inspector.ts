import type { ComputedFieldOp, ComputedFieldSpec } from '@pallattu/data';
import type {
  AggregationOp,
  DatasetRelationship,
  DeckActionConfig,
  DeckActionKind,
  DeckActionResetBehavior,
  DeckActionTrigger,
  DeckConditionOperator,
  DeckConditionRule,
  DeckPageConfig,
  DeckParameterConfig,
  DeckParameterValue,
  DeckSectionConfig,
  FilterScope,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  WidgetConfig,
} from '../core/types.js';
import { appendModelingControls } from './inspector-modeling.js';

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

const CHART_TYPES = [
  { value: 'bar', label: 'Bar Chart' },
  { value: 'stackedBar', label: 'Stacked Bar Chart' },
  { value: 'normalizedStackedBar', label: '100% Stacked Bar Chart' },
  { value: 'horizontalBar', label: 'Horizontal Bar Chart' },
  { value: 'line', label: 'Line Chart' },
  { value: 'area', label: 'Area Chart' },
  { value: 'stackedArea', label: 'Stacked Area Chart' },
  { value: 'normalizedStackedArea', label: '100% Stacked Area Chart' },
  { value: 'combo', label: 'Combo Chart' },
  { value: 'pie', label: 'Pie Chart' },
  { value: 'donut', label: 'Donut Chart' },
  { value: 'scatter', label: 'Scatter Plot' },
  { value: 'bubble', label: 'Bubble Chart' },
  { value: 'heatmap', label: 'Heatmap' },
  { value: 'histogram', label: 'Histogram' },
  { value: 'waterfall', label: 'Waterfall Chart' },
  { value: 'boxPlot', label: 'Box Plot' },
  { value: 'funnel', label: 'Funnel Chart' },
  { value: 'treemap', label: 'Treemap' },
  { value: 'bullet', label: 'Bullet Chart' },
];

const VALUE_FORMATS = [
  { value: 'compact', label: 'Compact (1.2K)' },
  { value: 'currency', label: 'Currency (USD)' },
  { value: 'number', label: 'Number' },
  { value: 'percent', label: 'Percent' },
];

const PALETTE_OPTIONS = [
  { value: 'default', label: 'Default' },
  { value: 'ocean', label: 'Ocean' },
  { value: 'emerald', label: 'Emerald' },
  { value: 'sunset', label: 'Sunset' },
  { value: 'violet', label: 'Violet' },
  { value: 'slate', label: 'Slate' },
];

const AGG_OPS: Array<{ value: AggregationOp; label: string }> = [
  { value: 'sum', label: 'Sum' },
  { value: 'avg', label: 'Average' },
  { value: 'min', label: 'Min' },
  { value: 'max', label: 'Max' },
  { value: 'count', label: 'Count' },
  { value: 'countDistinct', label: 'Count Distinct' },
];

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

interface ActionFormDraft {
  widgetId: string;
  label: string;
  trigger: string;
  kind: string;
  targetPage: string;
  sourceField: string;
  targetField: string;
  scope: string;
  reset: string;
}

const inspectorActionDrafts = new WeakMap<HTMLElement, ActionFormDraft>();

export function renderInspector(
  container: HTMLElement,
  widget: WidgetConfig | null,
  callbacks: InspectorCallbacks
): void {
  if (widget) {
    const existingLabel = container.querySelector<HTMLInputElement>('[data-pd-action-label="true"]');
    if (existingLabel && container.dataset.pdInspectorWidgetId === widget.id) {
      inspectorActionDrafts.set(container, {
        widgetId: widget.id,
        label: existingLabel.value,
        trigger: container.querySelector<HTMLSelectElement>('[data-pd-action-trigger="true"]')?.value ?? 'select',
        kind: container.querySelector<HTMLSelectElement>('[data-pd-action-kind="true"]')?.value ?? 'navigatePage',
        targetPage: container.querySelector<HTMLSelectElement>('[data-pd-action-target-page="true"]')?.value ?? '',
        sourceField: container.querySelector<HTMLInputElement>('[data-pd-action-source-field="true"]')?.value ?? '',
        targetField: container.querySelector<HTMLInputElement>('[data-pd-action-target-field="true"]')?.value ?? '',
        scope: container.querySelector<HTMLSelectElement>('[data-pd-action-scope="true"]')?.value ?? 'dataset',
        reset: container.querySelector<HTMLSelectElement>('[data-pd-action-reset="true"]')?.value ?? 'restoreOrigin',
      });
    }
  } else {
    inspectorActionDrafts.delete(container);
    delete container.dataset.pdInspectorWidgetId;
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
    const currentType = typeof widget.options?.chartType === 'string' ? widget.options.chartType : 'bar';
    const chartTypeSelect = createSelect(CHART_TYPES, currentType, (nextType) => {
      callbacks.onUpdate(widget.id, { options: { chartType: nextType } });
    });
    form.appendChild(createFieldGroup('Chart Type', chartTypeSelect));

    const currentX =
      (typeof widget.options?.xField === 'string' ? widget.options.xField : widget.query?.groupBy?.[0]) ?? '';
    const fieldOptions = activeDataset.schema.map((f) => ({
      value: f.name,
      label: f.label ?? f.name,
    }));

    const currentSeriesField =
      typeof widget.options?.seriesField === 'string' ? widget.options.seriesField : '';

    const xSelect = createSelect(fieldOptions, currentX, (nextX) => {
      const currentAgg = widget.query?.aggregations?.[0] ?? {
        field: activeDataset.schema.find((f) => f.role === 'measure')?.name ?? nextX,
        op: 'sum' as AggregationOp,
      };
      const nextGroupBy = Array.from(new Set([nextX, currentSeriesField].filter(Boolean)));
      callbacks.onUpdate(widget.id, {
        query: {
          ...(widget.query ?? { datasetId: activeDataset.id }),
          datasetId: activeDataset.id,
          groupBy: nextGroupBy,
          aggregations: [currentAgg],
        },
        options: { xField: nextX },
      });
    });
    form.appendChild(createFieldGroup('Category / X-Axis', xSelect));

    const seriesSelect = createSelect(
      [{ value: '', label: 'None (Single Series)' }, ...fieldOptions],
      currentSeriesField,
      (nextSeries) => {
        const nextGroupBy = Array.from(new Set([currentX, nextSeries].filter(Boolean)));
        callbacks.onUpdate(widget.id, {
          query: {
            ...(widget.query ?? { datasetId: activeDataset.id }),
            datasetId: activeDataset.id,
            groupBy: nextGroupBy.length > 0 ? nextGroupBy : undefined,
          },
          options: { seriesField: nextSeries || undefined },
        });
      }
    );
    form.appendChild(createFieldGroup('Series / Split By', seriesSelect));

    const currentAgg = widget.query?.aggregations?.[0];
    const currentYField = currentAgg?.field ?? (typeof widget.options?.yField === 'string' ? widget.options.yField : '');
    const currentOp: AggregationOp = currentAgg?.op ?? 'sum';

    const yFieldOptions = [
      { value: '*', label: 'All Rows (*)' },
      ...fieldOptions,
      ...(widget.query?.computedFields ?? []).map((cf) => ({
        value: cf.as,
        label: `${cf.label ?? cf.as} (computed)`,
      })),
    ];

    const ySelect = createSelect(yFieldOptions, currentYField, (nextY) => {
      const alias = nextY === '*' ? 'count' : nextY;
      const op: AggregationOp = nextY === '*' ? 'count' : currentOp;
      const nextGroupBy = [currentX, currentSeriesField].filter(Boolean);
      callbacks.onUpdate(widget.id, {
        query: {
          ...(widget.query ?? { datasetId: activeDataset.id }),
          datasetId: activeDataset.id,
          groupBy: nextGroupBy.length > 0 ? nextGroupBy : undefined,
          aggregations: [{ field: nextY, op, as: alias }],
        },
        options: { yField: alias },
      });
    });
    form.appendChild(createFieldGroup('Measure / Y-Axis', ySelect));

    const opSelect = createSelect(AGG_OPS, currentOp, (nextOp) => {
      const field = currentYField || '*';
      const alias = field === '*' ? 'count' : field;
      const nextGroupBy = [currentX, currentSeriesField].filter(Boolean);
      callbacks.onUpdate(widget.id, {
        query: {
          ...(widget.query ?? { datasetId: activeDataset.id }),
          datasetId: activeDataset.id,
          groupBy: nextGroupBy.length > 0 ? nextGroupBy : undefined,
          aggregations: [{ field, op: nextOp as AggregationOp, as: alias }],
        },
        options: { yField: alias },
      });
    });
    form.appendChild(createFieldGroup('Aggregation', opSelect));

    const yMeta = activeDataset.schema.find((f) => f.name === currentYField);
    if (yMeta && yMeta.type !== 'number' && currentOp !== 'count' && currentOp !== 'countDistinct') {
      const hint = document.createElement('div');
      hint.className = 'pd-inspector-hint';
      hint.style.fontSize = '11px';
      hint.style.color = '#d97706';
      hint.textContent = `Field "${yMeta.label ?? yMeta.name}" is ${yMeta.type}; use Count or Count Distinct for non-numeric fields.`;
      form.appendChild(hint);
    }

    const currentFmt =
      typeof widget.options?.valueFormat === 'string' ? widget.options.valueFormat : 'compact';
    const fmtSelect = createSelect(VALUE_FORMATS, currentFmt, (nextFmt) => {
      callbacks.onUpdate(widget.id, { options: { valueFormat: nextFmt } });
    });
    form.appendChild(createFieldGroup('Value Format', fmtSelect));

    const currentPalette =
      typeof widget.options?.palette === 'string' ? widget.options.palette : 'default';
    const paletteSelect = createSelect(PALETTE_OPTIONS, currentPalette, (nextPalette) => {
      callbacks.onUpdate(widget.id, {
        options: { palette: nextPalette === 'default' ? undefined : nextPalette },
      });
    });
    form.appendChild(createFieldGroup('Color Palette', paletteSelect));

    const trendWrap = document.createElement('label');
    trendWrap.className = 'pd-multiselect-item';
    const trendChk = document.createElement('input');
    trendChk.type = 'checkbox';
    trendChk.checked = Boolean(widget.options?.showTrendline);
    trendChk.addEventListener('change', () => {
      callbacks.onUpdate(widget.id, { options: { showTrendline: trendChk.checked } });
    });
    const trendLabel = document.createElement('span');
    trendLabel.textContent = 'Show Trendline (Line / Area / Scatter)';
    trendWrap.append(trendChk, trendLabel);
    form.appendChild(trendWrap);

    if (currentType === 'bubble') {
      const currentSizeField =
        typeof widget.options?.sizeField === 'string' ? widget.options.sizeField : '';
      const sizeSelect = createSelect(
        [{ value: '', label: '(None)' }, ...fieldOptions],
        currentSizeField,
        (nextSize) => {
          callbacks.onUpdate(widget.id, { options: { sizeField: nextSize || undefined } });
        }
      );
      sizeSelect.setAttribute('data-pd-size-field', 'true');
      form.appendChild(createFieldGroup('Bubble Size Field', sizeSelect));
    }

    if (currentType === 'heatmap') {
      const currentValueField =
        typeof widget.options?.valueField === 'string' ? widget.options.valueField : '';
      const valSelect = createSelect(
        [{ value: '', label: '(None)' }, ...fieldOptions],
        currentValueField,
        (nextVal) => {
          callbacks.onUpdate(widget.id, { options: { valueField: nextVal || undefined } });
        }
      );
      valSelect.setAttribute('data-pd-value-field', 'true');
      form.appendChild(createFieldGroup('Heatmap Value Field', valSelect));
    }

    if (currentType === 'waterfall') {
      const currentTotalField =
        typeof widget.options?.totalField === 'string' ? widget.options.totalField : '';
      const totalSelect = createSelect(
        [{ value: '', label: '(None)' }, ...fieldOptions],
        currentTotalField,
        (nextTotal) => {
          callbacks.onUpdate(widget.id, { options: { totalField: nextTotal || undefined } });
        }
      );
      totalSelect.setAttribute('data-pd-total-field', 'true');
      form.appendChild(createFieldGroup('Waterfall Total Flag Field', totalSelect));
    }

    if (currentType === 'histogram') {
      const binsInput = document.createElement('input');
      binsInput.type = 'number';
      binsInput.min = '2';
      binsInput.max = '60';
      binsInput.className = 'pd-input';
      binsInput.placeholder = 'Auto';
      binsInput.setAttribute('data-pd-histogram-bins', 'true');
      binsInput.value =
        typeof widget.options?.bins === 'number' ? String(widget.options.bins) : '';
      binsInput.addEventListener('change', () => {
        const parsed = Number(binsInput.value);
        callbacks.onUpdate(widget.id, {
          options: { bins: Number.isFinite(parsed) && parsed >= 2 ? parsed : undefined },
        });
      });
      form.appendChild(createFieldGroup('Histogram Bins', binsInput));
    }

    if (currentType === 'funnel') {
      const existingFunnel =
        widget.options?.funnel && typeof widget.options.funnel === 'object'
          ? (widget.options.funnel as Record<string, unknown>)
          : {};

      const orderInput = document.createElement('input');
      orderInput.type = 'text';
      orderInput.className = 'pd-input';
      orderInput.placeholder = 'Signup, Verified, Trial, Payment';
      orderInput.setAttribute('data-pd-funnel-stage-order', 'true');
      orderInput.value = Array.isArray(existingFunnel.stageOrder)
        ? (existingFunnel.stageOrder as unknown[]).map(String).join(', ')
        : '';
      orderInput.addEventListener('change', () => {
        const stages = orderInput.value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        callbacks.onUpdate(widget.id, {
          options: {
            funnel: {
              ...existingFunnel,
              stageOrder: stages.length > 0 ? stages : undefined,
            },
          },
        });
      });
      form.appendChild(createFieldGroup('Funnel Stage Order (comma-separated)', orderInput));

      const addFunnelFlag = (
        flag: 'showConnectors' | 'showConversion',
        attr: string,
        labelText: string
      ) => {
        const wrap = document.createElement('label');
        wrap.className = 'pd-multiselect-item';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.setAttribute(attr, 'true');
        chk.checked = existingFunnel[flag] !== false;
        chk.addEventListener('change', () => {
          callbacks.onUpdate(widget.id, {
            options: {
              funnel: {
                ...existingFunnel,
                [flag]: chk.checked,
              },
            },
          });
        });
        wrap.append(chk, document.createTextNode(labelText));
        form.appendChild(wrap);
      };

      addFunnelFlag('showConnectors', 'data-pd-funnel-connectors', 'Show Stage Connectors');
      addFunnelFlag('showConversion', 'data-pd-funnel-conversion', 'Show Conversion & Drop-Off');
    }

    if (currentType === 'treemap') {
      const existingTreemap =
        widget.options?.treemap && typeof widget.options.treemap === 'object'
          ? (widget.options.treemap as Record<string, unknown>)
          : {};

      const hierarchyInput = document.createElement('input');
      hierarchyInput.type = 'text';
      hierarchyInput.className = 'pd-input';
      hierarchyInput.placeholder = 'category, product';
      hierarchyInput.setAttribute('data-pd-treemap-hierarchy', 'true');
      hierarchyInput.value = Array.isArray(existingTreemap.hierarchyFields)
        ? (existingTreemap.hierarchyFields as unknown[]).map(String).join(', ')
        : '';
      hierarchyInput.addEventListener('change', () => {
        const fields = hierarchyInput.value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        callbacks.onUpdate(widget.id, {
          options: {
            treemap: {
              ...existingTreemap,
              hierarchyFields: fields.length > 0 ? fields : undefined,
            },
          },
        });
      });
      form.appendChild(createFieldGroup('Hierarchy Fields (comma-separated)', hierarchyInput));

      const currentTmSize =
        typeof existingTreemap.sizeField === 'string'
          ? existingTreemap.sizeField
          : typeof widget.options?.sizeField === 'string'
            ? widget.options.sizeField
            : '';
      const tmSizeSelect = createSelect(
        [{ value: '', label: '(Use Measure / Y-Axis)' }, ...fieldOptions],
        currentTmSize,
        (nextSize) => {
          callbacks.onUpdate(widget.id, {
            options: {
              sizeField: nextSize || undefined,
              treemap: {
                ...existingTreemap,
                sizeField: nextSize || undefined,
              },
            },
          });
        }
      );
      tmSizeSelect.setAttribute('data-pd-treemap-size-field', 'true');
      form.appendChild(createFieldGroup('Tile Size Field', tmSizeSelect));

      const currentTmColor =
        typeof existingTreemap.colorField === 'string' ? existingTreemap.colorField : '';
      const tmColorSelect = createSelect(
        [{ value: '', label: '(Category Palette)' }, ...fieldOptions],
        currentTmColor,
        (nextColor) => {
          callbacks.onUpdate(widget.id, {
            options: {
              treemap: {
                ...existingTreemap,
                colorField: nextColor || undefined,
              },
            },
          });
        }
      );
      tmColorSelect.setAttribute('data-pd-treemap-color-field', 'true');
      form.appendChild(createFieldGroup('Tile Color Field', tmColorSelect));

      const currentTmScale =
        typeof existingTreemap.colorScale === 'string' ? existingTreemap.colorScale : 'diverging';
      const tmScaleSelect = createSelect(
        [
          { value: 'diverging', label: 'Diverging (Low -> High)' },
          { value: 'sequential', label: 'Sequential Blue' },
        ],
        currentTmScale,
        (nextScale) => {
          callbacks.onUpdate(widget.id, {
            options: {
              treemap: {
                ...existingTreemap,
                colorScale: nextScale,
              },
            },
          });
        }
      );
      tmScaleSelect.setAttribute('data-pd-treemap-color-scale', 'true');
      form.appendChild(createFieldGroup('Color Scale', tmScaleSelect));

      const headersWrap = document.createElement('label');
      headersWrap.className = 'pd-multiselect-item';
      const headersChk = document.createElement('input');
      headersChk.type = 'checkbox';
      headersChk.setAttribute('data-pd-treemap-headers', 'true');
      headersChk.checked = existingTreemap.showGroupHeaders !== false;
      headersChk.addEventListener('change', () => {
        callbacks.onUpdate(widget.id, {
          options: {
            treemap: {
              ...existingTreemap,
              showGroupHeaders: headersChk.checked,
            },
          },
        });
      });
      headersWrap.append(headersChk, document.createTextNode('Show Parent Group Headers'));
      form.appendChild(headersWrap);
    }

    if (currentType === 'bullet') {
      const existingBullet =
        widget.options?.bullet && typeof widget.options.bullet === 'object'
          ? (widget.options.bullet as Record<string, unknown>)
          : {};

      const currentTargetField =
        typeof existingBullet.targetField === 'string' ? existingBullet.targetField : 'target';
      const targetSelect = createSelect(
        [{ value: 'target', label: 'target (Default)' }, ...fieldOptions],
        currentTargetField,
        (nextTarget) => {
          callbacks.onUpdate(widget.id, {
            options: {
              bullet: {
                ...existingBullet,
                targetField: nextTarget || 'target',
              },
            },
          });
        }
      );
      targetSelect.setAttribute('data-pd-bullet-target-field', 'true');
      form.appendChild(createFieldGroup('Target Field', targetSelect));

      const currentSubField =
        typeof existingBullet.subtitleField === 'string' ? existingBullet.subtitleField : '';
      const subSelect = createSelect(
        [{ value: '', label: '(None)' }, ...fieldOptions],
        currentSubField,
        (nextSub) => {
          callbacks.onUpdate(widget.id, {
            options: {
              bullet: {
                ...existingBullet,
                subtitleField: nextSub || undefined,
              },
            },
          });
        }
      );
      subSelect.setAttribute('data-pd-bullet-subtitle-field', 'true');
      form.appendChild(createFieldGroup('Subtitle Field', subSelect));

      const maxInput = document.createElement('input');
      maxInput.type = 'number';
      maxInput.className = 'pd-input';
      maxInput.placeholder = 'Auto';
      maxInput.setAttribute('data-pd-bullet-max', 'true');
      maxInput.value = typeof existingBullet.max === 'number' ? String(existingBullet.max) : '';
      maxInput.addEventListener('change', () => {
        const parsed = Number(maxInput.value);
        callbacks.onUpdate(widget.id, {
          options: {
            bullet: {
              ...existingBullet,
              max: maxInput.value.trim() !== '' && Number.isFinite(parsed) ? parsed : undefined,
            },
          },
        });
      });
      form.appendChild(createFieldGroup('Comparable Scale Max', maxInput));

      const addBulletFlag = (
        flag: 'showBandLegend' | 'showValueLabels',
        attr: string,
        labelText: string
      ) => {
        const wrap = document.createElement('label');
        wrap.className = 'pd-multiselect-item';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.setAttribute(attr, 'true');
        chk.checked = existingBullet[flag] !== false;
        chk.addEventListener('change', () => {
          callbacks.onUpdate(widget.id, {
            options: {
              bullet: {
                ...existingBullet,
                [flag]: chk.checked,
              },
            },
          });
        });
        wrap.append(chk, document.createTextNode(labelText));
        form.appendChild(wrap);
      };

      addBulletFlag('showBandLegend', 'data-pd-bullet-band-legend', 'Show Performance Band Legend');
      addBulletFlag('showValueLabels', 'data-pd-bullet-value-labels', 'Show Value & Variance Labels');
    }

    const addChartFlag = (key: 'interactiveZoom' | 'brushSelection' | 'sharedTooltip', labelText: string) => {
      const wrap = document.createElement('label');
      wrap.className = 'pd-multiselect-item';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.setAttribute(`data-pd-opt-${key}`, 'true');
      chk.checked = Boolean(widget.options?.[key]);
      chk.addEventListener('change', () => {
        callbacks.onUpdate(widget.id, { options: { [key]: chk.checked } });
      });
      const span = document.createElement('span');
      span.textContent = labelText;
      wrap.append(chk, span);
      form.appendChild(wrap);
    };
    addChartFlag('interactiveZoom', 'Interactive Zoom & Pan');
    addChartFlag('brushSelection', 'Brush Range Selection');
    addChartFlag('sharedTooltip', 'Shared Multi-Series Tooltip');

    const refInput = document.createElement('input');
    refInput.type = 'number';
    refInput.className = 'pd-input';
    refInput.placeholder = 'Optional target line value';
    const currentRef = widget.options?.referenceLine as { value?: number; label?: string } | undefined;
    refInput.value = currentRef?.value !== undefined ? String(currentRef.value) : '';
    refInput.addEventListener('change', () => {
      const trimmed = refInput.value.trim();
      callbacks.onUpdate(widget.id, {
        options: {
          referenceLine:
            trimmed === ''
              ? undefined
              : { value: Number(trimmed), label: currentRef?.label ?? 'Target' },
        },
      });
    });
    form.appendChild(createFieldGroup('Reference Line', refInput));

    const yAxisTitleInput = document.createElement('input');
    yAxisTitleInput.type = 'text';
    yAxisTitleInput.className = 'pd-input';
    yAxisTitleInput.placeholder = 'Optional Y-axis title';
    const currentYAxis = (widget.options?.yAxis as Record<string, unknown> | undefined) ?? {};
    yAxisTitleInput.value = typeof currentYAxis.title === 'string' ? currentYAxis.title : '';
    yAxisTitleInput.addEventListener('change', () => {
      const nextTitle = yAxisTitleInput.value.trim();
      callbacks.onUpdate(widget.id, {
        options: {
          yAxis: {
            ...currentYAxis,
            title: nextTitle || undefined,
          },
        },
      });
    });
    form.appendChild(createFieldGroup('Y-Axis Title', yAxisTitleInput));

    const currentXAxis = (widget.options?.xAxis as Record<string, unknown> | undefined) ?? {};
    const xAxisTypeSelect = createSelect(
      [
        { value: '', label: 'Auto' },
        { value: 'category', label: 'Category' },
        { value: 'linear', label: 'Linear (Numeric)' },
        { value: 'time', label: 'Time' },
        { value: 'log', label: 'Logarithmic' },
      ],
      typeof currentXAxis.type === 'string' ? currentXAxis.type : '',
      (nextType) => {
        callbacks.onUpdate(widget.id, {
          options: {
            xAxis: {
              ...currentXAxis,
              type: nextType || undefined,
            },
          },
        });
      }
    );
    form.appendChild(createFieldGroup('X-Axis Scale', xAxisTypeSelect));
  }

  if (widget.type === 'table' && activeDataset) {
    const rawGroup = widget.options?.groupBy;
    const groupLevels = Array.isArray(rawGroup)
      ? rawGroup.filter((g): g is string => typeof g === 'string' && g.length > 0)
      : typeof rawGroup === 'string' && rawGroup.length > 0
        ? [rawGroup]
        : [];
    const currentGroup1 = groupLevels[0] ?? '';
    const currentGroup2 = groupLevels[1] ?? '';
    const groupOptions = [
      { value: '', label: 'None' },
      ...activeDataset.schema.map((f) => ({ value: f.name, label: f.label ?? f.name })),
    ];
    const applyGroupLevels = (g1: string, g2: string): void => {
      const levels = [g1, g2].filter((g, i, arr) => g.length > 0 && arr.indexOf(g) === i);
      callbacks.onUpdate(widget.id, {
        options: {
          groupBy: levels.length === 0 ? '' : levels.length === 1 ? levels[0] : levels,
        },
      });
    };
    const groupSelect = createSelect(groupOptions, currentGroup1, (nextGroup) => {
      applyGroupLevels(nextGroup, currentGroup2);
    });
    form.appendChild(createFieldGroup('Group Rows By', groupSelect));

    const subGroupSelect = createSelect(groupOptions, currentGroup2, (nextSubGroup) => {
      applyGroupLevels(currentGroup1, nextSubGroup);
    });
    form.appendChild(createFieldGroup('Then Sub-Group By', subGroupSelect));

    const makeToggle = (labelText: string, optionKey: string, defaultVal: boolean) => {
      const wrap = document.createElement('label');
      wrap.className = 'pd-multiselect-item';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked =
        typeof widget.options?.[optionKey] === 'boolean'
          ? Boolean(widget.options[optionKey])
          : defaultVal;
      chk.addEventListener('change', () => {
        callbacks.onUpdate(widget.id, { options: { [optionKey]: chk.checked } });
      });
      const text = document.createElement('span');
      text.textContent = labelText;
      wrap.append(chk, text);
      form.appendChild(wrap);
    };

    makeToggle('Enable Search', 'searchable', true);
    makeToggle('Enable Column Filters', 'columnFilters', false);
    makeToggle('Enable Row Selection', 'selectable', false);
    makeToggle('Pinned Totals Footer', 'pinnedTotals', false);
    makeToggle('Editable Cells', 'editable', false);

    // Column visibility selector (preserves all existing column definitions and order)
    const existingCols = Array.isArray(widget.options?.columns)
      ? (widget.options.columns as Array<Record<string, unknown> & { key: string; label?: string; hidden?: boolean }>)
      : null;
    const existingByKey = new Map(
      (existingCols ?? []).map((col) => [col.key, col])
    );
    const activeKeys = new Set(
      existingCols
        ? existingCols.filter((c) => c.hidden !== true).map((c) => c.key)
        : activeDataset.schema.map((f) => f.name)
    );
    const colsWrap = document.createElement('div');
    colsWrap.style.display = 'flex';
    colsWrap.style.flexDirection = 'column';
    colsWrap.style.gap = '4px';
    const allFields = [
      ...activeDataset.schema.map((f) => ({ key: f.name, label: f.label ?? f.name })),
      ...(widget.query?.computedFields ?? []).map((cf) => ({
        key: cf.as,
        label: cf.label ?? cf.as,
      })),
    ];
    for (const field of allFields) {
      const existingDef = existingByKey.get(field.key);
      const item = document.createElement('label');
      item.className = 'pd-multiselect-item';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = activeKeys.has(field.key);
      chk.addEventListener('change', () => {
        const nextKeys = new Set(activeKeys);
        if (chk.checked) nextKeys.add(field.key);
        else if (nextKeys.size > 1) nextKeys.delete(field.key);
        else {
          chk.checked = true;
          return;
        }
        const baseCols = existingCols
          ? existingCols.map((c) => ({ ...c, hidden: !nextKeys.has(c.key) }))
          : allFields.map((f) => ({ key: f.key, label: f.label, hidden: !nextKeys.has(f.key) }));

        const seen = new Set(baseCols.map((c) => c.key));
        for (const f of allFields) {
          if (nextKeys.has(f.key) && !seen.has(f.key)) {
            baseCols.push({ key: f.key, label: f.label, hidden: false });
          }
        }
        callbacks.onUpdate(widget.id, { options: { columns: baseCols } });
      });
      const span = document.createElement('span');
      span.textContent =
        typeof existingDef?.label === 'string' && existingDef.label.length > 0
          ? existingDef.label
          : field.label;
      item.append(chk, span);
      colsWrap.appendChild(item);
    }
    form.appendChild(createFieldGroup('Visible Columns', colsWrap));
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

  if ((widget.type === 'chart' || widget.type === 'kpi' || widget.type === 'table') && callbacks.onAddAction) {
    const actionsSection = document.createElement('div');
    actionsSection.className = 'pd-inspector-field pd-actions-section';
    actionsSection.setAttribute('data-pd-actions-section', 'true');

    const sectionTitle = document.createElement('div');
    sectionTitle.className = 'pd-inspector-label';
    sectionTitle.textContent = 'Actions & Drill Paths';
    actionsSection.appendChild(sectionTitle);

    const widgetActions = (callbacks.actions ?? []).filter(
      (a) => a.sourceWidgetId === widget.id || a.sourceWidgetId === '*'
    );

    if (widgetActions.length > 0) {
      const list = document.createElement('div');
      list.className = 'pd-action-list';
      for (const act of widgetActions) {
        const item = document.createElement('div');
        item.className = 'pd-action-item';
        const desc = document.createElement('div');
        desc.className = 'pd-action-desc';
        const pageTitle = act.targetPageId
          ? callbacks.pages?.find((p) => p.id === act.targetPageId)?.title ?? act.targetPageId
          : '';
        const mappingDesc =
          act.parameterMappings && act.parameterMappings.length > 0
            ? act.parameterMappings.map((m) => `${m.sourceField} -> ${m.targetField}`).join(', ')
            : 'auto field';
        desc.textContent = `${act.label ?? act.id} (${act.trigger} -> ${act.kind}${pageTitle ? `: ${pageTitle}` : ''}, ${mappingDesc}, ${act.filterScope ?? 'dataset'}, ${act.resetBehavior ?? 'restoreOrigin'})`;
        item.appendChild(desc);

        if (callbacks.onRemoveAction) {
          const rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'pd-btn-mini';
          rmBtn.setAttribute('data-pd-remove-action', act.id);
          rmBtn.textContent = '×';
          rmBtn.setAttribute('aria-label', `Remove action ${act.label ?? act.id}`);
          rmBtn.addEventListener('click', () => callbacks.onRemoveAction?.(act.id));
          item.appendChild(rmBtn);
        }
        list.appendChild(item);
      }
      actionsSection.appendChild(list);
    }

    const savedDraft = inspectorActionDrafts.get(container);
    const activeDraft = savedDraft && savedDraft.widgetId === widget.id ? savedDraft : undefined;

    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'pd-input';
    labelInput.placeholder = 'Action label (e.g. Open Orders)';
    labelInput.setAttribute('data-pd-action-label', 'true');
    labelInput.setAttribute('aria-label', 'Action label');
    if (activeDraft) labelInput.value = activeDraft.label;

    const triggerSel = createSelect(
      [
        { value: 'select', label: 'Trigger: Click / Select' },
        { value: 'drillThrough', label: 'Trigger: Double-click / Drill' },
      ],
      activeDraft?.trigger || 'select',
      () => {}
    );
    triggerSel.setAttribute('data-pd-action-trigger', 'true');
    triggerSel.setAttribute('aria-label', 'Action trigger');

    const kindSel = createSelect(
      [
        { value: 'navigatePage', label: 'Action: Open Page' },
        { value: 'filter', label: 'Action: Apply Filter' },
        { value: 'resetFilters', label: 'Action: Reset Filters' },
      ],
      activeDraft?.kind || 'navigatePage',
      () => {}
    );
    kindSel.setAttribute('data-pd-action-kind', 'true');
    kindSel.setAttribute('aria-label', 'Action kind');

    const pageOptions = (callbacks.pages ?? []).map((p) => ({ value: p.id, label: `Page: ${p.title}` }));
    const targetPageSel = createSelect(
      pageOptions.length > 0 ? pageOptions : [{ value: '', label: '(No target pages)' }],
      activeDraft?.targetPage || pageOptions.find((p) => p.value !== widget.pageId)?.value || pageOptions[0]?.value || '',
      () => {}
    );
    targetPageSel.setAttribute('data-pd-action-target-page', 'true');
    targetPageSel.setAttribute('aria-label', 'Action target page');

    const sourceFieldInput = document.createElement('input');
    sourceFieldInput.type = 'text';
    sourceFieldInput.className = 'pd-input';
    sourceFieldInput.placeholder = 'Source field (e.g. quarter or $value)';
    sourceFieldInput.setAttribute('data-pd-action-source-field', 'true');
    sourceFieldInput.setAttribute('aria-label', 'Parameter source field');
    const defaultSrcField =
      typeof widget.options?.xField === 'string' && widget.options.xField
        ? widget.options.xField
        : widget.query?.groupBy?.[0] ?? '$value';
    sourceFieldInput.value = activeDraft ? activeDraft.sourceField : defaultSrcField;

    const targetFieldInput = document.createElement('input');
    targetFieldInput.type = 'text';
    targetFieldInput.className = 'pd-input';
    targetFieldInput.placeholder = 'Target field (e.g. quarter)';
    targetFieldInput.setAttribute('data-pd-action-target-field', 'true');
    targetFieldInput.setAttribute('aria-label', 'Parameter target field');
    targetFieldInput.value = activeDraft
      ? activeDraft.targetField
      : defaultSrcField === '$value'
        ? ''
        : defaultSrcField;

    const scopeSel = createSelect(
      [
        { value: 'dataset', label: 'Scope: Dataset' },
        { value: 'global', label: 'Scope: All Widgets (Global)' },
        { value: 'widget', label: 'Scope: Target Widgets' },
      ],
      activeDraft?.scope || 'dataset',
      () => {}
    );
    scopeSel.setAttribute('data-pd-action-scope', 'true');
    scopeSel.setAttribute('aria-label', 'Action filter scope');

    const resetSel = createSelect(
      [
        { value: 'restoreOrigin', label: 'Back: Restore Original Context' },
        { value: 'clearActionFilters', label: 'Back: Clear Action Filter Only' },
        { value: 'keepFilters', label: 'Back: Keep Applied Filters' },
      ],
      activeDraft?.reset || 'restoreOrigin',
      () => {}
    );
    resetSel.setAttribute('data-pd-action-reset', 'true');
    resetSel.setAttribute('aria-label', 'Back navigation reset behavior');

    const syncPageVisibility = () => {
      targetPageSel.style.display = kindSel.value === 'navigatePage' ? '' : 'none';
    };
    syncPageVisibility();
    kindSel.addEventListener('change', syncPageVisibility);

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'pd-btn';
    addBtn.setAttribute('data-pd-add-action', 'true');
    addBtn.textContent = '+ Add Action';
    addBtn.addEventListener('click', () => {
      const kind = kindSel.value as DeckActionKind;
      if (kind === 'navigatePage' && !targetPageSel.value) return;
      const srcField = sourceFieldInput.value.trim();
      const tgtField = targetFieldInput.value.trim();
      const datasetId = widget.query?.datasetId ?? widget.datasetId;
      const action: DeckActionConfig = {
        id: `action-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        label: labelInput.value.trim() || undefined,
        sourceWidgetId: widget.id,
        trigger: triggerSel.value as DeckActionTrigger,
        kind,
        ...(kind === 'navigatePage' ? { targetPageId: targetPageSel.value } : {}),
        ...(kind !== 'resetFilters' && srcField && tgtField
          ? {
              parameterMappings: [
                {
                  sourceField: srcField,
                  targetField: tgtField,
                  operator: 'eq',
                },
              ],
            }
          : {}),
        filterScope: scopeSel.value as FilterScope,
        ...(scopeSel.value === 'dataset' && datasetId ? { targetDatasetId: datasetId } : {}),
        resetBehavior: resetSel.value as DeckActionResetBehavior,
      };
      labelInput.value = '';
      inspectorActionDrafts.delete(container);
      callbacks.onAddAction?.(action);
    });

    actionsSection.append(
      labelInput,
      triggerSel,
      kindSel,
      targetPageSel,
      sourceFieldInput,
      targetFieldInput,
      scopeSel,
      resetSel,
      addBtn
    );
    form.appendChild(actionsSection);
  }

  if (callbacks.parameters && callbacks.parameters.length > 0) {
    const visSection = document.createElement('div');
    visSection.className = 'pd-inspector-field pd-visibility-section';
    visSection.setAttribute('data-pd-visibility-section', 'true');

    const sectionTitle = document.createElement('div');
    sectionTitle.className = 'pd-inspector-label';
    sectionTitle.textContent = 'Conditional Visibility';
    visSection.appendChild(sectionTitle);

    const existingRule =
      widget.visibleWhen && !('rules' in widget.visibleWhen)
        ? (widget.visibleWhen as DeckConditionRule)
        : undefined;

    const paramSel = createSelect(
      [
        { value: '', label: 'Always visible' },
        ...callbacks.parameters.map((p) => ({
          value: p.id,
          label: `When ${p.label}`,
        })),
      ],
      existingRule?.parameterId ?? '',
      () => {}
    );
    paramSel.setAttribute('data-pd-visibility-param', 'true');
    paramSel.setAttribute('aria-label', 'Visibility parameter');

    const opSel = createSelect(
      [
        { value: 'isTrue', label: 'is true' },
        { value: 'isFalse', label: 'is false' },
        { value: 'eq', label: 'equals' },
        { value: 'neq', label: 'does not equal' },
        { value: 'gt', label: 'greater than' },
        { value: 'gte', label: 'at least' },
        { value: 'lt', label: 'less than' },
        { value: 'lte', label: 'at most' },
      ],
      existingRule?.operator ?? 'isTrue',
      () => {}
    );
    opSel.setAttribute('data-pd-visibility-operator', 'true');
    opSel.setAttribute('aria-label', 'Visibility operator');

    const valInput = document.createElement('input');
    valInput.type = 'text';
    valInput.className = 'pd-input';
    valInput.placeholder = 'Comparison value';
    valInput.setAttribute('data-pd-visibility-value', 'true');
    valInput.setAttribute('aria-label', 'Visibility value');
    valInput.value =
      existingRule?.value !== undefined && !Array.isArray(existingRule.value)
        ? String(existingRule.value)
        : '';

    const syncVisibilityInputs = () => {
      const hasParam = paramSel.value !== '';
      const needsVal = opSel.value !== 'isTrue' && opSel.value !== 'isFalse';
      opSel.style.display = hasParam ? '' : 'none';
      valInput.style.display = hasParam && needsVal ? '' : 'none';
    };
    syncVisibilityInputs();

    const applyVisibility = () => {
      const paramId = paramSel.value;
      if (!paramId) {
        callbacks.onUpdate(widget.id, { visibleWhen: undefined });
        return;
      }
      const paramDef = callbacks.parameters?.find((p) => p.id === paramId);
      let op = opSel.value as DeckConditionOperator;
      if (paramDef?.type === 'boolean' && op !== 'isTrue' && op !== 'isFalse') {
        op = 'isTrue';
        opSel.value = 'isTrue';
      } else if (paramDef && paramDef.type !== 'boolean' && (op === 'isTrue' || op === 'isFalse')) {
        op = 'eq';
        opSel.value = 'eq';
      }
      syncVisibilityInputs();

      if (op === 'isTrue' || op === 'isFalse') {
        callbacks.onUpdate(widget.id, {
          visibleWhen: { parameterId: paramId, operator: op },
        });
        return;
      }

      const rawVal = valInput.value.trim();
      let typedVal: DeckParameterValue = rawVal;
      if (paramDef?.type === 'number') {
        const parsed = Number(rawVal);
        if (!Number.isFinite(parsed)) return;
        typedVal = parsed;
      } else if (paramDef?.type === 'boolean') {
        typedVal = rawVal.toLowerCase() === 'true';
      }
      callbacks.onUpdate(widget.id, {
        visibleWhen: { parameterId: paramId, operator: op, value: typedVal },
      });
    };

    paramSel.addEventListener('change', () => {
      const paramDef = callbacks.parameters?.find((p) => p.id === paramSel.value);
      if (paramDef?.type === 'boolean') {
        opSel.value = 'isTrue';
      } else if (paramDef) {
        opSel.value = 'eq';
        if (!valInput.value.trim()) {
          valInput.value = String(paramDef.defaultValue);
        }
      }
      applyVisibility();
    });
    opSel.addEventListener('change', applyVisibility);
    valInput.addEventListener('change', applyVisibility);

    visSection.append(paramSel, opSel, valInput);
    form.appendChild(visSection);
  }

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

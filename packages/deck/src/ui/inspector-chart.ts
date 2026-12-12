import type {
  AggregationOp,
  RegisteredDataset,
  WidgetConfig,
} from '../core/types.js';
import type { TableInspectorUiHelpers } from './inspector-table.js';
import { appendFlowGeoInspectorControls } from './inspector-chart-flow-geo.js';

export const CHART_TYPES = [
  { value: 'bar', label: 'Bar Chart' },
  { value: 'stackedBar', label: 'Stacked Bar Chart' },
  { value: 'normalizedStackedBar', label: '100% Stacked Bar Chart' },
  { value: 'horizontalBar', label: 'Horizontal Bar Chart' },
  { value: 'horizontalStackedBar', label: 'Horizontal Stacked Bar' },
  { value: 'horizontalNormalizedStackedBar', label: '100% Horizontal Stacked Bar' },
  { value: 'divergingBar', label: 'Diverging Bar (Tornado)' },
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
  { value: 'gantt', label: 'Gantt Timeline' },
  { value: 'sankey', label: 'Sankey Flow' },
  { value: 'geoMap', label: 'Geographic Map' },
  { value: 'gauge', label: 'Gauge Chart' },
  { value: 'radar', label: 'Radar Chart' },
  { value: 'dumbbell', label: 'Dumbbell / Range Bar' },
  { value: 'calendarHeatmap', label: 'Calendar Heatmap' },
  { value: 'candlestick', label: 'Candlestick / OHLC' },
  { value: 'sunburst', label: 'Sunburst Hierarchy' },
];

export const VALUE_FORMATS = [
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

export const AGG_OPS: Array<{ value: AggregationOp; label: string }> = [
  { value: 'sum', label: 'Sum' },
  { value: 'avg', label: 'Average' },
  { value: 'min', label: 'Min' },
  { value: 'max', label: 'Max' },
  { value: 'count', label: 'Count' },
  { value: 'countDistinct', label: 'Count Distinct' },
];

type OnWidgetUpdate = (widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>) => void;

function appendCheckbox(
  form: HTMLElement,
  labelText: string,
  checked: boolean,
  attr: string | null,
  onChange: (next: boolean) => void
): void {
  const wrap = document.createElement('label');
  wrap.className = 'pd-multiselect-item';
  const chk = document.createElement('input');
  chk.type = 'checkbox';
  if (attr) chk.setAttribute(attr, 'true');
  chk.checked = checked;
  chk.addEventListener('change', () => onChange(chk.checked));
  wrap.append(chk, document.createTextNode(labelText));
  form.appendChild(wrap);
}

function appendTypeSpecificChartControls(
  form: HTMLElement,
  widget: WidgetConfig,
  currentType: string,
  fieldOptions: Array<{ value: string; label: string }>,
  onUpdate: OnWidgetUpdate,
  helpers: TableInspectorUiHelpers
): void {
  const { createFieldGroup, createSelect } = helpers;

  const appendOptionFieldSelect = (
    optKey: 'sizeField' | 'valueField' | 'totalField',
    attr: string,
    labelText: string
  ) => {
    const cur = typeof widget.options?.[optKey] === 'string' ? String(widget.options[optKey]) : '';
    const sel = createSelect([{ value: '', label: '(None)' }, ...fieldOptions], cur, (nextVal) => {
      onUpdate(widget.id, { options: { [optKey]: nextVal || undefined } });
    });
    sel.setAttribute(attr, 'true');
    form.appendChild(createFieldGroup(labelText, sel));
  };

  if (currentType === 'bubble') {
    appendOptionFieldSelect('sizeField', 'data-pd-size-field', 'Bubble Size Field');
  } else if (currentType === 'heatmap') {
    appendOptionFieldSelect('valueField', 'data-pd-value-field', 'Heatmap Value Field');
  } else if (currentType === 'waterfall') {
    appendOptionFieldSelect('totalField', 'data-pd-total-field', 'Waterfall Total Flag Field');
  } else if (currentType === 'histogram') {
    const binsInput = document.createElement('input');
    binsInput.type = 'number';
    binsInput.min = '2';
    binsInput.max = '60';
    binsInput.className = 'pd-input';
    binsInput.placeholder = 'Auto';
    binsInput.setAttribute('data-pd-histogram-bins', 'true');
    binsInput.value = typeof widget.options?.bins === 'number' ? String(widget.options.bins) : '';
    binsInput.addEventListener('change', () => {
      const parsed = Number(binsInput.value);
      onUpdate(widget.id, { options: { bins: Number.isFinite(parsed) && parsed >= 2 ? parsed : undefined } });
    });
    form.appendChild(createFieldGroup('Histogram Bins', binsInput));
  } else if (currentType === 'funnel') {
    const existing =
      widget.options?.funnel && typeof widget.options.funnel === 'object'
        ? (widget.options.funnel as Record<string, unknown>)
        : {};
    const orderInput = document.createElement('input');
    orderInput.type = 'text';
    orderInput.className = 'pd-input';
    orderInput.placeholder = 'Signup, Verified, Trial, Payment';
    orderInput.setAttribute('data-pd-funnel-stage-order', 'true');
    orderInput.value = Array.isArray(existing.stageOrder)
      ? (existing.stageOrder as unknown[]).map(String).join(', ')
      : '';
    orderInput.addEventListener('change', () => {
      const stages = orderInput.value.split(',').map((s) => s.trim()).filter(Boolean);
      onUpdate(widget.id, {
        options: { funnel: { ...existing, stageOrder: stages.length > 0 ? stages : undefined } },
      });
    });
    form.appendChild(createFieldGroup('Funnel Stage Order (comma-separated)', orderInput));
    appendCheckbox(form, 'Show Stage Connectors', existing.showConnectors !== false, 'data-pd-funnel-connectors', (v) =>
      onUpdate(widget.id, { options: { funnel: { ...existing, showConnectors: v } } })
    );
    appendCheckbox(form, 'Show Conversion & Drop-Off', existing.showConversion !== false, 'data-pd-funnel-conversion', (v) =>
      onUpdate(widget.id, { options: { funnel: { ...existing, showConversion: v } } })
    );
  } else if (currentType === 'treemap') {
    const existing =
      widget.options?.treemap && typeof widget.options.treemap === 'object'
        ? (widget.options.treemap as Record<string, unknown>)
        : {};
    const hierarchyInput = document.createElement('input');
    hierarchyInput.type = 'text';
    hierarchyInput.className = 'pd-input';
    hierarchyInput.placeholder = 'category, product';
    hierarchyInput.setAttribute('data-pd-treemap-hierarchy', 'true');
    hierarchyInput.value = Array.isArray(existing.hierarchyFields)
      ? (existing.hierarchyFields as unknown[]).map(String).join(', ')
      : '';
    hierarchyInput.addEventListener('change', () => {
      const fields = hierarchyInput.value.split(',').map((s) => s.trim()).filter(Boolean);
      onUpdate(widget.id, {
        options: { treemap: { ...existing, hierarchyFields: fields.length > 0 ? fields : undefined } },
      });
    });
    form.appendChild(createFieldGroup('Hierarchy Fields (comma-separated)', hierarchyInput));

    const tmSize =
      typeof existing.sizeField === 'string'
        ? existing.sizeField
        : typeof widget.options?.sizeField === 'string'
          ? widget.options.sizeField
          : '';
    const tmSizeSel = createSelect([{ value: '', label: '(Use Measure / Y-Axis)' }, ...fieldOptions], tmSize, (next) =>
      onUpdate(widget.id, { options: { sizeField: next || undefined, treemap: { ...existing, sizeField: next || undefined } } })
    );
    tmSizeSel.setAttribute('data-pd-treemap-size-field', 'true');
    form.appendChild(createFieldGroup('Tile Size Field', tmSizeSel));

    const tmColor = typeof existing.colorField === 'string' ? existing.colorField : '';
    const tmColorSel = createSelect([{ value: '', label: '(Category Palette)' }, ...fieldOptions], tmColor, (next) =>
      onUpdate(widget.id, { options: { treemap: { ...existing, colorField: next || undefined } } })
    );
    tmColorSel.setAttribute('data-pd-treemap-color-field', 'true');
    form.appendChild(createFieldGroup('Tile Color Field', tmColorSel));

    const tmScale = typeof existing.colorScale === 'string' ? existing.colorScale : 'diverging';
    const tmScaleSel = createSelect(
      [
        { value: 'diverging', label: 'Diverging (Low -> High)' },
        { value: 'sequential', label: 'Sequential Blue' },
      ],
      tmScale,
      (next) => onUpdate(widget.id, { options: { treemap: { ...existing, colorScale: next } } })
    );
    tmScaleSel.setAttribute('data-pd-treemap-color-scale', 'true');
    form.appendChild(createFieldGroup('Color Scale', tmScaleSel));
    appendCheckbox(form, 'Show Parent Group Headers', existing.showGroupHeaders !== false, 'data-pd-treemap-headers', (v) =>
      onUpdate(widget.id, { options: { treemap: { ...existing, showGroupHeaders: v } } })
    );
  } else if (currentType === 'bullet') {
    const existing =
      widget.options?.bullet && typeof widget.options.bullet === 'object'
        ? (widget.options.bullet as Record<string, unknown>)
        : {};
    const targetSel = createSelect(
      [{ value: 'target', label: 'target (Default)' }, ...fieldOptions],
      typeof existing.targetField === 'string' ? existing.targetField : 'target',
      (next) => onUpdate(widget.id, { options: { bullet: { ...existing, targetField: next || 'target' } } })
    );
    targetSel.setAttribute('data-pd-bullet-target-field', 'true');
    form.appendChild(createFieldGroup('Target Field', targetSel));

    const subSel = createSelect(
      [{ value: '', label: '(None)' }, ...fieldOptions],
      typeof existing.subtitleField === 'string' ? existing.subtitleField : '',
      (next) => onUpdate(widget.id, { options: { bullet: { ...existing, subtitleField: next || undefined } } })
    );
    subSel.setAttribute('data-pd-bullet-subtitle-field', 'true');
    form.appendChild(createFieldGroup('Subtitle Field', subSel));

    const maxInput = document.createElement('input');
    maxInput.type = 'number';
    maxInput.className = 'pd-input';
    maxInput.placeholder = 'Auto';
    maxInput.setAttribute('data-pd-bullet-max', 'true');
    maxInput.value = typeof existing.max === 'number' ? String(existing.max) : '';
    maxInput.addEventListener('change', () => {
      const parsed = Number(maxInput.value);
      onUpdate(widget.id, {
        options: {
          bullet: { ...existing, max: maxInput.value.trim() !== '' && Number.isFinite(parsed) ? parsed : undefined },
        },
      });
    });
    form.appendChild(createFieldGroup('Comparable Scale Max', maxInput));
    appendCheckbox(form, 'Show Performance Band Legend', existing.showBandLegend !== false, 'data-pd-bullet-band-legend', (v) =>
      onUpdate(widget.id, { options: { bullet: { ...existing, showBandLegend: v } } })
    );
    appendCheckbox(form, 'Show Value & Variance Labels', existing.showValueLabels !== false, 'data-pd-bullet-value-labels', (v) =>
      onUpdate(widget.id, { options: { bullet: { ...existing, showValueLabels: v } } })
    );
  } else if (currentType === 'gantt') {
    const existing =
      widget.options?.gantt && typeof widget.options.gantt === 'object'
        ? (widget.options.gantt as Record<string, unknown>)
        : {};
    const startSel = createSelect(
      [{ value: 'start', label: 'start (Default)' }, ...fieldOptions],
      typeof existing.startField === 'string' ? existing.startField : 'start',
      (next) => onUpdate(widget.id, { options: { gantt: { ...existing, startField: next || 'start' } } })
    );
    startSel.setAttribute('data-pd-gantt-start-field', 'true');
    form.appendChild(createFieldGroup('Start Field', startSel));

    const endSel = createSelect(
      [{ value: 'end', label: 'end (Default)' }, ...fieldOptions],
      typeof existing.endField === 'string' ? existing.endField : 'end',
      (next) => onUpdate(widget.id, { options: { gantt: { ...existing, endField: next || 'end' } } })
    );
    endSel.setAttribute('data-pd-gantt-end-field', 'true');
    form.appendChild(createFieldGroup('End Field', endSel));

    const grpSel = createSelect(
      [{ value: '', label: '(None)' }, ...fieldOptions],
      typeof existing.groupField === 'string' ? existing.groupField : '',
      (next) => onUpdate(widget.id, { options: { gantt: { ...existing, groupField: next || undefined } } })
    );
    grpSel.setAttribute('data-pd-gantt-group-field', 'true');
    form.appendChild(createFieldGroup('Group / Phase Field', grpSel));

    const progSel = createSelect(
      [{ value: '', label: '(None)' }, ...fieldOptions],
      typeof existing.progressField === 'string' ? existing.progressField : '',
      (next) => onUpdate(widget.id, { options: { gantt: { ...existing, progressField: next || undefined } } })
    );
    progSel.setAttribute('data-pd-gantt-progress-field', 'true');
    form.appendChild(createFieldGroup('Progress Field (%)', progSel));

    appendCheckbox(form, 'Show Progress Fill', existing.showProgress !== false, 'data-pd-gantt-show-progress', (v) =>
      onUpdate(widget.id, { options: { gantt: { ...existing, showProgress: v } } })
    );
  } else if (
    currentType === 'line' ||
    currentType === 'area' ||
    currentType === 'stackedArea' ||
    currentType === 'normalizedStackedArea' ||
    currentType === 'combo'
  ) {
    const curCurve = typeof widget.options?.curve === 'string' ? widget.options.curve : 'linear';
    const curveSel = createSelect(
      [
        { value: 'linear', label: 'Linear' },
        { value: 'smooth', label: 'Smooth (Monotone)' },
        { value: 'stepAfter', label: 'Step After' },
        { value: 'stepBefore', label: 'Step Before' },
        { value: 'step', label: 'Step Mid' },
      ],
      curCurve,
      (nextCurve) =>
        onUpdate(widget.id, {
          options: { curve: nextCurve === 'linear' ? undefined : nextCurve },
        })
    );
    curveSel.setAttribute('data-pd-chart-curve', 'true');
    form.appendChild(createFieldGroup('Line / Area Curve', curveSel));
  } else if (currentType === 'divergingBar') {
    const existing =
      widget.options?.divergingBar && typeof widget.options.divergingBar === 'object'
        ? (widget.options.divergingBar as Record<string, unknown>)
        : {};
    const leftInput = document.createElement('input');
    leftInput.type = 'text';
    leftInput.className = 'pd-input';
    leftInput.placeholder = 'disagree, stronglyDisagree';
    leftInput.setAttribute('data-pd-diverging-left-series', 'true');
    leftInput.value = Array.isArray(existing.leftSeries)
      ? (existing.leftSeries as unknown[]).map(String).join(', ')
      : '';
    leftInput.addEventListener('change', () => {
      const list = leftInput.value.split(',').map((s) => s.trim()).filter(Boolean);
      onUpdate(widget.id, {
        options: {
          divergingBar: { ...existing, leftSeries: list.length > 0 ? list : undefined },
        },
      });
    });
    form.appendChild(createFieldGroup('Left-Side Series (comma-separated)', leftInput));
    appendCheckbox(
      form,
      'Symmetric Center Axis',
      existing.symmetricAxis !== false,
      'data-pd-diverging-symmetric',
      (v) => onUpdate(widget.id, { options: { divergingBar: { ...existing, symmetricAxis: v } } })
    );
    appendCheckbox(
      form,
      'Show Value Labels',
      existing.showValueLabels === true,
      'data-pd-diverging-value-labels',
      (v) => onUpdate(widget.id, { options: { divergingBar: { ...existing, showValueLabels: v } } })
    );
  } else if (currentType === 'gauge') {
    const existing =
      widget.options?.gauge && typeof widget.options.gauge === 'object'
        ? (widget.options.gauge as Record<string, unknown>)
        : {};

    const minInput = document.createElement('input');
    minInput.type = 'number';
    minInput.className = 'pd-input';
    minInput.placeholder = '0';
    minInput.setAttribute('data-pd-gauge-min', 'true');
    minInput.value = typeof existing.min === 'number' ? String(existing.min) : '';
    minInput.addEventListener('change', () => {
      const parsed = Number(minInput.value);
      onUpdate(widget.id, {
        options: {
          gauge: { ...existing, min: minInput.value.trim() !== '' && Number.isFinite(parsed) ? parsed : undefined },
        },
      });
    });
    form.appendChild(createFieldGroup('Gauge Min', minInput));

    const maxInput = document.createElement('input');
    maxInput.type = 'number';
    maxInput.className = 'pd-input';
    maxInput.placeholder = '100';
    maxInput.setAttribute('data-pd-gauge-max', 'true');
    maxInput.value = typeof existing.max === 'number' ? String(existing.max) : '';
    maxInput.addEventListener('change', () => {
      const parsed = Number(maxInput.value);
      onUpdate(widget.id, {
        options: {
          gauge: { ...existing, max: maxInput.value.trim() !== '' && Number.isFinite(parsed) ? parsed : undefined },
        },
      });
    });
    form.appendChild(createFieldGroup('Gauge Max', maxInput));

    const targetInput = document.createElement('input');
    targetInput.type = 'number';
    targetInput.className = 'pd-input';
    targetInput.placeholder = 'Optional target';
    targetInput.setAttribute('data-pd-gauge-target', 'true');
    targetInput.value = typeof existing.target === 'number' ? String(existing.target) : '';
    targetInput.addEventListener('change', () => {
      const parsed = Number(targetInput.value);
      onUpdate(widget.id, {
        options: {
          gauge: {
            ...existing,
            target: targetInput.value.trim() !== '' && Number.isFinite(parsed) ? parsed : undefined,
          },
        },
      });
    });
    form.appendChild(createFieldGroup('Target Value', targetInput));

    appendCheckbox(form, 'Show Needle', existing.showNeedle !== false, 'data-pd-gauge-needle', (v) =>
      onUpdate(widget.id, { options: { gauge: { ...existing, showNeedle: v } } })
    );
  } else if (currentType === 'radar') {
    const existing =
      widget.options?.radar && typeof widget.options.radar === 'object'
        ? (widget.options.radar as Record<string, unknown>)
        : {};
    const shapeSel = createSelect(
      [
        { value: 'polygon', label: 'Polygon Grid' },
        { value: 'circle', label: 'Circular Grid' },
      ],
      existing.gridShape === 'circle' ? 'circle' : 'polygon',
      (nextShape) =>
        onUpdate(widget.id, {
          options: { radar: { ...existing, gridShape: nextShape } },
        })
    );
    shapeSel.setAttribute('data-pd-radar-grid-shape', 'true');
    form.appendChild(createFieldGroup('Grid Shape', shapeSel));
    appendCheckbox(
      form,
      'Show Vertex Markers',
      existing.showMarkers !== false,
      'data-pd-radar-show-markers',
      (v) => onUpdate(widget.id, { options: { radar: { ...existing, showMarkers: v } } })
    );
  } else if (currentType === 'dumbbell') {
    const existing =
      widget.options?.dumbbell && typeof widget.options.dumbbell === 'object'
        ? (widget.options.dumbbell as Record<string, unknown>)
        : {};
    const startSel = createSelect(
      [{ value: 'start', label: 'start (Default)' }, ...fieldOptions],
      typeof existing.startField === 'string' ? existing.startField : 'start',
      (next) => onUpdate(widget.id, { options: { dumbbell: { ...existing, startField: next || 'start' } } })
    );
    startSel.setAttribute('data-pd-dumbbell-start-field', 'true');
    form.appendChild(createFieldGroup('Start Field', startSel));

    const endSel = createSelect(
      [{ value: 'end', label: 'end (Default)' }, ...fieldOptions],
      typeof existing.endField === 'string' ? existing.endField : 'end',
      (next) => onUpdate(widget.id, { options: { dumbbell: { ...existing, endField: next || 'end' } } })
    );
    endSel.setAttribute('data-pd-dumbbell-end-field', 'true');
    form.appendChild(createFieldGroup('End Field', endSel));

    const variantSel = createSelect(
      [
        { value: 'dumbbell', label: 'Dumbbell (Paired Dots)' },
        { value: 'rangeBar', label: 'Range Bar' },
      ],
      existing.variant === 'rangeBar' ? 'rangeBar' : 'dumbbell',
      (next) => onUpdate(widget.id, { options: { dumbbell: { ...existing, variant: next } } })
    );
    variantSel.setAttribute('data-pd-dumbbell-variant', 'true');
    form.appendChild(createFieldGroup('Dumbbell Style', variantSel));

    appendCheckbox(
      form,
      'Show Delta Labels',
      existing.showDeltaLabels !== false,
      'data-pd-dumbbell-deltas',
      (v) => onUpdate(widget.id, { options: { dumbbell: { ...existing, showDeltaLabels: v } } })
    );
  } else if (currentType === 'calendarHeatmap') {
    const existing =
      widget.options?.calendarHeatmap && typeof widget.options.calendarHeatmap === 'object'
        ? (widget.options.calendarHeatmap as Record<string, unknown>)
        : {};
    const dateSel = createSelect(
      [{ value: 'date', label: 'date (Default)' }, ...fieldOptions],
      typeof existing.dateField === 'string' ? existing.dateField : 'date',
      (next) => onUpdate(widget.id, { options: { calendarHeatmap: { ...existing, dateField: next || 'date' } } })
    );
    dateSel.setAttribute('data-pd-calendar-date-field', 'true');
    form.appendChild(createFieldGroup('Date Field', dateSel));

    const valSel = createSelect(
      [{ value: 'value', label: 'value (Default)' }, ...fieldOptions],
      typeof existing.valueField === 'string' ? existing.valueField : 'value',
      (next) => onUpdate(widget.id, { options: { calendarHeatmap: { ...existing, valueField: next || 'value' } } })
    );
    valSel.setAttribute('data-pd-calendar-value-field', 'true');
    form.appendChild(createFieldGroup('Value Field', valSel));

    const weekSel = createSelect(
      [
        { value: '0', label: 'Sunday' },
        { value: '1', label: 'Monday' },
      ],
      existing.weekStart === 1 ? '1' : '0',
      (next) =>
        onUpdate(widget.id, {
          options: { calendarHeatmap: { ...existing, weekStart: next === '1' ? 1 : 0 } },
        })
    );
    weekSel.setAttribute('data-pd-calendar-week-start', 'true');
    form.appendChild(createFieldGroup('Week Starts On', weekSel));

    const scaleSel = createSelect(
      [
        { value: 'sequential', label: 'Sequential Blue' },
        { value: 'diverging', label: 'Diverging (Low -> High)' },
      ],
      existing.colorScale === 'diverging' ? 'diverging' : 'sequential',
      (next) =>
        onUpdate(widget.id, {
          options: { calendarHeatmap: { ...existing, colorScale: next } },
        })
    );
    scaleSel.setAttribute('data-pd-calendar-color-scale', 'true');
    form.appendChild(createFieldGroup('Color Scale', scaleSel));
  } else if (currentType === 'candlestick') {
    const existing =
      widget.options?.candlestick && typeof widget.options.candlestick === 'object'
        ? (widget.options.candlestick as Record<string, unknown>)
        : {};
    for (const [optKey, labelText, attr] of [
      ['openField', 'Open Field', 'data-pd-candlestick-open-field'],
      ['highField', 'High Field', 'data-pd-candlestick-high-field'],
      ['lowField', 'Low Field', 'data-pd-candlestick-low-field'],
      ['closeField', 'Close Field', 'data-pd-candlestick-close-field'],
    ] as const) {
      const defKey = optKey.replace('Field', '');
      const sel = createSelect(
        [{ value: defKey, label: `${defKey} (Default)` }, ...fieldOptions],
        typeof existing[optKey] === 'string' ? String(existing[optKey]) : defKey,
        (next) =>
          onUpdate(widget.id, {
            options: { candlestick: { ...existing, [optKey]: next || defKey } },
          })
      );
      sel.setAttribute(attr, 'true');
      form.appendChild(createFieldGroup(labelText, sel));
    }

    const varSel = createSelect(
      [
        { value: 'candlestick', label: 'Candlestick' },
        { value: 'ohlc', label: 'OHLC Bars' },
      ],
      existing.variant === 'ohlc' ? 'ohlc' : 'candlestick',
      (next) =>
        onUpdate(widget.id, { options: { candlestick: { ...existing, variant: next } } })
    );
    varSel.setAttribute('data-pd-candlestick-variant', 'true');
    form.appendChild(createFieldGroup('OHLC Style', varSel));

    appendCheckbox(
      form,
      'Hollow Rising Candles',
      existing.hollowUp !== false,
      'data-pd-candlestick-hollow-up',
      (v) => onUpdate(widget.id, { options: { candlestick: { ...existing, hollowUp: v } } })
    );
  } else if (currentType === 'sunburst') {
    const existing =
      widget.options?.sunburst && typeof widget.options.sunburst === 'object'
        ? (widget.options.sunburst as Record<string, unknown>)
        : {};
    const hInput = document.createElement('input');
    hInput.type = 'text';
    hInput.className = 'pd-input';
    hInput.placeholder = 'category, product';
    hInput.setAttribute('data-pd-sunburst-hierarchy', 'true');
    hInput.value = Array.isArray(existing.hierarchyFields)
      ? (existing.hierarchyFields as unknown[]).map(String).join(', ')
      : '';
    hInput.addEventListener('change', () => {
      const fields = hInput.value.split(',').map((s) => s.trim()).filter(Boolean);
      onUpdate(widget.id, {
        options: { sunburst: { ...existing, hierarchyFields: fields.length > 0 ? fields : undefined } },
      });
    });
    form.appendChild(createFieldGroup('Hierarchy Fields (comma-separated)', hInput));

    const sbSize = typeof existing.sizeField === 'string' ? existing.sizeField : '';
    const sbSizeSel = createSelect(
      [{ value: '', label: '(Use Measure / Y-Axis)' }, ...fieldOptions],
      sbSize,
      (next) =>
        onUpdate(widget.id, {
          options: { sunburst: { ...existing, sizeField: next || undefined } },
        })
    );
    sbSizeSel.setAttribute('data-pd-sunburst-size-field', 'true');
    form.appendChild(createFieldGroup('Arc Size Field', sbSizeSel));

    appendCheckbox(
      form,
      'Show Arc Labels',
      existing.showLabels !== false,
      'data-pd-sunburst-labels',
      (v) => onUpdate(widget.id, { options: { sunburst: { ...existing, showLabels: v } } })
    );
    appendCheckbox(
      form,
      'Show Center Total',
      existing.showCenterTotal !== false,
      'data-pd-sunburst-center-total',
      (v) => onUpdate(widget.id, { options: { sunburst: { ...existing, showCenterTotal: v } } })
    );
  } else if (currentType === 'sankey' || currentType === 'geoMap') {
    appendFlowGeoInspectorControls(form, widget, currentType, fieldOptions, onUpdate, helpers);
  }
}

/** Renders chart type, axis, series, formatting, and analytical controls in the Studio Inspector. */
export function appendChartInspectorControls(
  form: HTMLElement,
  widget: WidgetConfig,
  activeDataset: RegisteredDataset,
  onUpdate: OnWidgetUpdate,
  helpers: TableInspectorUiHelpers
): void {
  const { createFieldGroup, createSelect } = helpers;
  const currentType = typeof widget.options?.chartType === 'string' ? widget.options.chartType : 'bar';
  const chartTypeSelect = createSelect(CHART_TYPES, currentType, (nextType) => {
    onUpdate(widget.id, { options: { chartType: nextType } });
  });
  form.appendChild(createFieldGroup('Chart Type', chartTypeSelect));

  const currentX =
    (typeof widget.options?.xField === 'string' ? widget.options.xField : widget.query?.groupBy?.[0]) ?? '';
  const fieldOptions = activeDataset.schema.map((f) => ({ value: f.name, label: f.label ?? f.name }));
  const currentSeriesField = typeof widget.options?.seriesField === 'string' ? widget.options.seriesField : '';

  const xSelect = createSelect(fieldOptions, currentX, (nextX) => {
    const currentAgg = widget.query?.aggregations?.[0] ?? {
      field: activeDataset.schema.find((f) => f.role === 'measure')?.name ?? nextX,
      op: 'sum' as AggregationOp,
    };
    const nextGroupBy = Array.from(new Set([nextX, currentSeriesField].filter(Boolean)));
    onUpdate(widget.id, {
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
      onUpdate(widget.id, {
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
    ...(widget.query?.computedFields ?? []).map((cf) => ({ value: cf.as, label: `${cf.label ?? cf.as} (computed)` })),
  ];

  const ySelect = createSelect(yFieldOptions, currentYField, (nextY) => {
    const alias = nextY === '*' ? 'count' : nextY;
    const op: AggregationOp = nextY === '*' ? 'count' : currentOp;
    const nextGroupBy = [currentX, currentSeriesField].filter(Boolean);
    onUpdate(widget.id, {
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
    onUpdate(widget.id, {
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

  const fmtSelect = createSelect(
    VALUE_FORMATS,
    typeof widget.options?.valueFormat === 'string' ? widget.options.valueFormat : 'compact',
    (nextFmt) => onUpdate(widget.id, { options: { valueFormat: nextFmt } })
  );
  form.appendChild(createFieldGroup('Value Format', fmtSelect));

  const paletteSelect = createSelect(
    PALETTE_OPTIONS,
    typeof widget.options?.palette === 'string' ? widget.options.palette : 'default',
    (nextPalette) => onUpdate(widget.id, { options: { palette: nextPalette === 'default' ? undefined : nextPalette } })
  );
  form.appendChild(createFieldGroup('Color Palette', paletteSelect));

  appendCheckbox(form, 'Show Trendline (Line / Area / Scatter)', Boolean(widget.options?.showTrendline), null, (v) =>
    onUpdate(widget.id, { options: { showTrendline: v } })
  );

  appendTypeSpecificChartControls(form, widget, currentType, fieldOptions, onUpdate, helpers);

  appendCheckbox(form, 'Interactive Zoom & Pan', Boolean(widget.options?.interactiveZoom), 'data-pd-opt-interactiveZoom', (v) =>
    onUpdate(widget.id, { options: { interactiveZoom: v } })
  );
  appendCheckbox(form, 'Brush Range Selection', Boolean(widget.options?.brushSelection), 'data-pd-opt-brushSelection', (v) =>
    onUpdate(widget.id, { options: { brushSelection: v } })
  );
  appendCheckbox(form, 'Shared Multi-Series Tooltip', Boolean(widget.options?.sharedTooltip), 'data-pd-opt-sharedTooltip', (v) =>
    onUpdate(widget.id, { options: { sharedTooltip: v } })
  );

  const refInput = document.createElement('input');
  refInput.type = 'number';
  refInput.className = 'pd-input';
  refInput.placeholder = 'Optional target line value';
  const currentRef = widget.options?.referenceLine as { value?: number; label?: string } | undefined;
  refInput.value = currentRef?.value !== undefined ? String(currentRef.value) : '';
  refInput.addEventListener('change', () => {
    const trimmed = refInput.value.trim();
    onUpdate(widget.id, {
      options: {
        referenceLine: trimmed === '' ? undefined : { value: Number(trimmed), label: currentRef?.label ?? 'Target' },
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
    onUpdate(widget.id, { options: { yAxis: { ...currentYAxis, title: nextTitle || undefined } } });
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
    (nextType) => onUpdate(widget.id, { options: { xAxis: { ...currentXAxis, type: nextType || undefined } } })
  );
  form.appendChild(createFieldGroup('X-Axis Scale', xAxisTypeSelect));
}

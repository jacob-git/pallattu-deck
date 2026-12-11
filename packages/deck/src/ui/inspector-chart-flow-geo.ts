import type { WidgetConfig } from '../core/types.js';
import type { TableInspectorUiHelpers } from './inspector-table.js';

type OnWidgetUpdate = (widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>) => void;

function appendFlag(
  form: HTMLElement,
  labelText: string,
  checked: boolean,
  attr: string,
  onChange: (next: boolean) => void
): void {
  const wrap = document.createElement('label');
  wrap.className = 'pd-multiselect-item';
  const chk = document.createElement('input');
  chk.type = 'checkbox';
  chk.setAttribute(attr, 'true');
  chk.checked = checked;
  chk.addEventListener('change', () => onChange(chk.checked));
  wrap.append(chk, document.createTextNode(labelText));
  form.appendChild(wrap);
}

/** Renders Sankey Flow and Geographic Map specific options in the Studio Inspector. */
export function appendFlowGeoInspectorControls(
  form: HTMLElement,
  widget: WidgetConfig,
  currentType: string,
  fieldOptions: Array<{ value: string; label: string }>,
  onUpdate: OnWidgetUpdate,
  helpers: TableInspectorUiHelpers
): void {
  const { createFieldGroup, createSelect } = helpers;

  if (currentType === 'sankey') {
    const existing =
      widget.options?.sankey && typeof widget.options.sankey === 'object'
        ? (widget.options.sankey as Record<string, unknown>)
        : {};
    const bindField = (
      key: 'sourceField' | 'targetField' | 'valueField',
      fallback: string,
      attr: string,
      label: string
    ) => {
      const sel = createSelect(
        [{ value: fallback, label: `${fallback} (Default)` }, ...fieldOptions],
        typeof existing[key] === 'string' ? String(existing[key]) : fallback,
        (next) => onUpdate(widget.id, { options: { sankey: { ...existing, [key]: next } } })
      );
      sel.setAttribute(attr, 'true');
      form.appendChild(createFieldGroup(label, sel));
    };
    bindField('sourceField', 'source', 'data-pd-sankey-source-field', 'Source Node Field');
    bindField('targetField', 'target', 'data-pd-sankey-target-field', 'Target Node Field');
    bindField('valueField', 'value', 'data-pd-sankey-value-field', 'Flow Weight Field');
    appendFlag(
      form,
      'Show Node Values',
      existing.showValues !== false,
      'data-pd-sankey-show-values',
      (v) => onUpdate(widget.id, { options: { sankey: { ...existing, showValues: v } } })
    );
    return;
  }

  if (currentType === 'geoMap') {
    const existing =
      widget.options?.geoMap && typeof widget.options.geoMap === 'object'
        ? (widget.options.geoMap as Record<string, unknown>)
        : {};
    const modeSel = createSelect(
      [
        { value: 'choropleth', label: 'Choropleth Regions' },
        { value: 'points', label: 'Coordinate Points' },
      ],
      typeof existing.mode === 'string' ? String(existing.mode) : 'choropleth',
      (next) => onUpdate(widget.id, { options: { geoMap: { ...existing, mode: next } } })
    );
    modeSel.setAttribute('data-pd-geomap-mode', 'true');
    form.appendChild(createFieldGroup('Map Display Mode', modeSel));

    const mapSel = createSelect(
      [
        { value: 'world', label: 'World Regions' },
        { value: 'world-countries', label: 'World Countries (ISO-2)' },
        { value: 'us-regions', label: 'US Regions' },
        { value: 'us-states', label: 'US States (50 + DC)' },
      ],
      typeof existing.map === 'string' ? String(existing.map) : 'world',
      (next) => onUpdate(widget.id, { options: { geoMap: { ...existing, map: next } } })
    );
    mapSel.setAttribute('data-pd-geomap-map', 'true');
    form.appendChild(createFieldGroup('Geography Preset', mapSel));

    const regionSel = createSelect(
      [{ value: 'region', label: 'region (Default)' }, ...fieldOptions],
      typeof existing.regionField === 'string' ? String(existing.regionField) : 'region',
      (next) => onUpdate(widget.id, { options: { geoMap: { ...existing, regionField: next } } })
    );
    regionSel.setAttribute('data-pd-geomap-region-field', 'true');
    form.appendChild(createFieldGroup('Region Key Field', regionSel));

    const valSel = createSelect(
      [{ value: 'value', label: 'value (Default)' }, ...fieldOptions],
      typeof existing.valueField === 'string' ? String(existing.valueField) : 'value',
      (next) => onUpdate(widget.id, { options: { geoMap: { ...existing, valueField: next } } })
    );
    valSel.setAttribute('data-pd-geomap-value-field', 'true');
    form.appendChild(createFieldGroup('Map Value Field', valSel));

    appendFlag(
      form,
      'Show Region / Point Labels',
      Boolean(existing.showLabels),
      'data-pd-geomap-labels',
      (v) => onUpdate(widget.id, { options: { geoMap: { ...existing, showLabels: v } } })
    );
    appendFlag(
      form,
      'Interactive Pan & Zoom',
      Boolean(existing.interactiveZoom),
      'data-pd-geomap-zoom',
      (v) => onUpdate(widget.id, { options: { geoMap: { ...existing, interactiveZoom: v } } })
    );
    appendFlag(
      form,
      'Zoom to Selected Region',
      Boolean(existing.zoomOnSelect),
      'data-pd-geomap-zoom-select',
      (v) => onUpdate(widget.id, { options: { geoMap: { ...existing, zoomOnSelect: v } } })
    );
    appendFlag(
      form,
      'Show Unmatched / Missing Diagnostics',
      existing.showDiagnostics !== false,
      'data-pd-geomap-diagnostics',
      (v) => onUpdate(widget.id, { options: { geoMap: { ...existing, showDiagnostics: v } } })
    );
  }
}

import type { RegisteredDataset, WidgetConfig } from '../core/types.js';
import { appendTableConditionalFormatControls } from './inspector-table-cf.js';

export interface TableInspectorCallbacks {
  onUpdate: (widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>) => void;
}

export interface TableInspectorUiHelpers {
  createFieldGroup: (labelText: string, control: HTMLElement) => HTMLElement;
  createSelect: (
    options: Array<{ value: string; label: string }>,
    selected: string,
    onChange: (value: string) => void
  ) => HTMLSelectElement;
}

const GROUP_DISPLAY_MODES = [
  { value: 'singleColumn', label: 'Single Column' },
  { value: 'multipleColumns', label: 'Multiple Columns' },
  { value: 'groupRows', label: 'Full-Width Group Rows' },
];

const EDIT_MODES = [
  { value: 'immediate', label: 'Cell (Immediate)' },
  { value: 'batch', label: 'Batch Drafts' },
  { value: 'row', label: 'Full Row' },
];

/** Renders table grouping, panel, editing, and column visibility controls in the Studio Inspector. */
export function appendTableInspectorControls(
  form: HTMLElement,
  widget: WidgetConfig,
  activeDataset: RegisteredDataset,
  callbacks: TableInspectorCallbacks,
  helpers: TableInspectorUiHelpers
): void {
  const { createFieldGroup, createSelect } = helpers;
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

  const currentGroupDisplay =
    typeof widget.options?.groupDisplayType === 'string' &&
    GROUP_DISPLAY_MODES.some((m) => m.value === widget.options?.groupDisplayType)
      ? String(widget.options.groupDisplayType)
      : 'singleColumn';
  const groupDisplaySelect = createSelect(GROUP_DISPLAY_MODES, currentGroupDisplay, (nextMode) => {
    callbacks.onUpdate(widget.id, { options: { groupDisplayType: nextMode } });
  });
  form.appendChild(createFieldGroup('Group Display Style', groupDisplaySelect));

  const currentEditMode =
    typeof widget.options?.editMode === 'string' &&
    EDIT_MODES.some((m) => m.value === widget.options?.editMode)
      ? String(widget.options.editMode)
      : 'immediate';
  const editModeSelect = createSelect(EDIT_MODES, currentEditMode, (nextMode) => {
    callbacks.onUpdate(widget.id, { options: { editMode: nextMode } });
  });
  form.appendChild(createFieldGroup('Edit Mode', editModeSelect));

  const makeToggle = (labelText: string, optionKey: string, defaultVal: boolean) => {
    const wrap = document.createElement('label');
    wrap.className = 'pd-multiselect-item';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    const raw = widget.options?.[optionKey];
    chk.checked =
      typeof raw === 'boolean'
        ? raw
        : raw !== undefined && raw !== null && typeof raw === 'object'
          ? true
          : defaultVal;
    chk.addEventListener('change', () => {
      if (!chk.checked) {
        callbacks.onUpdate(widget.id, { options: { [optionKey]: false } });
        return;
      }
      const nextVal = raw && typeof raw === 'object' ? raw : true;
      callbacks.onUpdate(widget.id, { options: { [optionKey]: nextVal } });
    });
    const text = document.createElement('span');
    text.textContent = labelText;
    wrap.append(chk, text);
    form.appendChild(wrap);
  };

  makeToggle('Enable Search', 'searchable', true);
  makeToggle('Enable Column Filters', 'columnFilters', false);
  makeToggle('Filter Popovers & Chips', 'filterPopovers', false);
  makeToggle('Column Header Menus', 'headerMenus', false);
  makeToggle('Drag Reorder Columns', 'columnDragReorder', false);
  makeToggle('Enable Row Selection', 'selectable', false);
  makeToggle('Pinned Totals Footer', 'pinnedTotals', false);
  makeToggle('Drag-to-Group Bar', 'groupPanel', false);
  makeToggle('Group Subtotal Footers', 'groupIncludeFooter', false);
  makeToggle('Dockable Side Bar', 'sideBar', false);
  makeToggle('Bottom Status Bar', 'statusBar', false);
  makeToggle('Interactive Pivot Mode', 'pivotable', false);
  makeToggle('Editable Cells', 'editable', false);
  makeToggle('Allow Row Add', 'allowRowAdd', false);
  makeToggle('Allow Row Delete', 'allowRowDelete', false);
  makeToggle('Drag Reorder Rows', 'rowDragReorder', false);
  makeToggle('Cell Change Flash', 'enableCellChangeFlash', false);

  // Column visibility selector (preserves all existing column definitions and order)
  const existingCols = Array.isArray(widget.options?.columns)
    ? (widget.options.columns as Array<Record<string, unknown> & { key: string; label?: string; hidden?: boolean }>)
    : null;
  const existingByKey = new Map((existingCols ?? []).map((col) => [col.key, col]));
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

  appendTableConditionalFormatControls(form, widget, allFields, callbacks, helpers);
}

const VALID_DENSITIES = new Set(['compact', 'comfortable', 'spacious']);
const VALID_EDIT_MODES = new Set(['immediate', 'batch', 'row']);
const VALID_GROUP_DISPLAY_TYPES = new Set(['singleColumn', 'multipleColumns', 'groupRows']);
const VALID_ROW_SELECTION_MODES = new Set(['single', 'multiple']);
const VALID_COLUMN_GROUP_SHOW = new Set(['open', 'closed', 'always']);
const VALID_SIDEBAR_PANELS = new Set(['columns', 'filters', 'pivot']);
const VALID_SIDEBAR_POSITIONS = new Set(['left', 'right']);
const VALID_FILTER_TYPES = new Set(['text', 'number', 'date', 'set']);
const VALID_EDITOR_TYPES = new Set([
  'text',
  'number',
  'date',
  'boolean',
  'select',
  'textarea',
  'autocomplete',
  'multiselect',
]);
const VALID_SPARKLINE_TYPES = new Set(['line', 'bar', 'area']);
const VALID_CF_HIGHLIGHT_OPS = new Set([
  'gt',
  'gte',
  'lt',
  'lte',
  'eq',
  'neq',
  'between',
  'contains',
  'notContains',
  'topN',
  'bottomN',
]);
const VALID_CF_ICON_SETS = new Set(['arrows', 'traffic', 'flags', 'check']);

function validateConditionalFormatsOption(
  rules: unknown,
  path: string,
  errors: string[]
): void {
  if (rules === undefined) return;
  if (!Array.isArray(rules)) {
    errors.push(`${path}.conditionalFormats: must be an array.`);
    return;
  }
  rules.forEach((raw, idx) => {
    const rPath = `${path}.conditionalFormats[${idx}]`;
    if (!isPlainObj(raw)) {
      errors.push(`${rPath}: must be an object.`);
      return;
    }
    if (typeof raw.id !== 'string' || raw.id.trim() === '') {
      errors.push(`${rPath}.id: must be a non-empty string.`);
    }
    if (typeof raw.columnKey !== 'string' || raw.columnKey.trim() === '') {
      errors.push(`${rPath}.columnKey: must be a non-empty string.`);
    }
    if (raw.kind === 'highlight') {
      if (typeof raw.operator !== 'string' || !VALID_CF_HIGHLIGHT_OPS.has(raw.operator)) {
        errors.push(`${rPath}.operator: unsupported conditional highlight operator.`);
      }
      if (!isPlainObj(raw.style)) {
        errors.push(`${rPath}.style: must be an object.`);
      }
      return;
    }
    if (raw.kind === 'colorScale') {
      if (
        !Array.isArray(raw.colors) ||
        (raw.colors.length !== 2 && raw.colors.length !== 3) ||
        raw.colors.some((c) => typeof c !== 'string' || c.trim() === '')
      ) {
        errors.push(`${rPath}.colors: must be a 2- or 3-color string tuple.`);
      }
      return;
    }
    if (raw.kind === 'iconSet') {
      if (typeof raw.iconSet !== 'string' || !VALID_CF_ICON_SETS.has(raw.iconSet)) {
        errors.push(`${rPath}.iconSet: must be arrows, traffic, flags, or check.`);
      }
      if (
        raw.thresholds !== undefined &&
        (!Array.isArray(raw.thresholds) ||
          raw.thresholds.length !== 2 ||
          !isFiniteNum(raw.thresholds[0]) ||
          !isFiniteNum(raw.thresholds[1]))
      ) {
        errors.push(`${rPath}.thresholds: must be a 2-number tuple.`);
      }
      return;
    }
    errors.push(`${rPath}.kind: must be highlight, colorScale, or iconSet.`);
  });
}

const TABLE_BOOLEAN_OPTIONS = [
  'searchable',
  'columnFilters',
  'filterPopovers',
  'headerMenus',
  'columnDragReorder',
  'rowDragReorder',
  'groupSelectsChildren',
  'exportable',
  'pinnedTotals',
  'editable',
  'singleClickEdit',
  'typeToEdit',
  'enterNavigatesVertically',
  'allowRowAdd',
  'allowRowDelete',
  'groupPanel',
  'groupIncludeFooter',
  'enableCellChangeFlash',
  'pivotable',
] as const;

function isPlainObj(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function validateSideBarOption(sideBar: unknown, path: string, errors: string[]): void {
  if (sideBar === undefined || typeof sideBar === 'boolean') return;
  if (!isPlainObj(sideBar)) {
    errors.push(`${path}.sideBar: must be a boolean or object.`);
    return;
  }
  if (sideBar.panels !== undefined) {
    if (!Array.isArray(sideBar.panels)) {
      errors.push(`${path}.sideBar.panels: must be an array.`);
    } else {
      sideBar.panels.forEach((panel, idx) => {
        if (typeof panel !== 'string' || !VALID_SIDEBAR_PANELS.has(panel)) {
          errors.push(`${path}.sideBar.panels[${idx}]: must be columns, filters, or pivot.`);
        }
      });
    }
  }
  if (
    sideBar.defaultPanel !== undefined &&
    sideBar.defaultPanel !== null &&
    (typeof sideBar.defaultPanel !== 'string' || !VALID_SIDEBAR_PANELS.has(sideBar.defaultPanel))
  ) {
    errors.push(`${path}.sideBar.defaultPanel: must be columns, filters, pivot, or null.`);
  }
  if (
    sideBar.position !== undefined &&
    (typeof sideBar.position !== 'string' || !VALID_SIDEBAR_POSITIONS.has(sideBar.position))
  ) {
    errors.push(`${path}.sideBar.position: must be left or right.`);
  }
}

function validateStatusBarOption(statusBar: unknown, path: string, errors: string[]): void {
  if (statusBar === undefined || typeof statusBar === 'boolean') return;
  if (!isPlainObj(statusBar)) {
    errors.push(`${path}.statusBar: must be a boolean or object.`);
    return;
  }
  for (const key of ['showRowCount', 'showFilteredCount', 'showSelectedCount', 'showAggregations']) {
    if (statusBar[key] !== undefined && typeof statusBar[key] !== 'boolean') {
      errors.push(`${path}.statusBar.${key}: must be a boolean.`);
    }
  }
}

function validatePaginationOption(pagination: unknown, path: string, errors: string[]): void {
  if (pagination === undefined || typeof pagination === 'boolean') return;
  if (!isPlainObj(pagination)) {
    errors.push(`${path}.pagination: must be a boolean or object.`);
    return;
  }
  if (pagination.pageSize !== undefined && (!isFiniteNum(pagination.pageSize) || pagination.pageSize <= 0)) {
    errors.push(`${path}.pagination.pageSize: must be a finite positive number.`);
  }
  if (pagination.currentPage !== undefined && (!isFiniteNum(pagination.currentPage) || pagination.currentPage < 0)) {
    errors.push(`${path}.pagination.currentPage: must be a finite non-negative number.`);
  }
  if (pagination.pageSizeOptions !== undefined) {
    if (!Array.isArray(pagination.pageSizeOptions)) {
      errors.push(`${path}.pagination.pageSizeOptions: must be an array.`);
    } else {
      pagination.pageSizeOptions.forEach((size, idx) => {
        if (!isFiniteNum(size) || size <= 0) {
          errors.push(`${path}.pagination.pageSizeOptions[${idx}]: must be a finite positive number.`);
        }
      });
    }
  }
}

function validateSparklineOption(sparkline: unknown, colPath: string, errors: string[]): void {
  if (sparkline === undefined || typeof sparkline === 'boolean') return;
  if (!isPlainObj(sparkline)) {
    errors.push(`${colPath}.sparkline: must be a boolean or object.`);
    return;
  }
  if (sparkline.type !== undefined && (typeof sparkline.type !== 'string' || !VALID_SPARKLINE_TYPES.has(sparkline.type))) {
    errors.push(`${colPath}.sparkline.type: must be line, bar, or area.`);
  }
  for (const key of ['color', 'negativeColor']) {
    if (sparkline[key] !== undefined && typeof sparkline[key] !== 'string') {
      errors.push(`${colPath}.sparkline.${key}: must be a string.`);
    }
  }
  if (
    sparkline.fillOpacity !== undefined &&
    (!isFiniteNum(sparkline.fillOpacity) || sparkline.fillOpacity < 0 || sparkline.fillOpacity > 1)
  ) {
    errors.push(`${colPath}.sparkline.fillOpacity: must be between 0 and 1.`);
  }
  if (sparkline.height !== undefined && (!isFiniteNum(sparkline.height) || sparkline.height <= 0)) {
    errors.push(`${colPath}.sparkline.height: must be a finite positive number.`);
  }
}

function validateTableColumn(col: unknown, colPath: string, errors: string[]): void {
  if (!isPlainObj(col)) {
    errors.push(`${colPath}: must be an object.`);
    return;
  }
  if (typeof col.key !== 'string' || col.key.trim() === '') {
    errors.push(`${colPath}.key: must be a non-empty string.`);
  }
  if (
    col.filterType !== undefined &&
    (typeof col.filterType !== 'string' || !VALID_FILTER_TYPES.has(col.filterType))
  ) {
    errors.push(`${colPath}.filterType: must be text, number, date, or set.`);
  }
  if (col.headerTooltip !== undefined && typeof col.headerTooltip !== 'string') {
    errors.push(`${colPath}.headerTooltip: must be a string.`);
  }
  if (col.group !== undefined) {
    if (typeof col.group !== 'string') {
      if (!Array.isArray(col.group) || col.group.some((part) => typeof part !== 'string')) {
        errors.push(`${colPath}.group: must be a string or string[].`);
      }
    }
  }
  if (
    col.columnGroupShow !== undefined &&
    (typeof col.columnGroupShow !== 'string' || !VALID_COLUMN_GROUP_SHOW.has(col.columnGroupShow))
  ) {
    errors.push(`${colPath}.columnGroupShow: must be open, closed, or always.`);
  }
  if (col.flex !== undefined && (!isFiniteNum(col.flex) || col.flex <= 0)) {
    errors.push(`${colPath}.flex: must be a finite positive number.`);
  }
  if (
    col.lockPosition !== undefined &&
    typeof col.lockPosition !== 'boolean' &&
    col.lockPosition !== 'left' &&
    col.lockPosition !== 'right'
  ) {
    errors.push(`${colPath}.lockPosition: must be boolean, left, or right.`);
  }
  for (const key of ['wrapHeaderText', 'headerMenu', 'enableCellChangeFlash', 'lockPinned', 'lockVisible']) {
    if (col[key] !== undefined && typeof col[key] !== 'boolean') {
      errors.push(`${colPath}.${key}: must be a boolean.`);
    }
  }
  if (col.editor !== undefined && typeof col.editor !== 'function') {
    if (typeof col.editor !== 'string' || !VALID_EDITOR_TYPES.has(col.editor)) {
      errors.push(
        `${colPath}.editor: must be text, number, date, boolean, select, textarea, autocomplete, multiselect, or a custom editor function.`
      );
    }
  }
  validateSparklineOption(col.sparkline, colPath, errors);
}

/** Validates JSON-persisted and runtime options for Studio table widgets. */
export function validateTableWidgetOptions(
  options: Record<string, unknown>,
  path: string,
  errors: string[]
): void {
  if (options.exportFilename !== undefined && typeof options.exportFilename !== 'string') {
    errors.push(`${path}.exportFilename: must be a string.`);
  }

  if (options.groupBy !== undefined) {
    if (typeof options.groupBy !== 'string') {
      if (!Array.isArray(options.groupBy)) {
        errors.push(`${path}.groupBy: must be a string or string[].`);
      } else {
        options.groupBy.forEach((field, idx) => {
          if (typeof field !== 'string' || field.trim() === '') {
            errors.push(`${path}.groupBy[${idx}]: must be a non-empty string.`);
          }
        });
      }
    }
  }

  if (options.rowHeight !== undefined && (!isFiniteNum(options.rowHeight) || options.rowHeight <= 0)) {
    errors.push(`${path}.rowHeight: must be a finite positive number.`);
  }

  if (options.density !== undefined && (typeof options.density !== 'string' || !VALID_DENSITIES.has(options.density))) {
    errors.push(`${path}.density: must be compact, comfortable, or spacious.`);
  }

  if (options.editMode !== undefined && (typeof options.editMode !== 'string' || !VALID_EDIT_MODES.has(options.editMode))) {
    errors.push(`${path}.editMode: must be immediate, batch, or row.`);
  }

  if (
    options.groupDisplayType !== undefined &&
    (typeof options.groupDisplayType !== 'string' || !VALID_GROUP_DISPLAY_TYPES.has(options.groupDisplayType))
  ) {
    errors.push(`${path}.groupDisplayType: must be singleColumn, multipleColumns, or groupRows.`);
  }

  if (
    options.groupDefaultExpanded !== undefined &&
    (!isFiniteNum(options.groupDefaultExpanded) || !Number.isInteger(options.groupDefaultExpanded))
  ) {
    errors.push(`${path}.groupDefaultExpanded: must be a finite integer.`);
  }

  if (
    options.selectable !== undefined &&
    typeof options.selectable !== 'boolean' &&
    (typeof options.selectable !== 'string' || !VALID_ROW_SELECTION_MODES.has(options.selectable))
  ) {
    errors.push(`${path}.selectable: must be a boolean, single, or multiple.`);
  }

  if (
    options.rowSelectionMode !== undefined &&
    (typeof options.rowSelectionMode !== 'string' || !VALID_ROW_SELECTION_MODES.has(options.rowSelectionMode))
  ) {
    errors.push(`${path}.rowSelectionMode: must be single or multiple.`);
  }

  if (options.columnGroups !== undefined) {
    if (!Array.isArray(options.columnGroups)) {
      errors.push(`${path}.columnGroups: must be an array.`);
    } else {
      options.columnGroups.forEach((grp, idx) => {
        const gPath = `${path}.columnGroups[${idx}]`;
        if (!isPlainObj(grp)) {
          errors.push(`${gPath}: must be an object.`);
          return;
        }
        if (typeof grp.id !== 'string' || grp.id.trim() === '') {
          errors.push(`${gPath}.id: must be a non-empty string.`);
        }
        if (grp.label !== undefined && typeof grp.label !== 'string') {
          errors.push(`${gPath}.label: must be a string.`);
        }
        for (const key of ['collapsible', 'defaultCollapsed']) {
          if (grp[key] !== undefined && typeof grp[key] !== 'boolean') {
            errors.push(`${gPath}.${key}: must be a boolean.`);
          }
        }
      });
    }
  }

  for (const key of TABLE_BOOLEAN_OPTIONS) {
    if (options[key] !== undefined && typeof options[key] !== 'boolean') {
      errors.push(`${path}.${key}: must be a boolean.`);
    }
  }

  validateSideBarOption(options.sideBar, path, errors);
  validateStatusBarOption(options.statusBar, path, errors);
  validatePaginationOption(options.pagination, path, errors);

  if (options.pinnedBottomRows !== undefined) {
    if (!Array.isArray(options.pinnedBottomRows)) {
      errors.push(`${path}.pinnedBottomRows: must be an array.`);
    } else {
      options.pinnedBottomRows.forEach((row, idx) => {
        if (!isPlainObj(row)) {
          errors.push(`${path}.pinnedBottomRows[${idx}]: must be an object.`);
        }
      });
    }
  }

  if (options.columns !== undefined) {
    if (!Array.isArray(options.columns)) {
      errors.push(`${path}.columns: must be an array.`);
    } else {
      options.columns.forEach((col, idx) => {
        validateTableColumn(col, `${path}.columns[${idx}]`, errors);
      });
    }
  }

  if (options.calculatedColumns !== undefined) {
    if (!Array.isArray(options.calculatedColumns)) {
      errors.push(`${path}.calculatedColumns: must be an array.`);
    } else {
      options.calculatedColumns.forEach((calc, idx) => {
        const cPath = `${path}.calculatedColumns[${idx}]`;
        if (!isPlainObj(calc)) {
          errors.push(`${cPath}: must be an object.`);
          return;
        }
        if (typeof calc.key !== 'string' || calc.key.trim() === '') {
          errors.push(`${cPath}.key: must be a non-empty string.`);
        }
        if (typeof calc.formula !== 'string' || calc.formula.trim() === '') {
          errors.push(`${cPath}.formula: must be a non-empty string.`);
        }
      });
    }
  }

  if (options.detailTable !== undefined) {
    if (!isPlainObj(options.detailTable)) {
      errors.push(`${path}.detailTable: must be an object.`);
    } else if (
      options.detailTable.height !== undefined &&
      (typeof options.detailTable.height !== 'number' ||
        !Number.isFinite(options.detailTable.height) ||
        options.detailTable.height <= 0)
    ) {
      errors.push(`${path}.detailTable.height: must be a positive number.`);
    }
  }

  validateConditionalFormatsOption(options.conditionalFormats, path, errors);
}

import { PallattuTable } from './table.js';
import type {
  TableCellChange,
  TableColumn,
  TableDensity,
  TableDirection,
  TableDraftCellChange,
  TableOptions,
  TableRow,
  TableSelectionDescriptor,
  TableSort,
  TableState,
} from './types.js';

export interface PallattuTableElementAttributes {
  theme?: 'light' | 'dark' | (string & {});
  density?: TableDensity;
  dir?: TableDirection;
  searchable?: 'true' | 'false' | boolean;
  selectable?: 'true' | 'false' | 'single' | 'multiple' | boolean;
  editable?: 'true' | 'false' | boolean;
  exportable?: 'true' | 'false' | boolean;
  'column-filters'?: 'true' | 'false' | boolean;
  'pinned-totals'?: 'true' | 'false' | boolean;
  findable?: 'true' | 'false' | boolean;
  'group-by'?: string;
  'group-panel'?: 'true' | 'false' | boolean;
  'status-bar'?: 'true' | 'false' | boolean;
  'header-menus'?: 'true' | 'false' | boolean;
  'row-drag-reorder'?: 'true' | 'false' | boolean;
  'allow-row-add'?: 'true' | 'false' | boolean;
  'allow-row-delete'?: 'true' | 'false' | boolean;
  'row-height'?: number | string;
  options?: string;
}

const DARK_THEME_VARS: Record<string, string> = {
  '--pd-bg': '#020617',
  '--pd-surface': '#0f172a',
  '--pd-surface-subtle': '#1e293b',
  '--pd-border': '#334155',
  '--pd-text': '#f8fafc',
  '--pd-text-muted': '#94a3b8',
  '--pd-accent': '#3b82f6',
};

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as typeof HTMLElement);

function parseBoolAttr(val: string | null): boolean | undefined {
  if (val === null) return undefined;
  return val !== 'false';
}

function parseSelectableAttr(val: string | null): boolean | 'single' | 'multiple' | undefined {
  if (val === null) return undefined;
  const trimmed = val.trim();
  if (trimmed === 'single' || trimmed === 'multiple') return trimmed;
  return trimmed !== 'false';
}

function parseJsonOptions(raw: string): Partial<TableOptions> {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('<pallattu-table> options JSON must be an object.');
  }
  return parsed as Partial<TableOptions>;
}

export class PallattuTableElement extends BaseElement {
  static observedAttributes = [
    'theme',
    'density',
    'dir',
    'searchable',
    'selectable',
    'editable',
    'exportable',
    'column-filters',
    'pinned-totals',
    'findable',
    'group-by',
    'group-panel',
    'status-bar',
    'header-menus',
    'row-drag-reorder',
    'allow-row-add',
    'allow-row-delete',
    'row-height',
    'options',
  ];

  private _table: PallattuTable | null = null;
  private _rows: TableRow[] | undefined;
  private _columns: TableColumn[] | undefined;
  private _options: Partial<TableOptions> | undefined;
  private _state: Partial<TableState> | undefined;
  private _savedState: TableState | undefined;
  private _hasSnapshot = false;
  private _themeName: string | undefined;

  get table(): PallattuTable | null {
    return this._table;
  }

  get rows(): TableRow[] {
    return this._rows ?? this._options?.rows ?? [];
  }

  set rows(value: TableRow[]) {
    this._rows = Array.isArray(value) ? value : [];
    if (this._table) {
      this._table.update(this.buildResolvedOptions(false));
    }
  }

  get columns(): TableColumn[] | undefined {
    return this._columns ?? this._options?.columns;
  }

  set columns(value: TableColumn[] | undefined) {
    this._columns = value;
    if (this._table) {
      this._table.update(this.buildResolvedOptions(false));
    }
  }

  get options(): Partial<TableOptions> | undefined {
    return this._options;
  }

  set options(value: Partial<TableOptions> | string | undefined) {
    this._options = typeof value === 'string' ? parseJsonOptions(value) : value;
    this._hasSnapshot = false;
    if (this._table) {
      this._table.update(this.buildResolvedOptions(false));
    }
  }

  get state(): Partial<TableState> | undefined {
    return this._table ? this._table.getState() : (this._state ?? this._savedState);
  }

  set state(value: Partial<TableState> | undefined) {
    this._state = value;
    if (this._table && value) {
      this._table.setState(value);
    }
  }

  connectedCallback(): void {
    if (this._table) return;

    if (typeof this.style !== 'undefined' && this.style && !this.style.display) {
      this.style.display = 'block';
    }

    if (!this._options && !this._hasSnapshot) {
      const optionsAttr =
        typeof this.getAttribute === 'function' ? this.getAttribute('options')?.trim() : undefined;
      if (optionsAttr) {
        this._options = parseJsonOptions(optionsAttr);
      } else if (typeof this.querySelector === 'function') {
        const scriptSlot = this.querySelector<HTMLScriptElement>(
          'script[type="application/json"]'
        );
        const slotJson = scriptSlot?.textContent?.trim();
        if (slotJson) {
          this._options = parseJsonOptions(slotJson);
          scriptSlot?.remove();
        }
      }
    }

    const attrTheme =
      typeof this.getAttribute === 'function' ? this.getAttribute('theme') : null;
    if (attrTheme !== null) {
      this._themeName = attrTheme.trim() || 'light';
    }
    this.applyThemeAttribute();

    this._table = new PallattuTable(this, this.buildResolvedOptions(true));
  }

  disconnectedCallback(): void {
    if (!this._table) return;
    this._savedState = this._table.getState();
    this._hasSnapshot = true;
    this._table.destroy();
    this._table = null;
  }

  attributeChangedCallback(
    name: string,
    _oldValue: string | null,
    newValue: string | null
  ): void {
    if (name === 'theme') {
      this._themeName = newValue && newValue.trim() ? newValue.trim() : undefined;
      this.applyThemeAttribute();
      return;
    }

    if (name === 'options' && newValue && newValue.trim()) {
      this._options = parseJsonOptions(newValue.trim());
      this._hasSnapshot = false;
    }

    if (this._table) {
      this._table.update(this.buildResolvedOptions(false));
    }
  }

  private applyThemeAttribute(): void {
    if (typeof this.dataset !== 'undefined' && this.dataset) {
      if (this._themeName) {
        this.dataset.theme = this._themeName;
      } else {
        delete this.dataset.theme;
      }
    }
    if (typeof this.style !== 'undefined' && this.style && typeof this.style.setProperty === 'function') {
      if (this._themeName === 'dark') {
        for (const [prop, val] of Object.entries(DARK_THEME_VARS)) {
          this.style.setProperty(prop, val);
        }
      } else {
        for (const prop of Object.keys(DARK_THEME_VARS)) {
          this.style.removeProperty(prop);
        }
      }
    }
  }

  private emitCustomEvent<T>(name: string, detail: T): void {
    if (typeof CustomEvent === 'undefined' || typeof this.dispatchEvent !== 'function') return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private readAttr(name: string): string | null {
    return typeof this.getAttribute === 'function' ? this.getAttribute(name) : null;
  }

  private buildResolvedOptions(isInitialConnect: boolean): TableOptions {
    const base = this._options ?? {};
    const densityAttr = this.readAttr('density');
    const dirAttr = this.readAttr('dir');
    const searchableAttr = parseBoolAttr(this.readAttr('searchable'));
    const selectableAttr = parseSelectableAttr(this.readAttr('selectable'));
    const editableAttr = parseBoolAttr(this.readAttr('editable'));
    const exportableAttr = parseBoolAttr(this.readAttr('exportable'));
    const columnFiltersAttr = parseBoolAttr(this.readAttr('column-filters'));
    const pinnedTotalsAttr = parseBoolAttr(this.readAttr('pinned-totals'));
    const findableAttr = parseBoolAttr(this.readAttr('findable'));
    const groupByAttr = this.readAttr('group-by');
    const groupPanelAttr = parseBoolAttr(this.readAttr('group-panel'));
    const statusBarAttr = parseBoolAttr(this.readAttr('status-bar'));
    const headerMenusAttr = parseBoolAttr(this.readAttr('header-menus'));
    const rowDragAttr = parseBoolAttr(this.readAttr('row-drag-reorder'));
    const allowAddAttr = parseBoolAttr(this.readAttr('allow-row-add'));
    const allowDeleteAttr = parseBoolAttr(this.readAttr('allow-row-delete'));
    const rowHeightAttr = this.readAttr('row-height');

    const groupBy =
      groupByAttr !== null
        ? groupByAttr
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : base.groupBy;

    const parsedRowHeight =
      rowHeightAttr !== null && rowHeightAttr.trim() !== ''
        ? Number(rowHeightAttr)
        : undefined;

    const userOnStateChange = base.onStateChange;
    const userOnSortChange = base.onSortChange;
    const userOnSelectionChange = base.onSelectionChange;
    const userOnSelectionDescriptorChange = base.onSelectionDescriptorChange;
    const userOnCellEdit = base.onCellEdit;
    const userOnDraftsChange = base.onDraftsChange;
    const userOnRowClick = base.onRowClick;

    return {
      ...base,
      rows: this._rows ?? base.rows ?? [],
      ...(this._columns !== undefined
        ? { columns: this._columns }
        : base.columns !== undefined
          ? { columns: base.columns }
          : {}),
      ...(densityAttr === 'compact' || densityAttr === 'comfortable' || densityAttr === 'spacious'
        ? { density: densityAttr }
        : {}),
      ...(dirAttr === 'ltr' || dirAttr === 'rtl' ? { dir: dirAttr } : {}),
      ...(searchableAttr !== undefined ? { searchable: searchableAttr } : {}),
      ...(selectableAttr !== undefined ? { selectable: selectableAttr } : {}),
      ...(editableAttr !== undefined ? { editable: editableAttr } : {}),
      ...(exportableAttr !== undefined ? { exportable: exportableAttr } : {}),
      ...(columnFiltersAttr !== undefined ? { columnFilters: columnFiltersAttr } : {}),
      ...(pinnedTotalsAttr !== undefined ? { pinnedTotals: pinnedTotalsAttr } : {}),
      ...(findableAttr !== undefined ? { findable: findableAttr } : {}),
      ...(groupBy !== undefined && (!Array.isArray(groupBy) || groupBy.length > 0)
        ? { groupBy }
        : {}),
      ...(groupPanelAttr !== undefined ? { groupPanel: groupPanelAttr } : {}),
      ...(statusBarAttr !== undefined ? { statusBar: statusBarAttr } : {}),
      ...(headerMenusAttr !== undefined ? { headerMenus: headerMenusAttr } : {}),
      ...(rowDragAttr !== undefined ? { rowDragReorder: rowDragAttr } : {}),
      ...(allowAddAttr !== undefined ? { allowRowAdd: allowAddAttr } : {}),
      ...(allowDeleteAttr !== undefined ? { allowRowDelete: allowDeleteAttr } : {}),
      ...(parsedRowHeight !== undefined && Number.isFinite(parsedRowHeight) && parsedRowHeight > 0
        ? { rowHeight: parsedRowHeight }
        : {}),
      ...(this._state !== undefined ? { state: this._state } : {}),
      ...(isInitialConnect && this._hasSnapshot && this._savedState
        ? { initialState: this._savedState }
        : {}),
      onStateChange: (state: TableState) => {
        userOnStateChange?.(state);
        this.emitCustomEvent('pt-state-change', { state });
      },
      onSortChange: (sorts: TableSort[]) => {
        userOnSortChange?.(sorts);
        this.emitCustomEvent('pt-sort-change', { sorts });
      },
      onSelectionChange: (rows: TableRow[]) => {
        userOnSelectionChange?.(rows);
        this.emitCustomEvent('pt-selection-change', { rows });
      },
      onSelectionDescriptorChange: (descriptor: TableSelectionDescriptor) => {
        userOnSelectionDescriptorChange?.(descriptor);
        this.emitCustomEvent('pt-selection-descriptor-change', { descriptor });
      },
      onCellEdit: (changes: TableCellChange[]) => {
        userOnCellEdit?.(changes);
        this.emitCustomEvent('pt-cell-edit', { changes, change: changes[0] });
      },
      onDraftsChange: (drafts: TableDraftCellChange[]) => {
        userOnDraftsChange?.(drafts);
        this.emitCustomEvent('pt-drafts-change', { drafts });
      },
      onRowClick: (row: TableRow, index: number) => {
        userOnRowClick?.(row, index);
        this.emitCustomEvent('pt-row-click', { row, index });
      },
    };
  }
}

export function registerPallattuTableElement(tagName = 'pallattu-table'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, PallattuTableElement);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'pallattu-table': PallattuTableElement;
  }
}

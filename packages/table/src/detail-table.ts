import type {
  TableCellChange,
  TableColumn,
  TableDetailTableOptions,
  TableDirection,
  TableOptions,
  TableRow,
  TableThemeTokens,
} from './types.js';

export function resolveDetailTableRows(
  parentRow: TableRow,
  parentRowKey: string,
  cfg: TableDetailTableOptions
): TableRow[] {
  if (typeof cfg.getRows === 'function') {
    const resolved = cfg.getRows(parentRow, parentRowKey);
    return Array.isArray(resolved) ? resolved : [];
  }
  const field = cfg.rowsField?.trim() || 'items';
  const raw = parentRow[field];
  return Array.isArray(raw) ? (raw as TableRow[]) : [];
}

export function resolveDetailTableColumns(
  childRows: TableRow[],
  parentRow: TableRow,
  parentRowKey: string,
  cfg: TableDetailTableOptions
): TableColumn[] {
  if (typeof cfg.columns === 'function') {
    return cfg.columns(parentRow, parentRowKey);
  }
  if (Array.isArray(cfg.columns) && cfg.columns.length > 0) {
    return cfg.columns;
  }
  const first = childRows[0];
  if (!first) return [];
  return Object.keys(first).map((key) => ({
    key,
    label: key,
  }));
}

export interface DetailTableInstanceLike {
  destroy(): void;
}

export function renderDetailTablePanel(params: {
  parentRow: TableRow;
  parentRowKey: string;
  config: TableDetailTableOptions;
  theme?: TableThemeTokens;
  dir?: TableDirection;
  locale?: string;
  createChildTable: (container: HTMLElement, options: TableOptions) => DetailTableInstanceLike;
}): { element: HTMLElement; destroy: () => void } {
  const { parentRow, parentRowKey, config, theme, dir, locale, createChildTable } = params;
  const childRows = resolveDetailTableRows(parentRow, parentRowKey, config);
  const childCols = resolveDetailTableColumns(childRows, parentRow, parentRowKey, config);
  const extraOpts =
    typeof config.tableOptions === 'function'
      ? config.tableOptions(parentRow, parentRowKey)
      : (config.tableOptions ?? {});

  const wrap = document.createElement('div');
  wrap.className = 'pt-detail-subgrid';
  wrap.dataset.ptDetailTable = parentRowKey;
  const heightPx = Math.max(80, Math.round(config.height ?? 180));
  wrap.style.height = `${heightPx}px`;
  wrap.style.width = '100%';
  wrap.style.overflow = 'hidden';

  if (childRows.length === 0 && !extraOpts.allowRowAdd) {
    const empty = document.createElement('div');
    empty.className = 'pt-detail-empty';
    empty.setAttribute('role', 'status');
    empty.style.padding = '12px';
    empty.style.fontSize = '12px';
    empty.style.color = 'var(--pd-text-muted, #64748b)';
    empty.textContent = config.emptyMessage ?? 'No detail records.';
    wrap.appendChild(empty);
    return { element: wrap, destroy: () => {} };
  }

  const userOnCellEdit = extraOpts.onCellEdit;
  const childTable = createChildTable(wrap, {
    theme,
    dir,
    locale,
    density: 'compact',
    ...extraOpts,
    rows: childRows,
    columns: childCols,
    onCellEdit: (changes: TableCellChange[]) => {
      userOnCellEdit?.(changes);
      config.onChildCellEdit?.(parentRow, parentRowKey, changes);
    },
  });

  return {
    element: wrap,
    destroy: () => {
      childTable.destroy();
    },
  };
}

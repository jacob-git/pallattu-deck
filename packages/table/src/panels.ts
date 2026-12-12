import type { ResolvedTableMessages } from './messages.js';
import { normalizePivotConfig, renderPivotPanel } from './pivot-panel.js';
import type {
  TableColumn,
  TableColumnFilter,
  TableOptions,
  TablePinPosition,
  TablePivotConfig,
  TableSelectionSummary,
  TableSideBarPanelId,
} from './types.js';

export function renderGroupPanel(
  panelEl: HTMLElement,
  params: {
    enabled: boolean;
    hasRemoteModel: boolean;
    columns: TableColumn[];
    groupBy: string | string[] | undefined;
    messages: ResolvedTableMessages;
    onSetGroupBy: (fields: string[]) => void;
  }
): void {
  if (!params.enabled || params.hasRemoteModel) {
    panelEl.style.display = 'none';
    panelEl.innerHTML = '';
    return;
  }

  panelEl.innerHTML = '';
  panelEl.style.display = 'flex';
  panelEl.setAttribute('data-pt-group-panel', 'true');
  panelEl.setAttribute('role', 'region');
  panelEl.setAttribute('aria-label', params.messages.groupPanelPlaceholder);

  const activeFields = Array.isArray(params.groupBy)
    ? params.groupBy.filter(Boolean)
    : params.groupBy
      ? [params.groupBy]
      : [];
  const colByKey = new Map(params.columns.map((c) => [c.key, c]));

  if (activeFields.length === 0) {
    const hint = document.createElement('span');
    hint.style.color = 'var(--pd-text-muted, #64748b)';
    hint.textContent = params.messages.groupPanelPlaceholder;
    panelEl.appendChild(hint);
  } else {
    activeFields.forEach((fieldKey, idx) => {
      const label = colByKey.get(fieldKey)?.label ?? fieldKey;
      const pill = document.createElement('span');
      pill.dataset.ptGroupPill = fieldKey;
      pill.style.cssText =
        'display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:12px;border:1px solid var(--pd-border, #cbd5e1);background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a)';
      const txt = document.createElement('span');
      txt.textContent = label;
      pill.appendChild(txt);

      if (idx > 0) {
        const leftBtn = document.createElement('button');
        leftBtn.type = 'button';
        leftBtn.textContent = '‹';
        leftBtn.setAttribute('aria-label', params.messages.moveColumnLeft(label));
        leftBtn.style.cssText = 'border:none;background:transparent;color:inherit;cursor:pointer;padding:0 2px';
        leftBtn.addEventListener('click', () => {
          const next = [...activeFields];
          [next[idx - 1], next[idx]] = [next[idx]!, next[idx - 1]!];
          params.onSetGroupBy(next);
        });
        pill.appendChild(leftBtn);
      }

      if (idx < activeFields.length - 1) {
        const rightBtn = document.createElement('button');
        rightBtn.type = 'button';
        rightBtn.textContent = '›';
        rightBtn.setAttribute('aria-label', params.messages.moveColumnRight(label));
        rightBtn.style.cssText = 'border:none;background:transparent;color:inherit;cursor:pointer;padding:0 2px';
        rightBtn.addEventListener('click', () => {
          const next = [...activeFields];
          [next[idx], next[idx + 1]] = [next[idx + 1]!, next[idx]!];
          params.onSetGroupBy(next);
        });
        pill.appendChild(rightBtn);
      }

      const remBtn = document.createElement('button');
      remBtn.type = 'button';
      remBtn.dataset.ptRemoveGroup = fieldKey;
      remBtn.textContent = '×';
      remBtn.setAttribute('aria-label', params.messages.removeGroupField(label));
      remBtn.style.cssText = 'border:none;background:transparent;color:inherit;cursor:pointer;padding:0 2px;font-size:13px';
      remBtn.addEventListener('click', () => {
        params.onSetGroupBy(activeFields.filter((f) => f !== fieldKey));
      });
      pill.appendChild(remBtn);
      panelEl.appendChild(pill);
    });
  }

  const remaining = params.columns.filter((c) => !activeFields.includes(c.key));
  if (remaining.length > 0) {
    const addSelect = document.createElement('select');
    addSelect.dataset.ptGroupAddSelect = 'true';
    addSelect.setAttribute('aria-label', params.messages.groupPanelAdd);
    addSelect.style.cssText =
      'padding:2px 6px;font-size:12px;border-radius:4px;border:1px solid var(--pd-border, #cbd5e1);background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a)';
    const placeholderOpt = document.createElement('option');
    placeholderOpt.value = '';
    placeholderOpt.textContent = `+ ${params.messages.groupPanelAdd}`;
    addSelect.appendChild(placeholderOpt);
    for (const col of remaining) {
      const opt = document.createElement('option');
      opt.value = col.key;
      opt.textContent = col.label ?? col.key;
      addSelect.appendChild(opt);
    }
    addSelect.addEventListener('change', () => {
      if (addSelect.value) {
        params.onSetGroupBy([...activeFields, addSelect.value]);
      }
    });
    panelEl.appendChild(addSelect);
  }
}

export function renderSideBar(
  sideBarEl: HTMLElement,
  params: {
    options: TableOptions;
    activePanel: TableSideBarPanelId | null;
    columns: TableColumn[];
    baseColumns: TableColumn[];
    columnOrder: string[];
    hiddenColumns: ReadonlySet<string>;
    pinnedColumns: ReadonlyMap<string, 'left' | 'right'>;
    columnFilters: ReadonlyMap<string, TableColumnFilter>;
    hasRemoteModel: boolean;
    pivotConfig: TablePivotConfig | null;
    pivotLiveStatus: string;
    messages: ResolvedTableMessages;
    onSelectPanel: (panel: TableSideBarPanelId | null) => void;
    onSetColumnVisibility: (key: string, visible: boolean) => void;
    onMoveColumn: (key: string, toIndex: number) => void;
    onSetColumnPin: (key: string, pin: TablePinPosition) => void;
    onFitColumnsToContent: () => void;
    onFitColumnsToViewport: () => void;
    onOpenFilterPopover: (colKey: string, anchorEl: HTMLElement) => void;
    onClearAllFilters: () => void;
    onPivotChange: (next: TablePivotConfig, announcement: string) => void;
  }
): void {
  const cfg = params.options.sideBar;
  if (!cfg) {
    sideBarEl.style.display = 'none';
    sideBarEl.innerHTML = '';
    return;
  }

  const opts = typeof cfg === 'object' ? cfg : {};
  const panels: TableSideBarPanelId[] = opts.panels?.length
    ? opts.panels
    : params.hasRemoteModel
      ? ['columns', 'filters']
      : ['columns', 'filters', 'pivot'];
  const position = opts.position ?? 'right';

  sideBarEl.innerHTML = '';
  sideBarEl.style.display = 'flex';
  sideBarEl.style.flexDirection = position === 'left' ? 'row-reverse' : 'row';
  sideBarEl.setAttribute('data-pt-side-bar', 'true');

  if (params.activePanel && panels.includes(params.activePanel)) {
    const drawer = document.createElement('div');
    drawer.dataset.ptSideBarDrawer = params.activePanel;
    drawer.setAttribute('role', 'tabpanel');
    drawer.style.cssText = [
      'width:248px',
      'min-width:220px',
      'max-height:100%',
      'overflow:auto',
      'padding:10px',
      'border:1px solid var(--pd-border, #e2e8f0)',
      'background:var(--pd-surface-subtle, #f8fafc)',
      'font-size:12px',
      'display:flex',
      'flex-direction:column',
      'gap:8px',
      'box-sizing:border-box',
    ].join(';');

    const panelBtnStyle =
      'border:1px solid var(--pd-border, #cbd5e1);background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a);border-radius:6px;padding:4px 8px;font-size:12px;cursor:pointer';

    if (params.activePanel === 'columns') {
      const search = document.createElement('input');
      search.type = 'search';
      search.placeholder = params.messages.sideBarSearchColumns;
      search.setAttribute('aria-label', params.messages.sideBarSearchColumns);
      search.style.cssText =
        'width:100%;box-sizing:border-box;padding:4px 8px;font-size:12px;border-radius:4px;border:1px solid var(--pd-border, #cbd5e1);background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a)';
      const list = document.createElement('div');
      list.style.cssText = 'display:flex;flex-direction:column;gap:5px';

      const byKey = new Map(params.columns.map((c) => [c.key, c]));
      const renderColList = (q: string) => {
        list.innerHTML = '';
        const query = q.trim().toLowerCase();
        params.columnOrder.forEach((colKey, idx) => {
          const col = byKey.get(colKey);
          if (!col) return;
          const label = col.label ?? col.key;
          if (query && !label.toLowerCase().includes(query)) return;

          const row = document.createElement('div');
          row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:4px';
          const lbl = document.createElement('label');
          lbl.style.cssText = 'display:flex;align-items:center;gap:6px;flex:1;min-width:0;cursor:pointer';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = !params.hiddenColumns.has(col.key);
          chk.disabled = Boolean(col.lockVisible);
          chk.addEventListener('change', () => params.onSetColumnVisibility(col.key, chk.checked));
          const span = document.createElement('span');
          span.textContent = label;
          span.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
          lbl.append(chk, span);

          const btns = document.createElement('div');
          btns.style.cssText = 'display:flex;gap:2px;flex-shrink:0';
          const colBtnCss = (disabled: boolean) =>
            'border:1px solid var(--pd-border, #cbd5e1);background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a);' +
            `border-radius:4px;padding:1px 5px;font-size:11px;line-height:1.2;cursor:${disabled ? 'default' : 'pointer'};opacity:${disabled ? '0.4' : '1'}`;
          const up = document.createElement('button');
          up.type = 'button';
          up.textContent = '↑';
          up.disabled = idx === 0 || Boolean(col.lockPosition);
          up.style.cssText = colBtnCss(up.disabled);
          up.setAttribute('aria-label', params.messages.moveColumnLeft(label));
          up.addEventListener('click', () => params.onMoveColumn(col.key, idx - 1));
          const down = document.createElement('button');
          down.type = 'button';
          down.textContent = '↓';
          down.disabled = idx === params.columnOrder.length - 1 || Boolean(col.lockPosition);
          down.style.cssText = colBtnCss(down.disabled);
          down.setAttribute('aria-label', params.messages.moveColumnRight(label));
          down.addEventListener('click', () => params.onMoveColumn(col.key, idx + 1));
          const pin = document.createElement('button');
          pin.type = 'button';
          const curPin = params.pinnedColumns.get(col.key);
          pin.textContent = curPin === 'left' ? params.messages.pinLeft : curPin === 'right' ? params.messages.pinRight : '·';
          pin.disabled = Boolean(col.lockPinned);
          pin.style.cssText = colBtnCss(pin.disabled);
          pin.setAttribute('aria-label', params.messages.cycleColumnPin);
          pin.addEventListener('click', () => {
            const nextPin: TablePinPosition = curPin === undefined ? 'left' : curPin === 'left' ? 'right' : false;
            params.onSetColumnPin(col.key, nextPin);
          });
          btns.append(up, down, pin);
          row.append(lbl, btns);
          list.appendChild(row);
        });
      };

      search.addEventListener('input', () => renderColList(search.value));
      renderColList('');

      const fitRow = document.createElement('div');
      fitRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';
      const fitC = document.createElement('button');
      fitC.type = 'button';
      fitC.className = 'pd-btn';
      fitC.style.cssText = panelBtnStyle;
      fitC.textContent = params.messages.fitToContent;
      fitC.addEventListener('click', params.onFitColumnsToContent);
      const fitV = document.createElement('button');
      fitV.type = 'button';
      fitV.className = 'pd-btn';
      fitV.style.cssText = panelBtnStyle;
      fitV.textContent = params.messages.fitToViewport;
      fitV.addEventListener('click', params.onFitColumnsToViewport);
      fitRow.append(fitC, fitV);
      drawer.append(search, fitRow, list);
    } else if (params.activePanel === 'filters') {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'pd-btn';
      clearBtn.style.cssText = panelBtnStyle;
      clearBtn.textContent = params.messages.filterClearAllChips;
      clearBtn.disabled = params.columnFilters.size === 0;
      clearBtn.addEventListener('click', params.onClearAllFilters);
      drawer.appendChild(clearBtn);

      for (const col of params.columns) {
        const row = document.createElement('div');
        row.style.cssText =
          'display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 6px;border-radius:4px;border:1px solid var(--pd-border, #e2e8f0);background:var(--pd-surface, #ffffff)';
        const lbl = document.createElement('span');
        lbl.textContent = col.label ?? col.key;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pd-btn';
        btn.style.cssText = panelBtnStyle;
        btn.dataset.ptSideFilterCol = col.key;
        const active = params.columnFilters.has(col.key);
        btn.textContent = active ? '● Filter' : 'Filter';
        if (active) {
          btn.style.borderColor = 'var(--pd-accent, #2563eb)';
          btn.style.color = 'var(--pd-accent, #2563eb)';
        }
        btn.addEventListener('click', () => params.onOpenFilterPopover(col.key, btn));
        row.append(lbl, btn);
        drawer.appendChild(row);
      }
    } else if (params.activePanel === 'pivot') {
      const pivotHost = document.createElement('div');
      renderPivotPanel({
        container: pivotHost,
        sourceColumns: params.baseColumns,
        config: normalizePivotConfig(params.pivotConfig),
        messages: params.messages,
        statusText: params.pivotLiveStatus,
        onChange: params.onPivotChange,
      });
      drawer.appendChild(pivotHost);
    }

    sideBarEl.appendChild(drawer);
  }

  const rail = document.createElement('div');
  rail.setAttribute('role', 'tablist');
  rail.setAttribute('aria-orientation', 'vertical');
  rail.style.cssText =
    'display:flex;flex-direction:column;gap:4px;padding:4px;border:1px solid var(--pd-border, #e2e8f0);background:var(--pd-surface-subtle, #f1f5f9)';

  const labelForPanel = (id: TableSideBarPanelId): string => {
    if (id === 'columns') return params.messages.sideBarColumns;
    if (id === 'filters') return params.messages.sideBarFilters;
    return params.messages.sideBarPivot;
  };

  for (const id of panels) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.dataset.ptSideTab = id;
    const isSelected = params.activePanel === id;
    btn.setAttribute('aria-selected', String(isSelected));
    btn.textContent = labelForPanel(id);
    btn.style.cssText = [
      'padding:6px 8px',
      'font-size:11px',
      'font-weight:600',
      'border-radius:4px',
      `border:1px solid ${isSelected ? 'var(--pd-accent, #2563eb)' : 'transparent'}`,
      `background:${isSelected ? 'var(--pd-surface, #ffffff)' : 'transparent'}`,
      `color:${isSelected ? 'var(--pd-accent, #2563eb)' : 'var(--pd-text, #0f172a)'}`,
      'cursor:pointer',
    ].join(';');
    btn.addEventListener('click', () => {
      params.onSelectPanel(isSelected ? null : id);
    });
    rail.appendChild(btn);
  }

  sideBarEl.appendChild(rail);
}

export function renderStatusBar(
  statusBarEl: HTMLElement,
  params: {
    options: TableOptions;
    totalRows: number;
    filteredRows: number;
    selectedRows: number;
    selectionSummary: TableSelectionSummary;
    messages: ResolvedTableMessages;
    formatCount: (count: number) => string;
  }
): void {
  const cfg = params.options.statusBar;
  if (!cfg) {
    statusBarEl.style.display = 'none';
    statusBarEl.innerHTML = '';
    return;
  }

  const opts = typeof cfg === 'object' ? cfg : {};
  statusBarEl.innerHTML = '';
  statusBarEl.style.display = 'flex';
  statusBarEl.setAttribute('data-pt-status-bar', 'true');
  statusBarEl.setAttribute('role', 'status');

  const left = document.createElement('div');
  left.style.cssText = 'display:flex;align-items:center;gap:12px;flex-wrap:wrap';

  if (opts.showRowCount !== false) {
    const el = document.createElement('span');
    el.dataset.ptStatusRows = 'true';
    el.textContent = params.messages.statusRows(params.formatCount(params.totalRows));
    left.appendChild(el);
  }
  if (opts.showFilteredCount !== false && params.filteredRows !== params.totalRows) {
    const el = document.createElement('span');
    el.dataset.ptStatusFiltered = 'true';
    el.textContent = params.messages.statusFiltered(
      params.formatCount(params.filteredRows),
      params.formatCount(params.totalRows)
    );
    left.appendChild(el);
  }
  if (opts.showSelectedCount !== false && params.selectedRows > 0) {
    const el = document.createElement('span');
    el.dataset.ptStatusSelected = 'true';
    el.textContent = params.messages.statusSelected(params.formatCount(params.selectedRows));
    left.appendChild(el);
  }

  const right = document.createElement('div');
  right.style.cssText = 'display:flex;align-items:center;gap:12px;flex-wrap:wrap';

  if (opts.showAggregations !== false && params.selectionSummary.cellCount >= 2) {
    const el = document.createElement('span');
    el.dataset.ptStatusAggs = 'true';
    el.textContent =
      params.selectionSummary.numericCount > 0
        ? params.messages.numericCellSelection(
            params.formatCount(params.selectionSummary.cellCount),
            params.formatCount(params.selectionSummary.sum),
            params.selectionSummary.avg.toLocaleString(params.options.locale, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            })
          )
        : params.messages.cellSelection(params.formatCount(params.selectionSummary.cellCount));
    right.appendChild(el);
  }

  if (opts.customPanels) {
    const ctx = {
      totalRows: params.totalRows,
      filteredRows: params.filteredRows,
      selectedRows: params.selectedRows,
      selectionSummary: params.selectionSummary,
    };
    for (const renderPanel of opts.customPanels) {
      const out = renderPanel(ctx);
      if (typeof out === 'string') {
        const s = document.createElement('span');
        s.textContent = out;
        right.appendChild(s);
      } else {
        right.appendChild(out);
      }
    }
  }

  statusBarEl.append(left, right);
}

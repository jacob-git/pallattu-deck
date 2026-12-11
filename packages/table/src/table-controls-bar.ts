import { openCalculatedColumnEditor } from './calc-column-editor.js';
import type { ResolvedTableMessages } from './messages.js';
import { renderPivotPanel } from './pivot-panel.js';
import { renderTableControls } from './table-controls.js';
import type {
  TableCellCoords,
  TableColumn,
  TableOptions,
  TablePivotConfig,
  TableSelectionSummary,
} from './types.js';

export interface TableControlsBarDeps {
  rootEl: HTMLElement;
  controlsEl: HTMLElement;
  pivotPanelEl: HTMLElement;
  scrollerEl: HTMLElement;
  countEl: HTMLElement;
  summaryEl: HTMLElement;
  rowActionStatus: HTMLElement;
  getOptions: () => TableOptions;
  getMessages: () => ResolvedTableMessages;
  getSearchQuery: () => string;
  setSearchQuery: (q: string) => void;
  getFindQuery: () => string;
  getFindIndex: () => number;
  getColumns: () => TableColumn[];
  getBaseColumnKeys: () => string[];
  getColumnOrder: () => string[];
  getHiddenColumns: () => Set<string>;
  getPinnedColumns: () => Map<string, 'left' | 'right'>;
  getPinnedRowKeys: () => Set<string>;
  getFocusedRowKey: () => string | null;
  hasRemoteModel: () => boolean;
  getPivotPanelOpen: () => boolean;
  setPivotPanelOpen: (open: boolean) => void;
  getPivotConfig: () => TablePivotConfig | null;
  getPivotLiveStatus: () => string;
  setPivotLiveStatus: (msg: string) => void;
  isPivotActive: () => boolean;
  getSelectedCount: () => number;
  onResetAllMatchingSelection: () => void;
  onRecomputeAndRender: () => void;
  onEmitFilterChange: () => void;
  onSetFindQuery: (q: string) => void;
  onFindNext: () => void;
  onFindPrevious: () => void;
  onSetPinnedRowKeys: (keys: string[]) => void;
  onMoveFocusedRow: (dir: 'up' | 'down') => void;
  onFitColumnsToContent: () => void;
  onFitColumnsToViewport: () => void;
  onSetColumnVisibility: (key: string, visible: boolean) => void;
  onMoveColumn: (key: string, toIndex: number) => void;
  onSetColumnPin: (key: string, pin: 'left' | 'right' | false) => void;
  onSetPivotConfig: (next: TablePivotConfig) => void;
  onOpenCalcColumnsHost: () => unknown;
  onAddRow: () => void;
  onDeleteSelectedRows: () => void;
  onDownloadCsv: () => void;
  onUpdateFindStatus: () => void;
  onUpdateRowActionButtons: () => void;
}

export function buildAndSyncTableControlsBar(deps: TableControlsBarDeps): {
  searchInputEl: HTMLInputElement | null;
  findStatusEl: HTMLElement | null;
  rowActionButtons: HTMLButtonElement[];
  deleteSelectedBtn: HTMLButtonElement | null;
} {
  const els = renderTableControls(
    deps.controlsEl,
    {
      options: deps.getOptions(),
      messages: deps.getMessages(),
      searchQuery: deps.getSearchQuery(),
      findQuery: deps.getFindQuery(),
      columns: deps.getColumns(),
      columnOrder: deps.getColumnOrder(),
      hiddenColumns: deps.getHiddenColumns(),
      pinnedColumns: deps.getPinnedColumns(),
      pinnedRowKeys: deps.getPinnedRowKeys(),
      hasRemoteModel: deps.hasRemoteModel(),
      pivotPanelOpen: deps.getPivotPanelOpen(),
      pivotActive: deps.isPivotActive(),
      countEl: deps.countEl,
      summaryEl: deps.summaryEl,
      rowActionStatus: deps.rowActionStatus,
      selectedCount: deps.getSelectedCount(),
    },
    {
      onSearchInput: (query) => {
        deps.setSearchQuery(query);
        deps.onResetAllMatchingSelection();
        deps.scrollerEl.scrollTop = 0;
        deps.onRecomputeAndRender();
        deps.onEmitFilterChange();
      },
      onFindQueryChange: (query) => deps.onSetFindQuery(query),
      getFindIndex: () => deps.getFindIndex(),
      onFindNext: () => deps.onFindNext(),
      onFindPrevious: () => deps.onFindPrevious(),
      onFocusScroller: () => deps.scrollerEl.focus(),
      onToggleFocusedRowPin: () => {
        const key = deps.getFocusedRowKey();
        if (key === null) return;
        const msgs = deps.getMessages();
        const keys = new Set(deps.getPinnedRowKeys());
        const wasPinned = keys.delete(key);
        if (!wasPinned) keys.add(key);
        deps.onSetPinnedRowKeys([...keys]);
        deps.rowActionStatus.textContent = wasPinned ? msgs.rowUnpinned : msgs.rowPinned;
      },
      onMoveFocusedRow: (dir) => deps.onMoveFocusedRow(dir),
      onClearPinnedRows: () => {
        deps.onSetPinnedRowKeys([]);
        deps.scrollerEl.focus();
        deps.rowActionStatus.textContent = deps.getMessages().pinsCleared;
      },
      onFitColumnsToContent: () => deps.onFitColumnsToContent(),
      onFitColumnsToViewport: () => deps.onFitColumnsToViewport(),
      onSetColumnVisibility: (key, visible) => deps.onSetColumnVisibility(key, visible),
      onMoveColumn: (key, toIndex) => deps.onMoveColumn(key, toIndex),
      onSetColumnPin: (key, pin) => deps.onSetColumnPin(key, pin),
      onTogglePivotPanel: () => {
        const nextOpen = !deps.getPivotPanelOpen();
        deps.setPivotPanelOpen(nextOpen);
        syncTablePivotPanelUi(deps);
        return nextOpen;
      },
      onOpenCalculatedColumns: () =>
        openCalculatedColumnEditor(
          deps.rootEl,
          deps.onOpenCalcColumnsHost() as Parameters<typeof openCalculatedColumnEditor>[1],
          deps.getBaseColumnKeys()
        ),
      onAddRow: () => deps.onAddRow(),
      onDeleteSelectedRows: () => deps.onDeleteSelectedRows(),
      onDownloadCsv: () => deps.onDownloadCsv(),
    }
  );

  if (els.findStatusEl) deps.onUpdateFindStatus();
  if (els.rowActionButtons.length > 0) deps.onUpdateRowActionButtons();
  syncTablePivotPanelUi(deps);
  return els;
}

export function syncTablePivotPanelUi(deps: TableControlsBarDeps): void {
  const opts = deps.getOptions();
  if (!opts.pivotable || deps.hasRemoteModel() || !deps.getPivotPanelOpen()) {
    deps.pivotPanelEl.style.display = 'none';
    return;
  }
  const current = deps.getPivotConfig() ?? {
    enabled: false,
    rowFields: [],
    columnFields: [],
    values: [],
    showRowTotals: true,
    showGrandTotals: true,
  };
  renderPivotPanel({
    container: deps.pivotPanelEl,
    sourceColumns: deps.getColumns(),
    config: current,
    messages: deps.getMessages(),
    statusText: deps.getPivotLiveStatus(),
    onChange: (next, announcement) => {
      deps.setPivotLiveStatus(announcement);
      deps.onSetPivotConfig(next);
    },
  });
}

export function updateTableSelectionSummaryUi(opts: {
  summaryEl: HTMLElement;
  range: TableCellCoords[];
  summary: TableSelectionSummary;
  messages: ResolvedTableMessages;
  locale: string | undefined;
  formatCount: (count: number) => string;
  onCellSelectionChange?: (summary: TableSelectionSummary, range: TableCellCoords[]) => void;
  onSyncPanels: () => void;
}): void {
  const { summaryEl, range, summary, messages, locale, formatCount, onCellSelectionChange, onSyncPanels } = opts;
  if (range.length >= 2) {
    summaryEl.style.display = 'inline';
    summaryEl.textContent =
      summary.numericCount > 0
        ? messages.numericCellSelection(
            formatCount(summary.cellCount),
            formatCount(summary.sum),
            summary.avg.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
          )
        : messages.cellSelection(formatCount(summary.cellCount));
  } else {
    summaryEl.style.display = 'none';
    summaryEl.textContent = '';
  }
  onCellSelectionChange?.(summary, range);
  onSyncPanels();
}

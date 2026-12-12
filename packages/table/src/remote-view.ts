import type { ResolvedTableMessages } from './messages.js';
import type { RemoteQueryParams, RemoteRowModel } from './remote-row-model.js';
import type { DisplayRow } from './row-model.js';
import type {
  TableColumn,
  TableColumnFilter,
  TableFilterExpression,
  TableRemoteGroupRow,
  TableRow,
  TableSelectionEligibility,
  TableSort,
} from './types.js';

export interface RemoteExpandedGroupSpan {
  path: string[];
  startDisplayIndex: number;
  firstChildIndex: number;
  count: number;
}

export function buildRemoteQueryParams(state: {
  columnFilterValues: Map<string, TableColumnFilter>;
  groupBy: string | string[] | undefined;
  columns: TableColumn[];
  sorts: TableSort[];
  searchQuery: string;
  filterExpression: TableFilterExpression | null;
  selectionEligibility?: TableSelectionEligibility;
}): RemoteQueryParams {
  const columnFilters: Record<string, TableColumnFilter> = {};
  for (const [k, v] of state.columnFilterValues.entries()) {
    columnFilters[k] = v;
  }
  const groupKeys = Array.isArray(state.groupBy)
    ? state.groupBy.filter(Boolean)
    : state.groupBy
      ? [state.groupBy]
      : undefined;
  const measures = state.columns
    .filter(
      (c): c is TableColumn & { aggFunc: 'sum' | 'avg' | 'min' | 'max' | 'count' | 'countDistinct' } =>
        typeof c.aggFunc === 'string'
    )
    .map((c) => ({ field: c.key, aggFunc: c.aggFunc }));
  return {
    sorts: state.sorts.map((s) => ({ ...s })),
    searchQuery: state.searchQuery,
    columnFilters,
    filterExpression: structuredClone(state.filterExpression),
    groupKeys: groupKeys && groupKeys.length > 0 ? groupKeys : undefined,
    measures: measures.length > 0 ? measures : undefined,
    ...(state.selectionEligibility ? { selectionEligibility: structuredClone(state.selectionEligibility) } : {}),
  };
}

export function buildRemoteDisplayRows(
  remoteModel: RemoteRowModel,
  expandedRemoteGroups: Set<string>
): {
  displayRows: DisplayRow[];
  loadedRows: TableRow[];
  expandedGroupSpans: RemoteExpandedGroupSpan[];
} {
  const total = remoteModel.getTotalRows();
  let displayRows: DisplayRow[];
  let loadedRows: TableRow[] = [];
  const expandedGroupSpans: RemoteExpandedGroupSpan[] = [];

  if (remoteModel.isGrouped()) {
    displayRows = [];
    let dataIdx = 0;
    const appendGroup = (group: TableRemoteGroupRow): void => {
      const isExpanded = expandedRemoteGroups.has(group.groupKey);
      const isSubgrouped = remoteModel.isGroupSubgrouped(group.path);
      const childCount = isSubgrouped
        ? remoteModel.getGroupSubgroupCount(group.path)
        : remoteModel.getGroupChildCount(group.path, group.childCount);
      displayRows.push({
        kind: 'group',
        groupKey: group.groupKey,
        label: group.label,
        depth: Math.max(0, group.path.length - 1),
        count: childCount,
        subtotals: group.aggregates ?? {},
        collapsed: !isExpanded,
      });
      if (!isExpanded) return;

      const isGroupLoading = remoteModel.isGroupLoading(group.path);
      const hasLoaded = remoteModel.hasLoadedGroupChildren(group.path);
      const slotCount = childCount > 0 ? childCount : isGroupLoading && !hasLoaded ? 1 : 0;
      if (slotCount <= 0) return;

      // Only unloaded siblings form a fetch range. Expanded descendants can
      // separate consecutive sibling slots by many display rows.
      for (let childIndex = 0; childIndex < slotCount; childIndex++) {
        if (isSubgrouped) {
          const subgroup = remoteModel.getGroupSubgroupAt(group.path, childIndex);
          if (subgroup) {
            appendGroup(subgroup);
            continue;
          }
        } else {
          const row = remoteModel.getGroupChildRowAt(group.path, childIndex);
          if (row) {
            loadedRows.push(row);
            displayRows.push({ kind: 'data', row, dataIndex: dataIdx++ });
            continue;
          }
        }
        const previous = expandedGroupSpans[expandedGroupSpans.length - 1];
        if (
          previous &&
          previous.path === group.path &&
          previous.startDisplayIndex + previous.count === displayRows.length &&
          previous.firstChildIndex + previous.count === childIndex
        ) {
          previous.count++;
        } else {
          expandedGroupSpans.push({
            path: group.path,
            startDisplayIndex: displayRows.length,
            firstChildIndex: childIndex,
            count: 1,
          });
        }
        displayRows.push({ kind: 'loading', dataIndex: dataIdx++ });
      }
    };

    for (const group of remoteModel.getRootGroups()) {
      appendGroup(group);
    }
  } else {
    displayRows = new Array(total);
    for (let i = 0; i < total; i++) {
      const row = remoteModel.getRowAt(i);
      displayRows[i] = row ? { kind: 'data', row, dataIndex: i } : { kind: 'loading', dataIndex: i };
    }
    loadedRows = remoteModel.getLoadedRows();
  }

  return { displayRows, loadedRows, expandedGroupSpans };
}

export function renderRemoteErrorBanner(
  remoteBannerEl: HTMLElement,
  err: string | null,
  messages: ResolvedTableMessages,
  onRetry: () => void
): void {
  if (err) {
    remoteBannerEl.style.display = 'flex';
    remoteBannerEl.innerHTML = '';
    const msg = document.createElement('span');
    msg.textContent = messages.remoteError(err);
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'pd-btn';
    retryBtn.textContent = messages.retry;
    retryBtn.addEventListener('click', onRetry);
    remoteBannerEl.append(msg, retryBtn);
  } else {
    remoteBannerEl.style.display = 'none';
    remoteBannerEl.innerHTML = '';
  }
}

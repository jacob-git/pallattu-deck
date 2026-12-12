import { getTableRowKey } from './row-model.js';
import type {
  TableColumn,
  TableColumnFilter,
  TableFilterExpression,
  TableOptions,
  TableRemoteBlockRequest,
  TableRemoteGroupRow,
  TableRemoteMeasureSpec,
  TableRemotePivotMetadata,
  TableRemoteRowSource,
  TableRow,
  TableRowTransaction,
  TableSelectionEligibility,
  TableSort,
} from './types.js';

export interface ColumnWindow {
  leftPinned: TableColumn[];
  visibleCenter: TableColumn[];
  rightPinned: TableColumn[];
  leftSpacerW: number;
  rightSpacerW: number;
  virtualized: boolean;
}

export function computeColumnWindow(
  visibleColumns: TableColumn[],
  pinnedColumns: ReadonlyMap<string, 'left' | 'right'>,
  getWidth: (col: TableColumn) => number,
  scrollLeft: number,
  viewportWidth: number,
  options: { virtualizeColumns?: boolean; columnOverscan?: number }
): ColumnWindow {
  const leftPinned: TableColumn[] = [];
  const center: TableColumn[] = [];
  const rightPinned: TableColumn[] = [];

  for (const col of visibleColumns) {
    const pin = pinnedColumns.get(col.key);
    if (pin === 'left') leftPinned.push(col);
    else if (pin === 'right') rightPinned.push(col);
    else center.push(col);
  }

  const shouldVirtualize =
    options.virtualizeColumns === true ||
    (options.virtualizeColumns !== false && center.length > 20);

  if (!shouldVirtualize || center.length === 0 || viewportWidth <= 0) {
    return {
      leftPinned,
      visibleCenter: center,
      rightPinned,
      leftSpacerW: 0,
      rightSpacerW: 0,
      virtualized: false,
    };
  }

  const overscan = Math.max(1, options.columnOverscan ?? 3);
  const widths = center.map((c) => getWidth(c));
  const offsets: number[] = new Array(center.length);
  let cursor = 0;
  for (let i = 0; i < center.length; i++) {
    offsets[i] = cursor;
    cursor += widths[i]!;
  }
  const totalCenterW = cursor;

  const viewStart = Math.max(0, scrollLeft);
  const viewEnd = viewStart + viewportWidth;

  let startIdx = 0;
  while (startIdx < center.length && offsets[startIdx]! + widths[startIdx]! < viewStart) {
    startIdx += 1;
  }
  let endIdx = startIdx;
  while (endIdx < center.length && offsets[endIdx]! <= viewEnd) {
    endIdx += 1;
  }

  startIdx = Math.max(0, startIdx - overscan);
  endIdx = Math.min(center.length, Math.max(startIdx + 1, endIdx + overscan));

  const leftSpacerW = startIdx > 0 ? offsets[startIdx]! : 0;
  const renderedEndPx =
    endIdx > 0 ? offsets[endIdx - 1]! + widths[endIdx - 1]! : 0;
  const rightSpacerW = Math.max(0, totalCenterW - renderedEndPx);

  return {
    leftPinned,
    visibleCenter: center.slice(startIdx, endIdx),
    rightPinned,
    leftSpacerW,
    rightSpacerW,
    virtualized: true,
  };
}

export function applyRowTransaction(
  rows: TableRow[],
  options: TableOptions,
  tx: TableRowTransaction
): { rows: TableRow[]; added: number; updated: number; removed: number } {
  let next = [...rows];
  let removed = 0;
  let updated = 0;
  let added = 0;

  if (tx.remove && tx.remove.length > 0) {
    const removeKeys = new Set<string>();
    const removeRefs = new Set<TableRow>();
    for (const item of tx.remove) {
      if (typeof item === 'string') {
        removeKeys.add(item);
      } else {
        removeRefs.add(item);
      }
    }
    const filtered: TableRow[] = [];
    next.forEach((row, idx) => {
      const key = getTableRowKey(options, row, idx);
      if (removeKeys.has(key) || removeRefs.has(row)) {
        removed += 1;
      } else {
        filtered.push(row);
      }
    });
    next = filtered;
  }

  if (tx.update && tx.update.length > 0) {
    const updateByKey = new Map<string, TableRow>();
    tx.update.forEach((row, idx) => {
      updateByKey.set(getTableRowKey(options, row, idx), row);
    });
    next = next.map((row, idx) => {
      const key = getTableRowKey(options, row, idx);
      const replacement = updateByKey.get(key);
      if (replacement) {
        updated += 1;
        return replacement;
      }
      return row;
    });
  }

  if (tx.add && tx.add.length > 0) {
    added = tx.add.length;
    if (
      typeof tx.addIndex === 'number' &&
      tx.addIndex >= 0 &&
      tx.addIndex <= next.length
    ) {
      next.splice(tx.addIndex, 0, ...tx.add);
    } else {
      next.push(...tx.add);
    }
  }

  return { rows: next, added, updated, removed };
}

interface CachedBlock {
  blockIndex: number;
  rows: TableRow[];
  lastUsed: number;
}

export interface RemoteQueryParams {
  sorts: TableSort[];
  searchQuery: string;
  columnFilters: Record<string, TableColumnFilter>;
  filterExpression?: TableFilterExpression | null;
  groupKeys?: string[];
  measures?: TableRemoteMeasureSpec[];
  pivot?: TableRemotePivotMetadata;
  selectionEligibility?: TableSelectionEligibility;
}

interface FailedGroupBlock {
  groupPath: string[];
  blockIndex: number;
  message: string;
}

function encodeGroupPath(path: string[]): string {
  return JSON.stringify(path);
}

function encodeGroupBlockKey(pathKey: string, blockIndex: number): string {
  return `${pathKey}::${blockIndex}`;
}

/**
 * Independent remote row-source manager with block caching, LRU eviction,
 * paged remote group-path child loading, unloaded-row grand aggregates,
 * AbortController cancellation, generation invalidation, and retry support.
 */
export class RemoteRowModel {
  private source: TableRemoteRowSource;
  private blockSize: number;
  private maxCachedBlocks: number;
  private cache = new Map<number, CachedBlock>();
  private inFlight = new Map<number, AbortController>();
  private failedBlocks = new Map<number, string>();
  private rootGroups: TableRemoteGroupRow[] | null = null;
  private groupSubgroups = new Map<string, Map<number, TableRemoteGroupRow[]>>();
  private groupSubgroupTotals = new Map<string, number>();
  private groupChildBlocks = new Map<string, Map<number, CachedBlock>>();
  private groupTotalRows = new Map<string, number>();
  private groupInFlight = new Map<string, AbortController>();
  private failedGroupBlocks = new Map<string, FailedGroupBlock>();
  private grandAggregates: Record<string, number> | null = null;
  private totalRows = 0;
  private selectableTotalRows: number | null = null;
  private initialized = false;
  private queryEpoch = 0;
  private lruClock = 0;
  private destroyed = false;
  private onUpdate: () => void;

  constructor(source: TableRemoteRowSource, onUpdate: () => void) {
    this.source = source;
    this.blockSize = Math.max(10, source.blockSize ?? 100);
    this.maxCachedBlocks = Math.max(2, source.maxCachedBlocks ?? 20);
    this.onUpdate = onUpdate;
  }

  getTotalRows(): number {
    return this.totalRows;
  }

  getSelectableTotalRows(): number | null {
    return this.selectableTotalRows;
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  getCachedBlockCount(): number {
    return this.cache.size;
  }

  getLastError(): string | null {
    for (const msg of this.failedBlocks.values()) {
      return msg;
    }
    for (const failed of this.failedGroupBlocks.values()) {
      return failed.message;
    }
    return null;
  }

  isLoading(): boolean {
    return this.inFlight.size > 0 || this.groupInFlight.size > 0;
  }

  isGrouped(): boolean {
    return this.rootGroups !== null;
  }

  getRootGroups(): TableRemoteGroupRow[] {
    return this.rootGroups ?? [];
  }

  findGroupByKey(groupKey: string): TableRemoteGroupRow | null {
    for (const g of this.rootGroups ?? []) {
      if (g.groupKey === groupKey) return g;
    }
    for (const blockMap of this.groupSubgroups.values()) {
      for (const groups of blockMap.values()) {
        for (const g of groups) {
          if (g.groupKey === groupKey) return g;
        }
      }
    }
    return null;
  }

  isGroupSubgrouped(groupPath: string[]): boolean {
    return this.groupSubgroups.has(encodeGroupPath(groupPath));
  }

  getGroupSubgroupCount(groupPath: string[]): number {
    return this.groupSubgroupTotals.get(encodeGroupPath(groupPath)) ?? 0;
  }

  getGroupSubgroupAt(groupPath: string[], index: number): TableRemoteGroupRow | null {
    const pathKey = encodeGroupPath(groupPath);
    const blocks = this.groupSubgroups.get(pathKey);
    if (!blocks) return null;
    const blockIndex = Math.floor(index / this.blockSize);
    const block = blocks.get(blockIndex);
    if (!block) return null;
    const offset = index - blockIndex * this.blockSize;
    return block[offset] ?? null;
  }

  getGrandAggregates(): Record<string, number> | null {
    return this.grandAggregates ? { ...this.grandAggregates } : null;
  }

  getGroupChildCount(groupPath: string[], fallbackCount = 0): number {
    const pathKey = encodeGroupPath(groupPath);
    return this.groupTotalRows.get(pathKey) ?? fallbackCount;
  }

  isGroupLoading(groupPath: string[]): boolean {
    const pathKey = encodeGroupPath(groupPath);
    for (const key of this.groupInFlight.keys()) {
      if (key.startsWith(`${pathKey}::`)) return true;
    }
    return false;
  }

  hasLoadedGroupChildren(groupPath: string[]): boolean {
    const pathKey = encodeGroupPath(groupPath);
    return this.groupTotalRows.has(pathKey);
  }

  getGroupChildRowAt(groupPath: string[], index: number): TableRow | null {
    const pathKey = encodeGroupPath(groupPath);
    const blocks = this.groupChildBlocks.get(pathKey);
    if (!blocks) return null;
    const blockIndex = Math.floor(index / this.blockSize);
    const block = blocks.get(blockIndex);
    if (!block) return null;
    block.lastUsed = ++this.lruClock;
    const offset = index - blockIndex * this.blockSize;
    return block.rows[offset] ?? null;
  }

  getGroupChildren(
    groupPath: string[]
  ): { rows: TableRow[]; totalRows: number; loading: boolean } | null {
    const pathKey = encodeGroupPath(groupPath);
    const blocks = this.groupChildBlocks.get(pathKey);
    const hasInFlight = Array.from(this.groupInFlight.keys()).some((k) =>
      k.startsWith(`${pathKey}::`)
    );
    if (blocks && blocks.size > 0) {
      const sorted = Array.from(blocks.values()).sort((a, b) => a.blockIndex - b.blockIndex);
      const rows: TableRow[] = [];
      for (const block of sorted) {
        block.lastUsed = ++this.lruClock;
        rows.push(...block.rows);
      }
      return {
        rows,
        totalRows: this.groupTotalRows.get(pathKey) ?? rows.length,
        loading: hasInFlight,
      };
    }
    if (hasInFlight) {
      return { rows: [], totalRows: 0, loading: true };
    }
    return null;
  }

  ensureGroupChildren(
    groupPath: string[],
    params: RemoteQueryParams,
    startRow = 0,
    endRow = this.blockSize - 1
  ): void {
    if (this.destroyed || groupPath.length === 0) return;
    const pathKey = encodeGroupPath(groupPath);
    const startBlock = Math.max(0, Math.floor(startRow / this.blockSize));
    const endBlock = Math.max(startBlock, Math.floor(Math.max(0, endRow) / this.blockSize));
    const cachedBlocks = this.groupChildBlocks.get(pathKey);
    const cachedSubBlocks = this.groupSubgroups.get(pathKey);

    for (let b = startBlock; b <= endBlock; b++) {
      const blockKey = encodeGroupBlockKey(pathKey, b);
      if (
        cachedBlocks?.has(b) ||
        cachedSubBlocks?.has(b) ||
        this.groupInFlight.has(blockKey) ||
        this.failedGroupBlocks.has(blockKey)
      ) {
        const existing = cachedBlocks?.get(b);
        if (existing) existing.lastUsed = ++this.lruClock;
        continue;
      }
      this.fetchGroupBlock(groupPath, b, params);
    }
  }

  private fetchGroupBlock(
    groupPath: string[],
    blockIndex: number,
    params: RemoteQueryParams
  ): void {
    const pathKey = encodeGroupPath(groupPath);
    const blockKey = encodeGroupBlockKey(pathKey, blockIndex);
    const epoch = this.queryEpoch;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) {
      this.groupInFlight.set(blockKey, controller);
    }

    const request: TableRemoteBlockRequest = {
      startRow: blockIndex * this.blockSize,
      endRow: (blockIndex + 1) * this.blockSize,
      sorts: params.sorts.map((s) => ({ ...s })),
      searchQuery: params.searchQuery,
      columnFilters: { ...params.columnFilters },
      filterExpression: structuredClone(params.filterExpression),
      groupKeys: params.groupKeys ? [...params.groupKeys] : undefined,
      groupPath: [...groupPath],
      measures: params.measures ? params.measures.map((m) => ({ ...m })) : undefined,
      pivot: params.pivot ? { ...params.pivot } : undefined,
      selectionEligibility: params.selectionEligibility
        ? structuredClone(params.selectionEligibility)
        : undefined,
      signal: controller?.signal,
    };

    void this.source
      .getRows(request)
      .then((result) => {
        if (this.destroyed || epoch !== this.queryEpoch) return;
        this.groupInFlight.delete(blockKey);
        this.failedGroupBlocks.delete(blockKey);
        if (Array.isArray(result.groups) && (result.groups.length > 0 || result.rows.length === 0)) {
          let subBlocks = this.groupSubgroups.get(pathKey);
          if (!subBlocks) {
            subBlocks = new Map<number, TableRemoteGroupRow[]>();
            this.groupSubgroups.set(pathKey, subBlocks);
          }
          subBlocks.set(blockIndex, result.groups);
          const subTotal = Math.max(
            result.totalRows,
            blockIndex * this.blockSize + result.groups.length
          );
          this.groupSubgroupTotals.set(pathKey, subTotal);
          this.groupTotalRows.set(pathKey, subTotal);
        } else {
          let blocks = this.groupChildBlocks.get(pathKey);
          if (!blocks) {
            blocks = new Map<number, CachedBlock>();
            this.groupChildBlocks.set(pathKey, blocks);
          }
          blocks.set(blockIndex, {
            blockIndex,
            rows: result.rows,
            lastUsed: ++this.lruClock,
          });
          this.groupTotalRows.set(
            pathKey,
            Math.max(result.totalRows, blockIndex * this.blockSize + result.rows.length)
          );
        }
        this.onUpdate();
      })
      .catch((err) => {
        if (this.destroyed || epoch !== this.queryEpoch) return;
        this.groupInFlight.delete(blockKey);
        const msg = err instanceof Error ? err.message : String(err);
        this.failedGroupBlocks.set(blockKey, {
          groupPath: [...groupPath],
          blockIndex,
          message: msg,
        });
        this.onUpdate();
      });
  }

  getRowAt(index: number): TableRow | null {
    const blockIndex = Math.floor(index / this.blockSize);
    const block = this.cache.get(blockIndex);
    if (!block) return null;
    block.lastUsed = ++this.lruClock;
    const offset = index - blockIndex * this.blockSize;
    return block.rows[offset] ?? null;
  }

  getLoadedRowEntries(expandedGroups?: ReadonlySet<string>): Array<{ row: TableRow; index: number }> {
    const entries: Array<{ row: TableRow; index: number }> = [];
    if (this.isGrouped()) {
      let dataIdx = 0;
      const appendGroup = (group: TableRemoteGroupRow): void => {
        const isSubgrouped = this.isGroupSubgrouped(group.path);
        const hasLoaded = this.hasLoadedGroupChildren(group.path);
        const isGroupLoading = this.isGroupLoading(group.path);
        const isExpanded = expandedGroups
          ? expandedGroups.has(group.groupKey)
          : isSubgrouped || hasLoaded || isGroupLoading;
        if (!isExpanded) return;

        const childCount = isSubgrouped
          ? this.getGroupSubgroupCount(group.path)
          : this.getGroupChildCount(group.path, group.childCount);
        const slotCount = childCount > 0 ? childCount : isGroupLoading && !hasLoaded ? 1 : 0;
        if (slotCount <= 0) return;

        for (let childIndex = 0; childIndex < slotCount; childIndex++) {
          if (isSubgrouped) {
            const subgroup = this.getGroupSubgroupAt(group.path, childIndex);
            if (subgroup) {
              appendGroup(subgroup);
              continue;
            }
          } else {
            const row = this.getGroupChildRowAt(group.path, childIndex);
            if (row) {
              entries.push({ row, index: dataIdx++ });
              continue;
            }
          }
          dataIdx += 1;
        }
      };

      for (const group of this.getRootGroups()) {
        appendGroup(group);
      }
      return entries;
    }
    const sorted = Array.from(this.cache.values()).sort((a, b) => a.blockIndex - b.blockIndex);
    for (const block of sorted) {
      const base = block.blockIndex * this.blockSize;
      for (let i = 0; i < block.rows.length; i++) {
        entries.push({ row: block.rows[i]!, index: base + i });
      }
    }
    return entries;
  }

  getLoadedRows(): TableRow[] {
    const result: TableRow[] = [];
    const sorted = Array.from(this.cache.values()).sort((a, b) => a.blockIndex - b.blockIndex);
    for (const block of sorted) {
      result.push(...block.rows);
    }
    return result;
  }

  ensureRange(startRow: number, endRow: number, params: RemoteQueryParams): void {
    if (this.destroyed) return;
    const startBlock = Math.max(0, Math.floor(startRow / this.blockSize));
    const endBlock = Math.max(startBlock, Math.floor(Math.max(0, endRow) / this.blockSize));
    for (let b = startBlock; b <= endBlock; b++) {
      if (this.cache.has(b) || this.inFlight.has(b) || this.failedBlocks.has(b)) {
        const cached = this.cache.get(b);
        if (cached) cached.lastUsed = ++this.lruClock;
        continue;
      }
      this.fetchBlock(b, params);
    }
  }

  invalidateAndReset(params: RemoteQueryParams): void {
    this.queryEpoch += 1;
    this.abortAll();
    this.cache.clear();
    this.failedBlocks.clear();
    this.rootGroups = null;
    this.groupSubgroups.clear();
    this.groupSubgroupTotals.clear();
    this.groupChildBlocks.clear();
    this.groupTotalRows.clear();
    this.failedGroupBlocks.clear();
    this.grandAggregates = null;
    this.selectableTotalRows = null;
    this.initialized = false;
    this.ensureRange(0, this.blockSize - 1, params);
  }

  retryFailed(params: RemoteQueryParams): void {
    if (this.destroyed) return;
    if (this.failedBlocks.size === 0 && this.failedGroupBlocks.size === 0) return;

    const blocks = Array.from(this.failedBlocks.keys());
    this.failedBlocks.clear();
    for (const b of blocks) {
      if (b >= 0) {
        this.fetchBlock(b, params);
      }
    }

    const groupFailures = Array.from(this.failedGroupBlocks.values());
    this.failedGroupBlocks.clear();
    for (const failed of groupFailures) {
      this.fetchGroupBlock(failed.groupPath, failed.blockIndex, params);
    }

    this.onUpdate();
  }

  destroy(): void {
    this.destroyed = true;
    this.queryEpoch += 1;
    this.abortAll();
    this.cache.clear();
    this.failedBlocks.clear();
    this.rootGroups = null;
    this.groupSubgroups.clear();
    this.groupSubgroupTotals.clear();
    this.groupChildBlocks.clear();
    this.groupTotalRows.clear();
    this.failedGroupBlocks.clear();
    this.grandAggregates = null;
    this.selectableTotalRows = null;
  }

  private abortAll(): void {
    for (const ctrl of this.inFlight.values()) {
      ctrl.abort();
    }
    this.inFlight.clear();
    for (const ctrl of this.groupInFlight.values()) {
      ctrl.abort();
    }
    this.groupInFlight.clear();
  }

  private fetchBlock(blockIndex: number, params: RemoteQueryParams): void {
    const epoch = this.queryEpoch;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) {
      this.inFlight.set(blockIndex, controller);
    }

    const request: TableRemoteBlockRequest = {
      startRow: blockIndex * this.blockSize,
      endRow: (blockIndex + 1) * this.blockSize,
      sorts: params.sorts.map((s) => ({ ...s })),
      searchQuery: params.searchQuery,
      columnFilters: { ...params.columnFilters },
      filterExpression: structuredClone(params.filterExpression),
      groupKeys: params.groupKeys ? [...params.groupKeys] : undefined,
      groupPath: params.groupKeys && params.groupKeys.length > 0 ? [] : undefined,
      measures: params.measures ? params.measures.map((m) => ({ ...m })) : undefined,
      pivot: params.pivot ? { ...params.pivot } : undefined,
      selectionEligibility: params.selectionEligibility
        ? structuredClone(params.selectionEligibility)
        : undefined,
      signal: controller?.signal,
    };

    void this.source
      .getRows(request)
      .then((result) => {
        if (this.destroyed || epoch !== this.queryEpoch) return;
        this.inFlight.delete(blockIndex);
        this.failedBlocks.delete(blockIndex);
        this.totalRows = Math.max(0, result.totalRows);
        if (typeof result.selectableTotalRows === 'number' && Number.isFinite(result.selectableTotalRows)) {
          this.selectableTotalRows = Math.max(
            0,
            Math.min(this.totalRows, Math.floor(result.selectableTotalRows))
          );
        }
        if (result.aggregates) {
          this.grandAggregates = { ...result.aggregates };
        }
        if (Array.isArray(result.groups)) {
          this.rootGroups = result.groups;
        }
        this.initialized = true;
        this.cache.set(blockIndex, {
          blockIndex,
          rows: result.rows,
          lastUsed: ++this.lruClock,
        });
        this.evictIfNeeded();
        this.onUpdate();
      })
      .catch((err) => {
        if (this.destroyed || epoch !== this.queryEpoch) return;
        this.inFlight.delete(blockIndex);
        const msg = err instanceof Error ? err.message : String(err);
        this.failedBlocks.set(blockIndex, msg);
        this.onUpdate();
      });
  }

  private evictIfNeeded(): void {
    while (this.cache.size > this.maxCachedBlocks) {
      let oldestKey: number | null = null;
      let oldestClock = Infinity;
      for (const [k, block] of this.cache.entries()) {
        if (block.lastUsed < oldestClock) {
          oldestClock = block.lastUsed;
          oldestKey = k;
        }
      }
      if (oldestKey === null) break;
      this.cache.delete(oldestKey);
    }
  }
}

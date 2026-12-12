import type { TableColumn, TableColumnGroupConfig } from './types.js';

export interface HeaderGroupSpan {
  id: string;
  label: string;
  width: number;
  isLast: boolean;
  collapsible: boolean;
  collapsed: boolean;
}

export function normalizeColumnGroupPath(group: string | string[] | undefined): string[] {
  if (!group) return [];
  const raw = Array.isArray(group) ? group : [group];
  return raw.map((part) => part.trim()).filter(Boolean);
}

export function buildColumnGroupConfigMap(
  configs?: TableColumnGroupConfig[]
): Map<string, TableColumnGroupConfig> {
  const map = new Map<string, TableColumnGroupConfig>();
  if (!configs) return map;
  for (const cfg of configs) {
    if (cfg && typeof cfg.id === 'string' && cfg.id.trim()) {
      map.set(cfg.id, cfg);
    }
  }
  return map;
}

function resolveGroupConfig(
  path: string[],
  tier: number,
  groupConfigs: ReadonlyMap<string, TableColumnGroupConfig>
): { id: string; cfg?: TableColumnGroupConfig } {
  const joined = path.slice(0, tier + 1).join('/');
  const segment = path[tier]!;
  const byJoined = groupConfigs.get(joined);
  if (byJoined) return { id: byJoined.id, cfg: byJoined };
  const bySegment = groupConfigs.get(segment);
  if (bySegment) return { id: bySegment.id, cfg: bySegment };
  return { id: joined };
}

/** Determines whether a column is shown under the current collapsed column-group state. */
export function isColumnVisibleForGroupState(
  col: TableColumn,
  collapsedColumnGroups: ReadonlySet<string>,
  groupConfigs: ReadonlyMap<string, TableColumnGroupConfig>
): boolean {
  const show = col.columnGroupShow;
  if (!show || show === 'always') return true;
  const path = normalizeColumnGroupPath(col.group);
  if (path.length === 0) return true;

  let collapsibleId: string | null = null;
  for (let tier = path.length - 1; tier >= 0; tier--) {
    const resolved = resolveGroupConfig(path, tier, groupConfigs);
    if (resolved.cfg?.collapsible || collapsedColumnGroups.has(resolved.id)) {
      collapsibleId = resolved.id;
      break;
    }
  }
  const targetId = collapsibleId ?? path[path.length - 1]!;
  const isCollapsed = collapsedColumnGroups.has(targetId);
  return show === 'open' ? !isCollapsed : isCollapsed;
}

/**
 * Resolves visible columns for collapsed column groups while guaranteeing every
 * collapsed group with non-hidden columns keeps at least one anchor column
 * so its header span and reopen toggle remain reachable.
 */
export function resolveVisibleColumnsForGroupState(
  columns: readonly TableColumn[],
  hiddenColumns: ReadonlySet<string>,
  collapsedColumnGroups: ReadonlySet<string>,
  groupConfigs: ReadonlyMap<string, TableColumnGroupConfig>
): TableColumn[] {
  const nonHidden = columns.filter((col) => !hiddenColumns.has(col.key));
  const visible = nonHidden.map((col) =>
    isColumnVisibleForGroupState(col, collapsedColumnGroups, groupConfigs)
  );

  if (collapsedColumnGroups.size > 0) {
    const groupMembers = new Map<string, number[]>();
    nonHidden.forEach((col, idx) => {
      const path = normalizeColumnGroupPath(col.group);
      for (let tier = 0; tier < path.length; tier++) {
        const resolved = resolveGroupConfig(path, tier, groupConfigs);
        let list = groupMembers.get(resolved.id);
        if (!list) {
          list = [];
          groupMembers.set(resolved.id, list);
        }
        if (!list.includes(idx)) list.push(idx);
      }
    });

    for (const collapsedId of collapsedColumnGroups) {
      const members = groupMembers.get(collapsedId);
      if (!members || members.length === 0) continue;
      if (!members.some((idx) => visible[idx])) {
        visible[members[0]!] = true;
      }
    }
  }

  return nonHidden.filter((_, idx) => visible[idx]);
}

/** Builds multi-tier header group spans for consecutive visible columns sharing group prefixes. */
export function buildHeaderGroupTiers(
  visibleCols: TableColumn[],
  getWidth: (col: TableColumn) => number,
  collapsedColumnGroups: ReadonlySet<string>,
  groupConfigs: ReadonlyMap<string, TableColumnGroupConfig>
): HeaderGroupSpan[][] {
  if (visibleCols.length === 0) return [];
  const paths = visibleCols.map((col) => normalizeColumnGroupPath(col.group));
  const maxDepth = paths.reduce((max, p) => Math.max(max, p.length), 0);
  if (maxDepth === 0) return [];

  const tiers: HeaderGroupSpan[][] = [];
  for (let tier = 0; tier < maxDepth; tier++) {
    const spans: HeaderGroupSpan[] = [];
    let i = 0;
    while (i < visibleCols.length) {
      const startPath = paths[i]!;
      const hasSegment = tier < startPath.length;
      const prefixKey = hasSegment ? startPath.slice(0, tier + 1).join('\0') : '';
      let width = getWidth(visibleCols[i]!);
      let j = i + 1;
      while (j < visibleCols.length) {
        const nextPath = paths[j]!;
        const nextKey = tier < nextPath.length ? nextPath.slice(0, tier + 1).join('\0') : '';
        if (nextKey !== prefixKey) break;
        width += getWidth(visibleCols[j]!);
        j += 1;
      }
      const isLast = j === visibleCols.length;
      if (hasSegment) {
        const resolved = resolveGroupConfig(startPath, tier, groupConfigs);
        const label = resolved.cfg?.label ?? startPath[tier]!;
        spans.push({
          id: resolved.id,
          label,
          width,
          isLast,
          collapsible: Boolean(resolved.cfg?.collapsible),
          collapsed: collapsedColumnGroups.has(resolved.id),
        });
      } else {
        spans.push({
          id: '',
          label: '',
          width,
          isLast,
          collapsible: false,
          collapsed: false,
        });
      }
      i = j;
    }
    tiers.push(spans);
  }
  return tiers;
}

/** Enforces column `lockPosition` ('left', 'right', or true) when reordering columns. */
export function enforceColumnLocksOnOrder(
  columns: TableColumn[],
  nextOrder: string[],
  prevOrder: string[]
): string[] {
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const baseOrder = prevOrder.length > 0 ? prevOrder : columns.map((c) => c.key);

  const leftLocked: string[] = [];
  const rightLocked: string[] = [];
  const fixedSlots = new Map<number, string>();
  const movableSet = new Set<string>();

  baseOrder.forEach((key, idx) => {
    const col = byKey.get(key);
    if (!col) return;
    if (col.lockPosition === 'left') leftLocked.push(key);
    else if (col.lockPosition === 'right') rightLocked.push(key);
    else if (col.lockPosition === true) fixedSlots.set(idx, key);
    else movableSet.add(key);
  });

  // Ensure any newly added columns not in prevOrder are included
  for (const col of columns) {
    if (leftLocked.includes(col.key) || rightLocked.includes(col.key)) continue;
    let inFixed = false;
    for (const v of fixedSlots.values()) {
      if (v === col.key) inFixed = true;
    }
    if (!inFixed && !movableSet.has(col.key)) {
      if (col.lockPosition === 'left') leftLocked.push(col.key);
      else if (col.lockPosition === 'right') rightLocked.push(col.key);
      else movableSet.add(col.key);
    }
  }

  const orderedMovables = nextOrder.filter((k) => movableSet.has(k));
  for (const k of movableSet) {
    if (!orderedMovables.includes(k)) orderedMovables.push(k);
  }

  const totalCount = leftLocked.length + rightLocked.length + fixedSlots.size + orderedMovables.length;
  const result = new Array<string>(totalCount).fill('');

  let cursor = 0;
  for (const k of leftLocked) {
    result[cursor++] = k;
  }
  let endCursor = totalCount - rightLocked.length;
  for (const k of rightLocked) {
    result[endCursor++] = k;
  }

  for (const [slotIdx, k] of fixedSlots.entries()) {
    const clampedIdx = Math.max(leftLocked.length, Math.min(totalCount - rightLocked.length - 1, slotIdx));
    if (!result[clampedIdx]) {
      result[clampedIdx] = k;
    } else {
      for (let s = leftLocked.length; s < totalCount - rightLocked.length; s++) {
        if (!result[s]) {
          result[s] = k;
          break;
        }
      }
    }
  }

  let movIdx = 0;
  for (let s = 0; s < totalCount && movIdx < orderedMovables.length; s++) {
    if (!result[s]) {
      result[s] = orderedMovables[movIdx++]!;
    }
  }

  return result.filter(Boolean);
}

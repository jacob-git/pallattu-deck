import type { FindDataRowByKey } from './cell-range.js';
import { isColumnEditable } from './edit-engine.js';
import { getTableCellValue, getTableRowKey, type DisplayRow } from './row-model.js';
import type {
  TableCellChange,
  TableCellRange,
  TableColumn,
  TableOptions,
} from './types.js';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const NUMBERED_LABEL_RE = /^(.*?)(\d+)([^0-9]*)$/;
const MS_PER_DAY = 86_400_000;

function parseIsoDateUtcMs(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt.getTime();
}

function formatUtcDateIso(ms: number): string {
  const dt = new Date(ms);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseNumberedLabel(value: unknown): { prefix: string; num: number; rawDigits: string; suffix: string } | null {
  if (typeof value !== 'string') return null;
  const match = NUMBERED_LABEL_RE.exec(value);
  if (!match) return null;
  const rawDigits = match[2]!;
  const num = Number(rawDigits);
  if (!Number.isSafeInteger(num)) return null;
  return {
    prefix: match[1]!,
    num,
    rawDigits,
    suffix: match[3]!,
  };
}

/**
 * Generates continuation values from a seed sequence for smart fill-handle drags.
 * Supports linear numeric sequences, ISO YYYY-MM-DD date progressions,
 * numbered labels (e.g. "Item 01", "Q1"), and repeating pattern fallback.
 */
export function computeFillSeriesValues(
  seedValues: unknown[],
  targetCount: number,
  direction: 1 | -1 = 1
): unknown[] {
  if (seedValues.length === 0 || targetCount <= 0) return [];

  // 1. Numeric progression
  if (seedValues.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    const nums = seedValues as number[];
    if (nums.length === 1) {
      return Array.from({ length: targetCount }, () => nums[0]!);
    }
    const step = nums[1]! - nums[0]!;
    let isLinear = true;
    for (let i = 2; i < nums.length; i++) {
      if (Math.abs(nums[i]! - nums[i - 1]! - step) > 1e-9) {
        isLinear = false;
        break;
      }
    }
    if (isLinear) {
      const edge = direction === 1 ? nums[nums.length - 1]! : nums[0]!;
      const out: number[] = [];
      for (let i = 1; i <= targetCount; i++) {
        const next = edge + step * i * direction;
        out.push(Number(next.toPrecision(12)));
      }
      return out;
    }
  }

  // 2. ISO date progression (YYYY-MM-DD)
  const parsedDates = seedValues.map(parseIsoDateUtcMs);
  if (parsedDates.every((ms): ms is number => ms !== null)) {
    if (parsedDates.length === 1) {
      const base = parsedDates[0]!;
      return Array.from({ length: targetCount }, (_, i) =>
        formatUtcDateIso(base + (i + 1) * direction * MS_PER_DAY)
      );
    }
    const stepDays = Math.round((parsedDates[1]! - parsedDates[0]!) / MS_PER_DAY);
    let constantDelta = (parsedDates[1]! - parsedDates[0]!) % MS_PER_DAY === 0;
    for (let i = 2; i < parsedDates.length && constantDelta; i++) {
      const delta = parsedDates[i]! - parsedDates[i - 1]!;
      if (delta !== stepDays * MS_PER_DAY) {
        constantDelta = false;
      }
    }
    if (constantDelta) {
      const edge = direction === 1 ? parsedDates[parsedDates.length - 1]! : parsedDates[0]!;
      return Array.from({ length: targetCount }, (_, i) =>
        formatUtcDateIso(edge + stepDays * (i + 1) * direction * MS_PER_DAY)
      );
    }
  }

  // 3. Numbered label progression (e.g. "Q1", "Item 001")
  const parsedLabels = seedValues.map(parseNumberedLabel);
  if (parsedLabels.every((p): p is NonNullable<typeof p> => p !== null)) {
    const first = parsedLabels[0]!;
    const sameAffixes = parsedLabels.every(
      (p) => p.prefix === first.prefix && p.suffix === first.suffix
    );
    if (sameAffixes) {
      const padWidth = parsedLabels.reduce((maxW, p) => {
        if (p.rawDigits.length > 1 && p.rawDigits.startsWith('0')) {
          return Math.max(maxW, p.rawDigits.length);
        }
        return maxW;
      }, 0);
      let step = 1;
      let constantStep = true;
      if (parsedLabels.length >= 2) {
        step = parsedLabels[1]!.num - parsedLabels[0]!.num;
        for (let i = 2; i < parsedLabels.length; i++) {
          if (parsedLabels[i]!.num - parsedLabels[i - 1]!.num !== step) {
            constantStep = false;
            break;
          }
        }
      }
      if (constantStep) {
        const edge = direction === 1 ? parsedLabels[parsedLabels.length - 1]!.num : parsedLabels[0]!.num;
        return Array.from({ length: targetCount }, (_, i) => {
          const val = edge + step * (i + 1) * direction;
          const digits =
            val >= 0 && padWidth > 0 ? String(val).padStart(padWidth, '0') : String(val);
          return `${first.prefix}${digits}${first.suffix}`;
        });
      }
    }
  }

  // 4. Fallback: cycle seeds
  const len = seedValues.length;
  return Array.from({ length: targetCount }, (_, i) => {
    const idx = direction === 1 ? i % len : (len - 1 - (i % len) + len) % len;
    return seedValues[idx];
  });
}

export function buildSmartFillChanges(params: {
  sourceRange: TableCellRange;
  targetRange: TableCellRange;
  visibleCols: TableColumn[];
  displayRows: DisplayRow[];
  options: TableOptions;
  findDataRowByKey: FindDataRowByKey;
}): TableCellChange[] {
  const { sourceRange, targetRange, visibleCols, displayRows, options, findDataRowByKey } = params;
  const colIndexByKey = new Map(visibleCols.map((c, idx) => [c.key, idx]));
  const dataDisplayIndices: number[] = [];
  const rowKeyToDataIdx = new Map<string, number>();

  for (let i = 0; i < displayRows.length; i++) {
    const entry = displayRows[i]!;
    if (entry.kind === 'data') {
      const rk = getTableRowKey(options, entry.row, entry.dataIndex);
      rowKeyToDataIdx.set(rk, dataDisplayIndices.length);
      dataDisplayIndices.push(i);
    }
  }

  const sr1 = rowKeyToDataIdx.get(sourceRange.start.rowKey) ?? -1;
  const sr2 = rowKeyToDataIdx.get(sourceRange.end.rowKey) ?? -1;
  const sc1 = colIndexByKey.get(sourceRange.start.columnKey) ?? -1;
  const sc2 = colIndexByKey.get(sourceRange.end.columnKey) ?? -1;
  const tr1 = rowKeyToDataIdx.get(targetRange.start.rowKey) ?? -1;
  const tr2 = rowKeyToDataIdx.get(targetRange.end.rowKey) ?? -1;
  const tc1 = colIndexByKey.get(targetRange.start.columnKey) ?? -1;
  const tc2 = colIndexByKey.get(targetRange.end.columnKey) ?? -1;

  if (
    sr1 === -1 || sr2 === -1 || sc1 === -1 || sc2 === -1 ||
    tr1 === -1 || tr2 === -1 || tc1 === -1 || tc2 === -1
  ) {
    return [];
  }

  const srMin = Math.min(sr1, sr2);
  const srMax = Math.max(sr1, sr2);
  const scMin = Math.min(sc1, sc2);
  const scMax = Math.max(sc1, sc2);
  const trMin = Math.min(tr1, tr2);
  const trMax = Math.max(tr1, tr2);
  const tcMin = Math.min(tc1, tc2);
  const tcMax = Math.max(tc1, tc2);

  const changes: TableCellChange[] = [];
  const applyTargetCell = (dataRowPos: number, colPos: number, nextValue: unknown) => {
    const displayEntry = displayRows[dataDisplayIndices[dataRowPos]!];
    const col = visibleCols[colPos];
    if (!displayEntry || displayEntry.kind !== 'data' || !col) return;
    const rowKey = getTableRowKey(options, displayEntry.row, displayEntry.dataIndex);
    const entry = findDataRowByKey(rowKey);
    const row = entry?.row ?? displayEntry.row;
    const rowIndex = entry?.index ?? displayEntry.dataIndex;
    if (!isColumnEditable(options, col, row)) return;
    const prevValue = getTableCellValue(row, col);
    const err = col.validate?.(nextValue, {
      value: prevValue,
      row,
      rowKey,
      column: col,
      rowIndex,
    });
    if (err) return;
    if (prevValue !== nextValue) {
      changes.push({
        rowKey,
        columnKey: col.key,
        previousValue: prevValue,
        nextValue,
        row,
      });
    }
  };

  const readSeedCell = (dataRowPos: number, colPos: number): unknown => {
    const displayEntry = displayRows[dataDisplayIndices[dataRowPos]!];
    const col = visibleCols[colPos];
    if (!displayEntry || displayEntry.kind !== 'data' || !col) return undefined;
    const rowKey = getTableRowKey(options, displayEntry.row, displayEntry.dataIndex);
    const entry = findDataRowByKey(rowKey);
    return getTableCellValue(entry?.row ?? displayEntry.row, col);
  };

  const verticalDelta = Math.max(trMax - srMax, srMin - trMin);
  const horizontalDelta = Math.max(tcMax - scMax, scMin - tcMin);

  if (verticalDelta >= horizontalDelta && verticalDelta > 0) {
    const downCount = trMax - srMax;
    const upCount = srMin - trMin;
    for (let c = scMin; c <= scMax; c++) {
      const seeds: unknown[] = [];
      for (let r = srMin; r <= srMax; r++) {
        seeds.push(readSeedCell(r, c));
      }
      if (downCount > 0) {
        const generated = computeFillSeriesValues(seeds, downCount, 1);
        for (let i = 0; i < generated.length; i++) {
          applyTargetCell(srMax + 1 + i, c, generated[i]);
        }
      }
      if (upCount > 0) {
        const generated = computeFillSeriesValues(seeds, upCount, -1);
        for (let i = 0; i < generated.length; i++) {
          applyTargetCell(srMin - 1 - i, c, generated[i]);
        }
      }
    }
    return changes;
  }

  if (horizontalDelta > 0) {
    const rightCount = tcMax - scMax;
    const leftCount = scMin - tcMin;
    for (let r = srMin; r <= srMax; r++) {
      const seeds: unknown[] = [];
      for (let c = scMin; c <= scMax; c++) {
        seeds.push(readSeedCell(r, c));
      }
      if (rightCount > 0) {
        const generated = computeFillSeriesValues(seeds, rightCount, 1);
        for (let i = 0; i < generated.length; i++) {
          applyTargetCell(r, scMax + 1 + i, generated[i]);
        }
      }
      if (leftCount > 0) {
        const generated = computeFillSeriesValues(seeds, leftCount, -1);
        for (let i = 0; i < generated.length; i++) {
          applyTargetCell(r, scMin - 1 - i, generated[i]);
        }
      }
    }
  }

  return changes;
}

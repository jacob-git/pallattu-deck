import { clampViewport, isFullViewport } from './exploration.js';
import { resolveDatumPointKey } from './point-selection.js';
import type {
  ChartDatum,
  ChartViewport,
  ChartViewportStreamPolicy,
} from './types.js';

export interface AppendBoundedResult {
  data: ChartDatum[];
  appendedCount: number;
  evictedCount: number;
}

export function appendBoundedPoints(
  current: readonly ChartDatum[],
  incoming: ChartDatum | readonly ChartDatum[],
  maxPoints?: number
): AppendBoundedResult {
  const incomingList = Array.isArray(incoming)
    ? incoming.slice()
    : [incoming as ChartDatum];
  if (incomingList.length === 0) {
    return {
      data: current.slice(),
      appendedCount: 0,
      evictedCount: 0,
    };
  }

  const combined = current.concat(incomingList);
  const cap =
    typeof maxPoints === 'number' && Number.isFinite(maxPoints) && maxPoints >= 1
      ? Math.floor(maxPoints)
      : null;

  if (cap !== null && combined.length > cap) {
    const evictedCount = combined.length - cap;
    return {
      data: combined.slice(evictedCount),
      appendedCount: incomingList.length,
      evictedCount,
    };
  }

  return {
    data: combined,
    appendedCount: incomingList.length,
    evictedCount: 0,
  };
}

export interface PatchLatestResult {
  data: ChartDatum[];
  updated: boolean;
  latest: ChartDatum | null;
}

export function patchLatestDatum(
  current: readonly ChartDatum[],
  patch: Partial<ChartDatum> | ((latest: ChartDatum) => ChartDatum),
  options?: { xField?: string; matchX?: unknown }
): PatchLatestResult {
  if (current.length === 0) {
    return { data: [], updated: false, latest: null };
  }

  const prevLatest = current[current.length - 1]!;
  if (
    options?.matchX !== undefined &&
    options.xField &&
    prevLatest[options.xField] !== options.matchX
  ) {
    return {
      data: current.slice(),
      updated: false,
      latest: prevLatest,
    };
  }

  const nextLatest =
    typeof patch === 'function'
      ? patch({ ...prevLatest })
      : { ...prevLatest, ...patch };
  const nextData = current.slice();
  nextData[nextData.length - 1] = nextLatest;

  return {
    data: nextData,
    updated: true,
    latest: nextLatest,
  };
}

export interface ReconcileViewportResult {
  viewport: ChartViewport;
  adjusted: boolean;
}

export function reconcileViewportOnAppend(
  viewport: ChartViewport,
  prevLen: number,
  appendedCount: number,
  evictedCount: number,
  policy: ChartViewportStreamPolicy = 'follow'
): ReconcileViewportResult {
  if (appendedCount === 0 && evictedCount === 0) {
    return { viewport: { ...viewport }, adjusted: false };
  }
  if (isFullViewport(viewport) || prevLen <= 1) {
    return { viewport: { ...viewport }, adjusted: false };
  }

  const nextLen = prevLen + appendedCount - evictedCount;
  if (nextLen <= 1) {
    return { viewport: { start: 0, end: 1 }, adjusted: true };
  }

  const span = Math.max(0.05, viewport.end - viewport.start);
  let next: ChartViewport;

  if (policy === 'follow' && viewport.end >= 0.9999) {
    next = clampViewport({ start: 1 - span, end: 1 });
  } else {
    const prevMaxIdx = prevLen - 1;
    const prevStartIdx = viewport.start * prevMaxIdx;
    const prevEndIdx = viewport.end * prevMaxIdx;
    const shiftedStart = prevStartIdx - evictedCount;
    const shiftedEnd = prevEndIdx - evictedCount;

    if (shiftedEnd <= 0) {
      next = clampViewport({ start: 0, end: Math.min(1, span) });
    } else {
      const nextMaxIdx = nextLen - 1;
      const clampedStart = Math.max(0, shiftedStart);
      const clampedEnd = Math.min(nextMaxIdx, Math.max(clampedStart + 0.05 * nextMaxIdx, shiftedEnd));
      next = clampViewport({
        start: clampedStart / nextMaxIdx,
        end: clampedEnd / nextMaxIdx,
      });
    }
  }

  const adjusted =
    Math.abs(next.start - viewport.start) > 1e-6 ||
    Math.abs(next.end - viewport.end) > 1e-6;

  return { viewport: next, adjusted };
}

export interface ReconcileSelectionInput {
  nextData: readonly ChartDatum[];
  evictedCount: number;
  xField?: string;
  keyField?: string;
  selectedCategory: unknown;
  selectedRange: { start: unknown; end: unknown } | null;
  selectedPointKeys: ReadonlySet<string>;
}

export interface ReconcileSelectionResult {
  selectedCategory: unknown;
  selectedRange: { start: unknown; end: unknown } | null;
  selectedPointKeys: Set<string>;
  categoryChanged: boolean;
  rangeChanged: boolean;
  pointSelectionChanged: boolean;
  selectionChanged: boolean;
}

export function reconcileSelectionOnAppend(
  input: ReconcileSelectionInput
): ReconcileSelectionResult {
  const {
    nextData,
    evictedCount,
    xField,
    keyField,
    selectedCategory,
    selectedRange,
    selectedPointKeys,
  } = input;

  let nextCategory = selectedCategory;
  let categoryChanged = false;
  if (selectedCategory !== undefined) {
    const stillPresent = xField
      ? nextData.some((row) => row[xField] === selectedCategory)
      : nextData.length > 0;
    if (!stillPresent) {
      nextCategory = undefined;
      categoryChanged = true;
    }
  }

  let nextRange = selectedRange ? { ...selectedRange } : null;
  let rangeChanged = false;
  if (nextRange) {
    if (!xField) {
      const shiftedStart =
        typeof nextRange.start === 'number' ? nextRange.start - evictedCount : nextRange.start;
      const shiftedEnd =
        typeof nextRange.end === 'number' ? nextRange.end - evictedCount : nextRange.end;
      if (typeof shiftedEnd === 'number' && shiftedEnd < 0) {
        nextRange = null;
        rangeChanged = true;
      } else {
        const clampedStart =
          typeof shiftedStart === 'number' ? Math.max(0, shiftedStart) : shiftedStart;
        const clampedEnd =
          typeof shiftedEnd === 'number'
            ? Math.min(Math.max(0, nextData.length - 1), shiftedEnd)
            : shiftedEnd;
        if (clampedStart !== nextRange.start || clampedEnd !== nextRange.end) {
          nextRange = { start: clampedStart, end: clampedEnd };
          rangeChanged = true;
        }
      }
    } else {
      const startPresent = nextData.some((row) => row[xField] === nextRange!.start);
      const endPresent = nextData.some((row) => row[xField] === nextRange!.end);
      if (!endPresent && !startPresent) {
        nextRange = null;
        rangeChanged = true;
      } else if (!startPresent && nextData.length > 0) {
        nextRange = { start: nextData[0]![xField], end: nextRange.end };
        rangeChanged = true;
      }
    }
  }

  const nextPointKeys = new Set<string>();
  let pointSelectionChanged = false;
  if (selectedPointKeys.size > 0) {
    if (keyField) {
      const validKeys = new Set<string>();
      for (let i = 0; i < nextData.length; i++) {
        validKeys.add(resolveDatumPointKey(nextData[i]!, i, keyField));
      }
      for (const k of selectedPointKeys) {
        if (validKeys.has(k)) {
          nextPointKeys.add(k);
        } else {
          pointSelectionChanged = true;
        }
      }
    } else {
      for (const k of selectedPointKeys) {
        const idx = Number(k);
        if (Number.isInteger(idx)) {
          const shifted = idx - evictedCount;
          if (shifted >= 0 && shifted < nextData.length) {
            nextPointKeys.add(String(shifted));
            if (shifted !== idx) pointSelectionChanged = true;
          } else {
            pointSelectionChanged = true;
          }
        } else {
          pointSelectionChanged = true;
        }
      }
    }
  }

  return {
    selectedCategory: nextCategory,
    selectedRange: nextRange,
    selectedPointKeys: nextPointKeys,
    categoryChanged,
    rangeChanged,
    pointSelectionChanged,
    selectionChanged: categoryChanged || rangeChanged || pointSelectionChanged,
  };
}

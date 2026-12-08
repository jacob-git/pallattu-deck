import { parseNumericOrNull } from './scales.js';
import type { ChartDatum, ChartOptions, TreemapColorScale } from './types.js';

export interface TreemapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TreemapNode {
  id: string;
  name: string;
  path: string[];
  depth: number;
  value: number;
  colorValue: number | null;
  colorWeight: number;
  shareOfRoot: number;
  shareOfParent: number;
  datum: ChartDatum;
  records: ChartDatum[];
  children: TreemapNode[];
}

export interface TreemapHierarchySummary {
  root: TreemapNode;
  groups: TreemapNode[];
  leaves: TreemapNode[];
  hierarchyFields: string[];
  sizeField: string;
  colorField?: string;
  colorDomain: [number, number];
  skippedNonPositiveCount: number;
}

export interface TreemapPlacedGroup {
  node: TreemapNode;
  rect: TreemapRect;
  headerHeight: number;
  groupIndex: number;
}

export interface TreemapPlacedLeaf {
  node: TreemapNode;
  rect: TreemapRect;
  groupIndex: number;
  parentNode: TreemapNode | null;
}

export interface TreemapLayoutResult {
  hierarchy: TreemapHierarchySummary;
  groups: TreemapPlacedGroup[];
  leaves: TreemapPlacedLeaf[];
  plotRect: TreemapRect;
  legendRect: TreemapRect | null;
}

function resolveHierarchyFields(options: ChartOptions): string[] {
  const configured = options.treemap?.hierarchyFields?.filter(
    (f): f is string => typeof f === 'string' && f.trim() !== ''
  );
  if (configured && configured.length > 0) {
    return configured.slice();
  }
  if (options.xField && options.xField.trim() !== '') {
    return [options.xField];
  }
  return ['category'];
}

export function buildTreemapHierarchy(
  data: readonly ChartDatum[],
  options: ChartOptions
): TreemapHierarchySummary {
  const hierarchyFields = resolveHierarchyFields(options);
  const sizeField =
    options.treemap?.sizeField ??
    options.sizeField ??
    options.yField ??
    options.series?.[0]?.key ??
    '';
  const colorField = options.treemap?.colorField ?? options.valueField;

  interface MutableNode {
    id: string;
    name: string;
    path: string[];
    depth: number;
    value: number;
    colorWeightedSum: number;
    colorWeight: number;
    datum: ChartDatum | null;
    records: ChartDatum[];
    childMap: Map<string, MutableNode>;
  }

  const root: MutableNode = {
    id: 'root',
    name: 'Total',
    path: [],
    depth: 0,
    value: 0,
    colorWeightedSum: 0,
    colorWeight: 0,
    datum: null,
    records: [],
    childMap: new Map(),
  };

  let skippedNonPositiveCount = 0;

  for (const row of data) {
    const rawSize = sizeField ? parseNumericOrNull(row[sizeField]) : null;
    if (rawSize === null || !Number.isFinite(rawSize) || rawSize <= 0) {
      skippedNonPositiveCount += 1;
      continue;
    }

    const pathParts = hierarchyFields.map((field) => {
      const v = row[field];
      return v === undefined || v === null || String(v).trim() === ''
        ? 'Uncategorized'
        : String(v);
    });

    const colorNum = colorField ? parseNumericOrNull(row[colorField]) : null;
    let cursor = root;
    for (let d = 0; d < pathParts.length; d++) {
      const part = pathParts[d]!;
      const nextPath = pathParts.slice(0, d + 1);
      const id = nextPath.join(' / ');
      let child = cursor.childMap.get(part);
      if (!child) {
        child = {
          id,
          name: part,
          path: nextPath,
          depth: d + 1,
          value: 0,
          colorWeightedSum: 0,
          colorWeight: 0,
          datum: null,
          records: [],
          childMap: new Map(),
        };
        cursor.childMap.set(part, child);
      }
      if (d === pathParts.length - 1) {
        child.value += rawSize;
        if (colorNum !== null && Number.isFinite(colorNum)) {
          child.colorWeightedSum += colorNum * rawSize;
          child.colorWeight += rawSize;
        }
        if (!child.datum) child.datum = row;
        child.records.push(row);
      }
      cursor = child;
    }
  }

  const leaves: TreemapNode[] = [];

  const finalize = (m: MutableNode, parentTotal: number, rootTotalRef: { value: number }): TreemapNode => {
    const rawChildren = Array.from(m.childMap.values());
    if (rawChildren.length === 0) {
      const colorValue =
        m.colorWeight > 0 ? m.colorWeightedSum / m.colorWeight : null;
      const node: TreemapNode = {
        id: m.id,
        name: m.name,
        path: m.path,
        depth: m.depth,
        value: m.value,
        colorValue,
        colorWeight: m.colorWeight,
        shareOfRoot: rootTotalRef.value > 0 ? m.value / rootTotalRef.value : 0,
        shareOfParent: parentTotal > 0 ? m.value / parentTotal : 0,
        datum: m.datum ?? {},
        records: m.records.slice(),
        children: [],
      };
      if (m.depth > 0) {
        leaves.push(node);
      }
      return node;
    }

    // First reconcile total values bottom-up
    const computeSum = (node: MutableNode): number => {
      if (node.childMap.size === 0) return node.value;
      let sum = 0;
      for (const ch of node.childMap.values()) {
        sum += computeSum(ch);
      }
      node.value = sum;
      return sum;
    };

    if (m.depth === 0) {
      rootTotalRef.value = computeSum(m);
    }

    const sortedMutable = rawChildren.slice().sort((a, b) => b.value - a.value);
    const finalizedChildren = sortedMutable.map((ch) =>
      finalize(ch, m.value, rootTotalRef)
    );

    const aggValue = finalizedChildren.reduce((s, ch) => s + ch.value, 0);
    let aggColorWeighted = 0;
    let aggColorWeight = 0;
    const aggRecords: ChartDatum[] = [];
    for (const ch of finalizedChildren) {
      if (ch.colorValue !== null && ch.colorWeight > 0) {
        aggColorWeighted += ch.colorValue * ch.colorWeight;
        aggColorWeight += ch.colorWeight;
      }
      aggRecords.push(...ch.records);
    }

    const colorValue =
      aggColorWeight > 0 ? aggColorWeighted / aggColorWeight : null;

    return {
      id: m.id,
      name: m.name,
      path: m.path,
      depth: m.depth,
      value: aggValue,
      colorValue,
      colorWeight: aggColorWeight,
      shareOfRoot: rootTotalRef.value > 0 ? aggValue / rootTotalRef.value : 0,
      shareOfParent: parentTotal > 0 ? aggValue / parentTotal : 1,
      datum: finalizedChildren[0]?.datum ?? {},
      records: aggRecords,
      children: finalizedChildren,
    };
  };

  const finalRoot = finalize(root, 0, { value: 0 });
  const groups = hierarchyFields.length >= 2 ? finalRoot.children : [];

  let colorDomain: [number, number] = [0, 1];
  const explicitDomain = options.treemap?.colorDomain;
  if (
    explicitDomain &&
    explicitDomain.length === 2 &&
    Number.isFinite(explicitDomain[0]) &&
    Number.isFinite(explicitDomain[1]) &&
    explicitDomain[1] > explicitDomain[0]
  ) {
    colorDomain = [explicitDomain[0], explicitDomain[1]];
  } else if (colorField) {
    const colorVals = leaves
      .map((l) => l.colorValue)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    if (colorVals.length > 0) {
      let cMin = Math.min(...colorVals);
      let cMax = Math.max(...colorVals);
      if (cMin === cMax) {
        cMin -= 0.05;
        cMax += 0.05;
      }
      colorDomain = [cMin, cMax];
    }
  }

  return {
    root: finalRoot,
    groups,
    leaves,
    hierarchyFields,
    sizeField,
    colorField,
    colorDomain,
    skippedNonPositiveCount,
  };
}

function worstAspectRatio(rowAreas: readonly number[], sideLength: number): number {
  if (rowAreas.length === 0 || sideLength <= 0) return Infinity;
  let sum = 0;
  let minA = Infinity;
  let maxA = -Infinity;
  for (let i = 0; i < rowAreas.length; i++) {
    const a = rowAreas[i]!;
    sum += a;
    if (a < minA) minA = a;
    if (a > maxA) maxA = a;
  }
  if (sum <= 0 || minA <= 0) return Infinity;
  const sideSq = sideLength * sideLength;
  const sumSq = sum * sum;
  return Math.max((sideSq * maxA) / sumSq, sumSq / (sideSq * minA));
}

export function squarifyRects(
  weights: readonly number[],
  rect: TreemapRect
): TreemapRect[] {
  const n = weights.length;
  if (n === 0 || rect.width <= 0 || rect.height <= 0) {
    return weights.map(() => ({ x: rect.x, y: rect.y, width: 0, height: 0 }));
  }

  const indexed = weights.map((w, idx) => ({
    idx,
    weight: Number.isFinite(w) && w > 0 ? w : 0,
  }));
  const positive = indexed.filter((it) => it.weight > 0).sort((a, b) => b.weight - a.weight);
  const results: TreemapRect[] = new Array(n);
  for (const item of indexed) {
    if (item.weight <= 0) {
      results[item.idx] = { x: rect.x, y: rect.y, width: 0, height: 0 };
    }
  }
  if (positive.length === 0) return results;

  const totalWeight = positive.reduce((s, it) => s + it.weight, 0);
  const totalArea = rect.width * rect.height;
  const areas = positive.map((it) => ({
    idx: it.idx,
    area: (it.weight / totalWeight) * totalArea,
  }));

  let rx = rect.x;
  let ry = rect.y;
  let rw = rect.width;
  let rh = rect.height;
  let cursor = 0;

  while (cursor < areas.length) {
    const horizontalStrip = rw < rh;
    const shortSide = Math.max(1e-6, Math.min(rw, rh));
    const row: Array<{ idx: number; area: number }> = [areas[cursor]!];
    const rowAreas: number[] = [areas[cursor]!.area];
    let nextIdx = cursor + 1;

    while (nextIdx < areas.length) {
      const candidateArea = areas[nextIdx]!.area;
      const curWorst = worstAspectRatio(rowAreas, shortSide);
      const nextWorst = worstAspectRatio(rowAreas.concat(candidateArea), shortSide);
      if (nextWorst <= curWorst) {
        row.push(areas[nextIdx]!);
        rowAreas.push(candidateArea);
        nextIdx += 1;
      } else {
        break;
      }
    }

    const rowAreaSum = rowAreas.reduce((s, a) => s + a, 0);
    const isLastRow = nextIdx >= areas.length;

    if (horizontalStrip) {
      const stripH = isLastRow ? rh : Math.min(rh, rowAreaSum / Math.max(1e-6, rw));
      let offsetX = rx;
      for (let i = 0; i < row.length; i++) {
        const isLastItem = i === row.length - 1;
        const w = isLastItem
          ? Math.max(0, rx + rw - offsetX)
          : (row[i]!.area / Math.max(1e-6, rowAreaSum)) * rw;
        results[row[i]!.idx] = {
          x: offsetX,
          y: ry,
          width: Math.max(0, w),
          height: Math.max(0, stripH),
        };
        offsetX += w;
      }
      ry += stripH;
      rh = Math.max(0, rh - stripH);
    } else {
      const stripW = isLastRow ? rw : Math.min(rw, rowAreaSum / Math.max(1e-6, rh));
      let offsetY = ry;
      for (let i = 0; i < row.length; i++) {
        const isLastItem = i === row.length - 1;
        const h = isLastItem
          ? Math.max(0, ry + rh - offsetY)
          : (row[i]!.area / Math.max(1e-6, rowAreaSum)) * rh;
        results[row[i]!.idx] = {
          x: rx,
          y: offsetY,
          width: Math.max(0, stripW),
          height: Math.max(0, h),
        };
        offsetY += h;
      }
      rx += stripW;
      rw = Math.max(0, rw - stripW);
    }

    cursor = nextIdx;
  }

  return results;
}

function insetRect(rect: TreemapRect, pad: number): TreemapRect {
  const safePad = Math.max(0, Math.min(pad, Math.max(0, (Math.min(rect.width, rect.height) - 2) / 2)));
  return {
    x: rect.x + safePad,
    y: rect.y + safePad,
    width: Math.max(0, rect.width - safePad * 2),
    height: Math.max(0, rect.height - safePad * 2),
  };
}

export function computeTreemapLayout(
  data: readonly ChartDatum[],
  options: ChartOptions,
  bounds: { width: number; height: number }
): TreemapLayoutResult {
  const hierarchy = buildTreemapHierarchy(data, options);
  const hasColorLegend =
    Boolean(hierarchy.colorField) &&
    options.treemap?.showColorLegend !== false &&
    hierarchy.leaves.some((l) => l.colorValue !== null);
  const padOuter = 8;
  const legendH = hasColorLegend ? 32 : 0;

  const plotRect: TreemapRect = {
    x: padOuter,
    y: padOuter,
    width: Math.max(40, bounds.width - padOuter * 2),
    height: Math.max(40, bounds.height - padOuter * 2 - legendH),
  };

  const legendRect: TreemapRect | null = hasColorLegend
    ? {
        x: padOuter,
        y: plotRect.y + plotRect.height + 8,
        width: plotRect.width,
        height: 20,
      }
    : null;

  const tilePadding =
    typeof options.treemap?.tilePadding === 'number' && Number.isFinite(options.treemap.tilePadding)
      ? Math.max(0, Math.min(10, options.treemap.tilePadding))
      : 3;
  const showHeaders = options.treemap?.showGroupHeaders !== false;

  const groups: TreemapPlacedGroup[] = [];
  const placedLeaves: TreemapPlacedLeaf[] = [];

  if (hierarchy.leaves.length === 0 || hierarchy.root.value <= 0) {
    return { hierarchy, groups, leaves: placedLeaves, plotRect, legendRect };
  }

  if (hierarchy.hierarchyFields.length >= 2 && hierarchy.groups.length > 0) {
    const groupWeights = hierarchy.groups.map((grp) => grp.value);
    const groupRects = squarifyRects(groupWeights, plotRect);
    const groupGap = hierarchy.groups.length > 1 ? 3 : 0;

    const placeChildrenRecursively = (
      node: TreemapNode,
      rect: TreemapRect,
      groupIndex: number,
      topGroup: TreemapNode
    ) => {
      if (node.children.length === 0) {
        placedLeaves.push({
          node,
          rect: insetRect(rect, Math.max(1, tilePadding / 2)),
          groupIndex,
          parentNode: topGroup,
        });
        return;
      }
      const childRects = squarifyRects(
        node.children.map((ch) => ch.value),
        rect
      );
      node.children.forEach((child, idx) => {
        placeChildrenRecursively(child, childRects[idx]!, groupIndex, topGroup);
      });
    };

    hierarchy.groups.forEach((group, gIdx) => {
      const outerRect = insetRect(groupRects[gIdx]!, groupGap);
      const headerHeight =
        showHeaders && outerRect.height >= 42 && outerRect.width >= 60 ? 20 : 0;
      groups.push({
        node: group,
        rect: outerRect,
        headerHeight,
        groupIndex: gIdx,
      });

      const innerRect: TreemapRect = insetRect(
        {
          x: outerRect.x,
          y: outerRect.y + headerHeight,
          width: outerRect.width,
          height: Math.max(0, outerRect.height - headerHeight),
        },
        Math.max(1, tilePadding / 2)
      );

      placeChildrenRecursively(group, innerRect, gIdx, group);
    });
  } else {
    const leafNodes = hierarchy.root.children.length > 0 ? hierarchy.root.children : hierarchy.leaves;
    const leafRects = squarifyRects(
      leafNodes.map((n) => n.value),
      plotRect
    );
    leafNodes.forEach((leaf, idx) => {
      placedLeaves.push({
        node: leaf,
        rect: insetRect(leafRects[idx]!, Math.max(1, tilePadding / 2)),
        groupIndex: idx,
        parentNode: null,
      });
    });
  }

  return {
    hierarchy,
    groups,
    leaves: placedLeaves,
    plotRect,
    legendRect,
  };
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return [37, 99, 235];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function getTreemapColorStops(scale: TreemapColorScale = 'diverging'): string[] {
  if (Array.isArray(scale)) {
    return scale.length >= 2 ? scale : ['#dbeafe', '#2563eb'];
  }
  if (scale === 'sequential') {
    return ['#dbeafe', '#2563eb', '#1e3a8a'];
  }
  return ['#dc2626', '#f59e0b', '#059669'];
}

export function resolveTreemapColor(
  value: number | null,
  domain: [number, number],
  scale: TreemapColorScale = 'diverging'
): string {
  if (value === null || !Number.isFinite(value)) return '#64748b';
  const span = domain[1] - domain[0] || 1;
  const t = Math.max(0, Math.min(1, (value - domain[0]) / span));
  const stops = getTreemapColorStops(scale);
  if (stops.length === 2) {
    return lerpHex(stops[0]!, stops[1]!, t);
  }
  if (t <= 0.5) {
    return lerpHex(stops[0]!, stops[1]!, t * 2);
  }
  return lerpHex(stops[1]!, stops[2]!, (t - 0.5) * 2);
}

export function muteTreemapColor(hexColor: string, amount = 0.45): string {
  return lerpHex(hexColor, '#475569', amount);
}

export function getContrastingTextColor(hexColor: string): '#ffffff' | '#0f172a' {
  const [r, g, b] = parseHexRgb(hexColor);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return lum > 0.2 ? '#0f172a' : '#ffffff';
}

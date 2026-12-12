import { describeArcRingPath, polarToCartesian } from './gauge.js';
import {
  buildTreemapHierarchy,
  getContrastingTextColor,
  type TreemapNode,
} from './treemap.js';
import type { ChartDatum, ChartOptions } from './types.js';

export interface SunburstArcItem {
  id: string;
  name: string;
  path: string[];
  depth: number;
  value: number;
  share: number;
  parentShare: number;
  startAngle: number;
  endAngle: number;
  innerRadius: number;
  outerRadius: number;
  pathD: string;
  color: string;
  fillOpacity: number;
  textColor: '#ffffff' | '#0f172a';
  labelX: number;
  labelY: number;
  canLabel: boolean;
  datum: ChartDatum;
  records: ChartDatum[];
}

export interface SunburstRootLegendItem {
  name: string;
  color: string;
  value: number;
}

export interface SunburstLayoutResult {
  cx: number;
  cy: number;
  innerRadius: number;
  outerRadius: number;
  totalValue: number;
  maxDepth: number;
  arcs: SunburstArcItem[];
  rootLegend: SunburstRootLegendItem[];
  hierarchyFields: string[];
}

function getDepthOpacity(depth: number): number {
  if (depth <= 1) return 1;
  return Math.max(0.55, 1 - (depth - 1) * 0.16);
}

/**
 * Computes zero-DOM concentric partition geometry, arc paths, reconciled parent totals,
 * and contrast-checked label coordinates for multi-level sunburst charts.
 */
export function computeSunburstLayout(
  data: readonly ChartDatum[],
  options: ChartOptions,
  width: number,
  height: number,
  palette: readonly string[]
): SunburstLayoutResult {
  const cfg = options.sunburst;
  const hierarchyOpts: ChartOptions = {
    ...options,
    treemap: {
      ...options.treemap,
      hierarchyFields: cfg?.hierarchyFields ?? options.treemap?.hierarchyFields,
      sizeField: cfg?.sizeField ?? options.treemap?.sizeField,
    },
  };

  const hierarchy = buildTreemapHierarchy(data, hierarchyOpts);
  const cx = width / 2;
  const cy = height / 2;
  const outerRadius = Math.max(36, Math.min(width, height) / 2 - 14);
  const ratio =
    typeof cfg?.innerRadiusRatio === 'number' && Number.isFinite(cfg.innerRadiusRatio)
      ? Math.max(0, Math.min(0.5, cfg.innerRadiusRatio))
      : 0.22;
  const innerRadius = Math.round(outerRadius * ratio);
  const padAngle =
    typeof cfg?.padAngle === 'number' && Number.isFinite(cfg.padAngle)
      ? Math.max(0, Math.min(15, cfg.padAngle))
      : 0.6;
  const ringPadding =
    typeof cfg?.ringPadding === 'number' && Number.isFinite(cfg.ringPadding)
      ? Math.max(0, Math.min(20, cfg.ringPadding))
      : 2;

  const totalValue = hierarchy.root.value;
  if (totalValue <= 0 || hierarchy.root.children.length === 0) {
    return {
      cx,
      cy,
      innerRadius,
      outerRadius,
      totalValue: 0,
      maxDepth: 0,
      arcs: [],
      rootLegend: [],
      hierarchyFields: hierarchy.hierarchyFields,
    };
  }

  let maxDepth = 1;
  const findMaxDepth = (node: TreemapNode): void => {
    if (node.depth > maxDepth) maxDepth = node.depth;
    for (const child of node.children) findMaxDepth(child);
  };
  findMaxDepth(hierarchy.root);

  const radialSpan = Math.max(1, outerRadius - innerRadius);
  const gapCount = Math.max(0, maxDepth - 1);
  const minRingThickness = Math.min(4, radialSpan / maxDepth);
  const maxTotalPadding = Math.max(0, radialSpan - maxDepth * minRingThickness);
  const effectiveRingPadding =
    gapCount > 0 ? Math.min(ringPadding, maxTotalPadding / gapCount) : 0;
  const availRadial = Math.max(1, radialSpan - effectiveRingPadding * gapCount);
  const ringThickness = availRadial / maxDepth;

  const arcs: SunburstArcItem[] = [];
  const rootLegend: SunburstRootLegendItem[] = [];

  const placeChildren = (
    children: readonly TreemapNode[],
    startAngle: number,
    endAngle: number,
    parentColor: string | null
  ): void => {
    const parentSpan = endAngle - startAngle;
    const sumVal = children.reduce((acc, c) => acc + c.value, 0);
    if (sumVal <= 0 || parentSpan <= 0.1) return;

    let cursor = startAngle;
    children.forEach((node, idx) => {
      const span = (node.value / sumVal) * parentSpan;
      const effectivePad = children.length > 1 ? Math.min(padAngle, span * 0.25) : 0;
      const a0 = cursor + effectivePad / 2;
      const a1 = cursor + span - effectivePad / 2;
      cursor += span;

      const color =
        parentColor ?? palette[idx % palette.length] ?? '#2563eb';
      if (node.depth === 1) {
        rootLegend.push({ name: node.name, color, value: node.value });
      }

      const rIn = innerRadius + (node.depth - 1) * (ringThickness + effectiveRingPadding);
      const rOut = Math.min(outerRadius, rIn + ringThickness);
      const pathD = describeArcRingPath(cx, cy, rIn, rOut, a0, a1);
      const midAngle = (a0 + a1) / 2;
      const midR = (rIn + rOut) / 2;
      const lblPt = polarToCartesian(cx, cy, midR, midAngle);
      const arcLength = ((a1 - a0) * Math.PI * midR) / 180;
      const canLabel = arcLength >= 32 && ringThickness >= 16;

      arcs.push({
        id: node.id,
        name: node.name,
        path: node.path,
        depth: node.depth,
        value: node.value,
        share: node.shareOfRoot,
        parentShare: node.shareOfParent,
        startAngle: a0,
        endAngle: a1,
        innerRadius: rIn,
        outerRadius: rOut,
        pathD,
        color,
        fillOpacity: getDepthOpacity(node.depth),
        textColor: getContrastingTextColor(color),
        labelX: lblPt.x,
        labelY: lblPt.y,
        canLabel,
        datum: node.datum,
        records: node.records,
      });

      if (node.children.length > 0) {
        placeChildren(node.children, a0, a1, color);
      }
    });
  };

  placeChildren(hierarchy.root.children, -90, 270, null);

  return {
    cx,
    cy,
    innerRadius,
    outerRadius,
    totalValue,
    maxDepth,
    arcs,
    rootLegend,
    hierarchyFields: hierarchy.hierarchyFields,
  };
}

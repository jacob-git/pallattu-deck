import type { ChartDatum, ChartOptions, ChartSankeyOptions } from './types.js';

export interface SankeyNodeLayout {
  name: string;
  column: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  value: number;
  inValue: number;
  outValue: number;
  color: string;
  records: ChartDatum[];
}

export interface SankeyLinkLayout {
  source: string;
  target: string;
  value: number;
  sourceColumn: number;
  targetColumn: number;
  widthPx: number;
  sy0: number;
  sy1: number;
  ty0: number;
  ty1: number;
  ribbonPath: string;
  color: string;
  records: ChartDatum[];
}

export interface SankeyLayoutResult {
  nodes: SankeyNodeLayout[];
  links: SankeyLinkLayout[];
  columnCount: number;
  totalFlow: number;
  droppedCycleLinks: number;
  invalidWeightCount: number;
}

const DEFAULT_COLORS = [
  '#2563eb',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f97316',
];

function breakGraphCycles(
  edges: Array<{ source: string; target: string; value: number; records: ChartDatum[] }>,
  nodeOrder: string[]
): {
  acyclic: Array<{ source: string; target: string; value: number; records: ChartDatum[] }>;
  droppedCycleLinks: number;
} {
  const adj = new Map<string, Set<string>>();
  for (const name of nodeOrder) adj.set(name, new Set());

  const reaches = (start: string, goal: string): boolean => {
    if (start === goal) return true;
    const seen = new Set<string>([start]);
    const queue = [start];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const next of adj.get(cur) ?? []) {
        if (next === goal) return true;
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    return false;
  };

  const acyclic: typeof edges = [];
  let droppedCycleLinks = 0;
  for (const edge of edges) {
    if (edge.source === edge.target || reaches(edge.target, edge.source)) {
      droppedCycleLinks += 1;
      continue;
    }
    adj.get(edge.source)?.add(edge.target);
    acyclic.push(edge);
  }
  return { acyclic, droppedCycleLinks };
}

/** Computes a deterministic multi-stage Sankey layout with crossing minimization and proportional link widths. */
export function computeSankeyLayout(
  data: ChartDatum[],
  options: Pick<ChartOptions, 'xField' | 'yField' | 'valueField' | 'colors'> & {
    sankey?: ChartSankeyOptions;
  },
  width: number,
  height: number
): SankeyLayoutResult {
  const sOpts = options.sankey ?? {};
  const sourceField = sOpts.sourceField ?? options.xField ?? 'source';
  const targetField = sOpts.targetField ?? 'target';
  const valueField = sOpts.valueField ?? options.yField ?? options.valueField ?? 'value';
  const palette = options.colors && options.colors.length > 0 ? options.colors : DEFAULT_COLORS;

  const aggregated = new Map<string, { source: string; target: string; value: number; records: ChartDatum[] }>();
  const nodeOrder: string[] = [];
  const nodeSeen = new Set<string>();
  let invalidWeightCount = 0;

  for (const row of data) {
    const src = String(row[sourceField] ?? '').trim();
    const tgt = String(row[targetField] ?? '').trim();
    const rawVal = Number(row[valueField]);
    if (!src || !tgt || !Number.isFinite(rawVal) || rawVal <= 0) {
      invalidWeightCount += 1;
      continue;
    }
    if (!nodeSeen.has(src)) {
      nodeSeen.add(src);
      nodeOrder.push(src);
    }
    if (!nodeSeen.has(tgt)) {
      nodeSeen.add(tgt);
      nodeOrder.push(tgt);
    }
    const edgeKey = `${src}\0${tgt}`;
    const existing = aggregated.get(edgeKey);
    if (existing) {
      existing.value += rawVal;
      existing.records.push(row);
    } else {
      aggregated.set(edgeKey, { source: src, target: tgt, value: rawVal, records: [row] });
    }
  }

  const { acyclic, droppedCycleLinks } = breakGraphCycles(Array.from(aggregated.values()), nodeOrder);
  if (acyclic.length === 0) {
    return {
      nodes: [],
      links: [],
      columnCount: 0,
      totalFlow: 0,
      droppedCycleLinks,
      invalidWeightCount,
    };
  }

  const stageRankHint = new Map<string, number>();
  sOpts.stageOrder?.forEach((name, idx) => stageRankHint.set(name, idx));

  const outEdges = new Map<string, typeof acyclic>();
  const inEdges = new Map<string, typeof acyclic>();
  const activeNodes = new Set<string>();
  for (const e of acyclic) {
    activeNodes.add(e.source);
    activeNodes.add(e.target);
    const outs = outEdges.get(e.source) ?? [];
    outs.push(e);
    outEdges.set(e.source, outs);
    const ins = inEdges.get(e.target) ?? [];
    ins.push(e);
    inEdges.set(e.target, ins);
  }

  // Assign topological longest-path column depth
  const depth = new Map<string, number>();
  const inDegree = new Map<string, number>();
  for (const n of nodeOrder) {
    if (!activeNodes.has(n)) continue;
    depth.set(n, 0);
    inDegree.set(n, (inEdges.get(n) ?? []).length);
  }
  const queue = Array.from(activeNodes).filter((n) => (inDegree.get(n) ?? 0) === 0);
  while (queue.length > 0) {
    const u = queue.shift()!;
    const uCol = depth.get(u) ?? 0;
    for (const e of outEdges.get(u) ?? []) {
      const candidate = uCol + 1;
      if (candidate > (depth.get(e.target) ?? 0)) {
        depth.set(e.target, candidate);
      }
      const nextIn = (inDegree.get(e.target) ?? 1) - 1;
      inDegree.set(e.target, nextIn);
      if (nextIn === 0) queue.push(e.target);
    }
  }

  let maxCol = 0;
  for (const col of depth.values()) {
    if (col > maxCol) maxCol = col;
  }
  // Snap sinks (nodes with zero outgoing edges) to maxCol if desired only when all edges lead there?
  // Keeping sinks at topological column + optional stageOrder sort inside columns stays honest to stage depth.
  const columns: string[][] = Array.from({ length: maxCol + 1 }, () => []);
  for (const n of nodeOrder) {
    if (!activeNodes.has(n)) continue;
    columns[depth.get(n) ?? 0]!.push(n);
  }
  if (stageRankHint.size > 0) {
    for (const colNodes of columns) {
      colNodes.sort((a, b) => (stageRankHint.get(a) ?? 9999) - (stageRankHint.get(b) ?? 9999));
    }
  }

  const nodeValues = new Map<string, { val: number; inSum: number; outSum: number; records: ChartDatum[] }>();
  for (const n of activeNodes) {
    const ins = inEdges.get(n) ?? [];
    const outs = outEdges.get(n) ?? [];
    const inSum = ins.reduce((s, e) => s + e.value, 0);
    const outSum = outs.reduce((s, e) => s + e.value, 0);
    const recSet = new Set<ChartDatum>();
    for (const e of ins) e.records.forEach((r) => recSet.add(r));
    for (const e of outs) e.records.forEach((r) => recSet.add(r));
    nodeValues.set(n, { val: Math.max(inSum, outSum), inSum, outSum, records: Array.from(recSet) });
  }

  const padX = Math.min(110, Math.max(72, width * 0.16));
  const padTop = 18;
  const padBottom = 18;
  const plotW = Math.max(80, width - padX * 2);
  const plotH = Math.max(80, height - padTop - padBottom);
  const nodeWidth = Math.max(8, Math.min(28, sOpts.nodeWidth ?? 16));
  const nodePadding = Math.max(4, Math.min(28, sOpts.nodePadding ?? 14));

  // Global scale factor ky so link thickness is strictly proportional to link weight across all stages
  let ky = Infinity;
  for (const colNodes of columns) {
    const sumVal = colNodes.reduce((s, n) => s + (nodeValues.get(n)?.val ?? 0), 0);
    const usableH = Math.max(20, plotH - Math.max(0, colNodes.length - 1) * nodePadding);
    if (sumVal > 0) {
      ky = Math.min(ky, usableH / sumVal);
    }
  }
  if (!Number.isFinite(ky)) ky = 1;

  // Barycenter relaxation to reduce crossings across columns
  const nodeYPos = new Map<string, number>();
  const assignInitialY = () => {
    for (const colNodes of columns) {
      let y = padTop;
      for (const n of colNodes) {
        const h = Math.max(4, (nodeValues.get(n)?.val ?? 0) * ky);
        nodeYPos.set(n, y + h / 2);
        y += h + nodePadding;
      }
    }
  };
  assignInitialY();

  for (let pass = 0; pass < 3; pass++) {
    for (let c = 1; c < columns.length; c++) {
      columns[c]!.sort((a, b) => {
        const inA = inEdges.get(a) ?? [];
        const inB = inEdges.get(b) ?? [];
        const avgA = inA.reduce((s, e) => s + (nodeYPos.get(e.source) ?? 0) * e.value, 0) / Math.max(1e-9, inA.reduce((s, e) => s + e.value, 0));
        const avgB = inB.reduce((s, e) => s + (nodeYPos.get(e.source) ?? 0) * e.value, 0) / Math.max(1e-9, inB.reduce((s, e) => s + e.value, 0));
        return avgA - avgB;
      });
      assignInitialY();
    }
    for (let c = columns.length - 2; c >= 0; c--) {
      columns[c]!.sort((a, b) => {
        const outA = outEdges.get(a) ?? [];
        const outB = outEdges.get(b) ?? [];
        const avgA = outA.reduce((s, e) => s + (nodeYPos.get(e.target) ?? 0) * e.value, 0) / Math.max(1e-9, outA.reduce((s, e) => s + e.value, 0));
        const avgB = outB.reduce((s, e) => s + (nodeYPos.get(e.target) ?? 0) * e.value, 0) / Math.max(1e-9, outB.reduce((s, e) => s + e.value, 0));
        return avgA - avgB;
      });
      assignInitialY();
    }
  }

  const colSpacing = columns.length > 1 ? (plotW - nodeWidth) / (columns.length - 1) : 0;
  const nodeMap = new Map<string, SankeyNodeLayout>();
  const nodes: SankeyNodeLayout[] = [];
  let colorIdx = 0;

  columns.forEach((colNodes, cIdx) => {
    const colHeight =
      colNodes.reduce((s, n) => s + Math.max(4, (nodeValues.get(n)?.val ?? 0) * ky), 0) +
      Math.max(0, colNodes.length - 1) * nodePadding;
    let y = padTop + Math.max(0, (plotH - colHeight) / 2);
    const x0 = padX + cIdx * colSpacing;
    const x1 = x0 + nodeWidth;
    for (const name of colNodes) {
      const info = nodeValues.get(name)!;
      const h = Math.max(4, info.val * ky);
      const nodeLayout: SankeyNodeLayout = {
        name,
        column: cIdx,
        x0,
        x1,
        y0: y,
        y1: y + h,
        value: info.val,
        inValue: info.inSum,
        outValue: info.outSum,
        color: palette[colorIdx % palette.length]!,
        records: info.records,
      };
      colorIdx += 1;
      nodeMap.set(name, nodeLayout);
      nodes.push(nodeLayout);
      y += h + nodePadding;
    }
  });

  // Track cumulative ribbon attachment offsets per node
  const outCursor = new Map<string, number>();
  const inCursor = new Map<string, number>();
  for (const n of nodes) {
    outCursor.set(n.name, n.y0);
    inCursor.set(n.name, n.y0);
  }

  // Sort outgoing/incoming links by partner y center for clean ribbon layering
  const sortedEdges = [...acyclic].sort((a, b) => {
    const ay = (nodeMap.get(a.source)!.y0 + nodeMap.get(a.target)!.y0);
    const by = (nodeMap.get(b.source)!.y0 + nodeMap.get(b.target)!.y0);
    return ay - by;
  });

  const links: SankeyLinkLayout[] = sortedEdges.map((edge) => {
    const srcNode = nodeMap.get(edge.source)!;
    const tgtNode = nodeMap.get(edge.target)!;
    const thickness = Math.max(1.5, edge.value * ky);
    const sy0 = outCursor.get(srcNode.name)!;
    const sy1 = sy0 + thickness;
    outCursor.set(srcNode.name, sy1);

    const ty0 = inCursor.get(tgtNode.name)!;
    const ty1 = ty0 + thickness;
    inCursor.set(tgtNode.name, ty1);

    const x0 = srcNode.x1;
    const x1 = tgtNode.x0;
    const mx = (x0 + x1) / 2;
    const ribbonPath = [
      `M ${x0.toFixed(2)} ${sy0.toFixed(2)}`,
      `C ${mx.toFixed(2)} ${sy0.toFixed(2)}, ${mx.toFixed(2)} ${ty0.toFixed(2)}, ${x1.toFixed(2)} ${ty0.toFixed(2)}`,
      `L ${x1.toFixed(2)} ${ty1.toFixed(2)}`,
      `C ${mx.toFixed(2)} ${ty1.toFixed(2)}, ${mx.toFixed(2)} ${sy1.toFixed(2)}, ${x0.toFixed(2)} ${sy1.toFixed(2)}`,
      'Z',
    ].join(' ');

    return {
      source: edge.source,
      target: edge.target,
      value: edge.value,
      sourceColumn: srcNode.column,
      targetColumn: tgtNode.column,
      widthPx: thickness,
      sy0,
      sy1,
      ty0,
      ty1,
      ribbonPath,
      color: srcNode.color,
      records: edge.records,
    };
  });

  const totalFlow = acyclic.reduce((s, e) => s + e.value, 0);
  return {
    nodes,
    links,
    columnCount: columns.length,
    totalFlow,
    droppedCycleLinks,
    invalidWeightCount,
  };
}

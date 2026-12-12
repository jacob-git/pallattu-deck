import { sanitizeFlowColor } from './shapes.js';
import type {
  FlowGitCommitType,
  FlowGitGraph,
  FlowRect,
} from './types.js';
import type { FlowTheme } from './ui-types.js';

export interface GitBranchTrackLayout {
  name: string;
  color: string;
  laneIndex: number;
  labelBox: FlowRect;
  railX1: number;
  railY1: number;
  railX2: number;
  railY2: number;
}

export interface GitCommitLayout {
  id: string;
  branch: string;
  label: string;
  type: FlowGitCommitType;
  tag?: string;
  color: string;
  x: number;
  y: number;
  radius: number;
  labelX: number;
  labelY: number;
  tagBox?: FlowRect;
}

export interface GitEdgeLayout {
  id: string;
  fromId: string;
  toId: string;
  kind: 'parent' | 'merge' | 'cherry-pick';
  color: string;
  svgPath: string;
}

export interface GitGraphLayout {
  orientation: 'LR' | 'TB';
  branches: GitBranchTrackLayout[];
  commits: GitCommitLayout[];
  edges: GitEdgeLayout[];
  bounds: FlowRect;
}

export interface BuildGitGraphSvgOptions {
  theme?: FlowTheme;
  padding?: number;
  title?: string;
}

const DEFAULT_BRANCH_PALETTE = [
  '#2563eb',
  '#0d9488',
  '#d97706',
  '#9333ea',
  '#e11d48',
  '#0284c7',
];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildCubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  horizontal: boolean
): string {
  if (horizontal) {
    if (y1 === y2) return `M ${x1} ${y1} L ${x2} ${y2}`;
    const dx = Math.max(24, Math.abs(x2 - x1) * 0.5);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  }
  if (x1 === x2) return `M ${x1} ${y1} L ${x2} ${y2}`;
  const dy = Math.max(24, Math.abs(y2 - y1) * 0.5);
  return `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;
}

export function layoutGitGraph(graph: FlowGitGraph): GitGraphLayout {
  const rawBranches = graph.branches ?? [];
  const rawCommits = graph.commits ?? [];
  const orientation: 'LR' | 'TB' = graph.orientation === 'TB' ? 'TB' : 'LR';

  if (rawBranches.length === 0) {
    return {
      orientation,
      branches: [],
      commits: [],
      edges: [],
      bounds: { x: 0, y: 0, width: 240, height: 160 },
    };
  }

  const orderedBranches = rawBranches
    .map((branch, idx) => ({ branch, idx }))
    .sort((a, b) => {
      const oa = a.branch.order ?? a.idx;
      const ob = b.branch.order ?? b.idx;
      return oa !== ob ? oa - ob : a.idx - b.idx;
    });

  const horizontal = orientation === 'LR';
  const branchLaneByName = new Map<string, number>();
  const branchColorByName = new Map<string, string>();
  const lastMajorByBranch = new Map<string, number>();

  const headerW = 112;
  const headerH = 28;
  const originX = 28;
  const originY = 44;
  const laneGap = horizontal ? 72 : 148;
  const commitStep = horizontal ? 96 : 78;
  const firstCommitMajor = horizontal ? originX + headerW + 58 : originY + headerH + 54;

  orderedBranches.forEach(({ branch }, laneIdx) => {
    branchLaneByName.set(branch.name, laneIdx);
    const safeColor = sanitizeFlowColor(branch.color) ?? DEFAULT_BRANCH_PALETTE[laneIdx % DEFAULT_BRANCH_PALETTE.length]!;
    branchColorByName.set(branch.name, safeColor);
    lastMajorByBranch.set(branch.name, firstCommitMajor);
  });

  const commitPosById = new Map<string, { x: number; y: number; branch: string; major: number }>();
  const commitLayouts: GitCommitLayout[] = [];
  const edgeLayouts: GitEdgeLayout[] = [];

  for (let i = 0; i < rawCommits.length; i++) {
    const commit = rawCommits[i]!;
    const laneIdx = branchLaneByName.get(commit.branch) ?? 0;
    const color = branchColorByName.get(commit.branch) ?? DEFAULT_BRANCH_PALETTE[0]!;
    const major = firstCommitMajor + i * commitStep;
    const minor = horizontal ? originY + laneIdx * laneGap + headerH / 2 : originX + laneIdx * laneGap + headerW / 2;
    const x = horizontal ? major : minor;
    const y = horizontal ? minor : major;
    const type: FlowGitCommitType = commit.type ?? 'normal';
    const radius = type === 'highlight' ? 11 : 9;
    const displayLabel = commit.label ?? commit.id;

    lastMajorByBranch.set(commit.branch, major + 24);
    commitPosById.set(commit.id, { x, y, branch: commit.branch, major });

    let tagBox: FlowRect | undefined;
    if (commit.tag) {
      const tw = Math.max(46, Math.min(148, commit.tag.length * 6.8 + 16));
      const th = 20;
      tagBox = horizontal
        ? { x: x - tw / 2, y: y - radius - 26, width: tw, height: th }
        : { x: x + radius + 12, y: y - th - 4, width: tw, height: th };
    }

    commitLayouts.push({
      id: commit.id,
      branch: commit.branch,
      label: displayLabel,
      type,
      ...(commit.tag ? { tag: commit.tag } : {}),
      color,
      x,
      y,
      radius,
      labelX: horizontal ? x : x - radius - 10,
      labelY: horizontal ? y + radius + 16 : y + 4,
      ...(tagBox ? { tagBox } : {}),
    });

    const parents = commit.parents ?? [];
    parents.forEach((parentId, pIdx) => {
      const parentPos = commitPosById.get(parentId);
      if (!parentPos) return;
      const isMerge = pIdx > 0;
      const edgeColor = isMerge
        ? branchColorByName.get(parentPos.branch) ?? color
        : color;
      edgeLayouts.push({
        id: `ge-${edgeLayouts.length + 1}`,
        fromId: parentId,
        toId: commit.id,
        kind: isMerge ? 'merge' : 'parent',
        color: edgeColor,
        svgPath: buildCubicBezier(parentPos.x, parentPos.y, x, y, horizontal),
      });
    });

    if (commit.cherryPickFrom) {
      const srcPos = commitPosById.get(commit.cherryPickFrom);
      if (srcPos) {
        edgeLayouts.push({
          id: `ge-${edgeLayouts.length + 1}`,
          fromId: commit.cherryPickFrom,
          toId: commit.id,
          kind: 'cherry-pick',
          color: branchColorByName.get(srcPos.branch) ?? color,
          svgPath: buildCubicBezier(srcPos.x, srcPos.y, x, y, horizontal),
        });
      }
    }
  }

  const endMajor = Math.max(firstCommitMajor + Math.max(1, rawCommits.length) * commitStep - 32, ...lastMajorByBranch.values());
  const branchLayouts: GitBranchTrackLayout[] = orderedBranches.map(({ branch }, laneIdx) => {
    const color = branchColorByName.get(branch.name) ?? DEFAULT_BRANCH_PALETTE[0]!;
    const minorCenter = horizontal
      ? originY + laneIdx * laneGap + headerH / 2
      : originX + laneIdx * laneGap + headerW / 2;
    const labelBox: FlowRect = horizontal
      ? { x: originX, y: minorCenter - headerH / 2, width: headerW, height: headerH }
      : { x: minorCenter - headerW / 2, y: 20, width: headerW, height: headerH };
    return {
      name: branch.name,
      color,
      laneIndex: laneIdx,
      labelBox,
      railX1: horizontal ? labelBox.x + labelBox.width + 10 : minorCenter,
      railY1: horizontal ? minorCenter : labelBox.y + labelBox.height + 10,
      railX2: horizontal ? endMajor : minorCenter,
      railY2: horizontal ? minorCenter : endMajor,
    };
  });

  const maxX = Math.max(
    ...branchLayouts.map((b) => Math.max(b.labelBox.x + b.labelBox.width, b.railX2)),
    ...commitLayouts.map((c) => Math.max(c.x + 48, c.tagBox ? c.tagBox.x + c.tagBox.width : 0))
  );
  const maxY = Math.max(
    ...branchLayouts.map((b) => Math.max(b.labelBox.y + b.labelBox.height, b.railY2)),
    ...commitLayouts.map((c) => c.y + 36)
  );

  return {
    orientation,
    branches: branchLayouts,
    commits: commitLayouts,
    edges: edgeLayouts,
    bounds: {
      x: 12,
      y: 12,
      width: Math.max(240, maxX + 24),
      height: Math.max(160, maxY + 20),
    },
  };
}

export function buildGitGraphSvgMarkup(
  graph: FlowGitGraph,
  options: BuildGitGraphSvgOptions = {}
): string {
  const theme: FlowTheme = options.theme ?? 'light';
  const padding = Math.max(16, options.padding ?? 28);
  const layout = layoutGitGraph(graph);

  const minX = layout.bounds.x - padding;
  const minY = layout.bounds.y - padding;
  const width = Math.max(280, layout.bounds.width + padding * 2);
  const height = Math.max(180, layout.bounds.height + padding * 2);

  const colors =
    theme === 'dark'
      ? {
          bg: '#0f172a',
          rail: '#334155',
          cardBg: '#1e293b',
          text: '#f8fafc',
          tagBg: '#1e293b',
          commitCore: '#0f172a',
        }
      : {
          bg: '#ffffff',
          rail: '#e2e8f0',
          cardBg: '#ffffff',
          text: '#0f172a',
          tagBg: '#f8fafc',
          commitCore: '#ffffff',
        };

  const parts: string[] = [];
  const ariaLabel = options.title ? ` aria-label="${escapeXml(options.title)}"` : ' aria-label="Git branch graph"';
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}" role="img"${ariaLabel}>`
  );
  parts.push(`<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${colors.bg}"/>`);

  for (const br of layout.branches) {
    parts.push(
      `<g data-git-branch="${escapeXml(br.name)}">` +
        `<line x1="${br.railX1}" y1="${br.railY1}" x2="${br.railX2}" y2="${br.railY2}" stroke="${colors.rail}" stroke-width="2" stroke-dasharray="4 4"/>` +
        `<rect x="${br.labelBox.x}" y="${br.labelBox.y}" width="${br.labelBox.width}" height="${br.labelBox.height}" rx="8" fill="${colors.cardBg}" stroke="${br.color}" stroke-width="1.75"/>` +
        `<text x="${br.labelBox.x + br.labelBox.width / 2}" y="${br.labelBox.y + br.labelBox.height / 2 + 4}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="700">${escapeXml(br.name)}</text>` +
      `</g>`
    );
  }

  for (const edge of layout.edges) {
    const dash = edge.kind === 'cherry-pick' ? ' stroke-dasharray="5 4"' : edge.kind === 'merge' ? ' stroke-dasharray="8 3"' : '';
    parts.push(
      `<path data-git-edge="${escapeXml(edge.id)}" data-git-edge-kind="${edge.kind}" d="${escapeXml(edge.svgPath)}" fill="none" stroke="${edge.color}" stroke-width="2.5" stroke-linecap="round"${dash}/>`
    );
  }

  const labelAnchor = layout.orientation === 'LR' ? 'middle' : 'end';
  for (const c of layout.commits) {
    let markerMarkup: string;
    if (c.type === 'highlight') {
      const s = c.radius;
      markerMarkup =
        `<rect x="${c.x - s}" y="${c.y - s}" width="${s * 2}" height="${s * 2}" rx="3" fill="${c.color}" stroke="${colors.commitCore}" stroke-width="2.5"/>` +
        `<rect x="${c.x - s - 3}" y="${c.y - s - 3}" width="${(s + 3) * 2}" height="${(s + 3) * 2}" rx="5" fill="none" stroke="${c.color}" stroke-width="1.5"/>`;
    } else if (c.type === 'reverse') {
      const d = 4.5;
      markerMarkup =
        `<circle cx="${c.x}" cy="${c.y}" r="${c.radius}" fill="${colors.commitCore}" stroke="${c.color}" stroke-width="3"/>` +
        `<path d="M ${c.x - d} ${c.y - d} L ${c.x + d} ${c.y + d} M ${c.x + d} ${c.y - d} L ${c.x - d} ${c.y + d}" stroke="${c.color}" stroke-width="2" stroke-linecap="round"/>`;
    } else {
      markerMarkup = `<circle cx="${c.x}" cy="${c.y}" r="${c.radius}" fill="${c.color}" stroke="${colors.commitCore}" stroke-width="2.5"/>`;
    }

    let tagMarkup = '';
    if (c.tag && c.tagBox) {
      tagMarkup =
        `<g data-git-tag="${escapeXml(c.tag)}">` +
        `<rect x="${c.tagBox.x}" y="${c.tagBox.y}" width="${c.tagBox.width}" height="${c.tagBox.height}" rx="4" fill="${colors.tagBg}" stroke="${c.color}" stroke-width="1.25"/>` +
        `<text x="${c.tagBox.x + c.tagBox.width / 2}" y="${c.tagBox.y + 13.5}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="10" font-weight="700">${escapeXml(c.tag)}</text>` +
        `</g>`;
    }

    parts.push(
      `<g data-git-commit="${escapeXml(c.id)}" data-git-type="${c.type}">` +
        markerMarkup +
        tagMarkup +
        `<text x="${c.labelX}" y="${c.labelY}" fill="${colors.text}" text-anchor="${labelAnchor}" font-family="ui-monospace, monospace" font-size="11" font-weight="600">${escapeXml(c.label)}</text>` +
      `</g>`
    );
  }

  parts.push('</svg>');
  return parts.join('');
}

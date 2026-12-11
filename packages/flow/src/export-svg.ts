import { DEFAULT_NODE_HEIGHT, DEFAULT_NODE_WIDTH, computeGraphBounds, computeGroupBounds } from './layout.js';
import { resolvePortAnchor, routeAllFlowEdges } from './routing.js';
import type { FlowEdge, FlowGroup, FlowLayoutDirection, FlowNode, FlowPortSide } from './types.js';
import type { FlowTheme } from './ui-types.js';

export interface BuildFlowSvgOptions {
  direction?: FlowLayoutDirection;
  theme?: FlowTheme;
  padding?: number;
  title?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function defaultSide(direction: FlowLayoutDirection, dir: 'in' | 'out'): FlowPortSide {
  if (direction === 'RL') return dir === 'out' ? 'left' : 'right';
  if (direction === 'TB') return dir === 'out' ? 'bottom' : 'top';
  if (direction === 'BT') return dir === 'out' ? 'top' : 'bottom';
  return dir === 'out' ? 'right' : 'left';
}

export function buildFlowSvgMarkup(
  graph: { nodes: readonly FlowNode[]; edges: readonly FlowEdge[]; groups?: readonly FlowGroup[] },
  options: BuildFlowSvgOptions = {}
): string {
  const theme: FlowTheme = options.theme ?? 'light';
  const direction: FlowLayoutDirection = options.direction ?? 'LR';
  const padding = Math.max(16, options.padding ?? 32);
  const groups = graph.groups ?? [];

  const bounds = computeGraphBounds(graph.nodes, groups, DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT);
  const minX = bounds.x - padding;
  const minY = bounds.y - padding;
  const width = Math.max(240, bounds.width + padding * 2);
  const height = Math.max(160, bounds.height + padding * 2);

  const colors =
    theme === 'dark'
      ? {
          bg: '#0f172a',
          groupBg: '#1e293b',
          groupBorder: '#64748b',
          nodeBg: '#1e293b',
          nodeBorder: '#64748b',
          text: '#f8fafc',
          textMuted: '#cbd5e1',
          edge: '#cbd5e1',
          portBg: '#0f172a',
          portBorder: '#cbd5e1',
        }
      : {
          bg: '#ffffff',
          groupBg: '#f8fafc',
          groupBorder: '#94a3b8',
          nodeBg: '#ffffff',
          nodeBorder: '#94a3b8',
          text: '#0f172a',
          textMuted: '#475569',
          edge: '#475569',
          portBg: '#ffffff',
          portBorder: '#334155',
        };

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(options.title ?? 'Flow graph')}">`
  );
  parts.push(
    `<defs><marker id="pf-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="${colors.edge}"/></marker></defs>`
  );
  parts.push(`<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${colors.bg}"/>`);

  const groupBounds = computeGroupBounds(graph.nodes, groups, DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT);
  for (const gb of groupBounds) {
    parts.push(
      `<g data-group-id="${escapeXml(gb.groupId)}">` +
        `<rect x="${gb.x}" y="${gb.y}" width="${gb.width}" height="${gb.height}" rx="10" fill="${colors.groupBg}" stroke="${colors.groupBorder}" stroke-dasharray="6 4"/>` +
        `<text x="${gb.x + 12}" y="${gb.y + 18}" fill="${colors.textMuted}" font-family="system-ui, sans-serif" font-size="11" font-weight="600">${escapeXml(gb.label)}</text>` +
        `</g>`
    );
  }

  const routedEdges = routeAllFlowEdges(graph.nodes, graph.edges, { direction });
  const edgeMap = new Map(graph.edges.map((e) => [e.id, e]));
  for (const routed of routedEdges) {
    const edge = edgeMap.get(routed.edgeId);
    parts.push(
      `<g data-edge-id="${escapeXml(routed.edgeId)}">` +
        `<path d="${routed.svgPath}" fill="none" stroke="${colors.edge}" stroke-width="2" marker-end="url(#pf-arrow)"/>`
    );
    if (edge?.label) {
      parts.push(
        `<text x="${routed.labelPosition.x}" y="${routed.labelPosition.y - 6}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11">${escapeXml(edge.label)}</text>`
      );
    }
    parts.push('</g>');
  }

  for (const node of graph.nodes) {
    const nw = node.width ?? DEFAULT_NODE_WIDTH;
    const nh = node.height ?? DEFAULT_NODE_HEIGHT;
    parts.push(
      `<g data-node-id="${escapeXml(node.id)}">` +
        `<rect x="${node.x}" y="${node.y}" width="${nw}" height="${nh}" rx="8" fill="${colors.nodeBg}" stroke="${colors.nodeBorder}" stroke-width="1.5"/>` +
        `<text x="${node.x + 12}" y="${node.y + 24}" fill="${colors.text}" font-family="system-ui, sans-serif" font-size="13" font-weight="600">${escapeXml(node.label)}</text>`
    );
    if (node.type) {
      parts.push(
        `<text x="${node.x + 12}" y="${node.y + 44}" fill="${colors.textMuted}" font-family="system-ui, sans-serif" font-size="11">${escapeXml(node.type)}</text>`
      );
    }
    for (const port of node.ports ?? []) {
      const anchor = resolvePortAnchor(
        node,
        port.id,
        defaultSide(direction, port.direction),
        DEFAULT_NODE_WIDTH,
        DEFAULT_NODE_HEIGHT
      );
      parts.push(
        `<circle cx="${anchor.x}" cy="${anchor.y}" r="5" fill="${colors.portBg}" stroke="${colors.portBorder}" stroke-width="2" data-port-id="${escapeXml(port.id)}"/>`
      );
    }
    parts.push('</g>');
  }

  parts.push('</svg>');
  return parts.join('');
}

export async function exportFlowPngDataUrl(
  svgMarkup: string,
  width = 1200,
  height = 800
): Promise<string> {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof Image === 'undefined') {
    throw new Error('PNG export requires a browser DOM environment.');
  }
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to decode SVG for PNG export.'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = safeWidth;
    canvas.height = safeHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable for PNG export.');
    }
    ctx.drawImage(img, 0, 0, safeWidth, safeHeight);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

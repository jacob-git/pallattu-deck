import { sanitizeFlowColor } from './shapes.js';
import type { FlowQuadrantDiagram, FlowRect } from './types.js';
import type { FlowTheme } from './ui-types.js';

export interface QuadrantCellLayout {
  index: 1 | 2 | 3 | 4;
  label: string;
  rect: FlowRect;
  labelX: number;
  labelY: number;
  textAnchor: 'start' | 'end';
  fill: string;
  darkFill: string;
}

export interface QuadrantPointLayout {
  id: string;
  label: string;
  normX: number;
  normY: number;
  x: number;
  y: number;
  radius: number;
  color: string;
  labelY: number;
}

export interface QuadrantDiagramLayout {
  title?: string;
  titleY?: number;
  plotRect: FlowRect;
  midX: number;
  midY: number;
  xAxis: [string, string];
  yAxis: [string, string];
  cells: QuadrantCellLayout[];
  points: QuadrantPointLayout[];
  bounds: FlowRect;
}

export interface BuildQuadrantSvgOptions {
  theme?: FlowTheme;
  padding?: number;
  title?: string;
}

const QUADRANT_PALETTE = ['#2563eb', '#0d9488', '#d97706', '#9333ea', '#0284c7', '#e11d48'];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function layoutQuadrantDiagram(quadrant: FlowQuadrantDiagram): QuadrantDiagramLayout {
  const plotLeft = 92;
  const titleOffset = quadrant.title ? 34 : 0;
  const plotTop = 36 + titleOffset;
  const plotSize = 460;
  const half = plotSize / 2;
  const plotRect: FlowRect = {
    x: plotLeft,
    y: plotTop,
    width: plotSize,
    height: plotSize,
  };
  const midX = plotLeft + half;
  const midY = plotTop + half;

  const q = quadrant.quadrants ?? ['Do First', 'Schedule', 'Delegate', 'Eliminate'];
  const cells: QuadrantCellLayout[] = [
    {
      index: 1,
      label: q[0] ?? 'Q1',
      rect: { x: midX, y: plotTop, width: half, height: half },
      labelX: plotLeft + plotSize - 12,
      labelY: plotTop + 22,
      textAnchor: 'end',
      fill: '#eff6ff',
      darkFill: 'rgba(37, 99, 235, 0.14)',
    },
    {
      index: 2,
      label: q[1] ?? 'Q2',
      rect: { x: plotLeft, y: plotTop, width: half, height: half },
      labelX: plotLeft + 12,
      labelY: plotTop + 22,
      textAnchor: 'start',
      fill: '#f0fdfa',
      darkFill: 'rgba(13, 148, 136, 0.14)',
    },
    {
      index: 3,
      label: q[2] ?? 'Q3',
      rect: { x: plotLeft, y: midY, width: half, height: half },
      labelX: plotLeft + 12,
      labelY: plotTop + plotSize - 12,
      textAnchor: 'start',
      fill: '#fffbeb',
      darkFill: 'rgba(217, 119, 6, 0.12)',
    },
    {
      index: 4,
      label: q[3] ?? 'Q4',
      rect: { x: midX, y: midY, width: half, height: half },
      labelX: plotLeft + plotSize - 12,
      labelY: plotTop + plotSize - 12,
      textAnchor: 'end',
      fill: '#f8fafc',
      darkFill: 'rgba(100, 116, 139, 0.16)',
    },
  ];

  const points: QuadrantPointLayout[] = (quadrant.points ?? []).map((pt, idx) => {
    const nx = Math.max(0, Math.min(1, pt.x));
    const ny = Math.max(0, Math.min(1, pt.y));
    const px = plotLeft + nx * plotSize;
    const py = plotTop + (1 - ny) * plotSize;
    const radius = Math.max(5, Math.min(14, pt.radius ?? 7));
    const labelY = ny > 0.88 ? py + radius + 14 : py - radius - 7;
    return {
      id: pt.id,
      label: pt.label,
      normX: nx,
      normY: ny,
      x: px,
      y: py,
      radius,
      color: sanitizeFlowColor(pt.color) ?? QUADRANT_PALETTE[idx % QUADRANT_PALETTE.length]!,
      labelY,
    };
  });

  const xAxis: [string, string] = quadrant.xAxis ?? ['Low', 'High'];
  const yAxis: [string, string] = quadrant.yAxis ?? ['Low', 'High'];

  return {
    ...(quadrant.title ? { title: quadrant.title, titleY: 36 } : {}),
    plotRect,
    midX,
    midY,
    xAxis,
    yAxis,
    cells,
    points,
    bounds: {
      x: 16,
      y: 12,
      width: plotLeft + plotSize + 40,
      height: plotTop + plotSize + 52,
    },
  };
}

export function buildQuadrantSvgMarkup(
  quadrant: FlowQuadrantDiagram,
  options: BuildQuadrantSvgOptions = {}
): string {
  const theme: FlowTheme = options.theme ?? 'light';
  const padding = Math.max(16, options.padding ?? 28);
  const layout = layoutQuadrantDiagram(quadrant);
  const minX = layout.bounds.x - padding;
  const minY = layout.bounds.y - padding;
  const width = Math.max(320, layout.bounds.width + padding * 2);
  const height = Math.max(280, layout.bounds.height + padding * 2);

  const colors =
    theme === 'dark'
      ? {
          bg: '#0f172a',
          border: '#475569',
          text: '#f8fafc',
          textMuted: '#cbd5e1',
          pointStroke: '#0f172a',
        }
      : {
          bg: '#ffffff',
          border: '#cbd5e1',
          text: '#0f172a',
          textMuted: '#475569',
          pointStroke: '#ffffff',
        };

  const parts: string[] = [];
  const ariaTitle = options.title ?? layout.title ?? 'Quadrant priority matrix';
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(ariaTitle)}">`
  );
  parts.push(`<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${colors.bg}"/>`);

  if (layout.title && layout.titleY !== undefined) {
    parts.push(
      `<text x="${layout.plotRect.x + layout.plotRect.width / 2}" y="${layout.titleY}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" font-weight="700">${escapeXml(layout.title)}</text>`
    );
  }

  for (const cell of layout.cells) {
    const cellFill = theme === 'dark' ? cell.darkFill : cell.fill;
    parts.push(
      `<g data-quad-cell="q${cell.index}">` +
        `<rect x="${cell.rect.x}" y="${cell.rect.y}" width="${cell.rect.width}" height="${cell.rect.height}" fill="${cellFill}"/>` +
        `<text x="${cell.labelX}" y="${cell.labelY}" fill="${colors.textMuted}" text-anchor="${cell.textAnchor}" font-family="system-ui, sans-serif" font-size="12" font-weight="700">${escapeXml(cell.label)}</text>` +
        `</g>`
    );
  }

  parts.push(
    `<rect x="${layout.plotRect.x}" y="${layout.plotRect.y}" width="${layout.plotRect.width}" height="${layout.plotRect.height}" fill="none" stroke="${colors.border}" stroke-width="1.5"/>`
  );
  parts.push(
    `<line x1="${layout.midX}" y1="${layout.plotRect.y}" x2="${layout.midX}" y2="${layout.plotRect.y + layout.plotRect.height}" stroke="${colors.border}" stroke-width="1.25" stroke-dasharray="5 4"/>`
  );
  parts.push(
    `<line x1="${layout.plotRect.x}" y1="${layout.midY}" x2="${layout.plotRect.x + layout.plotRect.width}" y2="${layout.midY}" stroke="${colors.border}" stroke-width="1.25" stroke-dasharray="5 4"/>`
  );

  // Axis labels
  parts.push(
    `<text x="${layout.plotRect.x + 6}" y="${layout.plotRect.y + layout.plotRect.height + 22}" fill="${colors.textMuted}" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600">${escapeXml(layout.xAxis[0])}</text>`
  );
  parts.push(
    `<text x="${layout.plotRect.x + layout.plotRect.width - 6}" y="${layout.plotRect.y + layout.plotRect.height + 22}" fill="${colors.textMuted}" text-anchor="end" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600">${escapeXml(layout.xAxis[1])}</text>`
  );
  parts.push(
    `<text x="${layout.plotRect.x - 10}" y="${layout.plotRect.y + layout.plotRect.height - 6}" fill="${colors.textMuted}" text-anchor="end" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600">${escapeXml(layout.yAxis[0])}</text>`
  );
  parts.push(
    `<text x="${layout.plotRect.x - 10}" y="${layout.plotRect.y + 14}" fill="${colors.textMuted}" text-anchor="end" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600">${escapeXml(layout.yAxis[1])}</text>`
  );

  for (const pt of layout.points) {
    parts.push(
      `<g data-quad-point="${escapeXml(pt.id)}">` +
        `<title>${escapeXml(`${pt.label} (${pt.normX.toFixed(2)}, ${pt.normY.toFixed(2)})`)}</title>` +
        `<circle cx="${pt.x}" cy="${pt.y}" r="${pt.radius}" fill="${pt.color}" stroke="${colors.pointStroke}" stroke-width="2"/>` +
        `<text x="${pt.x}" y="${pt.labelY}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600">${escapeXml(pt.label)}</text>` +
        `</g>`
    );
  }

  parts.push('</svg>');
  return parts.join('');
}

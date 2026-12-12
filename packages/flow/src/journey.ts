import { sanitizeFlowColor } from './shapes.js';
import type {
  FlowJourneyDiagram,
  FlowRect,
} from './types.js';
import type { FlowTheme } from './ui-types.js';

export interface JourneyActorLegendItem {
  name: string;
  color: string;
  pillRect: FlowRect;
}

export interface JourneyTaskLayout {
  id: string;
  label: string;
  score: number;
  actors: string[];
  color: string;
  cardRect: FlowRect;
  markerX: number;
  markerY: number;
  sentiment: 'positive' | 'neutral' | 'negative';
}

export interface JourneySectionLayout {
  id: string;
  title: string;
  color: string;
  headerRect: FlowRect;
  tasks: JourneyTaskLayout[];
}

export interface JourneyDiagramLayout {
  title?: string;
  titleY?: number;
  actorLegend: JourneyActorLegendItem[];
  actorColorByName: Record<string, string>;
  sections: JourneySectionLayout[];
  trackRect: FlowRect;
  midlineY: number;
  curvePath: string;
  bounds: FlowRect;
}

export interface BuildJourneySvgOptions {
  theme?: FlowTheme;
  padding?: number;
  title?: string;
}

const SECTION_PALETTE = [
  '#2563eb',
  '#0d9488',
  '#9333ea',
  '#d97706',
  '#e11d48',
  '#0284c7',
];

const ACTOR_PALETTE = [
  '#0284c7',
  '#7c3aed',
  '#059669',
  '#ea580c',
  '#db2777',
  '#4f46e5',
];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildSmoothCurve(points: ReadonlyArray<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0]!.x} ${points[0]!.y}`;
  const cmds = [`M ${points[0]!.x} ${points[0]!.y}`];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const dx = Math.max(18, (curr.x - prev.x) * 0.48);
    cmds.push(`C ${prev.x + dx} ${prev.y}, ${curr.x - dx} ${curr.y}, ${curr.x} ${curr.y}`);
  }
  return cmds.join(' ');
}

export function layoutJourneyDiagram(journey: FlowJourneyDiagram): JourneyDiagramLayout {
  const rawSections = journey.sections ?? [];
  if (rawSections.length === 0) {
    return {
      ...(journey.title ? { title: journey.title } : {}),
      actorLegend: [],
      actorColorByName: {},
      sections: [],
      trackRect: { x: 24, y: 80, width: 192, height: 60 },
      midlineY: 110,
      curvePath: '',
      bounds: { x: 0, y: 0, width: 240, height: 160 },
    };
  }

  const originX = 28;
  const titleOffset = journey.title ? 34 : 0;

  // Collect distinct actors in order of appearance
  const actorOrder: string[] = [];
  const actorColorByName: Record<string, string> = {};
  for (const sec of rawSections) {
    for (const task of sec.tasks) {
      for (const actor of task.actors) {
        if (!actorColorByName[actor]) {
          actorColorByName[actor] =
            ACTOR_PALETTE[actorOrder.length % ACTOR_PALETTE.length]!;
          actorOrder.push(actor);
        }
      }
    }
  }

  const legendY = 24 + titleOffset;
  let legendX = originX;
  const actorLegend: JourneyActorLegendItem[] = actorOrder.map((name) => {
    const w = Math.max(70, Math.min(156, name.length * 7.2 + 28));
    const item: JourneyActorLegendItem = {
      name,
      color: actorColorByName[name]!,
      pillRect: { x: legendX, y: legendY, width: w, height: 24 },
    };
    legendX += w + 10;
    return item;
  });

  const legendOffset = actorLegend.length > 0 ? 38 : 0;
  const secHeaderY = 24 + titleOffset + legendOffset;
  const secHeaderH = 30;
  const cardY = secHeaderY + secHeaderH + 14;
  const cardH = 74;
  const trackY = cardY + cardH + 20;
  const trackH = 128;
  const trackTopPad = 24;
  const trackBottomPad = 24;
  const scoreSpan = trackH - trackTopPad - trackBottomPad;
  const midlineY = trackY + trackTopPad + scoreSpan * 0.5;

  const colW = 176;
  const colGap = 18;
  const sectionGap = 24;

  let cursorX = originX;
  const sections: JourneySectionLayout[] = [];
  const curvePoints: Array<{ x: number; y: number }> = [];

  rawSections.forEach((sec, secIdx) => {
    const color =
      sanitizeFlowColor(sec.color) ?? SECTION_PALETTE[secIdx % SECTION_PALETTE.length]!;
    const secStartX = cursorX;
    const taskLayouts: JourneyTaskLayout[] = [];

    sec.tasks.forEach((task, tIdx) => {
      if (tIdx > 0) cursorX += colGap;
      const colX = cursorX;
      const clampedScore = Math.max(1, Math.min(5, Math.round(task.score)));
      const ratio = (5 - clampedScore) / 4;
      const markerX = colX + colW / 2;
      const markerY = trackY + trackTopPad + ratio * scoreSpan;
      const sentiment: 'positive' | 'neutral' | 'negative' =
        clampedScore >= 4 ? 'positive' : clampedScore <= 2 ? 'negative' : 'neutral';

      curvePoints.push({ x: markerX, y: markerY });
      taskLayouts.push({
        id: task.id,
        label: task.label,
        score: clampedScore,
        actors: [...task.actors],
        color,
        cardRect: { x: colX, y: cardY, width: colW, height: cardH },
        markerX,
        markerY,
        sentiment,
      });
      cursorX += colW;
    });

    const secW = Math.max(colW, cursorX - secStartX);
    sections.push({
      id: sec.id,
      title: sec.title,
      color,
      headerRect: { x: secStartX, y: secHeaderY, width: secW, height: secHeaderH },
      tasks: taskLayouts,
    });
    cursorX += sectionGap;
  });

  const endX = Math.max(originX + 200, cursorX - sectionGap);
  const trackW = Math.max(endX - originX, legendX - originX);

  return {
    ...(journey.title ? { title: journey.title, titleY: 36 } : {}),
    actorLegend,
    actorColorByName,
    sections,
    trackRect: { x: originX, y: trackY, width: trackW, height: trackH },
    midlineY,
    curvePath: buildSmoothCurve(curvePoints),
    bounds: {
      x: 12,
      y: 12,
      width: Math.max(240, trackW + 40),
      height: Math.max(160, trackY + trackH + 24),
    },
  };
}

export function buildJourneySvgMarkup(
  journey: FlowJourneyDiagram,
  options: BuildJourneySvgOptions = {}
): string {
  const theme: FlowTheme = options.theme ?? 'light';
  const padding = Math.max(16, options.padding ?? 28);
  const layout = layoutJourneyDiagram(journey);

  const minX = layout.bounds.x - padding;
  const minY = layout.bounds.y - padding;
  const width = Math.max(280, layout.bounds.width + padding * 2);
  const height = Math.max(180, layout.bounds.height + padding * 2);

  const colors =
    theme === 'dark'
      ? {
          bg: '#0f172a',
          trackBg: '#111827',
          cardBg: '#1e293b',
          border: '#475569',
          text: '#f8fafc',
          muted: '#cbd5e1',
          pos: '#22c55e',
          neu: '#f59e0b',
          neg: '#f87171',
          curve: '#38bdf8',
        }
      : {
          bg: '#ffffff',
          trackBg: '#f8fafc',
          cardBg: '#ffffff',
          border: '#cbd5e1',
          text: '#0f172a',
          muted: '#475569',
          pos: '#16a34a',
          neu: '#d97706',
          neg: '#dc2626',
          curve: '#0284c7',
        };

  const parts: string[] = [];
  const ariaTitle = options.title ?? layout.title ?? 'User journey map';
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(ariaTitle)}">`
  );
  parts.push(`<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${colors.bg}"/>`);

  if (layout.title && layout.titleY !== undefined) {
    parts.push(
      `<text x="${layout.trackRect.x}" y="${layout.titleY}" fill="${colors.text}" font-family="system-ui, sans-serif" font-size="16" font-weight="700">${escapeXml(layout.title)}</text>`
    );
  }

  for (const item of layout.actorLegend) {
    parts.push(
      `<g data-jr-actor="${escapeXml(item.name)}">` +
        `<rect x="${item.pillRect.x}" y="${item.pillRect.y}" width="${item.pillRect.width}" height="${item.pillRect.height}" rx="12" fill="${colors.cardBg}" stroke="${item.color}" stroke-width="1.25"/>` +
        `<circle cx="${item.pillRect.x + 12}" cy="${item.pillRect.y + 12}" r="5" fill="${item.color}"/>` +
        `<text x="${item.pillRect.x + 22}" y="${item.pillRect.y + 16}" fill="${colors.text}" font-family="system-ui, sans-serif" font-size="11" font-weight="600">${escapeXml(item.name)}</text>` +
      `</g>`
    );
  }

  parts.push(
    `<rect x="${layout.trackRect.x}" y="${layout.trackRect.y}" width="${layout.trackRect.width}" height="${layout.trackRect.height}" rx="8" fill="${colors.trackBg}" stroke="${colors.border}" stroke-width="1.25"/>` +
      `<line x1="${layout.trackRect.x + 8}" y1="${layout.midlineY}" x2="${layout.trackRect.x + layout.trackRect.width - 8}" y2="${layout.midlineY}" stroke="${colors.border}" stroke-width="1" stroke-dasharray="5 4"/>`
  );

  if (layout.curvePath) {
    parts.push(
      `<path d="${escapeXml(layout.curvePath)}" fill="none" stroke="${colors.curve}" stroke-width="2.5" stroke-linecap="round"/>`
    );
  }

  for (const sec of layout.sections) {
    parts.push(`<g data-jr-section="${escapeXml(sec.id)}">`);
    parts.push(
      `<rect x="${sec.headerRect.x}" y="${sec.headerRect.y}" width="${sec.headerRect.width}" height="${sec.headerRect.height}" rx="6" fill="${colors.cardBg}" stroke="${sec.color}" stroke-width="1.75"/>` +
        `<text x="${sec.headerRect.x + sec.headerRect.width / 2}" y="${sec.headerRect.y + 19.5}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700">${escapeXml(sec.title)}</text>`
    );

    for (const task of sec.tasks) {
      const moodColor =
        task.sentiment === 'positive'
          ? colors.pos
          : task.sentiment === 'negative'
            ? colors.neg
            : colors.neu;
      const mouthPath =
        task.sentiment === 'positive'
          ? `M ${task.markerX - 5} ${task.markerY + 2} Q ${task.markerX} ${task.markerY + 7} ${task.markerX + 5} ${task.markerY + 2}`
          : task.sentiment === 'negative'
            ? `M ${task.markerX - 5} ${task.markerY + 6} Q ${task.markerX} ${task.markerY + 1} ${task.markerX + 5} ${task.markerY + 6}`
            : `M ${task.markerX - 5} ${task.markerY + 4} L ${task.markerX + 5} ${task.markerY + 4}`;

      let actorDots = '';
      task.actors.slice(0, 4).forEach((actorName, idx) => {
        const ac = layout.actorColorByName[actorName] ?? colors.curve;
        actorDots += `<circle cx="${task.cardRect.x + 14 + idx * 14}" cy="${task.cardRect.y + 56}" r="4.5" fill="${ac}"/>`;
      });

      parts.push(`<g data-jr-task="${escapeXml(task.id)}" data-jr-score="${task.score}">`);
      parts.push(
        `<rect x="${task.cardRect.x}" y="${task.cardRect.y}" width="${task.cardRect.width}" height="${task.cardRect.height}" rx="8" fill="${colors.cardBg}" stroke="${colors.border}" stroke-width="1.25"/>` +
          `<rect x="${task.cardRect.x}" y="${task.cardRect.y}" width="${task.cardRect.width}" height="4" rx="2" fill="${task.color}"/>` +
          `<text x="${task.cardRect.x + 12}" y="${task.cardRect.y + 26}" fill="${colors.text}" font-family="system-ui, sans-serif" font-size="12" font-weight="600">${escapeXml(task.label)}</text>` +
          actorDots +
          `<text x="${task.cardRect.x + task.cardRect.width - 12}" y="${task.cardRect.y + 60}" fill="${colors.muted}" text-anchor="end" font-family="ui-monospace, monospace" font-size="11" font-weight="700">${task.score}/5</text>`
      );

      parts.push(
        `<line x1="${task.markerX}" y1="${task.cardRect.y + task.cardRect.height}" x2="${task.markerX}" y2="${task.markerY - 12}" stroke="${colors.border}" stroke-width="1" stroke-dasharray="3 3"/>` +
          `<circle cx="${task.markerX}" cy="${task.markerY}" r="12" fill="${colors.cardBg}" stroke="${moodColor}" stroke-width="2"/>` +
          `<circle cx="${task.markerX - 4}" cy="${task.markerY - 3}" r="1.4" fill="${colors.text}"/>` +
          `<circle cx="${task.markerX + 4}" cy="${task.markerY - 3}" r="1.4" fill="${colors.text}"/>` +
          `<path d="${mouthPath}" fill="none" stroke="${colors.text}" stroke-width="1.6" stroke-linecap="round"/>`
      );
      parts.push('</g>');
    }

    parts.push('</g>');
  }

  parts.push('</svg>');
  return parts.join('');
}

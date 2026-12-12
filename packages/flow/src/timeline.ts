import { sanitizeFlowColor } from './shapes.js';
import type {
  FlowRect,
  FlowTimelineDiagram,
} from './types.js';
import type { FlowTheme } from './ui-types.js';

export interface TimelineEventLayout {
  id: string;
  text: string;
  rect: FlowRect;
  color: string;
}

export interface TimelinePeriodLayout {
  id: string;
  label: string;
  color: string;
  badgeRect: FlowRect;
  centerX: number;
  stemTopY: number;
  stemBottomY: number;
  events: TimelineEventLayout[];
}

export interface TimelineSectionLayout {
  id: string;
  title: string;
  color: string;
  headerRect: FlowRect;
  periods: TimelinePeriodLayout[];
}

export interface TimelineDiagramLayout {
  title?: string;
  titleY?: number;
  axisX1: number;
  axisX2: number;
  axisY: number;
  sections: TimelineSectionLayout[];
  bounds: FlowRect;
}

export interface BuildTimelineSvgOptions {
  theme?: FlowTheme;
  padding?: number;
  title?: string;
}

const DEFAULT_SECTION_PALETTE = [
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

export function layoutTimelineDiagram(timeline: FlowTimelineDiagram): TimelineDiagramLayout {
  const rawSections = timeline.sections ?? [];
  if (rawSections.length === 0) {
    return {
      ...(timeline.title ? { title: timeline.title } : {}),
      axisX1: 24,
      axisX2: 216,
      axisY: 80,
      sections: [],
      bounds: { x: 0, y: 0, width: 240, height: 160 },
    };
  }

  const originX = 28;
  const topTitleH = timeline.title ? 34 : 0;
  const headerY = 24 + topTitleH;
  const headerH = 30;
  const badgeY = headerY + headerH + 18;
  const badgeH = 30;
  const axisY = badgeY + badgeH + 20;
  const firstEventY = axisY + 26;

  const colW = 192;
  const colGap = 20;
  const sectionGap = 24;
  const eventH = 44;
  const eventGap = 10;

  let cursorX = originX;
  let maxBottomY = firstEventY + eventH;
  const sections: TimelineSectionLayout[] = [];

  rawSections.forEach((sec, secIdx) => {
    const color =
      sanitizeFlowColor(sec.color) ??
      DEFAULT_SECTION_PALETTE[secIdx % DEFAULT_SECTION_PALETTE.length]!;
    const secStartX = cursorX;
    const periodLayouts: TimelinePeriodLayout[] = [];

    sec.periods.forEach((period, pIdx) => {
      if (pIdx > 0) cursorX += colGap;
      const colX = cursorX;
      const centerX = colX + colW / 2;
      const events: TimelineEventLayout[] = [];

      let eventY = firstEventY;
      period.events.forEach((evText, eIdx) => {
        const rect: FlowRect = {
          x: colX,
          y: eventY,
          width: colW,
          height: eventH,
        };
        events.push({
          id: `${period.id}-ev-${eIdx + 1}`,
          text: evText,
          rect,
          color,
        });
        maxBottomY = Math.max(maxBottomY, eventY + eventH);
        eventY += eventH + eventGap;
      });

      const lastEventBottom =
        events.length > 0 ? events[events.length - 1]!.rect.y + eventH : axisY + 18;

      periodLayouts.push({
        id: period.id,
        label: period.label,
        color,
        badgeRect: { x: colX + 8, y: badgeY, width: colW - 16, height: badgeH },
        centerX,
        stemTopY: axisY,
        stemBottomY: lastEventBottom,
        events,
      });

      cursorX += colW;
    });

    const secWidth = Math.max(colW, cursorX - secStartX);
    sections.push({
      id: sec.id,
      title: sec.title,
      color,
      headerRect: { x: secStartX, y: headerY, width: secWidth, height: headerH },
      periods: periodLayouts,
    });

    cursorX += sectionGap;
  });

  const endX = Math.max(originX + 200, cursorX - sectionGap);
  return {
    ...(timeline.title ? { title: timeline.title, titleY: 36 } : {}),
    axisX1: originX - 8,
    axisX2: endX + 12,
    axisY,
    sections,
    bounds: {
      x: 12,
      y: 12,
      width: Math.max(240, endX - originX + 48),
      height: Math.max(160, maxBottomY + 24),
    },
  };
}

export function buildTimelineSvgMarkup(
  timeline: FlowTimelineDiagram,
  options: BuildTimelineSvgOptions = {}
): string {
  const theme: FlowTheme = options.theme ?? 'light';
  const padding = Math.max(16, options.padding ?? 28);
  const layout = layoutTimelineDiagram(timeline);

  const minX = layout.bounds.x - padding;
  const minY = layout.bounds.y - padding;
  const width = Math.max(280, layout.bounds.width + padding * 2);
  const height = Math.max(180, layout.bounds.height + padding * 2);

  const colors =
    theme === 'dark'
      ? {
          bg: '#0f172a',
          axis: '#64748b',
          cardBg: '#1e293b',
          headerBg: '#1e293b',
          text: '#f8fafc',
          muted: '#cbd5e1',
          border: '#475569',
        }
      : {
          bg: '#ffffff',
          axis: '#475569',
          cardBg: '#ffffff',
          headerBg: '#f8fafc',
          text: '#0f172a',
          muted: '#475569',
          border: '#cbd5e1',
        };

  const parts: string[] = [];
  const ariaTitle = options.title ?? layout.title ?? 'Timeline roadmap diagram';
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(ariaTitle)}">`
  );
  parts.push(
    `<defs><marker id="pf-tl-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${colors.axis}"/></marker></defs>`
  );
  parts.push(`<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${colors.bg}"/>`);

  if (layout.title && layout.titleY !== undefined) {
    parts.push(
      `<text x="${layout.axisX1 + 8}" y="${layout.titleY}" fill="${colors.text}" font-family="system-ui, sans-serif" font-size="16" font-weight="700">${escapeXml(layout.title)}</text>`
    );
  }

  parts.push(
    `<line x1="${layout.axisX1}" y1="${layout.axisY}" x2="${layout.axisX2}" y2="${layout.axisY}" stroke="${colors.axis}" stroke-width="2.5" marker-end="url(#pf-tl-arrow)"/>`
  );

  for (const sec of layout.sections) {
    parts.push(`<g data-tl-section="${escapeXml(sec.id)}">`);
    parts.push(
      `<rect x="${sec.headerRect.x}" y="${sec.headerRect.y}" width="${sec.headerRect.width}" height="${sec.headerRect.height}" rx="6" fill="${colors.headerBg}" stroke="${sec.color}" stroke-width="1.75"/>` +
        `<text x="${sec.headerRect.x + sec.headerRect.width / 2}" y="${sec.headerRect.y + 19.5}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700">${escapeXml(sec.title)}</text>`
    );

    for (const p of sec.periods) {
      parts.push(`<g data-tl-period="${escapeXml(p.id)}">`);
      parts.push(
        `<line x1="${p.centerX}" y1="${p.stemTopY}" x2="${p.centerX}" y2="${p.stemBottomY}" stroke="${p.color}" stroke-width="1.5" stroke-dasharray="4 3"/>` +
          `<circle cx="${p.centerX}" cy="${layout.axisY}" r="5.5" fill="${p.color}" stroke="${colors.bg}" stroke-width="2"/>` +
          `<rect x="${p.badgeRect.x}" y="${p.badgeRect.y}" width="${p.badgeRect.width}" height="${p.badgeRect.height}" rx="15" fill="${colors.cardBg}" stroke="${p.color}" stroke-width="1.5"/>` +
          `<text x="${p.centerX}" y="${p.badgeRect.y + 19}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="700">${escapeXml(p.label)}</text>`
      );

      for (const ev of p.events) {
        parts.push(
          `<g data-tl-event="${escapeXml(ev.id)}">` +
            `<rect x="${ev.rect.x}" y="${ev.rect.y}" width="${ev.rect.width}" height="${ev.rect.height}" rx="8" fill="${colors.cardBg}" stroke="${colors.border}" stroke-width="1.25"/>` +
            `<rect x="${ev.rect.x}" y="${ev.rect.y}" width="4" height="${ev.rect.height}" rx="2" fill="${ev.color}"/>` +
            `<text x="${ev.rect.x + 12}" y="${ev.rect.y + 26}" fill="${colors.text}" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600">${escapeXml(ev.text)}</text>` +
          `</g>`
        );
      }

      parts.push('</g>');
    }

    parts.push('</g>');
  }

  parts.push('</svg>');
  return parts.join('');
}

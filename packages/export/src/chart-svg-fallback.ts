import type { ExportChartBlock } from './types.js';
import { normalizeHexColor, type ResolvedExportTheme } from './theme-format.js';
import { escapeXml } from './zip.js';

function getChartPalette(theme: ResolvedExportTheme): string[] {
  return [
    theme.accent,
    theme.positive,
    theme.warning,
    theme.negative,
    '6366F1',
    '0EA5E9',
    'EC4899',
    '14B8A6',
  ];
}

function seriesHex(block: ExportChartBlock, idx: number, theme: ResolvedExportTheme): string {
  const palette = getChartPalette(theme);
  const custom = block.series[idx]?.color;
  return custom ? normalizeHexColor(custom, palette[idx % palette.length]!) : palette[idx % palette.length]!;
}

function formatAxisNumber(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(val / 1_000).toFixed(1)}k`;
  if (Number.isInteger(val)) return String(val);
  return val.toFixed(1);
}

function renderLegendSvg(
  block: ExportChartBlock,
  theme: ResolvedExportTheme,
  labels: Array<{ name: string; color: string }>,
  width: number,
  y: number
): string {
  if (block.showLegend === false || block.legendPosition === 'none' || labels.length === 0) return '';
  const itemW = Math.min(110, Math.floor((width - 40) / Math.max(1, labels.length)));
  const totalW = itemW * labels.length;
  let cursorX = Math.max(20, Math.round((width - totalW) / 2));
  const items: string[] = [];
  for (const item of labels) {
    items.push(
      `<rect x="${cursorX}" y="${y}" width="10" height="10" rx="2" fill="#${item.color}"/>` +
        `<text x="${cursorX + 15}" y="${y + 9}" font-size="10" fill="#${theme.mutedText}">${escapeXml(item.name)}</text>`
    );
    cursorX += itemW;
  }
  return items.join('');
}

function polarPoint(cx: number, cy: number, r: number, angleRad: number): { x: number; y: number } {
  return { x: cx + r * Math.cos(angleRad), y: cy + r * Math.sin(angleRad) };
}

function buildArcSlicePath(
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  startRad: number,
  endRad: number
): string {
  const p1 = polarPoint(cx, cy, rOuter, startRad);
  const p2 = polarPoint(cx, cy, rOuter, endRad);
  const largeArc = endRad - startRad > Math.PI ? 1 : 0;
  if (rInner <= 0) {
    return `M ${cx.toFixed(2)} ${cy.toFixed(2)} L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} Z`;
  }
  const p3 = polarPoint(cx, cy, rInner, endRad);
  const p4 = polarPoint(cx, cy, rInner, startRad);
  return (
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} ` +
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)} A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)} Z`
  );
}

export function renderExportChartToSvg(block: ExportChartBlock, theme: ResolvedExportTheme): string {
  const width = Math.max(320, Math.round(block.widthPx ?? 560));
  const height = Math.max(200, Math.round(block.heightPx ?? 280));
  const palette = getChartPalette(theme);
  const maxPoints = Math.max(
    block.categories?.length ?? 0,
    ...block.series.map((s) => s.values.length)
  );
  const categories = Array.from({ length: maxPoints }, (_, i) => block.categories?.[i] ?? `Item ${i + 1}`);
  const titleH = block.title ? 26 : 0;
  const legendH = block.showLegend === false || block.legendPosition === 'none' ? 0 : 24;

  const elements: string[] = [
    `<rect x="0" y="0" width="${width}" height="${height}" rx="6" fill="#${theme.background}" stroke="#${theme.border}" stroke-width="1"/>`,
  ];

  if (block.title) {
    elements.push(
      `<text x="${Math.round(width / 2)}" y="20" text-anchor="middle" font-size="13" font-weight="700" fill="#${theme.text}">${escapeXml(block.title)}</text>`
    );
  }

  if (block.chartType === 'pie' || block.chartType === 'doughnut') {
    const primary = block.series[0]!;
    const total = primary.values.reduce((acc, v) => acc + Math.max(0, v), 0) || 1;
    const cx = Math.round(width / 2);
    const availH = height - titleH - legendH - 20;
    const rOuter = Math.max(36, Math.floor(Math.min(width - 120, availH) * 0.44));
    const rInner = block.chartType === 'doughnut' ? Math.round(rOuter * 0.5) : 0;
    const cy = titleH + 10 + Math.round(availH / 2);

    let angle = -Math.PI / 2;
    const legendItems: Array<{ name: string; color: string }> = [];
    primary.values.forEach((rawVal, idx) => {
      const val = Math.max(0, rawVal);
      const sweep = Math.min(Math.PI * 1.999, (val / total) * Math.PI * 2);
      const color = palette[idx % palette.length]!;
      legendItems.push({ name: categories[idx] ?? `Item ${idx + 1}`, color });
      if (sweep > 0.001) {
        const d = buildArcSlicePath(cx, cy, rOuter, rInner, angle, angle + sweep);
        elements.push(`<path d="${d}" fill="#${color}" stroke="#${theme.background}" stroke-width="1.5"/>`);
        if (block.showDataLabels && sweep > 0.28) {
          const mid = polarPoint(cx, cy, (rOuter + rInner) * 0.62, angle + sweep / 2);
          elements.push(
            `<text x="${mid.x.toFixed(1)}" y="${mid.y.toFixed(1)}" text-anchor="middle" font-size="9" font-weight="600" fill="#${theme.text}">${escapeXml(formatAxisNumber(val))}</text>`
          );
        }
      }
      angle += sweep;
    });
    elements.push(renderLegendSvg(block, theme, legendItems.slice(0, 6), width, height - 18));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(block.alt)}">${elements.join('')}</svg>`;
  }

  const padLeft = 52;
  const padRight = 20;
  const padTop = titleH + 16;
  const padBottom = legendH + 34;
  const plotW = Math.max(80, width - padLeft - padRight);
  const plotH = Math.max(60, height - padTop - padBottom);

  const legendItems = block.series.map((s, idx) => ({ name: s.name, color: seriesHex(block, idx, theme) }));

  if (block.chartType === 'scatter') {
    const allX: number[] = [];
    const allY: number[] = [];
    block.series.forEach((s) => {
      s.values.forEach((y, i) => {
        allX.push(s.xValues?.[i] ?? i + 1);
        allY.push(y);
      });
    });
    const minX = Math.min(0, ...allX);
    const maxX = Math.max(1, ...allX);
    const minY = Math.min(0, ...allY);
    const maxY = Math.max(1, ...allY);
    const spanX = maxX - minX || 1;
    const spanY = maxY - minY || 1;

    for (let t = 0; t <= 4; t++) {
      const gy = padTop + (plotH * t) / 4;
      const tickVal = maxY - (spanY * t) / 4;
      elements.push(`<line x1="${padLeft}" y1="${gy.toFixed(1)}" x2="${padLeft + plotW}" y2="${gy.toFixed(1)}" stroke="#${theme.border}" stroke-width="0.75"/>`);
      elements.push(`<text x="${padLeft - 6}" y="${(gy + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#${theme.mutedText}">${escapeXml(formatAxisNumber(tickVal))}</text>`);
    }
    elements.push(`<line x1="${padLeft}" y1="${padTop + plotH}" x2="${padLeft + plotW}" y2="${padTop + plotH}" stroke="#${theme.border}" stroke-width="1"/>`);

    block.series.forEach((s, idx) => {
      const color = seriesHex(block, idx, theme);
      const pts = s.values.map((y, i) => {
        const xVal = s.xValues?.[i] ?? i + 1;
        return {
          x: padLeft + ((xVal - minX) / spanX) * plotW,
          y: padTop + plotH - ((y - minY) / spanY) * plotH,
          val: y,
        };
      });
      if (pts.length > 1) {
        const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
        elements.push(`<path d="${d}" fill="none" stroke="#${color}" stroke-width="1.75"/>`);
      }
      pts.forEach((p) => {
        elements.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="#${color}"/>`);
      });
    });

    elements.push(renderLegendSvg(block, theme, legendItems, width, height - 18));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(block.alt)}">${elements.join('')}</svg>`;
  }

  const stacked = block.grouping === 'stacked' || block.grouping === 'percentStacked';
  let maxVal = 0;
  if (stacked) {
    for (let i = 0; i < maxPoints; i++) {
      const sum = block.series.reduce((acc, s) => acc + Math.max(0, s.values[i] ?? 0), 0);
      if (sum > maxVal) maxVal = sum;
    }
    if (block.grouping === 'percentStacked') maxVal = 100;
  } else {
    for (const s of block.series) {
      for (const v of s.values) {
        if (v > maxVal) maxVal = v;
      }
    }
  }
  maxVal = maxVal > 0 ? maxVal : 1;

  if (block.chartType === 'bar') {
    for (let t = 0; t <= 4; t++) {
      const gx = padLeft + (plotW * t) / 4;
      elements.push(`<line x1="${gx.toFixed(1)}" y1="${padTop}" x2="${gx.toFixed(1)}" y2="${padTop + plotH}" stroke="#${theme.border}" stroke-width="0.75"/>`);
      const labelVal = block.grouping === 'percentStacked' ? `${t * 25}%` : formatAxisNumber((maxVal * t) / 4);
      elements.push(`<text x="${gx.toFixed(1)}" y="${padTop + plotH + 13}" text-anchor="middle" font-size="9" fill="#${theme.mutedText}">${escapeXml(labelVal)}</text>`);
    }
    const bandH = plotH / Math.max(1, categories.length);
    const groupCount = stacked ? 1 : block.series.length;
    const barH = Math.max(4, (bandH * 0.72) / groupCount);
    categories.forEach((cat, cIdx) => {
      const cy = padTop + cIdx * bandH;
      elements.push(`<text x="${padLeft - 6}" y="${(cy + bandH / 2 + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#${theme.mutedText}">${escapeXml(cat)}</text>`);
      const catSum = block.series.reduce((a, s) => a + Math.max(0, s.values[cIdx] ?? 0), 0) || 1;
      let stackX = padLeft;
      block.series.forEach((s, sIdx) => {
        const raw = Math.max(0, s.values[cIdx] ?? 0);
        const norm = block.grouping === 'percentStacked' ? (raw / catSum) * 100 : raw;
        const w = (norm / maxVal) * plotW;
        const y = stacked ? cy + bandH * 0.14 : cy + bandH * 0.14 + sIdx * barH;
        const x = stacked ? stackX : padLeft;
        elements.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, w).toFixed(1)}" height="${(stacked ? bandH * 0.72 : barH).toFixed(1)}" fill="#${seriesHex(block, sIdx, theme)}"/>`);
        if (stacked) stackX += w;
      });
    });
    elements.push(renderLegendSvg(block, theme, legendItems, width, height - 18));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(block.alt)}">${elements.join('')}</svg>`;
  }

  for (let t = 0; t <= 4; t++) {
    const gy = padTop + (plotH * t) / 4;
    const labelVal = block.grouping === 'percentStacked' ? `${(4 - t) * 25}%` : formatAxisNumber(maxVal * (1 - t / 4));
    elements.push(`<line x1="${padLeft}" y1="${gy.toFixed(1)}" x2="${padLeft + plotW}" y2="${gy.toFixed(1)}" stroke="#${theme.border}" stroke-width="0.75"/>`);
    elements.push(`<text x="${padLeft - 6}" y="${(gy + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#${theme.mutedText}">${escapeXml(labelVal)}</text>`);
  }
  elements.push(`<line x1="${padLeft}" y1="${padTop + plotH}" x2="${padLeft + plotW}" y2="${padTop + plotH}" stroke="#${theme.border}" stroke-width="1"/>`);

  const bandW = plotW / Math.max(1, categories.length);
  categories.forEach((cat, cIdx) => {
    const cx = padLeft + cIdx * bandW + bandW / 2;
    elements.push(`<text x="${cx.toFixed(1)}" y="${padTop + plotH + 14}" text-anchor="middle" font-size="9" fill="#${theme.mutedText}">${escapeXml(cat)}</text>`);
  });

  if (block.chartType === 'column') {
    const groupCount = stacked ? 1 : block.series.length;
    const barW = Math.max(6, (bandW * 0.7) / groupCount);
    const stackBottom = Array.from({ length: categories.length }, () => padTop + plotH);
    block.series.forEach((s, sIdx) => {
      const color = seriesHex(block, sIdx, theme);
      categories.forEach((_, cIdx) => {
        const raw = Math.max(0, s.values[cIdx] ?? 0);
        const catSum = block.series.reduce((a, ser) => a + Math.max(0, ser.values[cIdx] ?? 0), 0) || 1;
        const norm = block.grouping === 'percentStacked' ? (raw / catSum) * 100 : raw;
        const barH = (norm / maxVal) * plotH;
        const x = stacked
          ? padLeft + cIdx * bandW + bandW * 0.15
          : padLeft + cIdx * bandW + bandW * 0.15 + sIdx * barW;
        const y = (stacked ? stackBottom[cIdx]! : padTop + plotH) - barH;
        elements.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(stacked ? bandW * 0.7 : barW).toFixed(1)}" height="${Math.max(1, barH).toFixed(1)}" fill="#${color}"/>`);
        if (stacked) stackBottom[cIdx] = y;
      });
    });
  } else {
    block.series.forEach((s, sIdx) => {
      const color = seriesHex(block, sIdx, theme);
      const pts = categories.map((_, cIdx) => {
        const val = Math.max(0, s.values[cIdx] ?? 0);
        return {
          x: padLeft + cIdx * bandW + bandW / 2,
          y: padTop + plotH - (val / maxVal) * plotH,
        };
      });
      if (pts.length > 0) {
        const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
        if (block.chartType === 'area' && pts.length > 1) {
          const areaD = `${lineD} L ${pts[pts.length - 1]!.x.toFixed(1)} ${padTop + plotH} L ${pts[0]!.x.toFixed(1)} ${padTop + plotH} Z`;
          elements.push(`<path d="${areaD}" fill="#${color}" fill-opacity="0.28"/>`);
        }
        elements.push(`<path d="${lineD}" fill="none" stroke="#${color}" stroke-width="2"/>`);
        if (block.chartType === 'line') {
          pts.forEach((p) => {
            elements.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="#${color}"/>`);
          });
        }
      }
    });
  }

  elements.push(renderLegendSvg(block, theme, legendItems, width, height - 18));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(block.alt)}">${elements.join('')}</svg>`;
}

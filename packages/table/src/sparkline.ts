import type { TableSparklineOptions } from './types.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function extractSparklineValues(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const nums: number[] = [];
  for (const item of value) {
    if (typeof item === 'number' && Number.isFinite(item)) {
      nums.push(item);
    } else if (item && typeof item === 'object' && 'value' in item) {
      const v = (item as { value: unknown }).value;
      if (typeof v === 'number' && Number.isFinite(v)) nums.push(v);
    }
  }
  return nums;
}

export function renderCellSparkline(
  value: unknown,
  config: boolean | TableSparklineOptions
): SVGSVGElement {
  const opts: TableSparklineOptions = typeof config === 'object' ? config : {};
  const type = opts.type ?? 'line';
  const height = Math.max(14, Math.min(36, opts.height ?? 22));
  const width = 96;
  const padX = 3;
  const padY = 3;
  const color = opts.color ?? 'var(--pd-accent, #2563eb)';
  const negativeColor = opts.negativeColor ?? '#dc2626';
  const fillOpacity = opts.fillOpacity ?? 0.2;

  const values = extractSparklineValues(value);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('role', 'img');
  svg.style.display = 'block';
  svg.style.maxWidth = '100%';

  if (values.length === 0) {
    svg.setAttribute('aria-label', 'Empty sparkline');
    return svg;
  }

  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const lastVal = values[values.length - 1]!;
  svg.setAttribute(
    'aria-label',
    `Sparkline ${values.length} points, min ${minVal}, max ${maxVal}, latest ${lastVal}`
  );

  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  if (type === 'bar') {
    const low = Math.min(0, minVal);
    const high = Math.max(0, maxVal);
    const span = high - low || 1;
    const zeroY = padY + innerH - ((0 - low) / span) * innerH;
    const barGap = 1.5;
    const barW = Math.max(2, (innerW - barGap * (values.length - 1)) / values.length);

    values.forEach((v, idx) => {
      const x = padX + idx * (barW + barGap);
      const valY = padY + innerH - ((v - low) / span) * innerH;
      const y = Math.min(valY, zeroY);
      const h = Math.max(1.5, Math.abs(zeroY - valY));
      const rect = document.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('x', x.toFixed(1));
      rect.setAttribute('y', y.toFixed(1));
      rect.setAttribute('width', barW.toFixed(1));
      rect.setAttribute('height', h.toFixed(1));
      rect.setAttribute('rx', '1');
      rect.setAttribute('fill', v < 0 ? negativeColor : color);
      svg.appendChild(rect);
    });
    return svg;
  }

  const span = maxVal - minVal || 1;
  const points = values.map((v, idx) => {
    const x =
      values.length === 1
        ? padX + innerW / 2
        : padX + (idx / (values.length - 1)) * innerW;
    const y =
      maxVal === minVal
        ? padY + innerH / 2
        : padY + innerH - ((v - minVal) / span) * innerH;
    return { x, y };
  });

  if (type === 'area' && points.length >= 2) {
    const first = points[0]!;
    const last = points[points.length - 1]!;
    const baseline = height - padY;
    const areaD = [
      `M ${first.x.toFixed(1)} ${baseline.toFixed(1)}`,
      ...points.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`),
      `L ${last.x.toFixed(1)} ${baseline.toFixed(1)}`,
      'Z',
    ].join(' ');
    const areaPath = document.createElementNS(SVG_NS, 'path');
    areaPath.setAttribute('d', areaD);
    areaPath.setAttribute('fill', color);
    areaPath.setAttribute('fill-opacity', String(fillOpacity));
    svg.appendChild(areaPath);
  }

  const lineD = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const linePath = document.createElementNS(SVG_NS, 'path');
  linePath.setAttribute('d', lineD);
  linePath.setAttribute('fill', 'none');
  linePath.setAttribute('stroke', color);
  linePath.setAttribute('stroke-width', '1.6');
  linePath.setAttribute('stroke-linecap', 'round');
  linePath.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(linePath);

  const end = points[points.length - 1]!;
  const dot = document.createElementNS(SVG_NS, 'circle');
  dot.setAttribute('cx', end.x.toFixed(1));
  dot.setAttribute('cy', end.y.toFixed(1));
  dot.setAttribute('r', '2.2');
  dot.setAttribute('fill', lastVal < 0 ? negativeColor : color);
  svg.appendChild(dot);

  return svg;
}

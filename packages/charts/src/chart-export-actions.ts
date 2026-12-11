import { buildSelfContainedSvg } from './export-svg.js';
import type { ChartExportOptions, ChartSeries } from './types.js';

export interface ChartTooltipLine {
  label: string;
  value?: string;
  color?: string;
  isHeader?: boolean;
}

/** Positions and displays the plain-text hover/focus tooltip within chart bounds. */
export function positionChartTextTooltip(
  rootEl: HTMLElement,
  tooltipEl: HTMLElement,
  clientX: number,
  clientY: number,
  text: string
): void {
  const rect = rootEl.getBoundingClientRect();
  tooltipEl.textContent = text;
  tooltipEl.style.display = 'block';
  const x = Math.max(
    8,
    Math.min(rect.width - tooltipEl.offsetWidth - 8, clientX - rect.left + 10)
  );
  const y = Math.max(8, clientY - rect.top - tooltipEl.offsetHeight - 8);
  tooltipEl.style.left = `${x}px`;
  tooltipEl.style.top = `${y}px`;
}

/** Renders and positions a multi-row shared series HTML tooltip. */
export function positionChartHtmlTooltip(
  rootEl: HTMLElement,
  tooltipEl: HTMLElement,
  clientX: number,
  clientY: number,
  lines: ChartTooltipLine[]
): void {
  const rect = rootEl.getBoundingClientRect();
  tooltipEl.innerHTML = '';
  for (const line of lines) {
    const row = document.createElement('div');
    row.style.display = 'flex';
    row.style.alignItems = 'center';
    row.style.justifyContent = 'space-between';
    row.style.gap = '10px';
    if (line.isHeader) {
      row.style.fontWeight = '600';
      row.style.marginBottom = '3px';
      row.style.paddingBottom = '3px';
      row.style.borderBottom = '1px solid rgba(255,255,255,0.16)';
    }
    const left = document.createElement('span');
    left.style.display = 'inline-flex';
    left.style.alignItems = 'center';
    left.style.gap = '6px';
    if (line.color) {
      const dot = document.createElement('span');
      dot.style.width = '8px';
      dot.style.height = '8px';
      dot.style.borderRadius = '2px';
      dot.style.background = line.color;
      left.appendChild(dot);
    }
    const lbl = document.createElement('span');
    lbl.textContent = line.label;
    left.appendChild(lbl);
    row.appendChild(left);

    if (line.value !== undefined) {
      const val = document.createElement('span');
      val.style.fontWeight = '600';
      val.textContent = line.value;
      row.appendChild(val);
    }
    tooltipEl.appendChild(row);
  }
  tooltipEl.style.display = 'block';
  const x = Math.min(Math.max(8, rect.width - 180), Math.max(8, clientX - rect.left + 12));
  const y = Math.max(8, clientY - rect.top - 16);
  tooltipEl.style.left = `${x}px`;
  tooltipEl.style.top = `${y}px`;
}

/** Serializes the active chart SVG with optional resolved legend and theme background. */
export function exportChartSvgMarkup(params: {
  rootEl: HTMLElement;
  canvasEl: HTMLElement;
  allSeries: ChartSeries[];
  showLegend: boolean;
  hiddenSeries: ReadonlySet<string>;
  getSeriesColor: (series: ChartSeries, idx: number) => string;
  exportOptions?: ChartExportOptions;
}): string | null {
  const svg = params.canvasEl.querySelector('svg');
  if (!svg) return null;
  const legendItems = params.showLegend
    ? params.allSeries.map((s, idx) => ({
        label: s.label ?? s.key,
        color: params.getSeriesColor(s, idx),
        hidden: params.hiddenSeries.has(s.key),
        lineStyle: s.lineStyle,
        strokeDasharray: s.strokeDasharray,
        marker: s.marker,
      }))
    : [];
  let rasterLayer:
    | { href: string; x: number; y: number; width: number; height: number }
    | undefined;
  const canvasLayer = params.canvasEl.querySelector<HTMLCanvasElement>('canvas[data-pc-canvas-layer="true"]');
  if (canvasLayer) {
    const rx = Number(canvasLayer.getAttribute('data-pc-plot-x'));
    const ry = Number(canvasLayer.getAttribute('data-pc-plot-y'));
    const rw = Number(canvasLayer.getAttribute('data-pc-plot-w'));
    const rh = Number(canvasLayer.getAttribute('data-pc-plot-h'));
    if (Number.isFinite(rx) && Number.isFinite(ry) && rw > 0 && rh > 0) {
      rasterLayer = {
        href: canvasLayer.toDataURL('image/png'),
        x: rx,
        y: ry,
        width: rw,
        height: rh,
      };
    }
  }
  return buildSelfContainedSvg({
    rootEl: params.rootEl,
    svg,
    legendItems,
    includeLegend: params.exportOptions?.includeLegend ?? params.showLegend,
    background: params.exportOptions?.background,
    rasterLayer,
  });
}

/** Downloads serialized SVG markup to disk via a temporary Blob URL. */
export function downloadChartSvgMarkup(markup: string | null, filename: string): boolean {
  if (!markup) return false;
  const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return true;
}

/** Rasterizes serialized SVG markup onto an offscreen canvas and returns a PNG data URL. */
export async function exportChartPngDataUrlAsync(
  markup: string | null,
  scale = 2
): Promise<string | null> {
  if (!markup) return null;
  const parser = new DOMParser();
  const doc = parser.parseFromString(markup, 'image/svg+xml');
  const parsedSvg = doc.querySelector('svg');
  const width = Number(parsedSvg?.getAttribute('width')) || 600;
  const height = Number(parsedSvg?.getAttribute('height')) || 360;

  const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Downloads a PNG image generated from serialized SVG markup. */
export async function downloadChartPngDataUrl(
  pngUrl: string | null,
  filename: string
): Promise<boolean> {
  if (!pngUrl) return false;
  const link = document.createElement('a');
  link.href = pngUrl;
  link.download = filename;
  link.click();
  return true;
}

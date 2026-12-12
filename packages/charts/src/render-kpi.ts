import { toNumber, type ChartRenderContext } from './svg-helpers.js';

export function renderKpiCard(ctx: ChartRenderContext): void {
  ctx.legendEl.style.display = 'none';
  const firstRow = ctx.options.data[0];
  const yField = ctx.options.yField ?? ctx.options.series?.[0]?.key;
  const rawValue = firstRow && yField ? toNumber(firstRow[yField]) : 0;

  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.justifyContent = 'center';
  wrap.style.height = '100%';
  wrap.style.gap = '4px';

  const valueEl = document.createElement('div');
  valueEl.style.fontSize = '30px';
  valueEl.style.fontWeight = '700';
  valueEl.style.letterSpacing = '-0.02em';
  valueEl.style.lineHeight = '1.1';
  valueEl.textContent = ctx.formatVal(rawValue);
  wrap.appendChild(valueEl);

  if (ctx.options.kpiLabel) {
    const labelEl = document.createElement('div');
    labelEl.style.fontSize = '13px';
    labelEl.style.color = 'var(--pd-text-muted, #64748b)';
    labelEl.textContent = ctx.options.kpiLabel;
    wrap.appendChild(labelEl);
  }

  if (ctx.options.kpiSubtext) {
    const subEl = document.createElement('div');
    subEl.style.fontSize = '12px';
    subEl.style.color = '#10b981';
    subEl.style.fontWeight = '500';
    subEl.textContent = ctx.options.kpiSubtext;
    wrap.appendChild(subEl);
  }

  ctx.canvasEl.appendChild(wrap);
}
